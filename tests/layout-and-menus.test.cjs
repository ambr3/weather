const assert = require('node:assert/strict');
const test = require('node:test');
const { boot, settle, read } = require('./harness.cjs');

const order = (a) => a.$('weatherContent').querySelectorAll('[data-section]').map((s) => s.dataset.section);
const section = (a, id) => a.$('weatherContent').querySelector(`[data-section="${id}"]`);
const toggle = (a, id) => a.$('sectionsList').querySelector(`[data-section-toggle="${id}"]`);
const move = (a, id, by) => a.$('sectionsList').querySelector(`[data-section-id="${id}"][data-section-move="${by}"]`);
const DEFAULT = ['hourly', 'forecast', 'graphs', 'details', 'wind', 'sky', 'seasonal', 'waves', 'history'];

test('Sections start in the default order', () => {
  const a = boot();
  assert.deepEqual(order(a), DEFAULT);
  assert.equal(a.UI.readSections('').find((s) => s.id === 'hourly').off, false);
  assert.equal(section(a, 'hourly').classList.contains('hourly-section--later-off'), false);
  assert.equal(section(a, 'hourly').classList.contains('section--off'), false);
  assert.equal(move(a, 'hourly', -1).disabled, true);
  assert.equal(move(a, 'history', 1).disabled, true);
  a.$('sectionsToggle').fire('click');
  assert.equal(a.shown('sectionsList'), true);
  assert.equal(toggle(a, 'hourly').textContent, 'On');
});

test('The old default section order moves to the new default', () => {
  const a = boot({ storage: new Map([['seclusa.weather.sections', 'hourly,forecast,graphs,details,wind,waves,history,seasonal,sky']]) });
  assert.deepEqual(order(a), DEFAULT);
  const previous = boot({ storage: new Map([['seclusa.weather.sections', 'hourly,forecast,seasonal,graphs,details,wind,waves,sky,history']]) });
  assert.deepEqual(order(previous), DEFAULT);
  const latest = boot({ storage: new Map([['seclusa.weather.sections', 'hourly,forecast,seasonal,graphs,details,wind,sky,waves,history']]) });
  assert.deepEqual(order(latest), DEFAULT);
});

test('Sections can be moved and hidden, and the layout is remembered', async () => {
  const a = boot();
  await a.load();
  const calls = a.net.calls.length;
  move(a, 'sky', -1).fire('click');
  toggle(a, 'graphs').fire('click');
  assert.deepEqual(order(a), ['hourly', 'forecast', 'graphs', 'details', 'sky', 'wind', 'seasonal', 'waves', 'history']);
  assert.ok(section(a, 'graphs').classList.contains('section--off'));
  assert.equal(toggle(a, 'graphs').textContent, 'Off');
  assert.equal(a.doc.activeElement, toggle(a, 'graphs'));
  assert.equal(a.net.calls.length, calls);

  const again = boot({ storage: a.storage });
  assert.deepEqual(order(again), order(a));
  assert.ok(section(again, 'graphs').classList.contains('section--off'));
  toggle(again, 'graphs').fire('click');
  assert.ok(!section(again, 'graphs').classList.contains('section--off'));
  assert.ok(again.UI._chartState);
});

test('At least one section always stays on', () => {
  const a = boot();
  for (const id of DEFAULT.slice(1)) toggle(a, id).fire('click');
  assert.equal(toggle(a, 'hourly').disabled, true);
  const all = a.UI.readSections(DEFAULT.map((id) => `-${id}`).join(','));
  assert.equal(all.filter((s) => !s.off).length, 1);
});

test('Old or repeated section names are cleaned up', () => {
  const { UI } = boot();
  assert.equal(UI.writeSections(UI.readSections('wind,outlook,-wind,sky')), 'wind,sky,hourly,forecast,graphs,details,seasonal,waves,history');
});

