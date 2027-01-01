Object.assign(UI, {
  _daylightMarkup(clocks) {
    return `<section class="daylight" data-daylight aria-label="Daylight through the year">
      <div class="daylight__body" data-daylight-body></div>
      ${clocks || ''}
    </section>`;
  },

  _parkDaylightClocks(panel) {
    const clocks = panel?.querySelector('.earth-arc__clocks');
    if (clocks && clocks.parentElement !== panel) panel.appendChild(clocks);
  },

  _placeDaylightClocks(panel) {
    const clocks = panel?.querySelector('.earth-arc__clocks');
    const read = panel?.querySelector('.daylight__read');
    if (clocks && read) read.appendChild(clocks);
  },

  _bindDaylight(host) {
    const panel = host.querySelector('[data-daylight]');
    if (this._daylightObserver) this._daylightObserver.disconnect();
    if (!panel) return;
    this._showDaylight(panel);
    if (typeof ResizeObserver !== 'undefined') {
      this._daylightObserver = new ResizeObserver(() => {
        const state = this._daylight;
        const body = panel.querySelector('[data-daylight-body]');
        if (!state || !state.ready || !state.W) return;
        if (Math.abs(this._daylightWidth(body) - state.W) > 8) this._drawDaylight(panel, state);
      });
      this._daylightObserver.observe(panel);
    }
  },

  _clearDaylight() {
    if (this._daylight && this._daylight.timer) clearTimeout(this._daylight.timer);
    this._cancelDaylightYear();
    this._daylightYears = null;
    clearTimeout(this._daylightEarthRetry);
    if (this._daylightObserver) this._daylightObserver.disconnect();
    this._daylightObserver = null;
    this._daylight = null;
  },

  // Called once per local day from the Sun & Moon card.
  _syncDaylight(host) {
    const panel = host.querySelector('[data-daylight]');
    if (panel) this._showDaylight(panel);
  },

  _paintDaylightEarth() {
    const canvas = this.$('earthArc')?.querySelector('.daylight__earth');
    const arc = this._arc;
    if (!canvas || !arc?.basis || typeof EarthGlobe === 'undefined') return;
    const state = this._daylight;
    const now = this._clockNow || Date.now();
    let at = now;
    if (state?.ready) {
      const day = state.data.days[state.sel];
      if (day && day.key !== state.today) {
        at = (state.observer || EarthSky.sunObserver(arc.lat, arc.lon)).transit((day.start + day.end) / 2);
      }
    }
    const sky = EarthSky.at(at, arc.lat, arc.lon);
    const pending = EarthGlobe._pending;
    EarthGlobe.render(canvas, arc.basis, sky.sun.direction, null, sky.moon.direction, false);
    // EarthGlobe keeps one pending render; leave it with the main globe.
    if (pending?.canvas.isConnected && pending.canvas !== canvas) EarthGlobe._pending = pending;
    if ((!EarthGlobe._dayData || !EarthGlobe._nightData) && EarthGlobe._loading) {
      clearTimeout(this._daylightEarthRetry);
      this._daylightEarthRetry = setTimeout(() => this._paintDaylightEarth(), 80);
    }
  },

  _showDaylightSky() {
    this._paintDaylightEarth();
  },

  _showDaylight(panel) {
    const arc = this._arc;
    if (!arc || !arc.located || !arc.dayKey) return;
    const year = Number(arc.dayKey.slice(0, 4));
    const id = `${arc.lat}|${arc.lon}|${arc.tz}|${year}`;
    let state = this._daylight;
    if (!state || state.id !== id) {
      if (state && state.timer) clearTimeout(state.timer);
      this._cancelDaylightYear();
      state = this._daylight = this._newDaylightYear(id, year);
      this._daylightYears = new Map([[year, state]]);
    }
    if (state.today !== arc.dayKey) {
      const followed = state.ready && state.data.days[state.sel]?.key === state.today;
      state.today = arc.dayKey;
      if (followed) state.sel = -1;
    }
    if (state.ready) {
      this._drawDaylight(panel, state);
      return;
    }
    const body = panel.querySelector('[data-daylight-body]');
    this._parkDaylightClocks(panel);
    body.innerHTML = '<p class="daylight__loading" role="status">Working out the year…</p>';
    if (state.timer) return;
    const run = () => {
      state.timer = 0;
      if (this._daylight !== state) return;
      const until = performance.now() + 12;
      let done = false;
      while (!done && performance.now() < until) done = state.data.step(10);
      if (!done) {
        state.timer = setTimeout(run, 0);
        return;
      }
      this._prepareDaylight(state);
      const current = this.$('earthArc')?.querySelector('[data-daylight]');
      if (current) this._drawDaylight(current, state);
    };
    state.timer = setTimeout(run, 0);
  },

  _newDaylightYear(id, year) {
    const arc = this._arc;
    const data = EarthSky.daylightYear(year, arc.lat, arc.lon, arc.tz);
    return { id, data, base: Number(arc.dayKey.slice(0, 4)), tz: arc.tz, ready: false, today: arc.dayKey, sel: -1, timer: 0, W: 0 };
  },

  _daylightYearOk(state, year) {
    return Math.abs(year - state.base) <= 5;
  },

  _cancelDaylightYear() {
    if (this._daylightNext) clearTimeout(this._daylightNext.timer);
    this._daylightNext = null;
  },

  // Works out another year behind the current ring, then swaps it in.
  _goDaylightYear(year, sel, focus) {
    const from = this._daylight;
    if (!from || !this._daylightYearOk(from, year)) return;
    this._cancelDaylightYear();
    const next = this._daylightYears.get(year) || this._newDaylightYear(from.id, year);
    const swap = () => {
      this._daylightNext = null;
      this._daylightYears.set(year, next);
      next.today = this._arc.dayKey;
      next.sel = sel === 'end' ? next.data.days.length - 1 : sel;
      this._daylight = next;
      const panel = this.$('earthArc')?.querySelector('[data-daylight]');
      if (!panel) return;
      this._drawDaylight(panel, next);
      if (focus) panel.querySelector(focus)?.focus({ preventScroll: true });
    };
    if (next.ready) {
      swap();
      return;
    }
    this._daylightNext = next;
    const run = () => {
      if (this._daylightNext !== next) return;
      const until = performance.now() + 12;
      let done = false;
      while (!done && performance.now() < until) done = next.data.step(10);
      if (!done) {
        next.timer = setTimeout(run, 0);
        return;
      }
      next.timer = 0;
      this._prepareDaylight(next);
      swap();
    };
    next.timer = setTimeout(run, 0);
  },

  _stepDaylight(body, state, by, focus) {
    if (this._daylightNext || this._daylight !== state) return;
    const next = state.sel + by;
    if (next >= 0 && next < state.data.days.length) this._selectDaylight(body, state, next);
    else this._goDaylightYear(state.data.year + by, by > 0 ? 0 : 'end', focus);
  },

  _prepareDaylight(state) {
    const { data } = state;
    for (const day of data.days) {
      const at = (ms) => (ms <= day.start ? 0 : ms >= day.end ? 1440 : data.clock(ms));
      day.bands = day.spans.map(([a, b]) => [at(a), at(b)]).filter(([a, b]) => b > a);
      day.riseAt = day.rises.length ? data.clock(day.rises[0]) : null;
      day.setAt = day.sets.length ? data.clock(day.sets[day.sets.length - 1]) : null;
    }
    state.before = data.before();
    const rank = (day) => (day.allDay === 'above' ? Infinity : day.allDay === 'below' ? -1 : day.seconds);
    state.longest = data.days.reduce((a, b) => (rank(b) > rank(a) ? b : a));
    state.shortest = data.days.reduce((a, b) => (rank(b) < rank(a) ? b : a));
    state.observer = EarthSky.sunObserver(this._arc.lat, this._arc.lon);
    state.ready = true;
  },

  _daylightWidth(body) {
    return Math.max(260, Math.round(body.clientWidth || 360));
  },

  _daylightDate(key) {
    return new Date(`${key}T12:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' });
  },

  _daylightLength(day) {
    if (day.allDay) return day.allDay === 'above' ? 'All day' : 'No daylight';
    return Utils.formatDuration(day.seconds);
  },

  _daylightAngle(i, n) {
    return -Math.PI / 2 + ((i + 0.5) / n) * Math.PI * 2;
  },

  _drawDaylight(panel, state) {
    const body = panel.querySelector('[data-daylight-body]');
    this._parkDaylightClocks(panel);
    const { days } = state.data;
    const todayIdx = days.findIndex((d) => d.key === state.today);
    if (state.sel < 0) state.sel = Math.max(0, todayIdx);

    const W = this._daylightWidth(body);
    const size = Math.min(W, 340);
    const cx = 160, cy = 160, inner = 78, reach = 54;
    const f = (n) => n.toFixed(1);
    const pt = (a, r) => [cx + Math.cos(a) * r, cy + Math.sin(a) * r];
    const dayLen = (day) => (day.allDay === 'above' ? reach : day.seconds > 0 ? 4 + (day.seconds / 86400) * (reach - 4) : 0);

    const rim = [];
    days.forEach((day, i) => {
      const a = this._daylightAngle(i, days.length);
      const len = dayLen(day);
      rim.push(pt(a, inner + Math.max(len, 1.5)));
    });
    const rimPath = `M${rim.map(([x, y]) => `${f(x)} ${f(y)}`).join('L')}Z`;

    const names = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    let months = '';
    names.forEach((name, k) => {
      const first = days.findIndex((d) => d.key.slice(5, 7) === String(k + 1).padStart(2, '0'));
      const a = this._daylightAngle(first + 14, days.length);
      const [x, y] = pt(a, 156);
      months += `<text class="daylight__month" data-daylight-month="${k}" x="${f(x)}" y="${f(y + 3.5)}" text-anchor="middle">${name}</text>`;
    });

    const todayMark = todayIdx < 0 ? '' : (() => {
      const a = this._daylightAngle(todayIdx, days.length);
      const [x1, y1] = pt(a, inner - 8);
      const [x2, y2] = pt(a, inner - 2);
      return `<line class="daylight__today" x1="${f(x1)}" y1="${f(y1)}" x2="${f(x2)}" y2="${f(y2)}"/>`;
    })();

    Object.assign(state, { W, size, cx, cy, inner, reach });

    const extreme = (label, day, kind) => {
      let when = this._daylightDate(day.key);
      if (day.allDay) {
        const spans = [];
        days.forEach((d, i) => {
          if (d.allDay !== day.allDay) return;
          if (days[i - 1]?.allDay === day.allDay) spans[spans.length - 1][1] = d.key;
          else spans.push([d.key, d.key]);
        });
        when = spans.map(([a, b]) => {
          const da = this._daylightDate(a), db = this._daylightDate(b);
          return a === b ? da : `${da} – ${db}`;
        }).join(', ');
      }
      return `<button type="button" class="daylight__extreme daylight__extreme--${kind}" data-daylight-jump="${days.indexOf(day)}">
        <span class="daylight__extreme-label">${label}</span>
        <strong>${this._esc(when)}</strong>
        <span>${this._esc(this._daylightLength(day))}</span>
      </button>`;
    };

    const step = (by, label, d) => `<button type="button" class="daylight__step" data-daylight-step="${by}" aria-label="${label}">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="${d}"/></svg>
      </button>`;

    body.innerHTML = `
      <div class="daylight__read">
        <div class="daylight__extremes">
          ${extreme('Longest', state.longest, 'long')}
          <div class="daylight__mid">
            <div class="daylight__core-date">
              <strong data-daylight-field="date"></strong>
              <button type="button" class="daylight__back" data-daylight-jump="${Math.max(0, todayIdx)}">Today</button>
            </div>
            <div class="daylight__step-row">
              ${step(-1, 'Previous day', 'M15 18l-6-6 6-6')}
              <div class="daylight__core-length" data-daylight-field="length"></div>
              ${step(1, 'Next day', 'M9 18l6-6-6-6')}
            </div>
            <div class="daylight__core-times">
              <span data-daylight-field="rise"></span>
              <span data-daylight-field="set"></span>
            </div>
            <p class="daylight__polar hidden" data-daylight-field="polar"></p>
          </div>
          ${extreme('Shortest', state.shortest, 'short')}
        </div>
        <div class="daylight__core-change" data-daylight-field="change"></div>
        <p class="daylight__hint">Drag the ring to pick a day</p>
      </div>
      <div class="daylight__dial" role="slider" tabindex="0" aria-label="Day of the year"
           aria-valuemin="1" aria-valuemax="${days.length}">
        <svg class="daylight__dial-svg" viewBox="0 0 320 320" aria-hidden="true" focusable="false">
          <defs>
            <pattern id="dlDialStars" width="120" height="120" patternUnits="userSpaceOnUse">
              <circle cx="18" cy="22" r="0.75" fill="rgba(255,255,255,0.5)"/>
              <circle cx="54" cy="14" r="0.48" fill="rgba(255,255,255,0.32)"/>
              <circle cx="92" cy="36" r="0.85" fill="rgba(255,244,220,0.55)"/>
              <circle cx="28" cy="68" r="0.55" fill="rgba(210,226,255,0.38)"/>
              <circle cx="71" cy="58" r="0.62" fill="rgba(255,255,255,0.4)"/>
              <circle cx="104" cy="88" r="0.5" fill="rgba(255,255,255,0.3)"/>
              <circle cx="46" cy="98" r="0.7" fill="rgba(255,255,255,0.42)"/>
              <circle cx="86" cy="108" r="0.45" fill="rgba(255,255,255,0.28)"/>
            </pattern>
            <radialGradient id="dlDialStarFade" cx="50%" cy="50%" r="50%">
              <stop offset="0.52" stop-color="#fff" stop-opacity="1"/>
              <stop offset="0.86" stop-color="#fff" stop-opacity="0.35"/>
              <stop offset="1" stop-color="#fff" stop-opacity="0"/>
            </radialGradient>
            <mask id="dlDialStarMask">
              <circle cx="160" cy="160" r="150" fill="url(#dlDialStarFade)"/>
            </mask>
          </defs>
          <circle class="daylight__stars" cx="160" cy="160" r="150" mask="url(#dlDialStarMask)"/>
          <path class="daylight__rim" d="${rimPath}"/>
          ${todayMark}
          ${months}
          <image class="daylight__sun" data-daylight-sun href="./assets/icons/globe-sun.png" width="34" height="34"/>
        </svg>
        <div class="daylight__core">
          <canvas class="daylight__earth" width="360" height="360" aria-hidden="true"></canvas>
        </div>
        <div class="daylight__grab" aria-hidden="true"></div>
      </div>`;
    this._placeDaylightClocks(panel);

    const dial = body.querySelector('.daylight__dial');
    const pick = (e) => {
      const rect = dial.getBoundingClientRect();
      if (!rect.width) return;
      const x = e.clientX - rect.left - rect.width / 2;
      const y = e.clientY - rect.top - rect.height / 2;
      if (x * x + y * y < (rect.width * 0.2) ** 2) return;
      let t = Math.atan2(y, x) + Math.PI / 2;
      if (t < 0) t += Math.PI * 2;
      this._cancelDaylightYear();
      this._selectDaylight(body, state, Math.floor((t / (Math.PI * 2)) * days.length));
    };
    let touch = null;
    let tap = null;
    dial.addEventListener('pointerdown', (e) => {
      tap = null;
      if (e.button !== 0 || touch) return;
      if (!this._onDaylightRing(dial, e)) {
        tap = { x: e.clientX, y: e.clientY };
        return;
      }
      const rect = dial.getBoundingClientRect();
      touch = {
        id: e.pointerId, x: e.clientX, y: e.clientY, lastY: e.clientY,
        rx: e.clientX - rect.left - rect.width / 2, ry: e.clientY - rect.top - rect.height / 2,
        mode: e.pointerType === 'touch' ? null : 'day', drag: null,
      };
      dial.setPointerCapture(e.pointerId);
      if (touch.mode === 'day') pick(e);
    });
    dial.addEventListener('pointermove', (e) => {
      if (!touch || e.pointerId !== touch.id) return;
      const dx = e.clientX - touch.x;
      const dy = e.clientY - touch.y;
      if (!touch.mode) {
        const moved = Math.hypot(dx, dy);
        if (moved < 10) return;
        // A finger moving across the ring scrolls the page. Along the ring picks a day.
        const across = Math.abs(dx * touch.rx + dy * touch.ry) / (moved * (Math.hypot(touch.rx, touch.ry) || 1));
        if (across > 0.7) touch.mode = 'scroll';
        else touch.mode = 'day';
      }
      if (touch.mode === 'day') pick(e);
      else {
        window.scrollBy({ top: touch.lastY - e.clientY, behavior: 'instant' });
        touch.lastY = e.clientY;
      }
    });
    const stop = (e) => {
      if (tap && e.type === 'pointerup') {
        const still = Math.hypot(e.clientX - tap.x, e.clientY - tap.y) < 10;
        tap = null;
        if (still) pick(e);
      }
      if (!touch || e.pointerId !== touch.id) return;
      const done = touch;
      touch = null;
      const cancel = e.type !== 'pointerup';
      if (done.drag) done.drag.end(cancel);
      else if (!done.mode && !cancel) pick(e);
    };
    dial.addEventListener('pointerup', stop);
    dial.addEventListener('pointercancel', stop);
    dial.addEventListener('lostpointercapture', stop);
    dial.addEventListener('keydown', (e) => {
      const moves = { ArrowLeft: -1, ArrowDown: -1, ArrowRight: 1, ArrowUp: 1, PageDown: -30, PageUp: 30 };
      let next;
      if (e.key in moves) next = state.sel + moves[e.key];
      else if (e.key === 'Home') next = 0;
      else if (e.key === 'End') next = days.length - 1;
      else return;
      e.preventDefault();
      const by = moves[e.key];
      if (Math.abs(by) === 1) this._stepDaylight(body, state, by, '.daylight__dial');
      else {
        this._cancelDaylightYear();
        this._selectDaylight(body, state, next);
      }
    });
    body.querySelectorAll('[data-daylight-jump]').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        if (btn.classList.contains('daylight__back') && todayIdx < 0) {
          this._goDaylightYear(state.base, -1, e.detail === 0 ? '.daylight__dial' : null);
          return;
        }
        this._cancelDaylightYear();
        this._selectDaylight(body, state, Number(btn.dataset.daylightJump));
      });
    });
    body.querySelectorAll('[data-daylight-step]').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const by = Number(btn.dataset.daylightStep);
        this._stepDaylight(body, state, by, e.detail === 0 ? `[data-daylight-step="${by}"]` : null);
      });
    });
    this._selectDaylight(body, state, state.sel);
  },

  // Only the ring picks days, so the globe and the edges stay free for swiping.
  _onDaylightRing(dial, e) {
    const rect = dial.getBoundingClientRect();
    if (!rect.width) return false;
    const r = Math.hypot(e.clientX - rect.left - rect.width / 2, e.clientY - rect.top - rect.height / 2) / rect.width;
    return r >= 0.23 && r <= 0.44;
  },

  _selectDaylight(body, state, idx) {
    const { days } = state.data;
    state.sel = Math.max(0, Math.min(days.length - 1, idx));
    const day = days[state.sel];
    const field = (name) => body.querySelector(`[data-daylight-field="${name}"]`);
    const time = (ms) => Utils.formatTimeCompact(new Date(Math.min(day.end - 1, Math.round(ms / 60000) * 60000)), state.tz);
    const times = (values) => values.length ? values.map(time).join(' · ') : '—';

    const isToday = day.key === state.today;
    const date = this._daylightDate(day.key);
    const prev = state.sel ? days[state.sel - 1].seconds : state.before;
    const diff = Math.round((day.seconds - prev) / 60);
    const change = diff === 0 ? 'Same as the day before'
      : `${Utils.formatDuration(Math.abs(diff) * 60)} ${diff > 0 ? 'more' : 'less'} than the day before`;
    const year = state.data.year;
    field('date').textContent = isToday ? `Today · ${date}` : year === state.base ? date : `${date} ${year}`;
    field('change').textContent = change;
    body.querySelector('.daylight__back').classList.toggle('hidden', isToday);
    body.querySelectorAll('[data-daylight-step]').forEach((btn) => {
      const next = state.sel + Number(btn.dataset.daylightStep);
      const target = year + (next < 0 ? -1 : next >= days.length ? 1 : 0);
      btn.setAttribute('aria-disabled', String(!this._daylightYearOk(state, target)));
    });

    const polar = day.allDay === 'above' ? 'The Sun stays up all day' : day.allDay === 'below' ? 'The Sun stays down all day' : '';
    field('polar').textContent = polar;
    field('polar').classList.toggle('hidden', !polar);
    const rise = times(day.rises), set = times(day.sets), length = this._daylightLength(day);
    field('rise').textContent = day.allDay ? '—' : rise;
    field('set').textContent = day.allDay ? '—' : set;
    field('length').textContent = length;
    field('length').classList.toggle('is-polar', !!day.allDay);
    body.querySelector('.daylight__core-times').classList.toggle('hidden', !!day.allDay);

    const month = Number(day.key.slice(5, 7)) - 1;
    body.querySelectorAll('[data-daylight-month]').forEach((el, k) => el.classList.toggle('is-active', k === month));

    const a = this._daylightAngle(state.sel, days.length);
    const len = day.allDay === 'above' ? state.reach : day.seconds > 0 ? 4 + (day.seconds / 86400) * (state.reach - 4) : 0;
    const sunR = state.inner + Math.max(len, 10);
    const sun = body.querySelector('[data-daylight-sun]');
    sun.setAttribute('x', (state.cx + Math.cos(a) * sunR - 17).toFixed(1));
    sun.setAttribute('y', (state.cy + Math.sin(a) * sunR - 17).toFixed(1));

    const dial = body.querySelector('.daylight__dial');
    dial.setAttribute('aria-valuenow', String(state.sel + 1));
    dial.setAttribute('aria-valuetext', `${field('date').textContent}: ${polar || `Sunrise ${rise}, sunset ${set}, ${length} of daylight`}`);
    this._showDaylightSky();
  },
});
