const assert = require('node:assert/strict');
const test = require('node:test');
const { boot } = require('./harness.cjs');

function pickHistoryDay(card, key) {
  if (!card.querySelector('[data-history-cal]')) card.querySelector('[data-history-date-toggle]').fire('click');
  const month = String(key).slice(0, 7);
  for (let i = 0; i < 220 && !card.querySelector(`[data-history-day="${key}"]`); i++) {
    const sample = card.querySelector('[data-history-day]');
    const shown = sample ? String(sample.dataset.historyDay).slice(0, 7) : '';
    if (shown && shown > month) card.querySelector('[data-history-month="-1"]').fire('click');
    else if (shown && shown < month) card.querySelector('[data-history-month="1"]').fire('click');
    else break;
  }
  const day = card.querySelector(`[data-history-day="${key}"]`);
  assert.ok(day, `missing History day ${key}`);
  day.fire('click');
}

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

test('History keeps 29 Feb even with only a few leap years', () => {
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
    time.push(`${year}-12-29`);
    high.push(8);
    low.push(2);
    rain.push(0);
  }
  for (const year of [2012, 2016, 2020, 2024]) {
    time.push(`${year}-02-29`);
    high.push(5);
    low.push(1);
    rain.push(0);
  }
  const summary = API._summarizeHistory({
    timezone: 'UTC',
    daily: { time, temperature_2m_max: high, temperature_2m_min: low, precipitation_sum: rain },
  });
  assert.equal(summary.days['02-29'].seen.length, 4);
  assert.equal(summary.days['02-29'].last.high, 5);
});

test('History summarize still works on 29 Feb', () => {
  const a = boot();
  a.clock.now = Date.parse('2024-02-29T10:00:00Z');
  const time = [];
  const high = [];
  const low = [];
  const rain = [];
  for (let year = 2009; year <= 2023; year++) {
    for (let day = 1; day <= 20; day++) {
      time.push(`${year}-01-${String(day).padStart(2, '0')}`);
      high.push(1);
      low.push(-2);
      rain.push(0);
    }
    time.push(`${year}-02-28`);
    high.push(8);
    low.push(2);
    rain.push(0);
  }
  for (const year of [2012, 2016, 2020]) {
    time.push(`${year}-02-29`);
    high.push(5);
    low.push(1);
    rain.push(0);
  }
  const summary = a.API._summarizeHistory({
    timezone: 'UTC',
    daily: { time, temperature_2m_max: high, temperature_2m_min: low, precipitation_sum: rain },
  });
  assert.ok(summary);
  assert.equal(summary.day, '2024-02-29');
  assert.equal(summary.days['02-29'].seen.length, 3);
  assert.equal(summary.last.high, 5);
});

test('History compares this year and a chosen previous year for the date', async () => {
  const a = boot();
  a.API.getMarine = async () => null;
  a.API.getSeasonal = async () => null;
  a.API.getHistory = async () => ({
    years: 15, from: 2011, to: 2025, high: 8, low: 2, wet: 8, last: { high: 7, low: 1, rain: 0 },
    day: '2026-12-29',
    days: {
      '12-29': { years: 15, from: 2011, to: 2025, high: 8, low: 2, wet: 8, last: { high: 7, low: 1, rain: 0 }, seen: [[2024, 4, 0, 0], [2025, 7, 1, 2]] },
      '12-28': { years: 16, from: 2011, to: 2026, high: 6, low: 1, wet: 4, last: { high: 9, low: 4, rain: 1.2 }, seen: [[2024, 3, -1, 0], [2025, 5, 0, 0], [2026, 9, 4, 1.2]] },
    },
  });
  await a.load();
  for (let i = 0; i < 12 && !a.shown('historySection'); i++) await new Promise((r) => setImmediate(r));
  const text = () => a.$('historyCard').textContent;
  const yearBtn = () => a.$('historyCard').querySelector('[data-history-year-toggle]');
  assert.match(text(), /Today · 29 Dec/);
  assert.equal(a.$('historyCard').querySelector('.history-card__pair') != null, true);
  assert.equal(a.$('historyCard').querySelector('.history-card__now [data-history-date-toggle]') != null, true);
  assert.equal(a.$('historyCard').querySelector('.history-card__then [data-history-year]') != null, true);
  assert.doesNotMatch(text(), /Last year|Average|Usual|Wet days|Temperature/);
  assert.equal(yearBtn().textContent.trim(), '2025');
  assert.equal(a.$('historyCard').querySelector('[data-history-year]') != null, true);
  a.$('historyCard').querySelector('[data-history-date-toggle]').fire('click');
  assert.equal(a.$('historyCard').querySelector('[data-history-cal]') != null, true);
  assert.equal(a.$('historyCard').querySelector('[data-history-day="2026-12-30"]').disabled, true);
  pickHistoryDay(a.$('historyCard'), '2026-12-28');
  assert.match(text(), /28 Dec 2026/);
  assert.match(text(), /9°C \/ 4°C/);
  assert.match(text(), /5°C \/ 0°C/);
  assert.match(text(), /1\.2 mm/);
  assert.equal(yearBtn().textContent.trim(), '2025');
  yearBtn().fire('click');
  assert.equal(a.$('historyCard').querySelector('.history-card__year-list').classList.contains('hidden'), false);
  a.$('historyCard').querySelector('[data-history-pick="2024"]').fire('click');
  assert.equal(yearBtn().textContent.trim(), '2024');
  assert.match(text(), /3°C \/ -1°C/);
  assert.match(text(), /Dry/);
  pickHistoryDay(a.$('historyCard'), '2026-12-29');
  assert.match(text(), /Today · 29 Dec/);
  assert.equal(yearBtn().textContent.trim(), '2024');
  assert.match(text(), /10°C \/ 2°C/);
  assert.doesNotMatch(text(), /Average/);
});