test('Hiding Later today keeps the Now card and its updated time', async () => {
  const a = boot();
  await a.load();
  assert.equal(a.shown('lastUpdated'), false);
  toggle(a, 'hourly').fire('click');
  assert.equal(section(a, 'hourly').classList.contains('section--off'), false);
  assert.equal(section(a, 'hourly').classList.contains('hourly-section--later-off'), true);
  assert.ok(a.$('hourlyDetail'));
  assert.equal(a.$('hourlyDetail').querySelector('.hourly-now__temp').textContent, '8°C');
  assert.equal(a.shown('lastUpdated'), false);
});

const CITIES = [
  { name: 'Paris', country: 'FR', admin1: 'Île-de-France', lat: 48.85, lon: 2.35 },
  { name: 'Paris', country: 'US', admin1: 'Texas', lat: 33.66, lon: -95.56 },
];

async function search(cities = CITIES) {
  const a = boot();
  a.API.searchCities = async () => cities;
  await a.App.searchCity('Paris');
  return a;
}

test('Several matching cities are offered in a list', async () => {
  const a = await search();
  const items = a.$('searchDropdown').querySelectorAll('.search-dropdown__item');
  assert.equal(a.shown('searchDropdown'), true);
  assert.equal(a.$('searchInput').getAttribute('aria-expanded'), 'true');
  assert.deepEqual(items.map((i) => i.querySelector('.search-dropdown__item-region').textContent), ['Île-de-France, FR', 'Texas, US']);
  assert.equal(a.net.calls.length, 0);
  items[1].fire('click');
  await settle();
  assert.equal(a.shown('searchDropdown'), false);
  assert.equal(a.App._last.lat, 33.66);
  assert.equal(a.$('searchInput').value, 'Paris, US');
});

test('The city list works with the keyboard', async () => {
  const a = await search();
  const input = a.$('searchInput');
  input.fire('keydown', { key: 'ArrowDown' });
  input.fire('keydown', { key: 'ArrowDown' });
  input.fire('keydown', { key: 'ArrowUp' });
  assert.equal(input.getAttribute('aria-activedescendant'), 'suggest-0');
  input.fire('keydown', { key: 'Enter' });
  await settle();
  assert.equal(a.App._last.country, 'FR');
});

test('An unknown city says so, and search results are plain text', async () => {
  const none = await search([]);
  assert.equal(none.$('errorMessage').textContent, 'City not found. Check the spelling.');
  const a = await search([{ ...CITIES[0], name: '<b>x</b>' }, CITIES[1]]);
  assert.equal(a.$('searchDropdown').querySelector('b'), null);
  a.doc.body.fire('click');
  assert.equal(a.shown('searchDropdown'), false);
});

test('Typing in search sends nothing until Search is pressed', async () => {
  const a = boot();
  a.$('searchInput').value = 'Lon';
  a.$('searchInput').fire('input');
  await settle();
  assert.equal(a.net.calls.length, 0);
  assert.equal((await a.API.searchCities('L')).length, 0);
  assert.equal(a.net.calls.length, 0);
});

