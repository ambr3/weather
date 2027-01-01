const assert = require('node:assert/strict');
const test = require('node:test');
const { boot, forecast, settle } = require('./harness.cjs');

const rows = (a) => a.$('forecastCards').querySelectorAll('.forecast-card__row');
const text = (el, sel) => el.querySelector(sel).textContent.trim();

test('A new user starts on the search prompt without any network calls', () => {
  const a = boot();
  assert.equal(a.net.calls.length, 0);
  assert.equal(a.shown('weatherContent'), false);
  assert.equal(a.$('errorMessage').textContent, 'Search for a city to see the forecast.');
  assert.equal(a.doc.documentElement.hasAttribute('data-orbit-when'), false);
  assert.equal(a.$('orbitSky').hidden, true);
});

test('Searching for a city loads and shows its forecast', async () => {
  const a = boot();
  a.$('searchInput').value = 'London';
  a.$('searchForm').fire('submit');
  await settle();
  assert.equal(a.shown('weatherContent'), true);
  assert.equal(a.shown('errorMessage'), false);
  assert.equal(a.shown('loading'), false);
  assert.equal(a.$('searchInput').value, 'London, GB');
  assert.equal(text(a.$('hourlyDetail'), '.hourly-now__temp'), '8°C');
  assert.equal(a.UI._hourlyStart, 10);
  assert.equal(a.$('hourlyScroll').querySelectorAll('.hourly-strip__hour--now').length, 1);
  assert.equal(a.logs.length, 0);
});

test('Forecast requests round the location and send no cookies or referrer', async () => {
  const a = boot();
  await a.load('London', 51.5074, -0.1278);
  const call = a.net.calls.find((c) => c.url.includes('/v1/forecast'));
  const q = new URL(call.url).searchParams;
  assert.equal(q.get('latitude'), '51.51');
  assert.equal(q.get('longitude'), '-0.13');
  assert.equal(q.get('forecast_days'), '14');
  assert.equal(q.get('temperature_unit'), 'celsius');
  for (const { url, opts } of a.net.calls) {
    assert.match(new URL(url).hostname, /open-meteo\.com$/);
    assert.equal(opts.credentials, 'omit');
    assert.equal(opts.referrerPolicy, 'no-referrer');
    assert.equal(opts.redirect, 'error');
  }
});

test('The daily forecast shows 14 days over two pages', async () => {
  const a = boot();
  await a.load();
  const list = rows(a);
  assert.equal(list.length, 14);
  assert.equal(a.$('forecastCards').querySelectorAll('.forecast-card__page').length, 2);
  assert.equal(text(list[0], '.forecast-card__weekday'), 'Today');
  assert.equal(text(list[1], '.forecast-card__weekday'), 'Wed');
  assert.equal(text(list[0], '.forecast-card__high'), '10°');
  assert.equal(text(list[0], '.forecast-card__low'), '2°');
  assert.equal(a.$('forecastCards').querySelector('.hourly-later__title').textContent, 'Next days');
  assert.equal(a.$('forecastCards').querySelectorAll('.card-tap-hint--day').length, 1);
  assert.equal(text(a.$('forecastCards'), '.forecast-card__top .card-tap-hint__open'), 'Tap for more');
  assert.equal(list[0].querySelector('.card-tap-hint'), null);
  assert.equal(list[0].querySelector('.forecast-card__temp-tag'), null);
  assert.equal(text(a.$('forecastCards'), '.forecast-card__head .forecast-card__temp-tag'), 'Day');
  assert.equal(a.$('forecastCards').querySelectorAll('.forecast-card__head .forecast-card__temp-tag')[1].textContent, 'Night');
  assert.equal(text(list[1], '.forecast-card__high'), '11°');
  assert.equal(text(list[1], '.forecast-card__low'), '3°');

  const pages = a.$('forecastCards').querySelector('.forecast-card__pages');
  const dots = a.$('forecastCards').querySelectorAll('.forecast-card__pagerdot');
  dots[1].fire('click');
  pages.fire('scroll');
  assert.equal(dots[1].getAttribute('aria-selected'), 'true');
  assert.equal(text(a.$('forecastCards'), '.forecast-card__pagerrange'), 'days 1–7');
});

