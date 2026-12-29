Object.assign(UI, {
  _moonMarkup() {
    return '<section class="moon-cal" data-moon aria-label="Moon calendar"></section>';
  },

  _bindMoon(host) {
    const panel = host.querySelector('[data-moon]');
    if (!panel) return;
    panel.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-moon-step]');
      if (!btn || !this._moon) return;
      const by = Number(btn.dataset.moonStep);
      const next = by === 0 ? 0 : this._moon.offset + by;
      if (Math.abs(next) > 24 || next === this._moon.offset) return;
      this._moon.offset = next;
      this._drawMoon(panel);
      if (e.detail === 0) panel.querySelector(`[data-moon-step="${by || 1}"]`)?.focus({ preventScroll: true });
    });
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
    // Always six weeks, so changing month never moves anything.
    cells += '<span aria-hidden="true"></span>'.repeat(42 - lead - count);

    if (!state.next) {
      const now = this._clockNow || Date.now();
      const fmt = (ms) => (ms == null ? '—' : this._daylightDate(arc.calendar.key(ms)));
      state.next = [0, 0.5].map((t) => {
        const ms = this._nextMoonPhase(now, t, arc.lat, arc.lon);
        return { ms, text: fmt(ms), name: t ? 'Next full moon' : 'Next new moon' };
      }).sort((a, b) => (a.ms ?? Infinity) - (b.ms ?? Infinity));
    }

    const title = first.toLocaleDateString('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' });
    const step = (by, label, d) => `<button type="button" class="daylight__step" data-moon-step="${by}" aria-label="${label}" aria-disabled="${Math.abs(state.offset + by) > 24}">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="${d}"/></svg>
      </button>`;
    panel.innerHTML = `
      <svg class="moon-cal__defs" width="0" height="0" aria-hidden="true" focusable="false"><defs><clipPath id="moonCalDisc"><circle cx="50" cy="50" r="34"/></clipPath></defs></svg>
      <div class="moon-cal__head">
        ${step(-1, 'Previous month', 'M15 18l-6-6 6-6')}
        <strong class="moon-cal__title" aria-live="polite">${title}</strong>
        ${step(1, 'Next month', 'M9 18l6-6-6-6')}
      </div>
      <div class="moon-cal__grid" role="list" aria-label="Moon phases for ${title}">${cells}</div>
      <div class="moon-cal__foot">
        ${state.offset
          ? '<button type="button" class="daylight__back moon-cal__back" data-moon-step="0">Back to this month</button>'
          : state.next.map((p) => `<div><span>${p.name}</span><strong>${p.text}</strong></div>`).join('')}
      </div>`;
    this._syncEarthPageHeight();
  },
});
