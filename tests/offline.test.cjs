const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');
const { boot, read, settle, ROOT } = require('./harness.cjs');

async function saved() {
  const a = boot();
  await a.load();
  return a.storage;
}

test('The last forecast reopens offline without network calls', async () => {
  const a = boot({ storage: await saved(), online: false });
  assert.equal(a.shown('weatherContent'), true);
  assert.equal(a.shown('offlineNotice'), true);
  assert.equal(a.$('refreshStaleBtn').disabled, true);
  assert.equal(a.$('forecastCards').querySelectorAll('.forecast-card__row').length, 14);
  assert.equal(a.net.calls.length, 0);
  assert.equal(a.logs.length, 0);

  a.$('unitToggle').fire('click');
  assert.equal(a.$('hourlyDetail').querySelector('.hourly-now__temp').textContent, '46°F');
  assert.equal(a.net.calls.length, 0);
});

test('Going offline and back online updates the notice', async () => {
  const a = boot();
  await a.load();
  a.net.online = false;
  a.win.fire('offline');
  assert.equal(a.shown('offlineNotice'), true);
  assert.equal(a.$('refreshStaleBtn').disabled, true);
  const calls = a.net.calls.length;
  a.doc.querySelector('[data-refresh]').fire('click');
  assert.equal(a.net.calls.length, calls);
  a.net.online = true;
  a.win.fire('online');
  assert.equal(a.shown('offlineNotice'), false);
  assert.equal(a.$('refreshStaleBtn').disabled, false);
});

test('Offline, the saved place still loads and other places explain why not', async () => {
  const a = boot({ storage: await saved(), online: false });
  await a.load();
  assert.equal(a.shown('weatherContent'), true);
  assert.equal(a.shown('offlineNotice'), true);
  await a.load('Paris', 48.86, 2.35);
  assert.equal(a.shown('weatherContent'), false);
  assert.equal(a.$('errorMessage').textContent, 'You are offline — this place is not saved on this device.');
  assert.equal(a.Utils.loadWeatherCache().name, 'London');
});

test('Searching offline explains that search needs a connection', async () => {
  const a = boot({ online: false });
  await a.App.searchCity('London');
  assert.equal(a.$('errorMessage').textContent, 'You are offline — search needs a connection.');
  assert.equal(a.shown('loading'), false);
});

test('A failed refresh keeps the saved forecast and marks it stale', async () => {
  const a = boot();
  await a.load();
  a.net.fail = true;
  a.App.reloadCurrent({ soft: true });
  await settle();
  assert.equal(a.shown('weatherContent'), true);
  assert.equal(a.shown('staleNotice'), true);
  assert.match(a.$('staleNoticeText').textContent, /last saved one/);
  a.net.fail = false;
  a.$('refreshStaleBtn').fire('click');
  await settle();
  assert.equal(a.shown('staleNotice'), false);
});

test('A damaged saved forecast is dropped instead of shown', async () => {
  const storage = await saved();
  const data = JSON.parse(storage.get('seclusa.weather.data'));
  data.weatherCache.weather.daily.time = [];
  storage.set('seclusa.weather.data', JSON.stringify(data));
  const a = boot({ storage, online: false });
  assert.equal(a.shown('weatherContent'), false);
  assert.equal(JSON.parse(storage.get('seclusa.weather.data')).weatherCache, undefined);
});

const SCOPE = 'https://ambr3.github.io/weather/';