test('Dim slider softens white font and is remembered', () => {
  const a = boot();
  a.$('placesBtn').fire('click');
  assert.equal(a.doc.querySelector('label[for="dimSlider"]').textContent, 'Dim');
  assert.equal(a.$('dimSlider').value, '100');
  assert.equal(a.doc.documentElement.dataset.dim, '100');
  assert.equal(a.$('appDim'), null);
  assert.equal(a.Utils.dynCSS._map.has('dim'), false);
  assert.match(read('css/style.css'), /--temp-font: color-mix\(in srgb, #ffffff var\(--font-keep\)/);
  assert.match(read('css/style.css'), /--color-text: color-mix\(in srgb, #d0d8de var\(--font-keep\)/);
  assert.match(read('css/style.css'), /--color-accent: #d0d8de;/);
  assert.doesNotMatch(read('css/style.css'), /--color-accent: color-mix\([^;]*--font-keep/);
  assert.doesNotMatch(read('css/style.css'), /\.app-dim/);
  assert.doesNotMatch(read('index.html'), /id="appDim"/);

  a.$('dimSlider').value = '55';
  a.$('dimSlider').fire('input');
  assert.equal(a.doc.documentElement.dataset.dim, '55');
  assert.equal(a.Utils.dynCSS._map.get('dim'), 'html[data-theme="dark"][data-bg="orbit"]{--font-keep:55%}');
  assert.doesNotMatch(a.Utils.dynCSS._map.get('dim'), /#appDim|opacity/);
  assert.equal(String(JSON.parse(a.storage.get('seclusa.weather.settings')).dim), '55');
  for (const key of a.storage.keys()) assert.match(key, /^seclusa\.weather\./);

  const again = boot({ storage: a.storage });
  assert.equal(again.$('dimSlider').value, '55');
  assert.equal(again.doc.documentElement.dataset.dim, '55');
  assert.equal(again.Utils.dynCSS._map.get('dim'), 'html[data-theme="dark"][data-bg="orbit"]{--font-keep:55%}');

  again.$('dimSlider').value = '100';
  again.$('dimSlider').fire('input');
  assert.equal(again.doc.documentElement.dataset.dim, '100');
  assert.equal(again.Utils.dynCSS._map.has('dim'), false);

  again.$('dimSlider').value = '0';
  again.$('dimSlider').fire('input');
  assert.equal(again.$('dimSlider').value, '40');
  assert.equal(again.doc.documentElement.dataset.dim, '40');
  assert.equal(again.Utils.dynCSS._map.get('dim'), 'html[data-theme="dark"][data-bg="orbit"]{--font-keep:40%}');
});

test('Settings opens and closes', () => {
  const a = boot();
  const btn = a.$('placesBtn');
  btn.fire('click');
  assert.equal(a.shown('settingsDropdown'), true);
  assert.equal(btn.getAttribute('aria-expanded'), 'true');
  a.$('unitToggle').fire('click');
  assert.equal(a.shown('settingsDropdown'), true);
  a.doc.body.fire('click');
  assert.equal(a.shown('settingsDropdown'), false);
  btn.fire('click');
  btn.fire('keydown', { key: 'Escape' });
  assert.equal(a.shown('settingsDropdown'), false);
});

test('How to use explains the waves card', () => {
  const { $ } = boot();
  assert.match($('instructions').textContent, /same place as the forecast/);
  assert.match($('instructions').textContent, /nearby sea point/);
  assert.match($('instructions').textContent, /inland places, the card stays hidden/);
  assert.match($('instructions').textContent, /Today sits on the left with a calendar/);
  assert.match($('instructions').textContent, /year sits on the right/);
  assert.match($('instructions').textContent, /Sun and Earth Tilt/);
  assert.match($('instructions').textContent, /This tilt causes the seasons/);
});

test('How to use, About and Terms open one at a time', () => {
  const a = boot();
  const panels = [['helpToggle', 'instructions', 'helpClose'], ['aboutToggle', 'about', 'aboutClose'], ['termsToggle', 'terms', 'termsClose']];
  for (const [open, panel, close] of panels) {
    a.$('placesBtn').fire('click');
    a.$(open).fire('click');
    assert.equal(a.shown('settingsDropdown'), false);
    for (const [, other] of panels) assert.equal(a.shown(other), other === panel);
    assert.equal(a.doc.activeElement, a.$(close));
  }
  a.$('termsClose').fire('click');
  assert.equal(a.shown('terms'), false);
  assert.equal(a.doc.activeElement, a.$('placesBtn'));
  a.$('footerTerms').fire('click');
  assert.equal(a.shown('terms'), true);
  a.$('termsClose').fire('keydown', { key: 'Escape' });
  assert.equal(a.shown('terms'), false);
});

test('A dismissed install banner stays dismissed', () => {
  const a = boot();
  a.win.fire('beforeinstallprompt');
  assert.equal(a.shown('installBanner'), true);
  a.$('installDismiss').fire('click');
  assert.equal(a.shown('installBanner'), false);
  const again = boot({ storage: a.storage });
  again.win.fire('beforeinstallprompt');
  assert.equal(again.shown('installBanner'), false);
});
