const assert = require('node:assert/strict');
const test = require('node:test');
const { boot, forecast, settle, NOW } = require('./harness.cjs');

const names = (a) => a.$('savedPlaces').querySelectorAll('.places__name').map((n) => n.textContent);
const add = (a) => a.$('savedPlaces').querySelector('[data-place-add]');
const stored = (a) => a.Store.getData().savedPlaces;

test('A place can be saved, reopened and removed', async () => {
  const a = boot();
  assert.equal(a.shown('placesBtn'), true);
  assert.equal(a.shown('savedPlacesSection'), false);
  await a.load();
  assert.equal(a.shown('placesBtn'), true);
  assert.equal(a.shown('savedPlacesSection'), true);
  a.$('placesBtn').fire('click');
  assert.equal(a.shown('savedPlaces'), true);
  assert.equal(add(a).textContent, '+ Save London');
  add(a).fire('click');
  assert.deepEqual(names(a), ['London']);
  assert.equal(add(a), null);
  assert.equal(stored(a)[0].lat, 51.51);

  await a.load('Paris', 48.86, 2.35);
  add(a).fire('click');
  assert.deepEqual(names(a), ['London', 'Paris']);

  const again = boot({ storage: a.storage });
  assert.deepEqual(names(again), ['London', 'Paris']);
  again.$('placesBtn').fire('click');
  again.$('savedPlaces').querySelector('[data-place="0"]').fire('click');
  await settle();
  assert.equal(again.shown('savedPlaces'), false);
  assert.equal(again.App._last.name, 'London');
  assert.equal(again.$('savedPlaces').querySelector('[aria-current="true"]').dataset.place, '0');

  again.$('savedPlaces').querySelector('[data-place-remove="1"]').fire('click');
  assert.deepEqual(names(again), ['London']);
  assert.equal(stored(again).length, 1);
  assert.ok(again.Utils.loadWeatherCache());
});

test('No more than five places can be saved', async () => {
  const a = boot();
  for (let i = 0; i < 5; i++) {
    await a.load(`Place ${i}`, 10 + i, 0);
    add(a).fire('click');
  }
  await a.load('Sixth', 30, 0);
  assert.equal(add(a), null);
  assert.match(a.$('savedPlaces').textContent, /5 places saved/);
  assert.equal(stored(a).length, 5);
});

test('Broken or repeated saved places are ignored', () => {
  const savedPlaces = [
    { name: 'London', country: 'GB', lat: 51.51, lon: -0.13 },
    { name: 'Copy', country: 'GB', lat: 51.511, lon: -0.131 },
    { name: 'Nowhere', lat: 200, lon: 0 },
    { name: '', lat: 1, lon: 1 },
    'junk',
  ];
  const a = boot({ storage: new Map([['seclusa.weather.data', JSON.stringify({ savedPlaces })]]) });
  assert.deepEqual(names(a), ['London']);
});

test('Place names are shown as plain text', async () => {
  const a = boot();
  const name = '<img src=x onerror="alert(1)">';
  await a.load(name);
  add(a).fire('click');
  assert.equal(a.$('savedPlaces').querySelector('img'), null);
  assert.deepEqual(names(a), [name]);
});

test('The saved places menu closes with Escape or a click outside', async () => {
  const a = boot();
  await a.load();
  a.$('placesBtn').fire('click');
  a.doc.body.fire('keydown', { key: 'Escape' });
  assert.equal(a.shown('savedPlaces'), false);
  assert.equal(a.doc.activeElement, a.$('placesBtn'));
  a.$('placesBtn').fire('click');
  a.doc.body.fire('click');
  assert.equal(a.shown('savedPlaces'), false);
});

async function filled(storage = new Map()) {
  const a = boot({ storage });
  await a.load();
  add(a).fire('click');
  a.$('unitToggle').fire('click');
  a.UI._setMode('rain');
  a.UI._setRange('7d');
  a.$('autoRefreshToggle').fire('click');
  await settle();
  return a;
}

