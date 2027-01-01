const assert = require('node:assert/strict');
const test = require('node:test');
const { boot, forecast } = require('./harness.cjs');

const a = boot();
const { WeatherIcons: I, Utils, UI } = a;
UI._tz = 'UTC';

const CODES = [0, 1, 2, 3, 45, 48, 51, 53, 55, 56, 57, 61, 63, 65, 66, 67, 71, 73, 75, 77, 80, 81, 82, 85, 86, 95, 96, 99];

function wet(w, from, to, code = 63, pop = 80) {
  for (let i = from; i < to; i++) {
    w.hourly.weather_code[i] = code;
    w.hourly.precipitation_probability[i] = pop;
    w.hourly.precipitation[i] = 1;
    if (code >= 71 && code <= 77) w.hourly.snowfall[i] = 0.5;
  }
  return w;
}

test('Every weather code has a name and a day and night icon', () => {
  for (const code of CODES) {
    assert.notEqual(Utils.getWeatherDescription(code), 'Unknown', `code ${code}`);
    for (const day of [true, false]) {
      const svg = I.get(code, day);
      assert.match(svg, /^<svg[^>]*>[\s\S]+<\/svg>$/);
      assert.doesNotMatch(svg, /undefined|NaN/);
      assert.match(I.getWithWind(code, day, 30), /wi-wind--strong/);
      assert.doesNotMatch(I.getWithWind(code, day, 30), /wi-wind wi-wind--/);
      assert.doesNotMatch(I.getWithWind(code, day, 30), /M8\.5 56\.6|M7 54\.2|M11 59\.2/);
    }
  }
  assert.notEqual(I.get(0, true), I.get(0, false));
  assert.equal(I._group(63), 'rain');
  assert.equal(I._group(65), 'heavy');
  assert.equal(I._group(81), 'rain');
  assert.equal(I._group(82), 'heavy');
  assert.equal(I._group(85), 'snow');
  assert.equal(I._group(95), 'thunder');
  assert.equal(I.skyMood(0, false), 'night-clear');
  assert.equal(I.skyMood(73), 'snow');
});

test('Rain and snow icons only show when it is likely and some is forecast', () => {
  assert.equal(I.hourIcon(63, 50, 0.2, 0, 90), 63);
  assert.equal(I.hourIcon(63, 49, 0.2, 0, 90), 3);
  assert.equal(I.hourIcon(63, 90, 0, 0, 50), 2);
  assert.equal(I.hourIcon(73, 70, 0, 0.4, 90), 73);
  assert.equal(I.hourIcon(45, 0, 0, 0, 100), 45);
  assert.equal(I.hourIcon(null, 0, 0, 0, 5), 0);
  assert.equal(I.hourIcon(null, 0, 0, 0, 20), 1);
});

test('Rain, drizzle, snow and thunder use the right words', () => {
  assert.equal(I.precipWord(53), 'rain');
  assert.equal(I.pictureWord(53), 'drizzle');
  assert.equal(I.pictureWord(63), 'rain');
  assert.equal(I.pictureWord(73), 'snow');
  assert.equal(I.pictureWord(95), 'thunder');
  assert.equal(I.pictureWord(3), '');
});

test('The day icon follows most daylight hours', () => {
  const w = forecast();
  const day = w.daily.time[1];
  const outlook = () => UI.dayOutlook(day, w.daily, w.hourly);
  wet(w, 24, 32);
  assert.equal(outlook().iconCode, 3);
  assert.equal(outlook().pop, 20);
  wet(w, 32, 38, 73);
  const o = outlook();
  assert.equal(o.iconCode, 73);
  assert.equal(o.kind, 'snow');
  assert.equal(o.pop, 80);
  assert.equal(o.shown.snow, 3);
});

test('Today’s rain chance ignores hours that have passed', () => {
  const w = forecast();
  w.hourly.precipitation_probability[8] = 90;
  w.hourly.precipitation_probability[13] = 40;
  assert.equal(UI.meaningfulDayPop(w.daily.time[0], w.daily, w.hourly), 40);
});

