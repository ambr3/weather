Object.assign(UI, {
  renderCurrentWeather(data, units, lat, lon) {
    if (!data || !data.current) return;
    const c = data.current;
    const nowStartIdx = this._hourlyStartIdx(data.hourly);
    const nowObs = this._nowFromCurrent(c, data.hourly, units);
    const nowPop = nowObs ? nowObs.pop : this._meaningfulNowPop(c, data.hourly, nowStartIdx);
    const iconCode = WeatherIcons.hourIcon(
      nowObs ? nowObs.code : c.weather_code,
      nowPop,
      nowObs ? nowObs.precip : 0,
      nowObs ? nowObs.snow : 0,
      nowObs ? nowObs.cloudCover : c.cloud_cover
    );

    const now = Date.now();
    const located = typeof EarthSky !== 'undefined' && EarthSky.hasLocation(lat, lon);
    const sky = located ? EarthSky.at(now, lat, lon) : null;
    const isDay = sky ? Number(sky.sun.horizon >= 0) : (c.is_day === 0 ? 0 : 1);
    this._arc = {
      lat, lon, located,
      tz: this._tz || 'UTC',
      calendar: located ? EarthSky.calendar(this._tz || 'UTC') : null,
      basis: located && typeof EarthGlobe !== 'undefined' ? EarthGlobe.basis(lat, lon) : null,
      daily: data.daily || {},
      dayKey: null,
      weatherCode: iconCode,
      isDay,
    };
    this._nowSummary = { isDay };

    const clockChanges = Utils.getClockChanges(this._tz);
    let clocksBar = '';
    if (clockChanges) {
      const order = clockChanges.next === 'winter' ? ['winter', 'summer'] : ['summer', 'winter'];
      const dates = clockChanges.observes ? order.map((k) => clockChanges[k]).filter(Boolean) : [];
      clocksBar = `<p class="earth-arc__clocks">${dates.length
        ? `Clocks change ${dates.map((d) => `<strong>${this._esc(d)}</strong>`).join(' and ')}`
        : 'No daylight-saving clock changes here.'}</p>`;
    }

    const arcHost = this.$('earthArc');
    const arcSec = this.$('earthArcSection');
    if (arcHost) {
      if (arcSec) arcSec.classList.remove('hidden');
      arcHost.innerHTML = `
      ${located && this._arc.basis ? `<div class="earth-arc__stage">
      <div class="earth-arc__pages" data-earth-pages>
      <div class="earth-arc__page" data-earth-page="globe">
      <div class="current-weather__arc" aria-hidden="true">
        <svg class="current-weather__arc-svg" viewBox="0 0 100 100" preserveAspectRatio="xMidYMid meet">
          <text class="current-weather__compass" x="50" y="4" text-anchor="middle" dominant-baseline="middle">N</text>
          <text class="current-weather__compass" x="50" y="96" text-anchor="middle" dominant-baseline="middle">S</text>
          <text class="current-weather__compass" x="96" y="51.2" text-anchor="middle" dominant-baseline="middle">E</text>
          <text class="current-weather__compass" x="4" y="51.2" text-anchor="middle" dominant-baseline="middle">W</text>
        </svg>
        <div class="current-weather__globe-stack">
          <canvas class="current-weather__globe-canvas" id="earthCanvas" width="360" height="360" aria-hidden="true"></canvas>
          <div class="current-weather__arc-orb current-weather__arc-sun is-hidden"><img class="earth-arc__sun-image" src="./assets/icons/globe-sun.png" alt=""></div>
          <div class="current-weather__arc-orb current-weather__arc-moon is-hidden">
            <svg viewBox="0 0 100 100" focusable="false">
              <defs>
                <clipPath id="earthMoonClip"><circle cx="50" cy="50" r="34"/></clipPath>
                <clipPath id="earthMoonLit"><path class="earth-arc__moon-light-clip"/></clipPath>
              </defs>
              <g clip-path="url(#earthMoonClip)">
                <image href="./assets/icons/globe-moon-new.png" x="16" y="16" width="68" height="68"/>
                <image href="./assets/icons/globe-moon-full.png" x="16" y="16" width="68" height="68" clip-path="url(#earthMoonLit)"/>
              </g>
            </svg>
          </div>
        </div>
      </div>
      <p class="earth-arc__caption earth-arc__asset-note" data-earth-image-note></p>
      <details class="earth-arc__more"${arcHost.querySelector('.earth-arc__more')?.open ? ' open' : ''}>
        <summary class="earth-arc__more-toggle">
          <span>Sun angle <span data-earth-field="sun-angle">—</span></span>
          <span>Earth tilt 23°</span>
          <svg class="earth-arc__more-arrow" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg>
          <span class="sr-only">More info</span>
        </summary>
      <div class="earth-arc__explain">
        <div class="earth-arc__explain-item">
          <svg class="earth-arc__explain-icon" viewBox="0 0 72 72" aria-hidden="true" focusable="false">
            <line x1="5" y1="36" x2="68" y2="36" stroke="currentColor" stroke-width="2" stroke-linecap="round" opacity="0.65"/>
            <line data-earth-diagram="sun-line" x1="16" y1="36" x2="40" y2="22" stroke="#F0A520" stroke-width="2.5" stroke-linecap="round"/>
            <path data-earth-diagram="sun-arc" d="" fill="none" stroke="#F0A520" stroke-width="2"/>
            <circle cx="16" cy="36" r="3.5" fill="currentColor"/>
            <circle data-earth-diagram="sun" cx="40" cy="22" r="7" fill="#FFD93D" stroke="#F0A520" stroke-width="1.5"/>
          </svg>
          <div>
            <p class="earth-arc__sky">Sun angle <span data-earth-field="sun-angle">—</span></p>
            <p class="earth-arc__explain-text" data-earth-field="sun-angle-help">How high the Sun is above the horizon.</p>
            <p class="earth-arc__explain-text">0° = horizon · 90° = straight overhead</p>
          </div>
        </div>
        <div class="earth-arc__explain-item">
          <svg class="earth-arc__explain-icon" viewBox="0 0 72 72" aria-hidden="true" focusable="false">
            <line x1="36" y1="5" x2="36" y2="67" stroke="currentColor" stroke-width="1.8" stroke-dasharray="3 3" opacity="0.6"/>
            <g transform="rotate(23.44 36 36)">
              <line x1="36" y1="5" x2="36" y2="67" stroke="#F97316" stroke-width="2.5" stroke-linecap="round"/>
              <circle cx="36" cy="36" r="18" fill="#2786C5"/>
              <path d="M25 25l8-4 7 5-3 7-8 2-5-4zM39 39l10-4 4 7-7 10-8 3-3-7z" fill="#65B96E"/>
              <line x1="36" y1="5" x2="36" y2="18" stroke="#F97316" stroke-width="2.5" stroke-linecap="round"/>
              <line x1="36" y1="54" x2="36" y2="67" stroke="#F97316" stroke-width="2.5" stroke-linecap="round"/>
            </g>
          </svg>
          <div>
            <p class="earth-arc__sky">Earth tilt 23°</p>
            <p class="earth-arc__explain-text">Earth is tilted 23° from upright. This tilt causes the seasons.</p>
          </div>
        </div>
        <p class="earth-arc__caption earth-arc__legend">Seen from space &middot; <span class="earth-arc__key earth-arc__key--you"></span> Selected place<br><span class="earth-arc__key earth-arc__key--sun"></span> Sun path &middot; <span class="earth-arc__key earth-arc__key--moon"></span> Moon path<br>Dim icons are below the local horizon.</p>
      </div>
      </details>
      </div>
      <div class="earth-arc__page" data-earth-page="daylight">
      ${this._daylightMarkup()}
      </div>
      <div class="earth-arc__page" data-earth-page="moon">
      ${this._moonMarkup()}
      </div>
      </div>
      <div class="forecast-card__pager earth-arc__pager">
        <button type="button" class="forecast-card__pagerlabel earth-arc__pagerback hidden" data-earth-back aria-label="Swipe back for globe">
          <span class="forecast-card__pagerlead">Back for globe</span>
        </button>
        <button type="button" class="forecast-card__pagerlabel is-forward" data-earth-swipe>
          <span class="forecast-card__pagerlead">Swipe to view daylight times</span>
          <span class="swipe-arrow" aria-hidden="true"><svg class="swipe-arrow__head swipe-arrow__head--left" viewBox="0 0 20 16" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M8 3L3 8l5 5M17 3l-5 5 5 5"/></svg><span></span><svg class="swipe-arrow__head swipe-arrow__head--right" viewBox="0 0 20 16" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M3 3l5 5-5 5M12 3l5 5-5 5"/></svg></span>
        </button>
      </div>
      </div>`
        : `<p class="earth-arc__caption">${located ? 'Earth image unavailable' : 'Search for a place to show its globe and sky.'}</p>`}
      ${located && !this._tz ? '<p class="earth-arc__caption">Times shown in UTC</p>' : ''}
      <div class="earth-arc__facts">
        ${located ? '<div class="earth-arc__panels" data-earth-facts></div>' : ''}
        ${clocksBar}
      </div>`;
      this._bindDaylight(arcHost);
      this._bindMoon(arcHost);
      this._bindEarthPager(arcHost);
    }

    this.startLiveClock(now, sky);
  },

  _renderEarthFacts(arc, key, host) {
    const { daily, tz, calendar, lat, lon } = arc;
    const [start, end] = calendar.bounds(key);
    const samples = new Map();
    const at = (ms, body) => {
      if (!samples.has(ms)) samples.set(ms, EarthSky.at(ms, lat, lon));
      return samples.get(ms)[body].horizon;
    };
    const sun = EarthSky.events(start, end, (ms) => at(ms, 'sun'));
    const moon = EarthSky.events(start, end, (ms) => at(ms, 'moon'));
    const times = (values) => values.length ? values.map((ms) => (
      Utils.formatTimeCompact(new Date(Math.min(end - 1, Math.round(ms / 60000) * 60000)), tz)
    )).join(' · ') : 'None today';
    const cell = (label, value) => value
      ? `<div class="earth-arc__row"><dt>${label}</dt><dd>${this._esc(value)}</dd></div>`
      : '';
    const status = (kind, { allDay }) => allDay
      ? (allDay === 'above' ? 'Above horizon all day' : 'Below horizon all day')
      : `<span data-earth-field="${kind}">—</span>`;
    const panel = (kind, title, note, body) => {
      const src = kind === 'sun' ? 'globe-sun' : 'globe-moon-new';
      return `<section class="earth-arc__panel earth-arc__panel--${kind}" aria-label="${kind === 'sun' ? 'Sun' : 'Moon'}">
      <div class="earth-arc__panel-head">
        <img class="earth-arc__panel-image earth-arc__panel-image--${kind}" src="./assets/icons/${src}.png" alt="" width="40" height="40">
        <div><h3 class="earth-arc__group-title">${title}</h3><p class="earth-arc__panel-note">${note}</p></div>
      </div>${body ? `<dl class="earth-arc__list">${body}</dl>` : ''}</section>`;
    };
    const i = Array.isArray(daily.time) ? daily.time.indexOf(key) : -1;
    const sunshine = daily.sunshine_duration?.[i];
    const uv = daily.uv_index_max?.[i];
    const uvLevel = Number.isFinite(uv) ? Utils.getUVLevel(uv) : null;
    host.innerHTML = panel('sun', 'Sun', status('sun', sun),
      cell('Sunshine', Number.isFinite(sunshine) ? Utils.formatDuration(sunshine) : null)
      + cell(`UV high${uvLevel ? ` · ${this._esc(uvLevel.label)}` : ''}`, Number.isFinite(uv) ? String(Math.round(uv)) : null))
      + panel('moon', '<span data-earth-field="phase">Moon</span>',
        `<span data-earth-field="lit">—</span> · ${status('moon', moon)}`,
        moon.allDay ? '' : cell('Moonrise', times(moon.rises)) + cell('Moonset', times(moon.sets)));
  },

  _bindEarthPager(host) {
    if (this._earthPageObserver) this._earthPageObserver.disconnect();
    this._earthPageObserver = null;
    const pagesEl = host.querySelector('[data-earth-pages]');
    const pagerEl = host.querySelector('.earth-arc__pager');
    if (!pagesEl || !pagerEl) return;
    const hintEl = pagerEl.querySelector('[data-earth-swipe]');
    const backEl = pagerEl.querySelector('[data-earth-back]');
    const leadEl = hintEl?.querySelector('.forecast-card__pagerlead');
    const syncHint = () => {
      const page = pagesEl.clientWidth ? (Math.round(pagesEl.scrollLeft / pagesEl.clientWidth) || 0) : 0;
      this._earthPage = page;
      const text = ['Swipe to view daylight times', 'Moon calendar', 'Swipe back for daylight times'][page] || '';
      pagerEl.classList.toggle('is-middle', page === 1);
      backEl?.classList.toggle('hidden', page !== 1);
      if (hintEl) {
        hintEl.classList.toggle('is-back', page > 0);
        hintEl.classList.toggle('is-forward', page < 2);
        hintEl.setAttribute('aria-label', page === 1 ? 'Swipe for moon calendar' : text);
      }
      if (leadEl) leadEl.textContent = text;
    };
    pagesEl.addEventListener('scroll', syncHint, { passive: true });
    pagerEl.addEventListener('click', (e) => {
      const back = e.target.closest('[data-earth-back]');
      if (!back && !e.target.closest('[data-earth-swipe]')) return;
      const page = back ? 0 : this._earthPage >= 2 ? 1 : (this._earthPage || 0) + 1;
      pagesEl.scrollTo({ left: page * pagesEl.clientWidth, behavior: 'smooth' });
      this._earthPage = page;
    });
    this._bindEarthDrag(pagesEl);
    const restore = this._earthPage || 0;
    if (restore) pagesEl.scrollLeft = restore * pagesEl.clientWidth;
    syncHint();
    pagesEl.querySelector('.earth-arc__more')?.addEventListener('toggle', () => this._syncEarthPageHeight());
    if (typeof ResizeObserver !== 'undefined') {
      this._earthPageObserver = new ResizeObserver(() => this._syncEarthPageHeight());
      pagesEl.querySelectorAll('.earth-arc__page:not([data-earth-page="moon"]), [data-moon]').forEach((page) => this._earthPageObserver.observe(page));
    }
  },

  // Follows a drag across the pages, then settles on the nearest page.
  _earthDrag(pagesEl) {
    const w = pagesEl.clientWidth || 1;
    const from = this._earthSettle?.pagesEl === pagesEl ? this._earthSettle.to : Math.round(pagesEl.scrollLeft / w);
    const last = pagesEl.children.length - 1;
    let dx = 0;
    clearTimeout(this._earthSettle?.timer);
    this._earthSettle = null;
    pagesEl.classList.remove('is-settling');
    pagesEl.classList.add('is-dragging');
    return {
      move(d) {
        dx = d;
        pagesEl.scrollLeft = Math.max(0, Math.min(last * w, from * w - d));
      },
      end(cancel = false) {
        const far = !cancel && Math.abs(dx) > Math.min(80, w * 0.18);
        const to = Math.max(0, Math.min(last, from + (far ? (dx < 0 ? 1 : -1) : 0)));
        pagesEl.classList.remove('is-dragging');
        // Snapping stays off until the page has slid into place.
        pagesEl.classList.add('is-settling');
        pagesEl.scrollTo({ left: to * w, behavior: 'smooth' });
        const settle = { pagesEl, to, tries: 0 };
        const check = () => {
          if (this._earthSettle !== settle) return;
          settle.tries += 1;
          if (pagesEl.isConnected && Math.abs(pagesEl.scrollLeft - to * w) > 1 && settle.tries < 20) {
            settle.timer = setTimeout(check, 60);
            return;
          }
          this._earthSettle = null;
          pagesEl.classList.remove('is-settling');
        };
        this._earthSettle = settle;
        settle.timer = setTimeout(check, 60);
      },
    };
  },

  // Mouse and pen drags turn the pages, except on the daylight ring.
  _bindEarthDrag(pagesEl) {
    let start = null;
    let drag = null;
    let dragged = false;
    pagesEl.addEventListener('dragstart', (e) => e.preventDefault());
    pagesEl.addEventListener('pointerdown', (e) => {
      dragged = false;
      start = null;
      if (e.pointerType === 'touch' || e.button !== 0) return;
      if (e.target.closest('button, summary, a')) return;
      const dial = e.target.closest('.daylight__dial');
      if (dial && this._onDaylightRing(dial, e)) return;
      start = { x: e.clientX, y: e.clientY, id: e.pointerId };
    });
    pagesEl.addEventListener('pointermove', (e) => {
      if (!start || e.pointerId !== start.id) return;
      if ((e.buttons & 1) === 0) { finish(true); return; }
      const dx = e.clientX - start.x;
      const dy = e.clientY - start.y;
      if (!drag) {
        if (Math.abs(dx) < 10 && Math.abs(dy) < 10) return;
        if (Math.abs(dx) <= Math.abs(dy)) { start = null; return; }
        drag = this._earthDrag(pagesEl);
        dragged = true;
        pagesEl.setPointerCapture(e.pointerId);
      }
      e.preventDefault();
      drag.move(dx);
    });
    const finish = (cancel) => {
      start = null;
      if (drag) drag.end(cancel);
      drag = null;
    };
    pagesEl.addEventListener('pointerup', () => finish(false));
    pagesEl.addEventListener('pointercancel', () => finish(true));
    pagesEl.addEventListener('click', (e) => {
      if (!dragged) return;
      dragged = false;
      e.preventDefault();
      e.stopPropagation();
    }, true);
  },

  _syncEarthPageHeight() {
    const pagesEl = this.$('earthArc')?.querySelector('[data-earth-pages]');
    if (!pagesEl || this._fittingEarthPages) return;
    const globe = pagesEl.querySelector('[data-earth-page="globe"]');
    const year = pagesEl.querySelector('[data-earth-page="daylight"]');
    const dial = year?.querySelector('.daylight__dial');
    if (!globe || !year) return;
    this._fittingEarthPages = true;
    const moon = pagesEl.querySelector('[data-moon]');
    const open = !!globe.querySelector('.earth-arc__more')?.open;
    const base = globe.offsetHeight;
    const moonH = moon?.offsetHeight || 0;
    // One height for every page. It only resets when the layout itself changes.
    const layout = `${pagesEl.clientWidth}|${open}|${base}|${moonH}|${!!this._daylight?.ready}|${this._arc?.lat}`;
    if (this._earthFit?.layout !== layout) this._earthFit = { layout, height: 0, dial: 0 };
    const fit = this._earthFit;
    // Phones keep the ring's old room, which the globe key used to fill.
    const room = window.innerWidth < 640 && !open ? 68 : 0;
    if (dial && this._daylight?.ready) {
      const globeArc = globe.querySelector('.current-weather__arc');
      const max = Math.min(year.clientWidth || 380, globeArc?.clientWidth || (window.innerWidth >= 640 ? 460 : 380));
      if (!fit.dial) {
        Utils.dynCSS.set('earth-dial', `#earthArc .daylight__dial{width:${max}px}`);
        const target = Math.max(base + room, moonH);
        const extra = year.offsetHeight - target;
        fit.dial = Math.max(220, Math.min(max, max - extra));
      }
      Utils.dynCSS.set('earth-dial', `#earthArc .daylight__dial{width:${fit.dial}px}`);
    }
    fit.height = Math.max(fit.height, base + room, year.offsetHeight, moonH);
    Utils.dynCSS.set('earth-pages', `#earthArc .earth-arc__pages{height:${Math.ceil(fit.height)}px}`);
    const gap = (h) => Math.max(0, Math.floor((fit.height - h) / 2));
    Utils.dynCSS.set('earth-globe-gap', `#earthArc [data-earth-page="globe"]{margin-top:${gap(base)}px}`);
    Utils.dynCSS.set('earth-day-gap', `#earthArc [data-earth-page="daylight"]{margin-top:${gap(year.offsetHeight)}px}`);
    this._fittingEarthPages = false;
  },

  _updateEarthCard(arc, sky, now) {
    const host = this.$('earthArc');
    const section = this.$('earthArcSection');
    if (section) section.classList.toggle('earth-arc--night', sky ? sky.sun.horizon < 0 : arc.isDay === 0);
    if (!host || !sky) return;
    const key = arc.calendar.key(now);
    if (arc.dayKey !== key) {
      const facts = host.querySelector('[data-earth-facts]');
      if (facts) this._renderEarthFacts(arc, key, facts);
      arc.dayKey = key;
      this._syncDaylight(host);
      this._syncMoon(host);
    }
    const set = (field, text) => {
      host.querySelectorAll(`[data-earth-field="${field}"]`).forEach((el) => {
        if (el.textContent !== text) el.textContent = text;
      });
    };
    set('sun', sky.sun.horizon >= 0 ? 'Above horizon' : 'Below horizon');
    const sunAngle = Math.round(sky.sun.altitude * 180 / Math.PI);
    set('sun-angle', `${sunAngle}°`);
    set('sun-angle-help', sunAngle < 0
      ? 'The Sun is below the horizon. The minus sign means below.'
      : 'How high the Sun is above the horizon.');
    const sunLine = host.querySelector('[data-earth-diagram="sun-line"]');
    if (sunLine) {
      const a = Math.max(-Math.PI / 2, Math.min(Math.PI / 2, sky.sun.altitude));
      const x = 16 + 28 * Math.cos(a);
      const y = 36 - 28 * Math.sin(a);
      const end = `${(16 + 14 * Math.cos(a)).toFixed(2)} ${(36 - 14 * Math.sin(a)).toFixed(2)}`;
      sunLine.setAttribute('x2', x.toFixed(2));
      sunLine.setAttribute('y2', y.toFixed(2));
      const sunDot = host.querySelector('[data-earth-diagram="sun"]');
      sunDot.setAttribute('cx', x.toFixed(2));
      sunDot.setAttribute('cy', y.toFixed(2));
      host.querySelector('[data-earth-diagram="sun-arc"]').setAttribute('d',
        Math.abs(a) < 0.01 ? '' : `M30 36 A14 14 0 0 ${a > 0 ? 0 : 1} ${end}`);
    }
    set('moon', sky.moon.horizon >= 0 ? 'Above horizon' : 'Below horizon');
    const percent = Math.max(0, Math.min(100, Math.round(sky.moonIllumination * 100)));
    set('phase', Utils.getMoonPhaseName(sky.cycle));
    set('lit', `${percent}% lit`);
    const setImage = (selector, attr, src) => {
      host.querySelectorAll(selector).forEach((el) => {
        if (el.getAttribute(attr) !== src) el.setAttribute(attr, src);
      });
    };
    const sunSrc = `./assets/icons/${sky.sun.altitude * 180 / Math.PI < 10 ? 'globe-sun-low' : 'globe-sun'}.png`;
    setImage('.earth-arc__sun-image', 'src', sunSrc);
    setImage('.earth-arc__panel-image--sun', 'src', sunSrc);
    const phases = ['new', 'waxing-crescent', 'first-quarter', 'waxing-gibbous', 'full', 'waning-gibbous', 'last-quarter', 'waning-crescent'];
    const cycle = ((Number(sky.cycle) % 1) + 1) % 1;
    const phase = phases[Math.floor(cycle * 8 + 0.5) % 8];
    setImage('.earth-arc__panel-image--moon', 'src', `./assets/icons/globe-moon-${phase}.png`);
    host.querySelectorAll('.earth-arc__panel-image--moon').forEach((el) => {
      el.classList.toggle('is-southern', arc.lat < 0);
    });
    if (!arc.basis) return;

    const vars = [];
    for (const body of ['sun', 'moon']) {
      const el = host.querySelector(`.current-weather__arc-${body}`);
      if (!el) continue;
      const { x, y, behind } = EarthGlobe.pathPosition(arc.basis, sky[body].direction);
      el.classList.remove('is-hidden');
      el.classList.toggle('is-below', sky[body].horizon < 0);
      vars.push(`--${body}-x:${x.toFixed(3)}%`, `--${body}-y:${y.toFixed(3)}%`, `--${body}-fade:1`);
    }
    if (vars.length) Utils.dynCSS.set('orbs', `#earthArc{${vars.join(';')}}`);
    const litClip = host.querySelector('.earth-arc__moon-light-clip');
    if (litClip) {
      const f = sky.moonIllumination;
      const w = Math.max(0.001, 34 * Math.abs(2 * f - 1));
      const shape = `M50 16 A34 34 0 0 1 50 84 A${w.toFixed(3)} 34 0 0 ${f >= 0.5 ? 1 : 0} 50 16 Z`;
      const turn = `rotate(${EarthGlobe.moonLightAngle(arc.basis, sky.moon.direction, sky.sunFromMoon).toFixed(2)} 50 50)`;
      litClip.setAttribute('d', shape);
      litClip.setAttribute('transform', turn);
    }
    this._paintDaylightEarth();
    EarthGlobe.render(this.$('earthCanvas'), arc.basis, sky.sun.direction, host.querySelector('[data-earth-image-note]'), sky.moon.direction);
  },
});