test('History recent days fill this year from the forecast archive gap', () => {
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
    high.push(5, 8);
    low.push(0, 2);
    rain.push(0, 1);
  }
  const summary = API._summarizeHistory({
    timezone: 'UTC',
    daily: { time, temperature_2m_max: high, temperature_2m_min: low, precipitation_sum: rain },
  });
  assert.equal(summary.days['12-28'].seen.some((row) => row[0] === 2026), false);
  API._mergeRecentHistory(summary, {
    daily: {
      time: ['2026-12-28', '2026-12-29'],
      temperature_2m_max: [9, 10],
      temperature_2m_min: [4, 2],
      precipitation_sum: [1.2, 0],
    },
  });
  assert.equal(summary.days['12-28'].seen.at(-1).join(','), '2026,9,4,1.2');
  assert.equal(summary.days['12-29'].seen.some((row) => row[0] === 2026), false);
});

test('History last-year rain follows the chosen units', async () => {
  const a = boot();
  a.API.getMarine = async () => null;
  a.API.getSeasonal = async () => null;
  a.API.getHistory = async () => ({
    years: 15, from: 2011, to: 2025, high: 8, low: 2, wet: 8, last: { high: 7, low: 1, rain: 25.4 },
    day: '2026-12-29',
    days: {
      '12-29': { years: 15, from: 2011, to: 2025, high: 8, low: 2, wet: 8, last: { high: 7, low: 1, rain: 25.4 }, seen: [[2025, 7, 1, 25.4]] },
    },
  });
  await a.load();
  for (let i = 0; i < 12 && !a.shown('historySection'); i++) await new Promise((r) => setImmediate(r));
  assert.match(a.$('historyCard').textContent, /25\.4 mm/);
  a.UI.renderHistoryCard(a.UI._lastHistory, 'imperial');
  assert.match(a.$('historyCard').textContent, /1 in/);
  assert.doesNotMatch(a.$('historyCard').textContent, /25\.4 in/);
});

test('History today readings follow forecast units', async () => {
  const a = boot();
  a.API.getMarine = async () => null;
  a.API.getSeasonal = async () => null;
  a.API.getHistory = async () => ({
    years: 15, from: 2011, to: 2025, high: 8, low: 2, wet: 8, last: { high: 7, low: 1, rain: 25.4 },
    day: '2026-12-29',
    days: {
      '12-29': { years: 15, from: 2011, to: 2025, high: 8, low: 2, wet: 8, last: { high: 7, low: 1, rain: 25.4 }, seen: [[2025, 10, 2, 25.4]] },
    },
  });
  await a.load();
  for (let i = 0; i < 12 && !a.shown('historySection'); i++) await new Promise((r) => setImmediate(r));
  a.UI._forecastHourly.precipitation = a.UI._forecastHourly.time.map((stamp) => String(stamp).startsWith('2026-12-29') ? 25.4 / 24 : 0);
  a.UI.renderHistoryCard(a.UI._lastHistory, 'metric');
  assert.match(a.$('historyCard').textContent, /25\.4 mm/);
  a.$('unitToggle').fire('click');
  const text = a.$('historyCard').textContent;
  assert.match(text, /50°F \/ 36°F/);
  assert.doesNotMatch(text, /122°F|97°F/);
  assert.match(text, /1 in/);
  assert.doesNotMatch(text, /0\.04 in|25\.4 in/);
});

