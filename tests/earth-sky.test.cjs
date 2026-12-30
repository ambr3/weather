const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const source = (name) => fs.readFileSync(path.join(__dirname, '../js', name), 'utf8');
const { EarthSky: sky, EarthGlobe: globe } = vm.runInNewContext(
  `${source('earth-sky.js')}\n${source('earth-globe.js')}\n({ EarthSky, EarthGlobe })`
);

// JPL Horizons DE441, Earth topocentric WGS84 observer at altitude 0,
// airless apparent azimuth/elevation (quantity 4), illumination (quantity 10).
const references = [
  ['London', '2026-12-23T07:54Z', 51.5074, -0.1278, [126.298632, -2.155754], [317.509489, -0.716279], 98.98785],
  ['Sydney', '2026-06-21T02:00Z', -33.8688, 151.2093, [359.152118, 32.686708], [81.940329, 6.281732], 41.91777],
  ['Quito', '2026-03-20T17:20Z', -0.1807, -78.4678, [54.295648, 89.617742], [56.995981, 67.010086], 3.86193],
  ['Kiritimati', '2026-09-23T10:35Z', 1.87, -157.43, [62.215672, -86.357994], [245.182643, 46.454794], 88.40433],
  ['Tromsø', '2026-12-23T10:35Z', 69.65, 18.96, [178.119216, -3.091876], [7.031279, 6.422257], 99.31914],
  ['McMurdo', '2026-12-23T10:35Z', -77.85, 166.67, [212.121191, 13.248662], [22.452848, -17.434040], 99.21024],
];
const vector = (az, el) => [Math.cos(el) * Math.sin(az), Math.cos(el) * Math.cos(az), Math.sin(el)];
for (const [site, iso, lat, lon, sunRef, moonRef, phaseRef] of references) {
  test(`Sun, Moon and lunar illumination agree with JPL Horizons: ${site}`, () => {
    const result = sky.at(Date.parse(iso), lat, lon);
    for (const [body, [az, el]] of [['sun', sunRef], ['moon', moonRef]]) {
      const actual = vector(result[body].azimuth, result[body].altitude);
      const reference = vector(az * sky.RAD, el * sky.RAD);
      const separation = 2 * Math.asin(Math.hypot(...actual.map((component, i) => component - reference[i])) / 2);
      assert.ok(separation < 0.02 * sky.RAD, `${site} ${body}: ${separation / sky.RAD}°`);
    }
    assert.ok(Math.abs(100 * result.moonIllumination - phaseRef) < 0.03);
  });
}

test('Tromsø and McMurdo have opposite polar seasons, with no fabricated rise or set', () => {
  for (const [lat, lon, tz, summerMonth] of [
    [69.65, 18.96, 'Europe/Oslo', '06'], [-77.85, 166.67, 'Antarctica/McMurdo', '12'],
  ]) {
    const calendar = sky.calendar(tz);
    for (const month of ['06', '12']) {
      const [start, end] = calendar.bounds(`2026-${month}-23`);
      const events = sky.events(start, end, (ms) => sky.at(ms, lat, lon).sun.horizon);
      const summer = month === summerMonth;
      assert.equal(events.allDay, summer ? 'above' : 'below');
      assert.equal(events.seconds, summer ? (end - start) / 1000 : 0);
      assert.equal(events.rises.length + events.sets.length, 0);
    }
  }
});

test('London’s Moon is up just before it sets and has a later rise that day', () => {
  const [start, end] = sky.calendar('Europe/London').bounds('2026-12-23');
  const horizon = (ms) => sky.at(ms, 51.5074, -0.1278).moon.horizon;
  const { rises, sets } = sky.events(start, end, horizon);
  assert.equal(sets.length, 1);
  assert.equal(rises.length, 1);
  assert.ok(sets[0] < rises[0]);
  assert.ok(horizon(Date.parse('2026-12-23T07:54Z')) > 0);
  assert.ok(horizon(Date.parse('2026-12-23T07:57Z')) < 0);
  assert.ok(Math.abs(sets[0] - Date.parse('2026-12-23T07:55Z')) < 60000);
});

test('Local date boundaries handle the date line, DST and half-hour transitions', () => {
  const hours = (tz, day) => {
    const [start, end] = sky.calendar(tz).bounds(day);
    return (end - start) / 3600000;
  };
  assert.equal(hours('Europe/London', '2026-03-29'), 23);
  assert.equal(hours('Europe/London', '2026-10-25'), 25);
  assert.equal(hours('Australia/Lord_Howe', '2026-10-04'), 23.5);
  assert.equal(hours('America/Santiago', '2026-09-06'), 23);
  const when = Date.parse('2026-12-23T10:35Z');
  assert.equal(sky.calendar('Pacific/Kiritimati').key(when), '2026-12-24');
  assert.equal(sky.calendar('Pacific/Honolulu').key(when), '2026-12-23');
});

