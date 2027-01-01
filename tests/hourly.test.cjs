const assert = require('node:assert/strict');
const test = require('node:test');
const { boot, forecast, settle } = require('./harness.cjs');

async function hourly(weather) {
  const a = boot(weather ? { weather } : {});
  await a.load();
  const host = a.$('hourlyScroll');
  const card = (sel) => a.$('hourlyDetail').querySelector(sel);
  const tile = (i) => host.querySelector(`.hourly-strip__hour[data-i="${i}"]`);
  return { a, host, card, tile };
}

test('The Now card shows current conditions', async () => {
  const { a, card } = await hourly();
  assert.equal(card('.hourly-now__badge').textContent, 'Now in London');
  assert.equal(card('.hourly-now__desc').textContent, 'Overcast day');
  assert.equal(card('.hourly-now__wi-label'), null);
  assert.match(card('.hourly-now__subline').textContent, /^Feels like 6°C\. (Rain likely from|Dry for the next 12 hours)/);
  assert.equal(a.$('hourlyDetail').querySelector('.hourly-now__stats'), null);
  assert.equal(card('.hourly-now__next'), null);
});

test('Picking an hour shows it, and Back to Now returns', async () => {
  const { a, card, tile } = await hourly();
  assert.equal(tile(0).querySelector('.hourly-strip__time').textContent, 'Now');
  tile(2).fire('click');
  assert.match(card('.hourly-now__badge').textContent, /^Today · 12:00\sPM – 1:00\sPM$/);
  assert.equal(card('.hourly-now__temp').textContent, '10°C');
  assert.equal(card('.hourly-now__desc').textContent, 'Overcast day');
  assert.equal(card('.hourly-now__wi-label'), null);
  assert.equal(card('.hourly-now__stat-label').textContent, 'Rainfall');
  assert.equal(a.$('hourlyDetail').querySelectorAll('.hourly-now__stat-label')[1].textContent, 'Wind');
  assert.equal(tile(2).getAttribute('aria-pressed'), 'true');
  assert.equal(tile(0).getAttribute('aria-pressed'), 'false');
  assert.equal(card('.hourly-now__next'), null);

  tile(7).fire('keydown', { key: 'Enter' });
  assert.equal(a.UI._selectedHourIdx, 7);
  assert.equal(a.$('hourlyDetail').hasAttribute('data-night'), true);

  card('.hourly-now__reset').fire('click');
  assert.equal(card('.hourly-now__badge').textContent, 'Now in London');
  assert.equal(tile(0).getAttribute('aria-pressed'), 'true');
  a.UI.selectHourly(99999);
  assert.equal(a.UI._selectedHourIdx, a.UI._hourlyCount - 1);
});

test('Day tabs jump along the hourly strip', async () => {
  const { a, host, card, tile } = await hourly();
  const tabs = host.querySelectorAll('.hourly-strip__tab');
  assert.equal(tabs.length, 14);
  assert.deepEqual(tabs.slice(0, 3).map((t) => t.textContent), ['Today', 'Tomorrow', 'Thu']);
  const strip = host.querySelector('.hourly-strip');
  tabs[1].fire('click');
  strip.fire('scroll');
  assert.equal(tabs[1].getAttribute('aria-selected'), 'true');
  assert.equal(tabs[0].getAttribute('aria-selected'), 'false');
  assert.ok(host.querySelector('.forecast-card__pagerlabel').classList.contains('is-back'));
  tile(14).fire('click');
  assert.match(card('.hourly-now__badge').textContent, /^Tomorrow · 12:00\sAM/);
  assert.ok(host.querySelectorAll('.hourly-strip__hour').length < 60, 'only nearby hours are drawn');
  card('.hourly-now__reset').fire('click');
  strip.fire('scroll');
  assert.equal(tabs[0].getAttribute('aria-selected'), 'true');
  assert.equal(a.UI._selectedHourIdx, 0);
});

test('Snowy hours show snowfall', async () => {
  const w = forecast();
  Object.assign(w.current, { weather_code: 73, snowfall: 1.2, precipitation: 1 });
  w.hourly.precipitation_probability[10] = 90;
  w.hourly.weather_code[12] = 73;
  w.hourly.snowfall[12] = 1.2;
  w.hourly.precipitation[12] = 1;
  w.hourly.precipitation_probability[12] = 90;
  const { card, tile } = await hourly(w);
  assert.equal(card('.hourly-now__desc').textContent, 'Snow');
  assert.equal(card('.hourly-now__stats'), null);
  tile(2).fire('click');
  assert.equal(card('.hourly-now__stat-label').textContent, 'Snowfall');
  assert.equal(card('.hourly-now__stat-value').textContent, '1.2 cm');
});

test('The refresh button on the Now card fetches again', async () => {
  const { a, card } = await hourly();
  const before = a.net.calls.length;
  card('[data-refresh]').fire('click');
  await settle();
  assert.ok(a.net.calls.length > before);
  assert.equal(card('[data-refresh]').classList.contains('is-busy'), false);
});

test('The next-up message picks the next change worth knowing', () => {
  const { UI } = boot();
  UI._tz = 'UTC';
  const next = (edit, wetNow = '', units = 'metric') => {
    const h = forecast().hourly;
    edit(h);
    return UI._nextUp(h, 10, units, wetNow).text.replace(/\s/g, ' ');
  };
  const rain = (h, from, to, code = 63) => {
    for (let i = from; i < to; i++) {
      h.weather_code[i] = code;
      h.precipitation_probability[i] = 80;
      h.precipitation[i] = 1;
    }
  };
  assert.equal(next(() => {}), 'Dry for the next 12 hours');
  assert.equal(next((h) => rain(h, 14, 16)), 'Rain likely from 2 PM');
  assert.equal(next((h) => rain(h, 13, 14, 73)), 'Snow likely from 1 PM');
  assert.equal(next((h) => rain(h, 12, 13, 95)), 'Thunder likely from 12 PM');
  assert.equal(next((h) => rain(h, 10, 13), 'rain'), 'Rain easing around 1 PM');
  assert.equal(next((h) => rain(h, 10, 30), 'rain'), 'Rain for the next 12 hours');
  assert.equal(next((h) => { h.wind_speed_10m[15] = 30; }), 'Strong wind from 3 PM');
  assert.equal(next((h) => { h.temperature_2m[18] = -1; }), 'Frost likely from 6 PM');
  assert.equal(next((h) => { h.temperature_2m = h.temperature_2m.map((t) => t * 9 / 5 + 32); h.temperature_2m[18] = 31; }, '', 'imperial'), 'Frost likely from 6 PM');
  const h = forecast().hourly;
  assert.equal(UI._nextUp(h, h.time.length - 5, 'metric', ''), null);
});