test('Everything Weather stores uses its own key names', async () => {
  const a = await filled();
  assert.ok(a.storage.size > 0);
  for (const key of a.storage.keys()) assert.match(key, /^seclusa\.weather\./);
});

test('Cancelling the erase prompt keeps everything', async () => {
  const a = await filled();
  const before = [...a.storage];
  a.win.confirm = () => false;
  a.$('clearDataBtn').fire('click');
  assert.deepEqual([...a.storage], before);
  assert.equal(a.win.location.reloaded, false);
});

test('Erasing data removes Weather data and leaves other apps alone', async () => {
  const others = [['seclusa.notes.data', '{"notes":1}'], ['seclusa.theme', 'light']];
  const a = await filled(new Map(others));
  a.storage.set('seclusa.weather.units', 'imperial');
  a.storage.set('seclusa.weather.weatherCache', '{}');
  a.$('clearDataBtn').fire('click');
  assert.equal(a.win.location.reloaded, true);
  assert.deepEqual([...a.storage.keys()].sort(), ['seclusa.notes.data', 'seclusa.theme', 'seclusa.weather.erased']);
  for (const [k, v] of others) assert.equal(a.storage.get(k), v);

  const again = boot({ storage: a.storage });
  assert.equal(again.shown('weatherContent'), false);
  assert.equal(again.Utils.loadWeatherCache(), null);
  assert.equal(again.App.places.length, 0);
  assert.equal(again.App.lastCity, null);
  assert.equal(again.App.units, 'metric');
  assert.equal(again.App.chartMode, 'temp');
  assert.equal(again.App.chartRange, '1d');
  assert.equal(again.App.autoRefresh, false);
  assert.equal(again.net.calls.length, 0);
});

test('Old shared data is not brought back after an erase', () => {
  const legacy = new Map([
    ['seclusa.settings', JSON.stringify({ units: 'imperial' })],
    ['seclusa.data', JSON.stringify({ weatherCache: { savedAt: NOW, units: 'metric', windUnit: 'mph', name: 'Old', lat: 1, lon: 1, weather: forecast() } })],
    ['lastCity', 'Old'],
  ]);
  const a = boot({ storage: legacy });
  assert.equal(a.App.units, 'imperial');
  assert.equal(a.App._last.name, 'Old');
  a.$('clearDataBtn').fire('click');
  const again = boot({ storage: legacy });
  assert.equal(again.App.units, 'metric');
  assert.equal(again.App._last, null);
  assert.equal(again.App.lastCity, null);
  assert.ok(legacy.has('seclusa.data'));
});

test('Erasing in another tab clears this tab too', async () => {
  const a = await filled();
  const other = boot({ storage: a.storage });
  other.$('clearDataBtn').fire('click');
  a.win.fire('storage', { key: 'seclusa.weather.erased' });
  assert.equal(a.shown('weatherContent'), false);
  assert.equal(a.App._last, null);
  assert.equal(a.App.places.length, 0);
  assert.equal(a.$('unitLabel').textContent, '°C');
  assert.equal(a.UI._chartMode, 'temp');
  assert.equal(a.storage.has('seclusa.weather.data'), false);
});

test('A forecast that arrives after an erase is not saved', async () => {
  const a = await filled();
  const pending = a.load('Paris', 48.86, 2.35);
  a.$('clearDataBtn').fire('click');
  await pending;
  assert.equal(a.App._last, null);
  assert.deepEqual([...a.storage.keys()], ['seclusa.weather.erased']);
});

test('Corrupt or blocked storage does not stop the app', async () => {
  const corrupt = boot({ storage: new Map([['seclusa.weather.data', '{oops'], ['seclusa.weather.settings', '[1]']]) });
  await corrupt.load();
  assert.equal(corrupt.shown('weatherContent'), true);

  const blocked = boot({ blocked: true });
  await blocked.load();
  assert.equal(blocked.shown('weatherContent'), true);
  add(blocked).fire('click');
  assert.deepEqual(names(blocked), ['London']);
  assert.ok(blocked.Utils.loadWeatherCache());
});