test('Grazing events between samples are found, including a pass over midnight', () => {
  const min = 60000, day = 24 * 60 * min;
  const horizon = (center) => (t) => 1 - ((t - center) / (20 * 1000)) ** 2;
  const middle = sky.events(0, day, horizon(4 * min));
  assert.equal(middle.rises.length, 1);
  assert.equal(middle.sets.length, 1);
  assert.ok(Math.abs(middle.seconds - 40) < 1);
  const split = sky.events(0, day, horizon(-5000));
  assert.equal(split.rises.length, 0);
  assert.equal(split.sets.length, 1);
  assert.ok(Math.abs(split.seconds - 15) < 1);
});

test('Sun and Moon sit on their paths on the visible face, or on the rim when behind', () => {
  const basis = globe.basis(0, 0);
  const front = globe.pathPosition(basis, [1, 0, 0]);
  assert.equal(front.behind, false);
  assert.ok(Math.abs(front.x - 50) < 1e-9 && Math.abs(front.y - 50) < 1e-9);
  const east = globe.pathPosition(basis, [0, 1, 0]);
  assert.equal(east.behind, false);
  assert.ok(Math.abs(east.x - 99) < 1e-6 && Math.abs(east.y - 50) < 1e-6);
  const west = globe.pathPosition(basis, [0, -1, 0]);
  assert.equal(west.behind, false);
  assert.ok(Math.abs(west.x - 1) < 1e-6);
  const back = globe.pathPosition(basis, [-1, 0, 0]);
  assert.equal(back.behind, true);
  assert.ok(Math.hypot(back.x - 50, back.y - 50) > 40);
  const eastBehind = [Math.cos(100 * Math.PI / 180), Math.sin(100 * Math.PI / 180), 0];
  const westBehind = [Math.cos(-100 * Math.PI / 180), Math.sin(-100 * Math.PI / 180), 0];
  assert.ok(globe.pathPosition(basis, eastBehind).x > 90);
  assert.ok(globe.pathPosition(basis, westBehind).x < 10);
});

test('A Moon just above the horizon stays on the east side and is not treated as set', () => {
  const when = Date.parse('2026-12-25T18:58:00Z');
  const skyNow = sky.at(when, 51.51, -0.13);
  assert.ok(skyNow.moon.horizon > 0);
  assert.ok(skyNow.moon.azimuth > Math.PI / 4 && skyNow.moon.azimuth < Math.PI / 2);
  const moon = globe.pathPosition(globe.basis(51.51, -0.13), skyNow.moon.direction);
  assert.ok(moon.x > 55);
  const sun = globe.pathPosition(globe.basis(51.51, -0.13), skyNow.sun.direction);
  assert.ok(skyNow.sun.horizon < 0);
  assert.ok(sun.x < 45);
});

test('The Sun path follows the seasons: north in June, south in December, on the equator at the equinox', () => {
  const lat = (iso) => Math.asin(sky.at(Date.parse(iso), 0, 0).sun.direction[2]) * 180 / Math.PI;
  assert.ok(lat('2026-06-21T12:00:00Z') > 23);
  assert.ok(lat('2026-12-21T12:00:00Z') < -23);
  assert.ok(Math.abs(lat('2026-03-20T12:00:00Z')) < 1);
  assert.ok(Math.abs(lat('2026-09-23T12:00:00Z')) < 1);
});

test('Poles and the antimeridian work without silently accepting missing coordinates', () => {
  for (const coord of [[90, 180], [-90, -180], [0, 0]]) assert.ok(sky.hasLocation(...coord));
  for (const coord of [[null, 0], [91, 0], [0, 181], [0, NaN]]) assert.equal(sky.hasLocation(...coord), false);
  const ms = Date.parse('2026-09-23T00:00Z');
  for (const lat of [-90, -45, 0, 45, 90]) {
    const a = sky.at(ms, lat, -180), b = sky.at(ms, lat, 180);
    for (const body of ['sun', 'moon']) {
      assert.ok(Number.isFinite(a[body].altitude));
      assert.ok(Math.abs(a[body].altitude - b[body].altitude) < 1e-12);
      assert.ok(Math.abs(Math.hypot(...a[body].direction) - 1) < 1e-12);
    }
  }
});

