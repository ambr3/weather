const assert = require('node:assert/strict');
const test = require('node:test');
const { boot } = require('./harness.cjs');

test('History averages this date and ignores other days', () => {
  const { API } = boot();
  const time = [];
  const high = [];
  const low = [];
  const rain = [];
  for (let year = 2011; year <= 2025; year++) {
    for (let day = 1; day <= 20; day++) {
      time.push(`${year}-11-${String(day).padStart(2, '0')}`);
      high.push(1);
      low.push(-2);
      rain.push(0);
    }
    time.push(`${year}-12-28`, `${year}-12-29`);
    high.push(1, 8);
    low.push(-2, 2);
    rain.push(0, year % 2 ? 2 : 0);
  }
  const summary = API._summarizeHistory({
    timezone: 'UTC',
    daily: { time, temperature_2m_max: high, temperature_2m_min: low, precipitation_sum: rain },
  });
  assert.equal(summary.years, 15);
  assert.equal(summary.high, 8);
  assert.equal(summary.low, 2);
  assert.equal(summary.wet, 8);
  assert.equal(summary.last.high, 8);
  assert.equal(summary.from, 2011);
  assert.equal(summary.to, 2025);
  assert.equal(summary.day, '2026-12-29');
  assert.equal(summary.days['12-28'].high, 1);
  assert.equal(summary.days['12-29'].seen.length, 15);
  assert.equal(summary.days['12-29'].seen.at(-1).join(','), '2025,8,2,2');
});

test('History can step back to an earlier date', async () => {
  const a = boot();
  a.API.getMarine = async () => null;
  a.API.getSeasonal = async () => null;
  a.API.getHistory = async () => ({
    years: 15, from: 2011, to: 2025, high: 8, low: 2, wet: 8, last: { high: 7, low: 1, rain: 0 },
    day: '2026-12-29',
    days: {
      '12-29': { years: 15, from: 2011, to: 2025, high: 8, low: 2, wet: 8, last: { high: 7, low: 1, rain: 0 }, seen: [[2024, 4, 0, 0], [2025, 7, 1, 2]] },
      '12-28': { years: 15, from: 2011, to: 2025, high: 6, low: 1, wet: 4, last: { high: 5, low: 0, rain: 0 }, seen: [[2024, 3, -1, 0], [2025, 5, 0, 0]] },
    },
  });
  await a.load();
  for (let i = 0; i < 12 && !a.shown('historySection'); i++) await new Promise((r) => setImmediate(r));
  assert.match(a.$('historyCard').textContent, /Today · 29 Dec/);
  a.$('historyCard').querySelector('[data-history-step="-1"]').fire('click');
  assert.match(a.$('historyCard').textContent, /28 Dec/);
  assert.match(a.$('historyCard').textContent, /6°C/);
  assert.match(a.$('historyCard').textContent, /Average for 28 Dec/);
  const year = a.$('historyCard').querySelector('[data-history-year]');
  assert.match(year.textContent, /Average/);
  assert.match(year.textContent, /2025/);
  year.querySelector('[data-history-year-toggle]').fire('click');
  assert.equal(a.$('historyCard').querySelector('.history-card__year-list').classList.contains('hidden'), false);
  a.$('historyCard').querySelector('[data-history-pick="2024"]').fire('click');
  assert.match(a.$('historyCard').textContent, /28 Dec/);
  assert.match(a.$('historyCard').textContent, /3°C/);
  assert.match(a.$('historyCard').textContent, /28 Dec 2024/);
  assert.doesNotMatch(a.$('historyCard').textContent, /Average for/);
  a.$('historyCard').querySelector('[data-history-year-toggle]').fire('click');
  a.$('historyCard').querySelector('[data-history-pick=""]').fire('click');
  assert.match(a.$('historyCard').textContent, /28 Dec/);
  assert.match(a.$('historyCard').textContent, /Average for 28 Dec/);
  a.UI.renderHistoryCard(a.UI._lastHistory, 'metric');
  assert.match(a.$('historyCard').textContent, /Average for 28 Dec/);
});