test('History rolls to the new day at midnight', async () => {
  const a = boot();
  a.API.getMarine = async () => null;
  a.API.getSeasonal = async () => null;
  a.API.getHistory = async () => ({
    years: 15, from: 2011, to: 2025, high: 8, low: 2, wet: 8, last: { high: 7, low: 1, rain: 0 },
    day: '2026-12-29',
    days: {
      '12-29': { years: 15, from: 2011, to: 2025, high: 8, low: 2, wet: 8, last: { high: 7, low: 1, rain: 0 }, seen: [[2025, 7, 1, 0]] },
      '12-30': { years: 15, from: 2011, to: 2025, high: 6, low: 1, wet: 4, last: { high: 5, low: 0, rain: 0 }, seen: [[2025, 5, 0, 0]] },
    },
  });
  await a.load();
  for (let i = 0; i < 12 && !a.shown('historySection'); i++) await new Promise((r) => setImmediate(r));
  assert.match(a.$('historyCard').textContent, /Today · 29 Dec/);
  a.clock.now = Date.parse('2026-12-30T00:30:00Z');
  a.UI.updateLiveClock();
  assert.match(a.$('historyCard').textContent, /Today · 30 Dec/);
});

test('History can open 29 Feb', async () => {
  const a = boot();
  a.API.getMarine = async () => null;
  a.API.getSeasonal = async () => null;
  a.API.getHistory = async () => ({
    years: 15, from: 2011, to: 2025, high: 8, low: 2, wet: 8, last: { high: 7, low: 1, rain: 0 },
    day: '2026-03-01',
    days: {
      '12-29': { years: 15, from: 2011, to: 2025, high: 8, low: 2, wet: 8, last: { high: 7, low: 1, rain: 0 }, seen: [[2024, 4, 0, 0], [2025, 7, 1, 0]] },
      '03-01': { years: 15, from: 2011, to: 2025, high: 8, low: 2, wet: 8, last: { high: 7, low: 1, rain: 0 }, seen: [[2024, 4, 0, 0], [2025, 7, 1, 0]] },
      '02-29': { years: 4, from: 2012, to: 2024, high: 5, low: 1, wet: 1, last: { high: 4, low: 0, rain: 0 }, seen: [[2020, 3, 0, 0], [2024, 5, 1, 0]] },
      '02-28': { years: 15, from: 2011, to: 2025, high: 6, low: 1, wet: 4, last: { high: 5, low: 0, rain: 0 }, seen: [[2025, 5, 0, 0]] },
    },
  });
  await a.load();
  for (let i = 0; i < 12 && !a.shown('historySection'); i++) await new Promise((r) => setImmediate(r));
  assert.equal(a.$('historyCard').querySelector('[data-history-year-toggle]').textContent.trim(), '2025');
  a.$('historyCard').querySelector('[data-history-year-toggle]').fire('click');
  a.$('historyCard').querySelector('[data-history-pick="2024"]').fire('click');
  pickHistoryDay(a.$('historyCard'), '2024-02-29');
  assert.match(a.$('historyCard').textContent, /29 Feb 2024/);
  assert.doesNotMatch(a.$('historyCard').textContent, /29 Feb 2026/);
  assert.equal(a.$('historyCard').querySelector('[data-history-year-toggle]').textContent.trim(), '2020');
  a.$('historyCard').querySelector('[data-history-date-toggle]').fire('click');
  for (let i = 0; i < 220; i++) {
    const sample = a.$('historyCard').querySelector('[data-history-day]');
    if (sample && String(sample.dataset.historyDay).startsWith('2026-02')) break;
    a.$('historyCard').querySelector('[data-history-month="1"]').fire('click');
  }
  assert.equal(a.$('historyCard').querySelector('[data-history-day="2026-02-29"]'), null);
  assert.ok(a.$('historyCard').querySelector('[data-history-day="2026-02-28"]'));
  pickHistoryDay(a.$('historyCard'), '2026-03-01');
  a.$('historyCard').querySelector('[data-history-year-toggle]').fire('click');
  a.$('historyCard').querySelector('[data-history-pick="2025"]').fire('click');
  pickHistoryDay(a.$('historyCard'), '2024-02-29');
  assert.match(a.$('historyCard').textContent, /29 Feb 2024/);
  pickHistoryDay(a.$('historyCard'), '2026-02-28');
  assert.match(a.$('historyCard').textContent, /28 Feb 2026/);
  assert.equal(a.$('historyCard').querySelector('[data-history-year-toggle]').textContent.trim(), '2025');
});