test('Yearly daylight matches the daily Sun times', () => {
  for (const [lat, lon, tz] of [
    [51.5074, -0.1278, 'Europe/London'], [-33.8688, 151.2093, 'Australia/Sydney'],
    [69.65, 18.96, 'Europe/Oslo'], [-77.85, 166.67, 'Antarctica/McMurdo'],
    [64.15, -21.94, 'Atlantic/Reykjavik'], [1.87, -157.43, 'Pacific/Kiritimati'],
    [-33.45, -70.67, 'America/Santiago'], [39.47, 75.99, 'Asia/Shanghai'],
  ]) {
    const year = sky.daylightYear(2026, lat, lon, tz);
    while (!year.step(50));
    assert.equal(year.days.length, 365);
    const calendar = sky.calendar(tz);
    const observer = sky.sunObserver(lat, lon);
    for (let i = 0; i < 365; i += 7) {
      const day = year.days[i];
      const [start, end] = calendar.bounds(day.key);
      assert.equal(day.start, start, `${tz} ${day.key} start`);
      assert.equal(day.end, end, `${tz} ${day.key} end`);
      const daily = sky.events(start, end, observer.horizon);
      assert.equal(day.allDay, daily.allDay, `${tz} ${day.key}`);
      for (const kind of ['rises', 'sets']) {
        assert.equal(day[kind].length, daily[kind].length, `${tz} ${day.key} ${kind}`);
        day[kind].forEach((t, k) => assert.ok(Math.abs(t - daily[kind][k]) < 1000));
      }
      assert.ok(Math.abs(day.seconds - daily.seconds) < 2, `${tz} ${day.key} seconds`);
      const spanned = day.spans.reduce((sum, [a, b]) => sum + (b - a) / 1000, 0);
      assert.ok(Math.abs(spanned - day.seconds) < 0.01);
    }
  }
});

test('Sun-only horizon equals the full sky calculation', () => {
  const observer = sky.sunObserver(51.5, -0.13);
  for (const iso of ['2026-01-01T00:00Z', '2026-06-21T12:00Z', '2026-12-28T16:00Z']) {
    const ms = Date.parse(iso);
    assert.ok(Math.abs(observer.horizon(ms) - sky.at(ms, 51.5, -0.13).sun.horizon) < 1e-12);
  }
});

test('Daylight year handles leap years and wall-clock times', () => {
  const year = sky.daylightYear(2028, 51.5, -0.13, 'Europe/London');
  assert.equal(year.count, 366);
  year.step();
  assert.equal(year.days[59].key, '2028-02-29');
  assert.equal(year.clock(Date.parse('2028-07-01T12:30Z')), 13 * 60 + 30);
  assert.ok(Math.abs(year.before() - year.days[0].seconds) < 300);
});

test('World places keep the Sun up or down, with matching rise, set and globe', () => {
  const when = Date.parse('2026-12-30T14:31:00Z');
  const places = [
    ['Portsmouth', 50.80, -1.09, 'Europe/London', true, null],
    ['London', 51.51, -0.13, 'Europe/London', true, null],
    ['New York', 40.71, -74.01, 'America/New_York', true, null],
    ['Quito', -0.18, -78.47, 'America/Guayaquil', true, null],
    ['Tokyo', 35.68, 139.69, 'Asia/Tokyo', false, null],
    ['Sydney', -33.87, 151.21, 'Australia/Sydney', false, null],
    ['Honolulu', 21.31, -157.86, 'Pacific/Honolulu', false, null],
    ['Tromsø', 69.65, 18.96, 'Europe/Oslo', false, 'below'],
    ['McMurdo', -77.85, 166.67, 'Antarctica/McMurdo', true, 'above'],
  ];
  for (const [name, lat, lon, tz, up, polar] of places) {
    const now = sky.at(when, lat, lon);
    assert.equal(now.sun.horizon >= 0, up, `${name} horizon`);
    const calendar = sky.calendar(tz);
    const [start, end] = calendar.bounds(calendar.key(when));
    const day = sky.events(start, end, sky.sunObserver(lat, lon).horizon);
    assert.equal(day.allDay, polar, `${name} polar`);
    if (polar) {
      assert.equal(day.rises.length + day.sets.length, 0, `${name} polar times`);
    } else {
      assert.equal(day.rises.length, 1, `${name} rise`);
      assert.equal(day.sets.length, 1, `${name} set`);
      assert.ok(sky.at(day.rises[0] - 60000, lat, lon).sun.horizon < 0, `${name} before rise`);
      assert.ok(sky.at(day.rises[0] + 60000, lat, lon).sun.horizon >= 0, `${name} after rise`);
      assert.ok(sky.at(day.sets[0] - 60000, lat, lon).sun.horizon >= 0, `${name} before set`);
      assert.ok(sky.at(day.sets[0] + 60000, lat, lon).sun.horizon < 0, `${name} after set`);
      const between = when >= day.rises[0] && when < day.sets[0];
      assert.equal(now.sun.horizon >= 0, between, `${name} between rise and set`);
    }
    const pos = globe.pathPosition(globe.basis(lat, lon), now.sun.direction);
    assert.ok(Number.isFinite(pos.x) && Number.isFinite(pos.y), `${name} globe`);
    assert.equal(typeof pos.behind, 'boolean', `${name} globe side`);
  }
});