test('The daily rain chance is only a fallback when there are no hours', () => {
  assert.equal(Utils.resolveDayPop({ hasHours: false, max: null }, 60), 60);
  assert.equal(Utils.resolveDayPop({ hasHours: true, max: null }, 60), null);
  assert.equal(Utils.resolveDayPop({ hasHours: true, max: 0 }, 60), 0);
  assert.equal(Utils.resolveDayPop({ hasHours: true, max: 140 }, 0), 100);
  assert.equal(UI._meaningfulHourPop({ precipitation_probability: [0, 35.4] }, 0), null);
  assert.equal(UI._meaningfulHourPop({ precipitation_probability: [0, 35.4] }, 1), 35);
});

test('Cloud, rain and wind icons use quiet light tones', () => {
  const rain = I.get(63, true);
  const drizzle = I.get(51, true);
  const heavy = I.get(65, true);
  const drizzleWind = I.getWithWind(51, true, 18);
  const strong = I.getWithWind(3, true, 30);
  const windyRain = I.getWithWind(63, true, 18);
  const calmHour = I.getWithWind(51, true, 10);
  const drops = (svg) => (svg.match(/class="wi-drop/g) || []).length;
  assert.match(rain, /wi-cloud/);
  assert.match(rain, /<path /);
  assert.ok(drops(rain) >= 4, 'rain needs more than two drops');
  assert.ok(drops(rain) <= 6, 'rain stays at six drops or fewer');
  assert.ok(drops(drizzle) >= 4, 'drizzle needs more than two drops');
  assert.ok(drops(heavy) <= 6, 'heavy rain stays at six drops or fewer');
  assert.match(drizzle, /1\.46/);
  assert.match(heavy, /3\.24|3\.34/);
  assert.doesNotMatch(drizzle, /3\.24/);
  assert.match(drizzleWind, /wi-wind--breezy/);
  assert.match(drizzleWind, /wi-rain--blown/);
  assert.match(drizzleWind, /wi-wind-mark/);
  assert.match(windyRain, /wi-blown/);
  assert.match(windyRain, /wi-wind-mark/);
  assert.match(strong, /wi-wind--strong/);
  assert.match(strong, /wi-wind-mark/);
  assert.doesNotMatch(strong, /wi-leaf|wi-rain--blown/);
  assert.equal(calmHour, drizzle);
  assert.doesNotMatch(calmHour, /wi-wind--|wi-leaf|wi-blown|wi-wind-mark/);
  assert.notEqual(I.get(3, true), I.get(3, false));
  assert.match(I.get(3, false), /wi-moon/);
  assert.match(I.get(45, false), /wi-moon/);
  assert.match(I.get(0, false), /wi-moon/);
  assert.doesNotMatch(I.get(0, false), /<mask |id="/);
  assert.doesNotMatch(I.get(0, false), /wi-sun-disc|fill-rule="evenodd"/);
  for (const code of [0, 1, 2, 3, 45, 51, 63, 65, 71, 95]) {
    const night = I.get(code, false);
    assert.match(night, /wi-moon/);
    assert.doesNotMatch(night, /<mask |id="/);
    assert.doesNotMatch(night, /wi-sun-disc/);
    assert.doesNotMatch(I.getWithWind(code, false, 18), /wi-sun-disc/);
    assert.doesNotMatch(I.getWithWind(code, false, 30), /wi-sun-disc/);
  }
  for (const svg of [rain, drizzleWind, strong, windyRain, heavy, I.get(71, true), I.get(2, false)]) {
    assert.doesNotMatch(svg, /#2E7FD4|#38A3C7|#C9E2FF|#8FA6BB|#9FB3C4|#C9DFF2/i);
    assert.doesNotMatch(svg, /#FFD24A|#F4F7F9|#8B97A1/i);
    assert.doesNotMatch(svg, /\sstyle="/);
    assert.doesNotMatch(svg, /<line class="wi-drop/);
  }
});

test('Weather icon words match the sheet labels', () => {
  assert.equal(I.iconLabel(0, true), 'Clear day');
  assert.equal(I.iconLabel(0, false), 'Clear night');
  assert.equal(I.iconLabel(1, true), 'Mainly clear day');
  assert.equal(I.iconLabel(2, false), 'Partly cloudy night');
  assert.equal(I.iconLabel(3, true), 'Overcast day');
  assert.equal(I.iconLabel(45, true), 'Fog day');
  assert.equal(I.iconLabel(63, true), 'Rain');
  assert.equal(I.iconLabel(63, false), 'Rain night');
  assert.equal(I.iconLabel(65, true, 18), 'Heavy rain breezy');
  assert.equal(I.iconLabel(63, true, 30), 'Rain strong wind');
  assert.equal(I.iconLabel(0, true, 18, 'mph', true), 'Clear breezy');
  assert.equal(I.iconLabel(65, true, 30, 'mph', true), 'Heavy rain strong');
});

test('Wind warnings mean the same in every unit', () => {
  assert.equal(I.windLabel(14, 'mph'), '');
  assert.equal(I.windLabel(15, 'mph'), 'Breezy');
  assert.equal(I.windLabel(25, 'mph'), 'Strong wind');
  assert.equal(I.windLabel(25 * 1.60934, 'kmh'), 'Strong wind');
  assert.equal(I.windLabel((15 * 1.60934) / 1.852, 'kn'), 'Breezy');
  assert.equal(I.windLabel((25 * 1.60934) / 3.6, 'ms'), 'Strong wind');
  assert.equal(I.windLabel(null), '');
  assert.equal(I.windLabel(-5), '');
  assert.equal(I.getWithWind(0, true, 5), I.get(0, true));
});

test('Forecast rows show the rain word and strong wind', async () => {
  const w = wet(forecast(), 32, 40);
  w.hourly.wind_speed_10m[34] = 30;
  const b = boot({ weather: w });
  await b.load();
  const row = b.$('forecastCards').querySelectorAll('.forecast-card__row')[1];
  assert.equal(row.querySelector('.forecast-card__row-label').textContent, 'Rain strong wind');
  assert.equal(row.querySelector('.forecast-card__row-icon .forecast-card__row-label').textContent, 'Rain strong wind');
  assert.equal(row.querySelector('.forecast-card__chance-kind').textContent, 'rain');
  assert.equal(row.querySelector('.forecast-card__wind--strong').textContent, 'Strong wind');
  assert.match(row.querySelector('.forecast-card__row-icon').innerHTML, /wi-wind-mark/);
});

test('Now, hour strip and night icons carry the small weather words', async () => {
  const w = wet(forecast(), 10, 16, 65);
  w.current.weather_code = 65;
  w.current.precipitation = 1;
  w.hourly.wind_speed_10m[12] = 30;
  w.hourly.weather_code[12] = 65;
  w.hourly.precipitation_probability[12] = 90;
  w.hourly.precipitation[12] = 1;
  const b = boot({ weather: w });
  await b.load();
  assert.equal(b.$('hourlyDetail').querySelector('.hourly-now__desc').textContent, 'Heavy rain');
  assert.equal(b.$('hourlyDetail').querySelector('.hourly-now__wi-label'), null);
  const nightMasks = [...b.$('hourlyScroll').querySelectorAll('.hourly-strip__icon svg')]
    .flatMap((svg) => [...svg.querySelectorAll('[id]')].map((el) => el.id));
  assert.deepEqual(nightMasks, []);
  const nowTile = b.$('hourlyScroll').querySelector('.hourly-strip__hour--now');
  assert.equal(nowTile.querySelector('.hourly-strip__sky').textContent, 'Heavy rain');
  assert.match(nowTile.querySelector('.hourly-strip__icon').innerHTML, /wi-drop/);
  const windTile = b.$('hourlyScroll').querySelector('.hourly-strip__hour[data-i="2"]');
  assert.equal(windTile.querySelector('.hourly-strip__sky').textContent, 'Heavy rain strong');
  assert.match(windTile.querySelector('.hourly-strip__icon').innerHTML, /wi-wind-mark/);
  const night = b.$('hourlyScroll').querySelector('.hourly-strip__hour[data-i="7"]');
  assert.match(night.querySelector('.hourly-strip__icon').innerHTML, /wi-moon|wi-night/);
});