test('History year rain follows the chosen units', async () => {
  const a = boot();
  a.API.getMarine = async () => null;
  a.API.getSeasonal = async () => null;
  a.API.getHistory = async () => ({
    years: 15, from: 2011, to: 2025, high: 8, low: 2, wet: 8, last: { high: 7, low: 1, rain: 0 },
    day: '2026-12-29',
    days: {
      '12-29': { years: 15, from: 2011, to: 2025, high: 8, low: 2, wet: 8, last: { high: 7, low: 1, rain: 0 }, seen: [[2025, 7, 1, 25.4]] },
    },
  });
  await a.load();
  for (let i = 0; i < 12 && !a.shown('historySection'); i++) await new Promise((r) => setImmediate(r));
  a.$('historyCard').querySelector('[data-history-year-toggle]').fire('click');
  a.$('historyCard').querySelector('[data-history-pick="2025"]').fire('click');
  assert.match(a.$('historyCard').textContent, /25\.4 mm/);
  assert.equal(a.$('historyCard').querySelectorAll('.seasonal-card__icon').length, 3);
  a.UI.renderHistoryCard(a.UI._lastHistory, 'imperial');
  assert.match(a.$('historyCard').textContent, /1 in/);
  assert.doesNotMatch(a.$('historyCard').textContent, /25\.4 in/);
});

test('History can open 29 Feb', async () => {
  const a = boot();
  a.API.getMarine = async () => null;
  a.API.getSeasonal = async () => null;
  a.API.getHistory = async () => ({
    years: 15, from: 2011, to: 2025, high: 8, low: 2, wet: 8, last: { high: 7, low: 1, rain: 0 },
    day: '2026-03-01',
    days: {
      '03-01': { years: 15, from: 2011, to: 2025, high: 8, low: 2, wet: 8, last: { high: 7, low: 1, rain: 0 }, seen: [[2025, 7, 1, 0]] },
      '02-29': { years: 4, from: 2012, to: 2024, high: 5, low: 1, wet: 1, last: { high: 4, low: 0, rain: 0 }, seen: [[2024, 5, 1, 0]] },
      '02-28': { years: 15, from: 2011, to: 2025, high: 6, low: 1, wet: 4, last: { high: 5, low: 0, rain: 0 }, seen: [[2025, 5, 0, 0]] },
    },
  });
  await a.load();
  for (let i = 0; i < 12 && !a.shown('historySection'); i++) await new Promise((r) => setImmediate(r));
  a.$('historyCard').querySelector('[data-history-step="-1"]').fire('click');
  assert.match(a.$('historyCard').textContent, /29 Feb/);
  a.$('historyCard').querySelector('[data-history-step="-1"]').fire('click');
  assert.match(a.$('historyCard').textContent, /28 Feb/);
});

test('Hidden place cards do not fetch', async () => {
  const storage = new Map([['seclusa.weather.sections', 'hourly,forecast,graphs,details,wind,-waves,-history,-seasonal,sky']]);
  const a = boot({ storage });
  let marine = 0;
  let history = 0;
  let seasonal = 0;
  a.API.getMarine = async () => { marine += 1; return null; };
  a.API.getHistory = async () => { history += 1; return null; };
  a.API.getSeasonal = async () => { seasonal += 1; return null; };
  await a.load();
  for (let i = 0; i < 8; i++) await new Promise((r) => setImmediate(r));
  assert.equal(marine, 0);
  assert.equal(history, 0);
  assert.equal(seasonal, 0);
});

