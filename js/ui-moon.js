Object.assign(UI, {
  _moonMarkup() {
    return '<section class="moon-cal" data-moon aria-label="Moon calendar"></section>';
  },

  _bindMoon(host) {
    const panel = host.querySelector('[data-moon]');
    const card = panel?.closest('[data-earth-page="moon"]') || panel;
    if (!panel || !card) return;
    card.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-moon-step]');
      if (!btn || !this._moon) return;
      const by = Number(btn.dataset.moonStep);
      const next = by === 0 ? 0 : this._moon.offset + by;
      if (Math.abs(next) > 24 || next === this._moon.offset) return;
      this._moon.offset = next;
      this._drawMoon(panel);
      if (e.detail === 0) card.querySelector(`[data-moon-step="${by || 1}"]`)?.focus({ preventScroll: true });
    });
  },

  _placeMoonHead(panel) {
    const card = panel?.closest('[data-earth-page="moon"]');
    if (!card) return;
    [...card.children].forEach((el) => {
      if (el.classList.contains('moon-cal__head')) el.remove();
    });
    const head = panel.querySelector('.moon-cal__head');
    const title = card.querySelector('.hourly-later__title');
    if (!head || !title) return;
    const rest = [...card.children].filter((el) => el !== title);
    card.appendChild(head);
    rest.forEach((el) => card.appendChild(el));
  },

  _syncMoon(host) {
    const panel = host.querySelector('[data-moon]');
    const arc = this._arc;
    if (!panel || !arc?.located || !arc.dayKey) return;
    const id = `${arc.lat}|${arc.lon}|${arc.tz}|${arc.dayKey}`;
    if (this._moon?.id !== id) {
      const same = this._moon && this._moon.place === `${arc.lat}|${arc.lon}`;
      this._moon = { id, place: `${arc.lat}|${arc.lon}`, offset: same ? this._moon.offset : 0, next: null };
    }
    this._drawMoon(panel);
  },

  // Next time the moon's cycle crosses a target (0 new, 0.5 full).
  _nextMoonPhase(from, target, lat, lon) {
    const cycle = (ms) => EarthSky.at(ms, lat, lon).cycle;
    const ahead = (ms) => (cycle(ms) - target + 1) % 1;
    const step = 12 * 36e5;
    let a = from, prev = ahead(a);
    for (let k = 0; k < 64; k++) {
      const b = a + step, cur = ahead(b);
      if (cur < prev) {
        let lo = a, hi = b;
        while (hi - lo > 6e5) {
          const mid = (lo + hi) / 2;
          if (ahead(mid) > 0.5) lo = mid; else hi = mid;
        }
        return hi;
      }
      a = b;
      prev = cur;
    }
    return null;
  },

  _moonIcon(id, sky, southern) {
    const f = Math.max(0, Math.min(1, sky.moonIllumination));
    const w = Math.max(0.001, 34 * Math.abs(2 * f - 1));
    const shape = `M50 16 A34 34 0 0 1 50 84 A${w.toFixed(2)} 34 0 0 ${f >= 0.5 ? 1 : 0} 50 16 Z`;
    const flip = (sky.cycle > 0.5) !== southern;
    return `<svg viewBox="16 16 68 68" aria-hidden="true" focusable="false">
      <defs><clipPath id="moonLit${id}"><path d="${shape}"${flip ? ' transform="rotate(180 50 50)"' : ''}/></clipPath></defs>
      <g clip-path="url(#moonCalDisc)">
        <image href="./assets/icons/globe-moon-new.png" x="16" y="16" width="68" height="68"/>
        <image href="./assets/icons/globe-moon-full.png" x="16" y="16" width="68" height="68" clip-path="url(#moonLit${id})"/>
      </g>
    </svg>`;
  },

  _moonTonightText() {
    const arc = this._arc;
    if (!arc?.located) return '';
    const now = this._clockNow || Date.now();
    const lat = arc.lat, lon = arc.lon;
    const step = 10 * 60000;
    const skyAt = (ms) => EarthSky.at(ms, lat, lon);
    const nightAt = (ms) => skyAt(ms).sun.horizon < 0;
    let start = now;
    if (!nightAt(now)) {
      let t = now;
      const limit = now + 36 * 3600000;
      while (t < limit && !nightAt(t)) t += step;
      if (!nightAt(t)) return 'There is no night sky here today.';
      start = t;
    } else {
      let t = now;
      const limit = now - 18 * 3600000;
      while (t - step > limit && nightAt(t - step)) t -= step;
      start = t;
    }
    let end = start;
    const nightLimit = start + 24 * 3600000;
    while (end < nightLimit && nightAt(end)) end += step;
    let moonUp = false;
    for (let t = start; t < end; t += step) {
      if (skyAt(t).moon.horizon >= 0) { moonUp = true; break; }
    }
    if (!moonUp) return 'The Moon is not in the sky tonight.';
    const hourly = this._hourly || this._chartHourly || this._forecastHourly;
    const clouds = [];
    if (hourly?.time && hourly.cloud_cover) {
      for (let i = 0; i < hourly.time.length; i++) {
        const cloud = hourly.cloud_cover[i];
        if (cloud == null || !Number.isFinite(Number(cloud))) continue;
        let hourStart;
        try { hourStart = Utils.parseLocal(hourly.time[i], arc.tz).getTime(); } catch (e) { continue; }
        const hourEnd = hourStart + 3600000;
        if (hourEnd <= start || hourStart >= end) continue;
        const sample = (Math.max(hourStart, start) + Math.min(hourEnd, end)) / 2;
        const sky = skyAt(sample);
        if (sky.sun.horizon < 0 && sky.moon.horizon >= 0) clouds.push(Number(cloud));
      }
    }
    if (!clouds.length) return 'The Moon is up tonight. Tonight’s cloud cover is not in the forecast.';
    const heavy = clouds.filter((c) => c >= 75).length / clouds.length;
    const some = clouds.filter((c) => c >= 40).length / clouds.length;
    if (heavy >= 0.7) return 'The Moon is up tonight. Cloud is likely to hide it.';
    if (some >= 0.4) return 'The Moon is up tonight. Cloud may hide it at times.';
    return 'The Moon is up tonight. Cloud is unlikely to hide it.';
  },

  _drawMoon(panel) {
    const arc = this._arc, state = this._moon;
    const [y, m] = arc.dayKey.split('-').map(Number);
    const first = new Date(Date.UTC(y, m - 1 + state.offset, 1));
    const year = first.getUTCFullYear(), month = first.getUTCMonth();
    const count = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
    const lead = (first.getUTCDay() + 6) % 7;
    const prefix = `${year}-${String(month + 1).padStart(2, '0')}`;
    const noon = arc.calendar.firstInstant(`${prefix}-01`) + 12 * 36e5;
    const southern = arc.lat < 0;

    let cells = ['M', 'T', 'W', 'T', 'F', 'S', 'S'].map((d) => `<span class="moon-cal__weekday" aria-hidden="true">${d}</span>`).join('');
    cells += '<span aria-hidden="true"></span>'.repeat(lead);
    for (let d = 1; d <= count; d++) {
      const sky = EarthSky.at(noon + (d - 1) * 864e5, arc.lat, arc.lon);
      const key = `${prefix}-${String(d).padStart(2, '0')}`;
      const isToday = key === arc.dayKey;
      const label = `${d}: ${Utils.getMoonPhaseName(sky.cycle)}, ${Math.round(sky.moonIllumination * 100)}% lit`;
      cells += `<div class="moon-cal__day${isToday ? ' is-today' : ''}" role="listitem" aria-label="${label}"${isToday ? ' aria-current="date"' : ''} title="${label}">
        ${this._moonIcon(d, sky, southern)}<span aria-hidden="true">${d}</span>
      </div>`;
    }
    const used = lead + count;
    cells += '<span aria-hidden="true"></span>'.repeat((7 - (used % 7)) % 7);

    if (!state.next) {
      const now = this._clockNow || Date.now();
      const fmt = (ms) => (ms == null ? '—' : this._daylightDate(arc.calendar.key(ms)));
      state.next = [0, 0.5].map((t) => {
        const ms = this._nextMoonPhase(now, t, arc.lat, arc.lon);
        return { ms, text: fmt(ms), name: t ? 'Next full moon' : 'Next new moon' };
      }).sort((a, b) => (a.ms ?? Infinity) - (b.ms ?? Infinity));
    }

    const [dayStart, dayEnd] = arc.calendar.bounds(arc.dayKey);
    const moonToday = EarthSky.events(dayStart, dayEnd, (ms) => EarthSky.at(ms, arc.lat, arc.lon).moon.horizon);
    const moonTimes = (values) => values.length ? values.map((ms) => (
      Utils.formatTimeCompact(new Date(Math.min(dayEnd - 1, Math.round(ms / 60000) * 60000)), arc.tz)
    )).join(' · ') : 'None today';
    const rise = moonToday.allDay
      ? ''
      : `<div class="moon-cal__fact"><strong>${this._esc(moonTimes(moonToday.rises))}</strong><span>Moonrise</span></div>`;
    const set = moonToday.allDay
      ? ''
      : `<div class="moon-cal__fact"><strong>${this._esc(moonTimes(moonToday.sets))}</strong><span>Moonset</span></div>`;
    const nextNew = state.next.find((p) => p.name === 'Next new moon');
    const nextFull = state.next.find((p) => p.name === 'Next full moon');
    const nextFact = (p) => p
      ? `<div class="moon-cal__fact moon-cal__fact--next"><span>${p.name}</span><strong>${p.text}</strong></div>`
      : '';
    const title = first.toLocaleDateString('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' });
    const step = (by, label, d) => `<button type="button" class="daylight__step" data-moon-step="${by}" aria-label="${label}" aria-disabled="${Math.abs(state.offset + by) > 24}">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="${d}"/></svg>
      </button>`;
    const now = this._clockNow || Date.now();
    const todaySky = EarthSky.at(now, arc.lat, arc.lon);
    const lit = Math.round(Math.max(0, Math.min(1, todaySky.moonIllumination)) * 100);
    const phase = Utils.getMoonPhaseName(todaySky.cycle);
    const moonHorizon = todaySky.moon.horizon >= 0 ? 'Above horizon' : 'Below horizon';
    panel.innerHTML = `
      <svg class="moon-cal__defs" width="0" height="0" aria-hidden="true" focusable="false"><defs><clipPath id="moonCalDisc"><circle cx="50" cy="50" r="34"/></clipPath></defs></svg>
      <aside class="moon-cal__today" aria-label="Today's moon: ${this._esc(phase)}, ${lit}% lit">
        <div class="moon-cal__today-side moon-cal__today-side--left">
          ${rise}
          ${nextFact(nextNew)}
        </div>
        <div class="moon-cal__today-main">
          <div class="moon-cal__today-disc">${this._moonIcon('Today', todaySky, southern)}</div>
          <p class="moon-cal__today-kicker">Today</p>
          <strong class="moon-cal__today-phase" data-earth-field="phase">${this._esc(phase)}</strong>
          <span class="moon-cal__today-lit"><span data-earth-field="lit">${lit}% lit</span> · <span data-earth-field="moon">${moonHorizon}</span></span>
          ${state.offset ? '<button type="button" class="daylight__back moon-cal__back" data-moon-step="0">Back to this month</button>' : ''}
        </div>
        <div class="moon-cal__today-side moon-cal__today-side--right">
          ${set}
          ${nextFact(nextFull)}
        </div>
        <p class="moon-cal__tonight" data-moon-tonight>${this._esc(this._moonTonightText())}</p>
      </aside>
      <div class="moon-cal__month">
        <div class="moon-cal__head">
          ${step(-1, 'Previous month', 'M15 18l-6-6 6-6')}
          <strong class="moon-cal__title" aria-live="polite">${title}</strong>
          ${step(1, 'Next month', 'M9 18l6-6-6-6')}
        </div>
        <div class="moon-cal__grid" role="list" aria-label="Moon phases for ${title}">${cells}</div>
      </div>`;
    this._placeMoonHead(panel);
  },
});