function worker() {
  const handlers = {};
  const store = new Map();
  const net = { online: true, calls: [] };
  const key = (r) => new URL(typeof r === 'string' ? r : r.url, SCOPE).href;
  const fetch = async (r) => {
    net.calls.push(key(r));
    if (!net.online) throw new TypeError('offline');
    return new Response(`network:${key(r)}`);
  };
  const caches = {
    async open(name) {
      if (!store.has(name)) store.set(name, new Map());
      const c = store.get(name);
      return {
        async add(r) { await fetch(r); c.set(key(r), `cached:${key(r)}`); },
        async addAll(rs) { for (const r of rs) await this.add(r); },
        async match(r) { return c.has(key(r)) ? new Response(c.get(key(r))) : undefined; },
      };
    },
    async keys() { return [...store.keys()]; },
    async delete(name) { return store.delete(name); },
  };
  const self = {
    location: new URL('sw.js', SCOPE),
    registration: { scope: SCOPE },
    addEventListener: (t, fn) => { handlers[t] = fn; },
    skipWaiting: async () => {},
    clients: { claim: async () => {} },
  };
  const sw = vm.runInNewContext(`${read('sw.js')}\n;({ CACHE_NAME, CORE_ASSETS, OPTIONAL_ASSETS })`, { self, caches, fetch, URL, Request, Response });
  const run = async (type, event = {}) => {
    let done;
    handlers[type]({ waitUntil: (p) => { done = p; }, respondWith: (p) => { done = p; }, ...event });
    return done;
  };
  const get = (rel, mode = 'no-cors', method = 'GET') => run('fetch', { request: { url: key(rel), mode, method } });
  return { ...sw, store, net, run, get };
}

test('Installing saves every file the app needs for offline use', async () => {
  const sw = worker();
  await sw.run('install');
  const cached = sw.store.get(sw.CACHE_NAME);
  for (const file of [...sw.CORE_ASSETS, ...sw.OPTIONAL_ASSETS]) {
    const rel = file.split('?')[0];
    assert.ok(fs.existsSync(path.join(ROOT, rel === './' ? 'index.html' : rel)), `${rel} exists`);
    assert.ok(cached.has(new URL(file, SCOPE).href), `${file} cached`);
  }
  for (const page of ['index.html', 'offline.html']) {
    for (const [, ref] of read(page).matchAll(/<(?:script src|link rel="[^"]+"[^>]*href)="([^"]+)"/g)) {
      assert.ok(cached.has(new URL(ref, SCOPE).href), `${page} needs ${ref} offline`);
    }
  }
  for (const js of fs.readdirSync(path.join(ROOT, 'js'))) {
    assert.ok([...cached.keys()].some((u) => new URL(u).pathname.endsWith(`/js/${js}`)), `${js} cached`);
  }
});

test('Updating removes only older Weather caches', async () => {
  const sw = worker();
  sw.store.set('seclusaweather-v0.0.1', new Map());
  sw.store.set('seclusanotes-v1', new Map());
  await sw.run('install');
  await sw.run('activate');
  assert.deepEqual([...sw.store.keys()].sort(), ['seclusanotes-v1', sw.CACHE_NAME].sort());
});

test('The installed app opens offline from its cache', async () => {
  const sw = worker();
  await sw.run('install');
  sw.net.online = false;
  sw.net.calls.length = 0;
  assert.equal(await (await sw.get('./', 'navigate')).text(), `cached:${SCOPE}`);
  assert.equal(await (await sw.get('./index.html?from=home', 'navigate')).text(), `cached:${SCOPE}index.html`);
  const script = sw.CORE_ASSETS.find((f) => f.includes('app.js'));
  assert.match(await (await sw.get(script)).text(), /^cached:/);
  assert.equal(sw.net.calls.length, 0);
});

test('The offline page is shown when the app page is missing and there is no connection', async () => {
  const sw = worker();
  await sw.run('install');
  sw.store.get(sw.CACHE_NAME).delete(SCOPE);
  sw.net.online = false;
  assert.equal(await (await sw.get('./', 'navigate')).text(), `cached:${SCOPE}offline.html`);
});

test('The worker leaves forecasts, other apps and non-GET requests alone', async () => {
  const sw = worker();
  await sw.run('install');
  assert.equal(await sw.get('https://api.open-meteo.com/v1/forecast'), undefined);
  assert.equal(await sw.get('https://ambr3.github.io/notes/', 'navigate'), undefined);
  assert.equal(await sw.get('./', 'navigate', 'POST'), undefined);
  assert.equal(await sw.get('./README.md', 'navigate'), undefined);
});
