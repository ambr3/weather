const assert = require('node:assert/strict');
const test = require('node:test');
const { boot, forecast } = require('./harness.cjs');

async function chart(opts) {
  const a = boot(opts);
  await a.load();
  const box = a.$('hourlyChart');
  const menu = (kind) => box.querySelector(`[data-chart-menu="${kind}"]`);
  const list = (kind) => a.$(`chartMenu-${kind}`);
  const open = (kind) => !list(kind).classList.contains('hidden');
  const pick = (kind, value) => {
    menu(kind).fire('click');
    assert.ok(open(kind));
    list(kind).querySelector(`[data-value="${value}"]`).fire('click');
  };
  const items = () => a.UI._chartState.items;
  const readout = () => box.querySelector('.hourly-chart__readout').textContent.trim();
  return { a, box, menu, list, open, pick, items, readout };
}

test('The graph menus list every graph type and time range', async () => {
  const c = await chart();
  const labels = (kind) => c.list(kind).querySelectorAll('[data-chart-pick]').map((o) => o.textContent);
  assert.deepEqual(labels('mode'), ['Temperature', 'Rain chance', 'Solar', 'Rain next 2 hours', '14-day temperatures']);
  assert.deepEqual(labels('range'), ['1 day', '7 days', '14 days']);
  assert.equal(c.list('mode').querySelector('[aria-pressed="true"]').dataset.value, 'temp');
});

test('Every graph type and range draws valid values', async () => {
  const c = await chart();
  for (const mode of ['temp', 'rain', 'solar']) {
    c.pick('mode', mode);
    for (const [range, count] of [['1d', 24], ['7d', 7], ['14d', 14]]) {
      c.pick('range', range);
      assert.equal(c.items().length, count, `${mode} ${range}`);
      assert.doesNotMatch(c.box.querySelector('.hourly-chart__svg').outerHTML, /NaN|undefined|Infinity/);
    }
  }
  for (const [mode, count] of [['soon', 8], ['days', 14]]) {
    c.pick('mode', mode);
    assert.equal(c.items().length, count, mode);
    assert.equal(c.menu('range'), null);
    assert.doesNotMatch(c.box.querySelector('.hourly-chart__svg').outerHTML, /NaN|undefined|Infinity/);
  }
});

test('Graphs show the forecast values they are given', async () => {
  const c = await chart();
  assert.equal(c.items()[0].title, 'Now');
  assert.equal(c.items()[0].primary, '8°C');
  assert.equal(c.items()[0].secondary, 'Dew 4°C');
  c.pick('mode', 'rain');
  assert.equal(c.items()[0].primary, '20% chance');
  c.pick('mode', 'solar');
  assert.equal(c.items()[0].primary, '30% solar');
  c.pick('range', '7d');
  assert.equal(c.items()[0].primary, 'Peak 30% solar');
  c.pick('mode', 'days');
  assert.equal(c.items()[0].title, 'Today');
  assert.equal(c.items()[0].primary, 'High 10°C');
  assert.equal(c.items()[0].secondary, 'Low 2°C');
  assert.equal(c.box.querySelectorAll('rect').filter((r) => (r.getAttribute('fill') || '').startsWith('url(#chartBand')).length, 14);
});

test('The 2-hour rain graph says when rain starts', async () => {
  const c = await chart();
  c.pick('mode', 'soon');
  // The first bar is the 15 minutes ending at 10:15.
  assert.equal(c.readout(), 'Rain in about 15 minutes');
  assert.equal(c.items()[2].primary, '0.6 mm');

  const dry = await chart({ weather: forecast({ rain: Array(16).fill(0) }) });
  dry.pick('mode', 'soon');
  assert.equal(dry.readout(), 'No rain expected');

  const wet = await chart({ weather: forecast({ rain: Array(16).fill(1) }) });
  wet.pick('mode', 'soon');
  assert.equal(wet.readout(), 'Rain now');

  c.a.$('unitToggle').fire('click');
  assert.equal(c.items()[3].primary, '0.03 in');
});

test('The 2-hour rain graph moves on every 15 minutes', async () => {
  const c = await chart();
  c.pick('mode', 'soon');
  c.a.clock.now += 15 * 60000;
  c.a.UI.updateLiveClock();
  assert.equal(c.readout(), 'Rain now');
});

test('Missing graph data shows an empty graph and keeps the menu usable', async () => {
  const weather = forecast();
  delete weather.minutely_15;
  const c = await chart({ weather });
  c.pick('mode', 'soon');
  assert.ok(c.box.querySelector('.hourly-chart__empty'));
  assert.equal(c.a.UI._chartState, null);
  c.pick('mode', 'temp');
  assert.equal(c.box.querySelector('.hourly-chart__empty'), null);
  assert.equal(c.items().length, 24);
});

test('Graph choices are remembered after reopening', async () => {
  const c = await chart();
  c.pick('mode', 'solar');
  c.pick('range', '14d');
  const again = boot({ storage: c.a.storage });
  assert.equal(again.UI._chartMode, 'solar');
  assert.equal(again.UI._chartRange, '14d');
  assert.equal(again.UI._chartState.items.length, 14);
});

test('Graph menus close when another opens or the user clicks away', async () => {
  const c = await chart();
  c.menu('mode').fire('click');
  assert.ok(c.open('mode'));
  c.menu('range').fire('click');
  assert.ok(!c.open('mode'));
  assert.ok(c.open('range'));
  c.a.doc.body.fire('click');
  assert.ok(!c.open('range'));
});

test('Graph menus work with the keyboard', async () => {
  const c = await chart();
  c.menu('mode').fire('click', { detail: 0 });
  const opts = c.list('mode').querySelectorAll('[data-chart-pick]');
  assert.equal(c.a.doc.activeElement, opts[0]);
  opts[0].fire('keydown', { key: 'ArrowDown' });
  assert.equal(c.a.doc.activeElement, opts[1]);
  opts[1].fire('keydown', { key: 'Escape' });
  assert.ok(!c.open('mode'));
  assert.equal(c.a.doc.activeElement, c.menu('mode'));
  c.menu('mode').fire('click', { detail: 0 });
  opts[1].fire('click', { detail: 0 });
  assert.equal(c.a.UI._chartMode, 'rain');
  assert.equal(c.a.doc.activeElement, c.menu('mode'));
});

test('Arrow keys and swiping cycle through the graphs', async () => {
  const c = await chart();
  c.box.fire('keydown', { key: 'ArrowLeft' });
  assert.equal(c.a.UI._chartMode, 'days');
  c.box.fire('keydown', { key: 'ArrowRight' });
  assert.equal(c.a.UI._chartMode, 'temp');
  const svg = c.box.querySelector('.hourly-chart__svg');
  svg.fire('touchstart', { touches: [{ clientX: 400, clientY: 100 }] });
  svg.fire('touchmove', { touches: [{ clientX: 250, clientY: 105 }] });
  svg.fire('touchend');
  assert.equal(c.a.UI._chartMode, 'rain');
});

test('Tapping the graph shows the value at that point', async () => {
  const c = await chart();
  const svg = c.box.querySelector('.hourly-chart__svg');
  const x = c.items()[2].x;
  svg.fire('click', { clientX: x });
  assert.equal(c.box.querySelector('.hourly-chart__readout-val').textContent, '10°C');
  svg.fire('click', { clientX: x });
  assert.equal(c.readout(), 'Hover or tap chart to inspect');
});
