const assert = require('node:assert/strict');
const test = require('node:test');
const { boot, forecast, NOW } = require('./harness.cjs');

const { Utils } = boot();
const iso = (d) => d.toISOString();
const rows = (a) => a.$('forecastCards').querySelectorAll('.forecast-card__row');
const weekday = (r) => r.querySelector('.forecast-card__weekday').textContent;

test('Forecast times are read in the place’s own time zone', () => {
  assert.equal(iso(Utils.parseLocal('2026-12-29T12:00', 'Asia/Tokyo')), '2026-12-29T03:00:00.000Z');
  assert.equal(iso(Utils.parseLocal('2026-12-29T12:00', 'America/Los_Angeles')), '2026-12-29T20:00:00.000Z');
  assert.equal(iso(Utils.parseLocal('2026-12-29T12:00', 'Asia/Kolkata')), '2026-12-29T06:30:00.000Z');
  assert.equal(iso(Utils.parseLocal('2026-12-29T12:00', 'Asia/Kathmandu')), '2026-12-29T06:15:00.000Z');
  assert.equal(Utils.hourKey(NOW, 'Pacific/Kiritimati'), '2026-12-30T00');
  assert.equal(Utils.hourKey(NOW, 'Pacific/Pago_Pago'), '2026-12-28T23');
  assert.ok(Number.isNaN(Utils.parseLocal('tomorrow', 'UTC').getTime()));
});

test('Times stay right across clock changes', () => {
  assert.equal(iso(Utils.parseLocal('2026-03-29T00:00', 'Europe/London')), '2026-03-29T00:00:00.000Z');
  assert.equal(iso(Utils.parseLocal('2026-03-29T03:00', 'Europe/London')), '2026-03-29T02:00:00.000Z');
  assert.equal(iso(Utils.parseLocal('2026-10-25T00:00', 'Europe/London')), '2026-10-24T23:00:00.000Z');
  assert.equal(iso(Utils.parseLocal('2026-10-25T03:00', 'Europe/London')), '2026-10-25T03:00:00.000Z');
  assert.match(Utils.formatHourShort('2026-07-01T15:00', 'America/New_York'), /^3\sPM$/);
  assert.match(Utils.formatTime('2026-12-29T00:00', 'Australia/Sydney'), /^12:00\sAM$/);
});

test('Clock change dates are found for the next year', () => {
  const uk = Utils.getClockChanges('Europe/London');
  assert.equal(uk.next, 'summer');
  assert.equal(uk.summer, '28 Mar 2027');
  assert.equal(uk.winter, '31 Oct 2027');
  const sydney = Utils.getClockChanges('Australia/Sydney');
  assert.equal(sydney.next, 'winter');
  assert.equal(sydney.winter, '4 Apr 2027');
  assert.equal(Utils.getClockChanges('Asia/Tokyo').observes, false);
  assert.equal(Utils.getClockChanges(null), null);
});

test('Dates roll over months, years and leap days', () => {
  assert.equal(Utils.nextDateKey('2026-12-31'), '2027-01-01');
  assert.equal(Utils.nextDateKey('2028-02-28'), '2028-02-29');
  assert.equal(Utils.nextDateKey('2027-02-28'), '2027-03-01');
  assert.equal(Utils.nextDateKey('nope'), null);
});

test('A faraway place shows its own current hour and day', async () => {
  const weather = forecast();
  weather.timezone = 'Pacific/Kiritimati';
  const a = boot({ weather });
  await a.load('Kiritimati', 1.87, -157.43);
  assert.equal(a.UI._hourlyStart, 24);
  assert.equal(a.UI._todayDateKey(), '2026-12-30');
  assert.equal(weekday(rows(a)[1]), 'Today');
  assert.equal(a.$('hourlyScroll').querySelector('.hourly-strip__tab').textContent, 'Today');
  assert.match(a.$('earthArc').querySelector('.earth-arc__clocks').textContent, /No daylight-saving clock changes here\./);
});

test('An unknown time zone falls back to UTC for the sky', async () => {
  const weather = forecast();
  weather.timezone = 'Mars/Olympus';
  const a = boot({ weather });
  await a.load();
  assert.equal(a.shown('weatherContent'), true);
  assert.equal(a.UI._tz, null);
  assert.match(a.$('earthArc').textContent, /Times shown in UTC/);
});

test('The app moves on after sunset and after midnight', async () => {
  const weather = forecast();
  weather.timezone = 'Europe/London';
  weather.hourly.precipitation_probability[20] = 70;
  const a = boot({ weather });
  await a.load();
  assert.match(a.$('earthArc').querySelector('.earth-arc__clocks').textContent, /28 Mar/);
  assert.match(a.$('earthArc').querySelector('.earth-arc__clocks').textContent, /2036/);
  assert.equal(a.$('earthArc').querySelectorAll('.earth-arc__clock-row').length, 10);
  assert.equal(a.$('hourlyDetail').hasAttribute('data-night'), false);
  assert.equal(a.doc.documentElement.getAttribute('data-orbit-when'), 'day');
  assert.equal(a.$('orbitSky').hidden, false);

  a.clock.now = Date.parse('2026-12-29T18:00:00Z');
  a.UI.updateLiveClock();
  assert.equal(a.$('hourlyDetail').hasAttribute('data-night'), true);
  assert.equal(a.UI._arc.isDay, 0);
  assert.equal(a.doc.documentElement.getAttribute('data-orbit-when'), 'night');
  assert.match(a.$('orbitSkyMoonLitPath').getAttribute('d'), /^M50 4 A46 46 /);
  assert.match(a.$('detailGrid').textContent, /70% chance tonight/);
  assert.equal(rows(a)[0].querySelector('.forecast-card__chance-num').textContent, '70%');

  a.clock.now = Date.parse('2026-12-30T00:30:00Z');
  a.UI.updateLiveClock();
  assert.equal(weekday(rows(a)[1]), 'Today');
  assert.notEqual(weekday(rows(a)[0]), 'Today');
  assert.equal(a.UI._arc.dayKey, '2026-12-30');
  assert.match(a.$('earthArc').querySelector('.moon-cal__day.is-today').getAttribute('aria-label'), /^30:/);
});

test('Auto-refresh catches up when returning to an old forecast', async () => {
  const a = boot();
  await a.load();
  a.$('autoRefreshToggle').fire('click');
  await new Promise((r) => setImmediate(r));
  const count = a.net.calls.length;
  a.clock.now += 10 * 60000;
  a.doc.fire('visibilitychange');
  assert.equal(a.net.calls.length, count);
  a.clock.now += 30 * 60000;
  a.doc.fire('visibilitychange');
  assert.ok(a.net.calls.length > count);
  await new Promise((r) => setImmediate(r));
  assert.equal(a.UI._dataUpdatedAt, a.clock.now);
});