test('Tapping a day opens its details, and only one day stays open', async () => {
  const a = boot();
  await a.load();
  const [first, second] = rows(a);
  first.fire('click');
  assert.equal(first.getAttribute('aria-expanded'), 'true');
  assert.ok(first.querySelector('.forecast-card__drawer-inner').childElementCount > 0);
  second.fire('keydown', { key: 'Enter' });
  assert.equal(first.getAttribute('aria-expanded'), 'false');
  assert.equal(second.getAttribute('aria-expanded'), 'true');
  second.fire('keydown', { key: 'Escape' });
  assert.equal(second.getAttribute('aria-expanded'), 'false');
});

test('Switching units converts the forecast on the device', async () => {
  const a = boot();
  await a.load();
  const before = a.net.calls.length;
  a.$('unitToggle').fire('click');
  assert.equal(a.net.calls.length, before);
  assert.equal(a.$('unitLabel').textContent, '°F');
  assert.equal(text(a.$('hourlyDetail'), '.hourly-now__temp'), '46°F');
  assert.equal(text(rows(a)[0], '.forecast-card__high'), '50°');
  assert.equal(a.Utils.loadWeatherCache().units, 'imperial');

  a.$('windToggle').fire('click');
  assert.equal(a.App.windUnit, 'kn');
  assert.ok(Math.abs(a.App._last.weather.current.wind_speed_10m - (10 * 1.60934) / 1.852) < 1e-9);
  assert.equal(a.net.calls.length, before);
});

test('Unit conversion round-trips and leaves the original forecast alone', () => {
  const { Utils } = boot();
  const w = forecast();
  const imp = Utils.convertWeatherUnits(w, 'metric', 'imperial', 'mph', 'kmh');
  assert.equal(w.current.temperature_2m, 8);
  assert.ok(Math.abs(imp.minutely_15.precipitation[3] - 0.6 / 25.4) < 1e-9);
  const back = Utils.convertWeatherUnits(imp, 'imperial', 'metric', 'kmh', 'mph');
  assert.ok(Math.abs(back.daily.temperature_2m_max[0] - 10) < 1e-9);
  assert.ok(Math.abs(back.current.wind_gusts_10m - 18) < 1e-9);
});

test('Incomplete forecasts are rejected and malformed short rain data is dropped', async () => {
  const a = boot();
  assert.ok(a.Utils.validForecast(forecast()));
  const noCurrent = forecast();
  delete noCurrent.current;
  assert.ok(!a.Utils.validForecast(noCurrent));
  const badTime = forecast();
  badTime.hourly.time[3] = '<script>';
  assert.ok(!a.Utils.validForecast(badTime));
  const tooLong = forecast();
  tooLong.daily.time.push('2027-01-12');
  assert.ok(!a.Utils.validForecast(tooLong));

  a.net.weather = noCurrent;
  await a.load();
  assert.equal(a.shown('weatherContent'), false);
  assert.equal(a.$('errorMessage').textContent, 'Weather data is incomplete. Try again.');
  assert.equal(a.Utils.loadWeatherCache(), null);

  a.net.weather = forecast();
  a.net.weather.minutely_15.time[0] = 'soon';
  const w = await a.API.getWeather(51.5, 0, 'metric', 'mph');
  assert.equal(w.minutely_15, undefined);
  await assert.rejects(a.API.getWeather(91, 0, 'metric', 'mph'), /Invalid location/);
});

test('A forecast still shows when air quality is unavailable', async () => {
  const a = boot();
  a.API.getAirQuality = async () => { throw new Error('down'); };
  await a.load();
  assert.equal(a.shown('weatherContent'), true);
  assert.equal(a.App._last.aq, null);
});

test('A slower earlier request cannot replace a newer place', async () => {
  const a = boot();
  const real = a.API.getWeather.bind(a.API);
  let release;
  a.API.getWeather = (lat, ...rest) => (lat === 10
    ? new Promise((r) => { release = () => r(real(lat, ...rest)); })
    : real(lat, ...rest));
  const slow = a.load('Slow', 10, 10);
  await a.load('Fast', 20, 20);
  release();
  await slow;
  assert.equal(a.App._last.name, 'Fast');
  assert.equal(a.Utils.loadWeatherCache().name, 'Fast');
});

test('Auto-refresh is off by default and only fetches once turned on', async () => {
  const a = boot();
  await a.load();
  const again = boot({ storage: a.storage });
  for (let i = 0; i < 8; i++) await settle();
  const weatherForecast = (c) => c.url.includes('/v1/forecast') && c.url.includes('current=');
  assert.equal(again.net.calls.some(weatherForecast), false);
  again.$('autoRefreshToggle').fire('click');
  await settle();
  assert.ok(again.net.calls.some(weatherForecast));
  assert.equal(again.$('autoRefreshToggle').textContent, 'On');
});
