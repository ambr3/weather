const assert = require('node:assert/strict');
const test = require('node:test');
const { boot, forecast } = require('./harness.cjs');

function box(a, label) {
  const el = a.$('detailGrid').querySelectorAll('.conditions-item')
    .find((b) => b.querySelector('.conditions-item__label').textContent.trim().startsWith(label));
  const part = (c) => el.querySelector(`.conditions-item__${c}`)?.textContent.trim();
  return { el, value: part('value'), sub: part('sub') };
}

async function loaded(weather) {
  const a = boot(weather ? { weather } : {});
  await a.load();
  return a;
}

test('Detail boxes show the current conditions', async () => {
  const w = forecast();
  w.daily.uv_index_max[0] = 6;
  w.daily.uv_index_clear_sky_max[0] = 8;
  w.current.cape = 2500;
  const a = await loaded(w);
  assert.equal(box(a, 'Precip').value, '0 mm');
  assert.equal(box(a, 'Precip').sub, '20% chance today');
  assert.equal(box(a, 'Humidity').value, '70%');
  assert.equal(box(a, 'Humidity').sub, 'Dew point 4°C');
  assert.equal(box(a, 'UV today').value, '6');
  assert.equal(box(a, 'UV today').sub, "Day's high · High · clear sky 8");
  assert.equal(box(a, 'Visibility').value, '9.9 mi');
  assert.equal(box(a, 'Atmospheric instability').value, 'High');
  a.$('visToggle').fire('click');
  assert.equal(box(a, 'Visibility').value, '16 km');
});

test('Tapping Pressure switches its unit and remembers it', async () => {
  const a = await loaded();
  assert.equal(box(a, 'Pressure').value, '1012 hPa');
  a.$('pressureBox').fire('click');
  assert.equal(box(a, 'Pressure').value, '29.88 inHg');
  assert.doesNotMatch(a.$('hourlyDetail').textContent, /29\.88 inHg|1012 hPa/);
  assert.equal(a.Store.getSettings().pressUnit, 'inHg');
  a.$('pressureBox').fire('keydown', { key: 'Enter' });
  assert.equal(box(a, 'Pressure').value, '1012 hPa');
  assert.equal(a.doc.activeElement, a.$('pressureBox'));
});

test('Air quality uses the European scale, or the US one if needed', async () => {
  const a = await loaded();
  const w = a.App._last.weather;
  assert.equal(box(a, 'Air Quality · European AQI').value, '30 Fair');
  assert.equal(box(a, 'Air Quality').el.querySelector('.detail-box__chip').textContent, 'PM2.5 5');
  a.UI.renderDetailBoxes(w, { current: { us_aqi: 120 } }, 'metric');
  assert.equal(box(a, 'Air Quality · US AQI').value, '120 Unhealthy for sensitive');
  a.UI.renderDetailBoxes(w, null, 'metric');
  assert.equal(box(a, 'Air Quality').sub, 'Not available');
});

test('Pollen lists the highest types first', async () => {
  const a = await loaded();
  const w = a.App._last.weather;
  assert.equal(box(a, 'Pollen').sub, 'Not available');
  a.UI.renderDetailBoxes(w, { current: { grass_pollen: 0, birch_pollen: 0 } }, 'metric');
  assert.equal(box(a, 'Pollen').sub, 'Little to no pollen');
  a.UI.renderDetailBoxes(w, { current: { grass_pollen: 40, birch_pollen: 120, alder_pollen: 3, olive_pollen: 1 } }, 'metric');
  const p = box(a, 'Pollen');
  assert.equal(p.value, 'Very High');
  assert.match(p.sub, /^Birch is highest/);
  assert.deepEqual(p.el.querySelectorAll('.pollen-row__label').map((l) => l.textContent), ['Birch', 'Grass', 'Alder']);
});

