const assert = require('node:assert/strict');
const test = require('node:test');
const { boot, settle } = require('./harness.cjs');

const order = (a) => a.$('weatherContent').querySelectorAll('[data-section]').map((s) => s.dataset.section);
const section = (a, id) => a.$('weatherContent').querySelector(`[data-section="${id}"]`);
const toggle = (a, id) => a.$('sectionsList').querySelector(`[data-section-toggle="${id}"]`);
const move = (a, id, by) => a.$('sectionsList').querySelector(`[data-section-id="${id}"][data-section-move="${by}"]`);
const DEFAULT = ['hourly', 'forecast', 'seasonal', 'graphs', 'details', 'wind', 'waves', 'sky', 'history'];

test('Sections start in the default order', () => {
  const a = boot();
  assert.deepEqual(order(a), DEFAULT);
  assert.equal(move(a, 'hourly', -1).disabled, true);
  assert.equal(move(a, 'history', 1).disabled, true);
  a.$('sectionsToggle').fire('click');
  assert.equal(a.shown('sectionsList'), true);
});

test('The old default section order moves to the new default', () => {
  const a = boot({ storage: new Map([['seclusa.weather.sections', 'hourly,forecast,graphs,details,wind,waves,history,seasonal,sky']]) });
  assert.deepEqual(order(a), DEFAULT);
});

test('Sections can be moved and hidden, and the layout is remembered', async () => {
  const a = boot();
  await a.load();
  const calls = a.net.calls.length;
  move(a, 'sky', -1).fire('click');
  toggle(a, 'graphs').fire('click');
  assert.deepEqual(order(a), ['hourly', 'forecast', 'seasonal', 'graphs', 'details', 'wind', 'sky', 'waves', 'history']);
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
  assert.equal(UI.writeSections(UI.readSections('wind,outlook,-wind,sky')), 'wind,sky,hourly,forecast,seasonal,graphs,details,waves,history');
});

test('Hiding the hourly card moves the updated time to the search bar', async () => {
  const a = boot();
  await a.load();
  assert.equal(a.shown('lastUpdated'), false);
  toggle(a, 'hourly').fire('click');
  assert.equal(a.shown('lastUpdated'), true);
  assert.equal(a.$('lastUpdated').textContent, 'just now');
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

test('Settings opens and closes', () => {
  const a = boot();
  const btn = a.$('settingsMenuBtn');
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
  assert.match($('instructions').textContent, /Open the year list/);
});

test('How to use, About and Terms open one at a time', () => {
  const a = boot();
  const panels = [['helpToggle', 'instructions', 'helpClose'], ['aboutToggle', 'about', 'aboutClose'], ['termsToggle', 'terms', 'termsClose']];
  for (const [open, panel, close] of panels) {
    a.$('settingsMenuBtn').fire('click');
    a.$(open).fire('click');
    assert.equal(a.shown('settingsDropdown'), false);
    for (const [, other] of panels) assert.equal(a.shown(other), other === panel);
    assert.equal(a.doc.activeElement, a.$(close));
  }
  a.$('termsClose').fire('click');
  assert.equal(a.shown('terms'), false);
  assert.equal(a.doc.activeElement, a.$('settingsMenuBtn'));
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
