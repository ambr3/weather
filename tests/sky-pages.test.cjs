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
  assert.equal(a.$('instructions').querySelector('[data-earth-field="sun-angle"]').textContent, `${Math.round(now.sun.altitude * 180 / Math.PI)}°`);
  assert.equal(field('phase'), a.Utils.getMoonPhaseName(now.cycle));
  assert.equal(field('lit'), `${Math.round(now.moonIllumination * 100)}% lit`);
  assert.equal(q('.current-weather__arc-sun').classList.contains('is-hidden'), false);
  assert.equal(q('.earth-arc__more'), null);
  assert.match(a.$('instructions').textContent, /Sun and Earth Tilt/);
  assert.match(a.$('instructions').textContent, /Earth tilt 23°/);
  assert.match(q('[data-earth-page="daylight"] .earth-arc__clocks-title').textContent, /Clock Changes/);
  assert.match(q('[data-earth-sun]').textContent, /Sun/);
  assert.match(q('[data-earth-sun]').textContent, /Above horizon/);
  assert.match(q('[data-earth-sun]').textContent, /Sunshine1h/);
  assert.match(q('[data-earth-sun]').textContent, /UV high/);
  assert.equal(q('[data-earth-page="globe"] [data-earth-sun] .earth-arc__panel--sun') != null, true);
  assert.equal(q('[data-earth-page="daylight"] [data-earth-sun]'), null);
  assert.equal(q('[data-earth-page="moon"]').nextElementSibling, null);
  assert.equal(q('.earth-arc__clocks').closest('[data-earth-page="daylight"]') != null, true);
  assert.equal(q('[data-earth-page="globe"] .earth-arc__more'), null);
  assert.equal(q('.earth-arc__panel--moon'), null);
  assert.match(q('[data-earth-page="moon"]').textContent, /Moonrise/);
  assert.equal(q('[data-earth-image-note]').textContent, 'Earth image unavailable');
  assert.equal(q('.current-weather__arc').textContent.trim(), '');
});

test('The Moon card says if tonight’s moon can be seen through the cloud', async () => {
  const { a, q } = await sky();
  const note = q('[data-moon-tonight]');
  assert.ok(note);
  assert.match(note.textContent, /^The Moon is (not in the sky tonight\.|up tonight\. )/);
  if (/up tonight/.test(note.textContent)) assert.match(note.textContent, /Cloud is likely to hide it\./);
  assert.equal(a.UI._moonTonightText(), note.textContent);
});

test('Globe, sun times and moon sit in their own cards with no swipe pages', async () => {
  const { a, q } = await sky();
  assert.equal(q('[data-earth-pages]'), null);
  assert.equal(q('[data-earth-swipe]'), null);
  assert.equal(q('[data-earth-page="globe"] .hourly-later__title').textContent, 'Globe');
  assert.equal(q('[data-earth-page="daylight"] .hourly-later__title').textContent, 'Sun times');
  assert.equal(q('[data-earth-page="moon"] .hourly-later__title').textContent, 'Moon');
  assert.ok(q('[data-earth-page="daylight"] [data-daylight]'));
  assert.ok(q('[data-earth-page="moon"] [data-moon]'));
  a.App.rerenderLocal();
  assert.equal(q('[data-earth-page="moon"] .hourly-later__title').textContent, 'Moon');
});

test('The daylight ring starts on today and can be moved', async () => {
  const { a, q } = await sky({ timers: true });
  assert.ok(q('.daylight__loading'));
  a.flush();
  const date = () => q('[data-daylight-field="date"]').textContent;
  const state = a.UI._daylight;
  assert.equal(date(), 'Today · 29 Dec');
  assert.equal(q('.daylight__hint').nextElementSibling, q('.earth-arc__clocks'));
  assert.ok(q('.daylight__back').classList.contains('hidden'));
  assert.ok(q('.daylight__rim').getAttribute('d').startsWith('M'));
  assert.equal(a.$('earthArc').querySelectorAll('[data-daylight-month]').length, 12);
  assert.equal(q('.daylight__hub'), null);
  assert.ok(q('#dlDialStars'));
  assert.equal(q('.daylight__face'), null);
  assert.equal(q('.daylight__stars').getAttribute('mask'), 'url(#dlDialStarMask)');
  assert.equal(a.$('earthArc').querySelectorAll('.daylight__stars circle').length, 0);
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
  dial.getBoundingClientRect = () => ({ left: 0, top: 0, width: 400, height: 400 });
  dial.fire('pointerdown', { clientX: 200, clientY: 330 });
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
  assert.equal(q('.moon-cal').firstElementChild.nextElementSibling, q('.moon-cal__today'));
  assert.equal(q('.moon-cal__today').nextElementSibling, q('.moon-cal__month'));
  assert.equal(days().length, 31);
  assert.match(q('.moon-cal__day.is-today').getAttribute('aria-label'), /^29: /);
  const today = a.EarthSky.at(NOW, 51.51, -0.13);
  assert.equal(q('.moon-cal__today-phase').textContent, a.Utils.getMoonPhaseName(today.cycle));
  assert.match(q('.moon-cal__today-lit').textContent, new RegExp(`^${Math.round(today.moonIllumination * 100)}% lit`));
  assert.match(q('.moon-cal__today').textContent, /Moonrise|Moonset|horizon/);
  assert.match(q('.moon-cal__today').getAttribute('aria-label'), /^Today's moon: /);
  assert.equal(q('.moon-cal__today').textContent.includes('7 Jan'), true);
  assert.match(days()[23].getAttribute('aria-label'), /Full Moon/);
  assert.equal(q('.moon-cal__grid').childElementCount, 42);
  step(1);
  step(1);
  assert.equal(title(), 'February 2027');
  assert.equal(days().length, 28);
  assert.equal(q('.moon-cal__grid').childElementCount, 35);
  assert.equal(q('.moon-cal__day.is-today'), null);
  assert.equal(q('.moon-cal__today-phase').textContent, a.Utils.getMoonPhaseName(a.EarthSky.at(NOW, 51.51, -0.13).cycle));
  assert.equal(q('[data-moon-step="0"]').textContent, 'Back to this month');
  step(0);
  assert.equal(title(), 'December 2026');
  assert.equal(q('.moon-cal__today').textContent.includes('7 Jan'), true);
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

test('The daylight ring still picks days, and a sideways finger scrolls the page', async () => {
  const { a, q } = await sky({ timers: true });
  a.flush();
  const dial = q('.daylight__dial');
  dial.getBoundingClientRect = () => ({ left: 0, top: 0, width: 400, height: 400 });
  const state = a.UI._daylight;
  const swipe = (x, y, dx, dy = 0) => {
    const ev = (mx, my) => ({ pointerId: 1, pointerType: 'touch', buttons: 1, clientX: mx, clientY: my });
    dial.fire('pointerdown', ev(x, y));
    dial.fire('pointermove', ev(x + dx / 2, y + dy / 2));
    dial.fire('pointermove', ev(x + dx, y + dy));
    dial.fire('pointerup', ev(x + dx, y + dy));
  };
  const start = state.sel;
  assert.equal(a.UI._onDaylightRing(dial, { clientX: 200, clientY: 200 }), false);
  assert.equal(a.UI._onDaylightRing(dial, { clientX: 200, clientY: 10 }), false);
  swipe(200, 70, 0, -100);
  assert.equal(a.win.scrollY, 100);
  assert.equal(state.sel, start);
  swipe(330, 200, 0, 60);
  assert.notEqual(state.sel, start);
});
