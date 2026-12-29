const assert = require('node:assert/strict');
const test = require('node:test');
const { boot, NOW } = require('./harness.cjs');

async function sky(opts) {
  const a = boot(opts);
  await a.load();
  const host = a.$('earthArc');
  return { a, host, q: (s) => host.querySelector(s) };
}

test('The globe page shows the Sun and Moon for the place', async () => {
  const { a, q } = await sky();
  const now = a.EarthSky.at(NOW, 51.51, -0.13);
  const field = (f) => q(`[data-earth-field="${f}"]`).textContent;
  assert.equal(field('sun'), 'Above horizon');
  assert.equal(field('sun-angle'), `${Math.round(now.sun.altitude * 180 / Math.PI)}°`);
  assert.equal(field('phase'), a.Utils.getMoonPhaseName(now.cycle));
  assert.equal(field('lit'), `${Math.round(now.moonIllumination * 100)}% lit`);
  assert.equal(q('.current-weather__arc-sun').classList.contains('is-hidden'), false);
  assert.match(q('[data-earth-facts]').textContent, /Sunshine1h/);
  assert.equal(q('[data-earth-image-note]').textContent, 'Earth image unavailable');
});

test('The sky pages move forward and back', async () => {
  const { a, q } = await sky();
  const pages = q('[data-earth-pages]');
  const next = q('[data-earth-swipe]');
  const back = q('[data-earth-back]');
  const go = (btn) => { btn.fire('click'); pages.fire('scroll'); return a.UI._earthPage; };
  assert.ok(back.classList.contains('hidden'));
  assert.equal(go(next), 1);
  assert.ok(!back.classList.contains('hidden'));
  assert.equal(next.querySelector('.forecast-card__pagerlead').textContent, 'Moon calendar');
  assert.equal(go(next), 2);
  assert.ok(back.classList.contains('hidden'));
  assert.equal(go(next), 1);
  assert.equal(go(back), 0);

  go(next);
  a.App.rerenderLocal();
  assert.equal(a.UI._earthPage, 1);
  assert.equal(q('[data-earth-pages]').scrollLeft, 600);
});

test('The sky pages keep one steady height', async () => {
  const { a, q } = await sky();
  const height = () => a.Utils.dynCSS._map.get('earth-pages');
  const day = q('[data-earth-page="daylight"]');
  day.offsetHeight = 400;
  a.UI._syncEarthPageHeight();
  assert.match(height(), /height:400px/);
  day.offsetHeight = 300;
  a.UI._syncEarthPageHeight();
  assert.match(height(), /height:400px/);
});

test('The daylight ring starts on today and can be moved', async () => {
  const { a, q } = await sky({ timers: true });
  assert.ok(q('.daylight__loading'));
  a.flush();
  const date = () => q('[data-daylight-field="date"]').textContent;
  const state = a.UI._daylight;
  assert.equal(date(), 'Today · 29 Dec');
  assert.ok(q('.daylight__back').classList.contains('hidden'));
  assert.equal(a.$('earthArc').querySelectorAll('[data-daylight-tick]').length, 365);
  assert.equal(state.longest.key.slice(5, 7), '06');
  assert.equal(state.shortest.key.slice(5, 7), '12');

  q('[data-daylight-step="-1"]').fire('click');
  assert.equal(date(), '28 Dec');
  q('.daylight__extreme--long').fire('click');
  assert.equal(state.data.days[state.sel], state.longest);
  q('.daylight__extreme--short').fire('click');
  assert.equal(state.data.days[state.sel], state.shortest);
  q('.daylight__back').fire('click');
  assert.equal(date(), 'Today · 29 Dec');

  const dial = q('.daylight__dial');
  dial.fire('keydown', { key: 'Home' });
  assert.equal(date(), '1 Jan');
  dial.fire('keydown', { key: 'PageUp' });
  assert.equal(date(), '31 Jan');
  dial.fire('pointerdown', { clientX: 300, clientY: 320 });
  dial.fire('pointerup');
  assert.equal(state.data.days[state.sel].key.slice(5, 7), '07');
  assert.equal(dial.getAttribute('aria-valuenow'), String(state.sel + 1));
});

test('Stepping past the end of the year opens the next year', async () => {
  const { a, q } = await sky({ timers: true });
  a.flush();
  const date = () => q('[data-daylight-field="date"]').textContent;
  q('.daylight__dial').fire('keydown', { key: 'End' });
  assert.equal(date(), '31 Dec');
  q('[data-daylight-step="1"]').fire('click', { detail: 0 });
  a.flush();
  assert.equal(date(), '1 Jan 2027');
  assert.equal(a.doc.activeElement, q('[data-daylight-step="1"]'));
  q('[data-daylight-step="-1"]').fire('click');
  assert.equal(date(), '31 Dec');
  q('[data-daylight-step="1"]').fire('click');
  q('.daylight__back').fire('click');
  assert.equal(date(), 'Today · 29 Dec');
  a.UI._goDaylightYear(2032, 0);
  assert.equal(a.UI._daylightNext, null);
  assert.equal(a.UI._daylight.data.year, 2026);
});

test('The Moon calendar shows each day and can change month', async () => {
  const { a, q, host } = await sky();
  const title = () => q('.moon-cal__title').textContent;
  const days = () => host.querySelectorAll('.moon-cal__day');
  const step = (n) => q(`[data-moon-step="${n}"]`).fire('click');
  assert.equal(title(), 'December 2026');
  assert.equal(days().length, 31);
  assert.match(q('.moon-cal__day.is-today').getAttribute('aria-label'), /^29: /);
  assert.match(days()[23].getAttribute('aria-label'), /Full Moon/);
  const cells = q('.moon-cal__grid').childElementCount;
  step(1);
  step(1);
  assert.equal(title(), 'February 2027');
  assert.equal(days().length, 28);
  assert.equal(q('.moon-cal__grid').childElementCount, cells);
  assert.equal(q('.moon-cal__day.is-today'), null);
  step(0);
  assert.equal(title(), 'December 2026');
  a.UI._moon.offset = 24;
  a.UI._drawMoon(q('[data-moon]'));
  step(1);
  assert.equal(a.UI._moon.offset, 24);
});

test('The next new and full moons are found', () => {
  const { UI, EarthSky, Utils } = boot();
  const newMoon = UI._nextMoonPhase(NOW, 0, 51.51, -0.13);
  const full = UI._nextMoonPhase(NOW, 0.5, 51.51, -0.13);
  // Known phases: new moon 7 Jan 2027, full moon 22 Jan 2027.
  assert.equal(new Date(newMoon).toISOString().slice(0, 10), '2027-01-07');
  assert.equal(new Date(full).toISOString().slice(0, 10), '2027-01-22');
  assert.ok(EarthSky.at(full, 51.51, -0.13).moonIllumination > 0.98);
  assert.deepEqual([0, 0.25, 0.5, 0.75].map((p) => Utils.getMoonPhaseName(p)), ['New Moon', 'First Quarter', 'Full Moon', 'Last Quarter']);
});