test('Cached history reloads so a past day can show this year', async () => {
  const a = boot();
  a.API.getMarine = async () => null;
  a.API.getSeasonal = async () => null;
  a.API.getHistory = async () => ({
    years: 15, from: 2011, to: 2025, high: 8, low: 2, wet: 8, last: { high: 7, low: 1, rain: 0 },
    day: '2026-12-29',
    days: {
      '12-29': { years: 15, from: 2011, to: 2025, high: 8, low: 2, wet: 8, last: { high: 7, low: 1, rain: 0 }, seen: [[2025, 7, 1, 0]] },
      '12-28': { years: 15, from: 2011, to: 2025, high: 6, low: 1, wet: 4, last: { high: 5, low: 0, rain: 0 }, seen: [[2025, 5, 0, 0]] },
    },
  });
  await a.load();
  for (let i = 0; i < 12 && !a.shown('historySection'); i++) await new Promise((r) => setImmediate(r));
  const again = boot({ storage: a.storage });
  for (let i = 0; i < 12 && !again.net.calls.some((c) => c.url.includes('archive-api.open-meteo.com')); i++) {
    await new Promise((r) => setImmediate(r));
  }
  assert.equal(again.App.autoRefresh, false);
  assert.ok(again.net.calls.some((c) => c.url.includes('archive-api.open-meteo.com')));
  again.API.getHistory = async () => ({
    years: 16, from: 2011, to: 2026, high: 8, low: 2, wet: 8, last: { high: 7, low: 1, rain: 0 },
    day: '2026-12-29',
    days: {
      '12-29': { years: 15, from: 2011, to: 2025, high: 8, low: 2, wet: 8, last: { high: 7, low: 1, rain: 0 }, seen: [[2025, 7, 1, 0]] },
      '12-28': { years: 16, from: 2011, to: 2026, high: 6, low: 1, wet: 4, last: { high: 9, low: 4, rain: 1.2 }, seen: [[2025, 5, 0, 0], [2026, 9, 4, 1.2]] },
    },
  });
  await again.App._loadPlaceCards(again.App.lastLat, again.App.lastLon, again.App._weatherSeq);
  pickHistoryDay(again.$('historyCard'), '2026-12-28');
  assert.match(again.$('historyCard').textContent, /28 Dec 2026/);
  assert.match(again.$('historyCard').textContent, /9°C \/ 4°C/);
  assert.match(again.$('historyCard').textContent, /1\.2 mm/);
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
  a.API.getHistory = async () => ({ years: 15, from: 2011, to: 2025, high: 8, low: 2, wet: 8, last: { high: 7, low: 1, rain: 0 }, seen: [[2025, 7, 1, 0]] });
  a.API.getSeasonal = async () => ({
    weeks: [{ time: '2026-12-28', temp: 1.5, rain: 2.7 }],
    months: [{ time: '2027-01-01', temp: -1.2, rain: -6 }],
  });
  await a.load();
  for (let i = 0; i < 12 && !a.shown('historySection'); i++) await new Promise((r) => setImmediate(r));
  assert.equal(a.shown('historySection'), true);
  a.$('sectionsList').querySelector('[data-section-toggle="history"]').fire('click');
  let history = 0;
  a.API.getHistory = async () => { history += 1; return { years: 15, from: 2011, to: 2025, high: 1, low: 0, wet: 1, last: { high: 1, low: 0, rain: 0 }, seen: [[2025, 1, 0, 0]] }; };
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
  a.API.getHistory = async () => ({ years: 15, from: 2011, to: 2025, high: 8, low: 2, wet: 8, last: { high: 7, low: 1, rain: 0 }, seen: [[2025, 7, 1, 0]] });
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
  assert.match(a.$('historyCard').textContent, /7°C/);
  assert.equal(a.$('historyCard').querySelector('[data-history-year-toggle]').textContent.trim(), '2025');
  assert.doesNotMatch(a.$('historyCard').textContent, /8 of 15|Average|Usual|Wet days/);
  assert.equal(a.shown('seasonalSection'), true);
  assert.match(a.$('seasonalCard').textContent, /January/);
  assert.match(a.$('seasonalCard').textContent, /About 1\.2° colder than usual/);
  assert.match(a.$('seasonalCard').textContent, /Drier than usual/);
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