test('Missing readings show a dash', async () => {
  const w = forecast();
  for (const k of ['relative_humidity_2m', 'surface_pressure', 'pressure_msl', 'visibility', 'cape', 'precipitation']) w.current[k] = null;
  w.daily.uv_index_max[0] = null;
  const a = await loaded(w);
  for (const label of ['Precip', 'Humidity', 'UV today', 'Visibility', 'Pressure']) assert.equal(box(a, label).value, '—', label);
  assert.doesNotMatch(a.$('detailGrid').textContent, /Atmospheric instability|NaN|undefined/);
});

test('UV, air quality and pollen levels change at the right points', () => {
  const { Utils } = boot();
  assert.deepEqual([2, 3, 6, 8, 11].map((v) => Utils.getUVLevel(v).label), ['Low', 'Moderate', 'High', 'Very High', 'Extreme']);
  assert.deepEqual([20, 40, 60, 80, 100, 101].map((v) => Utils.getAQILevel(v, 'eu').label), ['Good', 'Fair', 'Moderate', 'Poor', 'Very Poor', 'Extremely Poor']);
  assert.deepEqual([4, 5, 30, 100].map((v) => Utils.getPollenLevel(v).label), ['Low', 'Moderate', 'High', 'Very High']);
});

test('The wind compass shows where the wind comes from', async () => {
  const w = forecast();
  w.hourly.wind_speed_10m[14] = 22;
  w.hourly.wind_gusts_10m[14] = 35;
  w.hourly.wind_speed_10m[3] = 4;
  const a = await loaded(w);
  const c = a.$('compassContainer');
  const t = (s) => c.querySelector(s).textContent.replace(/\s/g, ' ');
  assert.equal(t('.weather-compass__wind-speed'), '10 mph');
  assert.equal(t('.weather-compass__wind-dir'), 'From SW');
  assert.equal(t('.weather-compass__gust'), 'Gusts 18 mph');
  assert.equal(c.querySelector('.weather-compass__needle').getAttribute('transform'), 'rotate(45 50 50)');
  assert.equal(c.querySelector('.weather-compass__tail-light'), null);
  assert.equal(c.querySelector('.weather-compass__tail-dark'), null);
  assert.ok(c.querySelectorAll('.weather-compass__trail').length >= 1);
  assert.equal(c.querySelector('.weather-compass__svg').getAttribute('aria-label'), 'Wind from SW, blowing toward NE');
  assert.equal(c.querySelector('#compassFace'), null);
  assert.equal(c.querySelector('.weather-compass__star'), null);
  assert.equal(c.querySelector('.weather-compass__flow'), null);
  assert.equal([...c.querySelectorAll('.weather-compass__svg circle')].some((el) => (el.getAttribute('fill') || '').includes('compassFace')), false);
  assert.equal(c.querySelector('.weather-compass__svg circle[r="49.3"]'), null);
  assert.match(c.querySelector('.weather-compass__svg [fill="url(#compassBezel)"]').getAttribute('fill-rule'), /evenodd/);
  assert.deepEqual(c.querySelectorAll('.weather-compass__stat-value').map((s) => s.textContent.replace(/\s/g, ' ')),
    ['35 mph at 2 PM', '22 mph at 2 PM', '4 mph at 3 AM', 'From SW']);
});

test('Wind direction handles the edges and missing data', () => {
  const a = boot();
  assert.equal(a.Utils.getWindDirection(359), 'N');
  assert.equal(a.Utils.getWindDirection(-90), 'W');
  assert.equal(a.Utils.getWindDirection(null), '—');
  assert.equal(a.UI._dominantDir([350, 10]), 0);
  assert.equal(a.UI._dominantDir([0, 180]), null);
  a.UI.renderWindCompass('', null, '', null);
  const c = a.$('compassContainer');
  assert.equal(c.querySelector('.weather-compass__needle'), null);
  assert.equal(c.querySelector('.weather-compass__svg').getAttribute('aria-label'), 'Wind direction not available');
});