test('Hidden place cards keep the saved readings', async () => {
  const a = boot();
  a.API.getMarine = async () => ({ wave: 1.6, waveDir: 227, wavePeriod: 5.7, swell: 0.9, swellDir: 230, swellPeriod: 6.1, seaTemp: 10 });
  a.API.getHistory = async () => ({ years: 15, from: 2011, to: 2025, high: 8, low: 2, wet: 8, last: { high: 7, low: 1, rain: 0 } });
  a.API.getSeasonal = async () => ({
    weeks: [{ time: '2026-12-28', temp: 1.5, rain: 2.7 }],
    months: [{ time: '2027-01-01', temp: -1.2, rain: -6 }],
  });
  await a.load();
  for (let i = 0; i < 12 && !a.shown('historySection'); i++) await new Promise((r) => setImmediate(r));
  assert.equal(a.shown('historySection'), true);
  a.$('sectionsList').querySelector('[data-section-toggle="history"]').fire('click');
  let history = 0;
  a.API.getHistory = async () => { history += 1; return { years: 15, from: 2011, to: 2025, high: 1, low: 0, wet: 1, last: { high: 1, low: 0, rain: 0 } }; };
  await a.load();
  for (let i = 0; i < 8; i++) await new Promise((r) => setImmediate(r));
  assert.equal(history, 0);
  assert.equal(a.UI._lastHistory.high, 8);
  assert.equal(a.$('weatherContent').querySelector('[data-section="history"]').classList.contains('section--off'), true);
  a.$('sectionsList').querySelector('[data-section-toggle="history"]').fire('click');
  for (let i = 0; i < 12 && history < 1; i++) await new Promise((r) => setImmediate(r));
  assert.equal(history, 1);
  assert.equal(a.shown('historySection'), true);
  assert.match(a.$('historyCard').textContent, /1°C/);
});

test('Place cards show waves, history and the seasonal outlook', async () => {
  const a = boot();
  a.API.getMarine = async () => ({ wave: 1.6, waveDir: 227, wavePeriod: 5.7, swell: 0.9, swellDir: 230, swellPeriod: 6.1, seaTemp: 10 });
  a.API.getHistory = async () => ({ years: 15, from: 2011, to: 2025, high: 8, low: 2, wet: 8, last: { high: 7, low: 1, rain: 0 } });
  a.API.getSeasonal = async () => ({
    weeks: [{ time: '2026-12-28', temp: 1.5, rain: 2.7 }],
    months: [{ time: '2027-01-01', temp: -1.2, rain: -6 }],
  });
  await a.load();
  for (let i = 0; i < 12 && !a.shown('seasonalSection'); i++) await new Promise((r) => setImmediate(r));
  assert.equal(a.shown('seaSection'), true);
  assert.match(a.$('seaCard').textContent, /1\.6 m/);
  assert.match(a.$('seaCard').textContent, /from SW/);
  assert.match(a.$('seaCard').textContent, /Not for navigation/);
  assert.equal(a.shown('historySection'), true);
  assert.match(a.$('historyCard').textContent, /8°C/);
  assert.match(a.$('historyCard').textContent, /8 of 15/);
  assert.equal(a.$('historyCard').querySelectorAll('.seasonal-card__icon').length, 4);
  assert.equal(a.shown('seasonalSection'), true);
  assert.match(a.$('seasonalCard').textContent, /January/);
  assert.match(a.$('seasonalCard').textContent, /About 1\.2° colder/);
  assert.match(a.$('seasonalCard').textContent, /Drier/);
  assert.doesNotMatch(a.$('seasonalCard').textContent, /than usual|about usual/);
  assert.match(a.$('seasonalCard').textContent, /compared with usual/);
  assert.equal(a.$('seasonalCard').querySelectorAll('.seasonal-card__icon').length, 2);
  assert.match(a.$('seasonalCard').textContent, /Not a daily forecast/);
});

test('Inland places keep the waves card hidden', async () => {
  const a = boot();
  a.API.getMarine = async () => null;
  a.API.getHistory = async () => null;
  a.API.getSeasonal = async () => null;
  await a.load();
  for (let i = 0; i < 8; i++) await new Promise((r) => setImmediate(r));
  assert.equal(a.shown('seaSection'), false);
  assert.equal(a.shown('historySection'), false);
  assert.equal(a.shown('seasonalSection'), false);
});
