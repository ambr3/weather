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
    const SUN_R = 42;
    const MOON_R = 36;
    const sky = located ? EarthSky.at(now, lat, lon) : null;
    const isDay = sky ? Number(sky.sun.horizon >= 0) : (c.is_day === 0 ? 0 : 1);
    this._arc = {
      lat, lon, located,
      tz: this._tz || 'UTC',
      calendar: located ? EarthSky.calendar(this._tz || 'UTC') : null,
      basis: located && typeof EarthGlobe !== 'undefined' ? EarthGlobe.basis(lat, lon) : null,
      daily: data.daily || {},
      dayKey: null,
      sunR: SUN_R,
      moonR: MOON_R,
      weatherCode: iconCode,
      isDay,
    };
    this._nowSummary = { isDay };

    const row = (label, value, field) => value
      ? `<div class="earth-arc__row"><dt>${this._esc(label)}</dt><dd${field ? ` data-earth-field="${field}"` : ''}>${this._esc(value)}</dd></div>`
      : '';
    const clockChanges = Utils.getClockChanges(this._tz);
    let clocksBar = '';
    if (clockChanges) {
      if (clockChanges.observes) {
        const summerRow = row('Summer', clockChanges.summer);
        const winterRow = row('Winter', clockChanges.winter);
        const clockRows = clockChanges.next === 'winter'
          ? `${winterRow}${summerRow}`
          : `${summerRow}${winterRow}`;
        clocksBar = `
          <section class="earth-arc__clocks" aria-label="Clock changes for this location">
            <h3 class="earth-arc__group-title">Clocks</h3>
            <dl class="earth-arc__list">
              ${clockRows}
            </dl>
          </section>`;
      } else {
        clocksBar = `
          <section class="earth-arc__clocks" aria-label="Clock changes for this location">
            <h3 class="earth-arc__group-title">Clocks</h3>
            <p class="earth-arc__clocks-note">No daylight-saving clock changes here.</p>
          </section>`;
      }
    }

    const arcHost = this.$('earthArc');
    const arcSec = this.$('earthArcSection');
    if (arcHost) {
      if (arcSec) arcSec.classList.remove('hidden');
      arcHost.innerHTML = `
      ${located && this._arc.basis ? `<div class="current-weather__arc" aria-hidden="true">
        <svg class="current-weather__arc-svg" viewBox="0 0 100 100" preserveAspectRatio="xMidYMid meet">
          <circle class="current-weather__orbit current-weather__orbit--sun" cx="50" cy="50" r="${SUN_R}" fill="none"/>
          <circle class="current-weather__orbit current-weather__orbit--moon" cx="50" cy="50" r="${MOON_R}" fill="none"/>
          <text class="current-weather__compass" x="50" y="24.5" text-anchor="middle" dominant-baseline="middle">N</text>
          <text class="current-weather__compass" x="50" y="77.5" text-anchor="middle" dominant-baseline="middle">S</text>
          <text class="current-weather__compass" x="76.5" y="51.2" text-anchor="middle" dominant-baseline="middle">E</text>
          <text class="current-weather__compass" x="23.5" y="51.2" text-anchor="middle" dominant-baseline="middle">W</text>
        </svg>
        <div class="current-weather__globe-stack">
          <canvas class="current-weather__globe-canvas" id="earthCanvas" width="240" height="240" aria-hidden="true"></canvas>
        </div>
        <div class="current-weather__arc-orb current-weather__arc-sun is-hidden">${WeatherIcons._sun()}</div>
        <div class="current-weather__arc-orb current-weather__arc-moon is-hidden">
          <svg viewBox="0 0 100 100" focusable="false">
            <circle class="earth-arc__moon-disc" cx="50" cy="50" r="34"/>
            <path class="earth-arc__moon-light"/>
          </svg>
        </div>
      </div>
      <p class="earth-arc__caption earth-arc__asset-note" data-earth-image-note></p>
      <p class="earth-arc__caption">Seen from space &middot; <span class="earth-arc__key earth-arc__key--you"></span> Selected place &middot; <span class="earth-arc__key earth-arc__key--sun"></span> Sun overhead<br>Dim icons are below the local horizon.</p>`
        : `<p class="earth-arc__caption">${located ? 'Earth image unavailable' : 'Search for a place to show its globe and sky.'}</p>`}
      ${located && !this._tz ? '<p class="earth-arc__caption">Times shown in UTC</p>' : ''}
      <div class="earth-arc__facts">
        ${located ? '<div class="earth-arc__panels" data-earth-facts></div>' : ''}
        ${clocksBar}
      </div>`;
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
    const crossings = ({ allDay, rises, sets }) => allDay
      ? row('Today', allDay === 'above' ? 'Above horizon all day' : 'Below horizon all day')
      : row('Rise', times(rises)) + row('Set', times(sets));
    const row = (label, value, field) => value
      ? `<div class="earth-arc__row"><dt>${label}</dt><dd${field ? ` data-earth-field="${field}"` : ''}>${this._esc(value)}</dd></div>`
      : '';
    const panel = (name, body) => `<section class="earth-arc__panel earth-arc__panel--${name.toLowerCase()}">
      <h3 class="earth-arc__group-title">${name}</h3><dl class="earth-arc__list">${body}</dl></section>`;
    const i = Array.isArray(daily.time) ? daily.time.indexOf(key) : -1;
    const sunshine = daily.sunshine_duration?.[i];
    const uv = daily.uv_index_max?.[i];
    const solar = daily.shortwave_radiation_sum?.[i];
    const uvLevel = Number.isFinite(uv) ? Utils.getUVLevel(uv) : null;
    const daylight = sun.allDay === 'above' ? 'All day' : Utils.formatDuration(sun.seconds);
    host.innerHTML = panel('Sun', crossings(sun) + row('Now', '—', 'sun')
      + row('Daylight', daylight)
      + row('Sunshine', Number.isFinite(sunshine) ? Utils.formatDuration(sunshine) : null)
      + row('UV high', Number.isFinite(uv) ? `${Math.round(uv)}${uvLevel ? ` · ${uvLevel.label}` : ''}` : null)
      + row('Solar', Number.isFinite(solar) ? `${Math.round(solar * 10) / 10} MJ/m²` : null))
      + panel('Moon', row('Phase', '—', 'phase') + crossings(moon) + row('Now', '—', 'moon'));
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
    }
    const set = (field, text) => {
      const el = host.querySelector(`[data-earth-field="${field}"]`);
      if (el && el.textContent !== text) el.textContent = text;
    };
    set('sun', sky.sun.horizon >= 0 ? 'Above horizon' : 'Below horizon');
    set('moon', sky.moon.horizon >= 0 ? 'Above horizon' : 'Below horizon');
    const percent = Math.max(0, Math.min(100, Math.round(sky.moonIllumination * 100)));
    set('phase', `${Utils.getMoonPhaseName(sky.cycle)} · ${percent}% lit`);
    if (!arc.basis) return;

    const vars = [];
    for (const [body, radius] of [['sun', arc.sunR], ['moon', arc.moonR]]) {
      const el = host.querySelector(`.current-weather__arc-${body}`);
      if (!el) continue;
      const { x, y, opacity } = EarthGlobe.ringPosition(arc.basis, sky[body].direction, radius);
      const below = sky[body].horizon < 0;
      el.classList.toggle('is-hidden', opacity === 0);
      el.classList.toggle('is-below', below);
      vars.push(`--${body}-x:${x.toFixed(3)}%`, `--${body}-y:${y.toFixed(3)}%`, `--${body}-fade:${opacity.toFixed(3)}`);
    }
    if (vars.length) Utils.dynCSS.set('orbs', `#earthArc{${vars.join(';')}}`);
    const lit = host.querySelector('.earth-arc__moon-light');
    if (lit) {
      const f = sky.moonIllumination;
      const w = Math.max(0.001, 34 * Math.abs(2 * f - 1));
      lit.setAttribute('d', `M50 16 A34 34 0 0 1 50 84 A${w.toFixed(3)} 34 0 0 ${f >= 0.5 ? 1 : 0} 50 16 Z`);
      lit.setAttribute('transform', `rotate(${EarthGlobe.moonLightAngle(arc.basis, sky.moon.direction, sky.sunFromMoon).toFixed(2)} 50 50)`);
    }
    EarthGlobe.render(this.$('earthCanvas'), arc.basis, sky.sun.direction, host.querySelector('[data-earth-image-note]'));
  },
});
