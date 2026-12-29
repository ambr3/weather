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
    }
  }
  assert.notEqual(I.get(0, true), I.get(0, false));
  assert.equal(I._group(63), 'rain');
  assert.equal(I._group(81), 'rain');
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
  assert.equal(row.querySelector('.forecast-card__row-label').textContent, 'Moderate rain');
  assert.equal(row.querySelector('.forecast-card__chance-kind').textContent, 'rain');
  assert.equal(row.querySelector('.forecast-card__wind--strong').textContent, 'Strong wind');
});
