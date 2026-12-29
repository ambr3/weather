const CACHE_PREFIX = 'seclusaweather-';
const VERSION = 'v0.9.35';
const CACHE_NAME = CACHE_PREFIX + VERSION;
const ASSET_VER = '0.9.35';

function ownCache() {
  return caches.open(CACHE_NAME);
}

function ownMatch(request) {
  const key =
    typeof request === "string"
      ? new URL(request, self.location.href).href
      : request;
  return ownCache().then((cache) => cache.match(key));
}

const CORE_ASSETS = [
  './',
  './index.html',
  './offline.html',
  `./js/offline.js?v=${ASSET_VER}`,
  `./seclusa-base.css?v=${ASSET_VER}`,
  `./css/style.css?v=${ASSET_VER}`,
  `./css/responsive.css?v=${ASSET_VER}`,
  `./js/config.js?v=${ASSET_VER}`,
  `./js/theme-boot.js?v=${ASSET_VER}`,
  `./js/store.js?v=${ASSET_VER}`,
  `./js/theme.js?v=${ASSET_VER}`,
  `./js/utils.js?v=${ASSET_VER}`,
  `./js/icons.js?v=${ASSET_VER}`,
  `./js/api.js?v=${ASSET_VER}`,
  `./js/earth-sky.js?v=${ASSET_VER}`,
  `./js/earth-globe.js?v=${ASSET_VER}`,
  `./js/ui.js?v=${ASSET_VER}`,
  `./js/ui-current.js?v=${ASSET_VER}`,
  `./js/ui-daylight.js?v=${ASSET_VER}`,
  `./js/ui-moon.js?v=${ASSET_VER}`,
  `./js/ui-outlook.js?v=${ASSET_VER}`,
  `./js/ui-layout.js?v=${ASSET_VER}`,
  `./js/ui-details.js?v=${ASSET_VER}`,
  `./js/ui-forecast.js?v=${ASSET_VER}`,
  `./js/ui-modal.js?v=${ASSET_VER}`,
  `./js/ui-chart.js?v=${ASSET_VER}`,
  `./js/app.js?v=${ASSET_VER}`,
];

const OPTIONAL_ASSETS = [
  './manifest.json',
  './assets/icons/pwa-192.png',
  './assets/icons/pwa-512.png',
  './assets/icons/pwa-maskable-192.png',
  './assets/icons/pwa-maskable-512.png',
  './assets/icons/earth-map-night.jpg',
  './assets/icons/earth-map-day.jpg',
  './assets/icons/globe-sun.png',
  './assets/icons/globe-sun-low.png',
  './assets/icons/globe-moon-new.png',
  './assets/icons/globe-moon-waxing-crescent.png',
  './assets/icons/globe-moon-first-quarter.png',
  './assets/icons/globe-moon-waxing-gibbous.png',
  './assets/icons/globe-moon-full.png',
  './assets/icons/globe-moon-waning-gibbous.png',
  './assets/icons/globe-moon-last-quarter.png',
  './assets/icons/globe-moon-waning-crescent.png'
];

const scopedUrl = (path) => new URL(path, self.registration.scope);
const NAV_PATHS = new Set(['./', './index.html', './offline.html'].map((path) => scopedUrl(path).pathname));
const CACHED_URLS = new Set([...CORE_ASSETS, ...OPTIONAL_ASSETS].map((path) => scopedUrl(path).href));
const installRequest = (path) => new Request(scopedUrl(path), { cache: 'reload', redirect: 'error' });

function inScope(u) {
  const scope = (self.registration && self.registration.scope) || new URL('./', self.location.href).href;
  return u.origin === self.location.origin && u.href.startsWith(scope);
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then(async (cache) => {
      await cache.addAll(CORE_ASSETS.map(installRequest));
      await Promise.allSettled(OPTIONAL_ASSETS.map((path) => cache.add(installRequest(path))));
    }).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys
          // Only drop this app's older caches. Bare delete-all wipes site/games/NoCal
          // Cache Storage on the shared origin.
          .filter((k) => k.startsWith(CACHE_PREFIX) && k !== CACHE_NAME)
          .map((k) => caches.delete(k))
      )
    ).then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;
  const url = request.url;

  let parsedUrl;
  try {
    parsedUrl = new URL(url);
  } catch {
    return;
  }
  if (!inScope(parsedUrl)) return;

  if (request.mode === 'navigate') {
    if (!NAV_PATHS.has(parsedUrl.pathname)) return;
    event.respondWith((async () => {
      parsedUrl.search = '';
      parsedUrl.hash = '';
      const cached = await ownMatch(parsedUrl.href).catch(() => null);
      if (cached) return cached;
      try {
        return await fetch(request);
      } catch {
        return (await ownMatch('./offline.html').catch(() => null)) || Response.error();
      }
    })());
    return;
  }

  // The installed worker serves one complete shell. New files are picked up
  // by a worker update, never by overwriting pieces of the running shell.
  if (!CACHED_URLS.has(parsedUrl.href)) return;
  event.respondWith((async () => {
    const cached = await ownMatch(request).catch(() => null);
    if (cached) return cached;
    return fetch(request);
  })());
});
