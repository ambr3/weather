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

    const clocksBar = this._clockCard(this._tz, this.$('earthArc')?.querySelector('.earth-arc__clocks')?.open);

    const arcHost = this.$('earthArc');
    const arcSec = this.$('earthArcSection');
    if (arcHost) {
      if (arcSec) arcSec.classList.remove('hidden');
      arcHost.innerHTML = `
      ${located && this._arc.basis ? `<section class="earth-arc sky-card" data-earth-page="globe">
      <h2 class="hourly-later__title">Globe</h2>
      <div class="sky-card__body">
        <div class="current-weather__arc" aria-hidden="true">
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
        <div class="sky-card__read" data-earth-sun></div>
      </div>
      <p class="earth-arc__caption earth-arc__asset-note" data-earth-image-note></p>
      </section>
      <section class="earth-arc sky-card sky-card--sun" data-earth-page="daylight">
      <h2 class="hourly-later__title">Sun times</h2>
      ${this._daylightMarkup(clocksBar)}
      </section>
      <section class="earth-arc sky-card" data-earth-page="moon">
      <h2 class="hourly-later__title">Moon</h2>
      ${this._moonMarkup()}
      </section>`
        : `<section class="earth-arc sky-card"><h2 class="hourly-later__title">Sun &amp; Moon</h2><p class="earth-arc__caption">${located ? 'Earth image unavailable' : 'Search for a place to show its globe and sky.'}</p></section>`}
      ${located && !this._tz ? '<p class="earth-arc__caption">Times shown in UTC</p>' : ''}`;
      this._bindDaylight(arcHost);
      this._bindMoon(arcHost);
    }

    this.startLiveClock(now, sky);
  },

  _clockCard(tz, open) {
    const changes = Utils.getClockChanges(tz);
    if (!changes) return '';
    const arrow = '<svg class="earth-arc__clocks-arrow" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg>';
    const start = `<details class="detail-box earth-arc__clocks"${open ? ' open' : ''}><summary class="earth-arc__clocks-title"><span>Clock Changes</span>${arrow}</summary>`;
    if (!changes.observes) {
      return `${start}<p>No daylight-saving clock changes here.</p></details>`;
    }
    const now = Date.now();
    let year = changes.year;
    const rows = [];
    while (rows.length < 10 && year < changes.year + 12) {
      const item = Utils.getClockChanges(tz, year);
      const dates = [];
      if (item?.summer && item.summerAt > now) dates.push(item.summer);
      if (item?.winter && item.winterAt > now) dates.push(item.winter);
      if (dates.length) rows.push(`<div class="earth-arc__clock-row"><span>${year}</span><strong>${dates.map((d) => this._esc(d.replace(` ${year}`, ''))).join(' · ')}</strong></div>`);
      year += 1;
    }
    return `${start}
      <p class="earth-arc__clocks-note">Next 10 years</p>
      ${rows.join('')}
    </details>`;
  },

  _renderEarthFacts(arc, key, host) {
    const { daily } = arc;
    const cell = (label, value) => value
      ? `<div class="earth-arc__row"><dt>${label}</dt><dd>${this._esc(value)}</dd></div>`
      : '';
    const i = Array.isArray(daily.time) ? daily.time.indexOf(key) : -1;
    const sunshine = daily.sunshine_duration?.[i];
    const uv = daily.uv_index_max?.[i];
    const uvLevel = Number.isFinite(uv) ? Utils.getUVLevel(uv) : null;
    const body = cell('Sunshine', Number.isFinite(sunshine) ? Utils.formatDuration(sunshine) : null)
      + cell(`UV high${uvLevel ? ` · ${this._esc(uvLevel.label)}` : ''}`, Number.isFinite(uv) ? String(Math.round(uv)) : null);
    host.innerHTML = `<section class="earth-arc__panel earth-arc__panel--sun" aria-label="Sun">
      <div class="earth-arc__panel-head">
        <img class="earth-arc__panel-image earth-arc__panel-image--sun" src="./assets/icons/globe-sun.png" alt="" width="40" height="40">
        <div><h3 class="earth-arc__group-title">Sun</h3><p class="earth-arc__panel-note"><span data-earth-field="sun">—</span></p></div>
      </div>${body ? `<dl class="earth-arc__list">${body}</dl>` : ''}</section>`;
  },

  _updateEarthCard(arc, sky, now) {
    const host = this.$('earthArc');
    if (!host || !sky) return;
    const key = arc.calendar.key(now);
    if (arc.dayKey !== key) {
      const facts = host.querySelector('[data-earth-sun]');
      if (facts) this._renderEarthFacts(arc, key, facts);
      arc.dayKey = key;
      this._syncDaylight(host);
      this._syncMoon(host);
    }
    const set = (field, text) => {
      document.querySelectorAll(`[data-earth-field="${field}"]`).forEach((el) => {
        if (el.textContent !== text) el.textContent = text;
      });
    };
    set('sun', sky.sun.horizon >= 0 ? 'Above horizon' : 'Below horizon');
    const sunAngle = Math.round(sky.sun.altitude * 180 / Math.PI);
    set('sun-angle', `${sunAngle}°`);
    set('sun-angle-help', sunAngle < 0
      ? 'The Sun is below the horizon. The minus sign means below.'
      : 'How high the Sun is above the horizon.');
    const sunLine = document.querySelector('[data-earth-diagram="sun-line"]');
    if (sunLine) {
      const a = Math.max(-Math.PI / 2, Math.min(Math.PI / 2, sky.sun.altitude));
      const x = 16 + 28 * Math.cos(a);
      const y = 36 - 28 * Math.sin(a);
      const end = `${(16 + 14 * Math.cos(a)).toFixed(2)} ${(36 - 14 * Math.sin(a)).toFixed(2)}`;
      sunLine.setAttribute('x2', x.toFixed(2));
      sunLine.setAttribute('y2', y.toFixed(2));
      const sunDot = document.querySelector('[data-earth-diagram="sun"]');
      sunDot.setAttribute('cx', x.toFixed(2));
      sunDot.setAttribute('cy', y.toFixed(2));
      document.querySelector('[data-earth-diagram="sun-arc"]').setAttribute('d',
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
