Object.assign(UI, {
  renderCurrentWeather(data, units) {
    if (!data || !data.current) return;
    const c = data.current;
    const d = data.daily || {};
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

    const todayKey = this._todayDateKey();
    const ti = (d.time && d.time.length) ? Math.max(0, d.time.indexOf(todayKey)) : 0;

    const sunrise = d.sunrise && d.sunrise[ti] ? Utils.formatTimeCompact(d.sunrise[ti], this._tz) : '—';
    const sunset = d.sunset && d.sunset[ti] ? Utils.formatTimeCompact(d.sunset[ti], this._tz) : '—';
    const moonrise = d.moonrise && d.moonrise[ti] ? Utils.formatTimeCompact(d.moonrise[ti], this._tz) : '—';
    const moonset = d.moonset && d.moonset[ti] ? Utils.formatTimeCompact(d.moonset[ti], this._tz) : '—';
    const phase = d.moon_phase && d.moon_phase[ti] != null ? d.moon_phase[ti] : null;
    const phaseName = phase != null ? Utils.getMoonPhaseName(phase) : '';
    const phaseIllum = phase != null ? `${Utils.getMoonIllumination(phase)}% lit` : '';

    const SUN_R = 42;
    const MOON_R = 36;
    const sunOrb = this._orbitFor(d.sunrise && d.sunrise[ti], d.sunset && d.sunset[ti], this._tz, SUN_R);
    let moonRiseIso = d.moonrise && d.moonrise[ti] ? d.moonrise[ti] : null;
    let moonSetIso = d.moonset && d.moonset[ti] ? d.moonset[ti] : null;
    let nextMoonRiseIso = d.moonrise && d.moonrise[ti + 1] ? d.moonrise[ti + 1] : null;
    let moonOrb = this._orbitFor(moonRiseIso, moonSetIso, this._tz, MOON_R, nextMoonRiseIso);
    // Open-Meteo sometimes omits both of today's limbs; fall back to tomorrow's rise.
    if (!moonOrb && nextMoonRiseIso) {
      moonRiseIso = nextMoonRiseIso;
      moonSetIso = null;
      nextMoonRiseIso = null;
      moonOrb = this._orbitFor(moonRiseIso, moonSetIso, this._tz, MOON_R, nextMoonRiseIso);
    }
    // Night mode follows the sun horizon, not the stale API is_day snapshot.
    const sunUp = sunOrb ? !sunOrb.below : null;
    const isDay = sunUp == null ? (c.is_day === 0 ? 0 : 1) : (sunUp ? 1 : 0);
    this._arc = {
      tz: this._tz,
      sunrise: d.sunrise && d.sunrise[ti],
      sunset: d.sunset && d.sunset[ti],
      moonrise: moonRiseIso,
      moonset: moonSetIso,
      nextMoonrise: nextMoonRiseIso,
      sunR: SUN_R,
      moonR: MOON_R,
      weatherCode: iconCode,
      isDay,
    };

    this._nowSummary = { isDay };

    const daylight = d.daylight_duration && d.daylight_duration[ti] != null
      ? Utils.formatDuration(d.daylight_duration[ti]) : null;
    const sunshine = d.sunshine_duration && d.sunshine_duration[ti] != null
      ? Utils.formatDuration(d.sunshine_duration[ti]) : null;
    const uvRaw = d.uv_index_max && d.uv_index_max[ti] != null ? d.uv_index_max[ti] : null;
    const uvInfo = uvRaw != null ? Utils.getUVLevel(uvRaw) : null;
    const uvLabel = uvRaw != null ? `${Math.round(uvRaw)}${uvInfo ? ` · ${uvInfo.label}` : ''}` : null;
    const solarSum = d.shortwave_radiation_sum && d.shortwave_radiation_sum[ti] != null
      ? `${Math.round(d.shortwave_radiation_sum[ti] * 10) / 10} MJ/m²` : null;
    const sunStatus = sunOrb ? (sunOrb.below ? 'Below horizon' : 'Above horizon') : null;
    const moonStatus = moonOrb ? (moonOrb.below ? 'Below horizon' : 'Above horizon') : null;
    const phaseLine = [phaseName, phaseIllum].filter(Boolean).join(' · ');

    const row = (label, value) => (
      value
        ? `<div class="earth-arc__row"><dt>${this._esc(label)}</dt><dd>${this._esc(value)}</dd></div>`
        : ''
    );
    const panel = (title, rowsHtml, tone = '') => {
      if (!rowsHtml) return '';
      return `
        <section class="earth-arc__panel${tone ? ` earth-arc__panel--${tone}` : ''}">
          <h3 class="earth-arc__group-title">${this._esc(title)}</h3>
          <dl class="earth-arc__list">${rowsHtml}</dl>
        </section>`;
    };

    const sunRise = sunrise !== '—' ? sunrise : null;
    const sunSet = sunset !== '—' ? sunset : null;
    const moonRise = moonrise !== '—' ? moonrise : null;
    const moonSet = moonset !== '—' ? moonset : null;
    const sunPanel = panel('Sun', [
      row('Rise', sunRise),
      row('Set', sunSet),
      row('Now', sunStatus),
      row('Daylight', daylight),
      row('Sunshine', sunshine),
      row('UV high', uvLabel),
      row('Solar', solarSum),
    ].join(''), 'sun');
    const moonPanel = panel('Moon', [
      row('Phase', phaseLine),
      row('Rise', moonRise),
      row('Set', moonSet),
      row('Now', moonStatus),
    ].join(''), 'moon');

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
      <div class="current-weather__arc" aria-hidden="true">
        <svg class="current-weather__arc-svg" viewBox="0 0 100 100" preserveAspectRatio="xMidYMid meet">
          <circle class="current-weather__orbit current-weather__orbit--sun" cx="50" cy="50" r="${SUN_R}" fill="none"/>
          <circle class="current-weather__orbit current-weather__orbit--moon" cx="50" cy="50" r="${MOON_R}" fill="none"/>
          <line class="current-weather__horizon" x1="1" y1="50" x2="99" y2="50"/>
          <text class="current-weather__horizon-label" x="50" y="47.2" text-anchor="middle" dominant-baseline="middle">Horizon</text>
          <text class="current-weather__compass" id="earthMarkN" x="50" y="77.5" text-anchor="middle" dominant-baseline="middle">N</text>
          <text class="current-weather__compass" id="earthMarkS" x="50" y="24.5" text-anchor="middle" dominant-baseline="middle">S</text>
          <text class="current-weather__compass" id="earthMarkE" x="23.5" y="51.2" text-anchor="middle" dominant-baseline="middle">E</text>
          <text class="current-weather__compass" id="earthMarkW" x="76.5" y="51.2" text-anchor="middle" dominant-baseline="middle">W</text>
        </svg>
        <div class="current-weather__underworld" aria-hidden="true"></div>
        <div class="current-weather__globe-stack" id="earthDisc">
          <img class="current-weather__globe current-weather__globe--night" src="./assets/icons/earth-globe-night.jpg" alt="" width="208" height="208" decoding="async">
          <img class="current-weather__globe current-weather__globe--day" src="./assets/icons/earth-globe-day.jpg" alt="" width="208" height="208" decoding="async">
          <span class="current-weather__globe-lit" aria-hidden="true"></span>
          <span class="current-weather__globe-terminator" aria-hidden="true"></span>
          <span class="current-weather__globe-bloom" aria-hidden="true"></span>
        </div>
        <div class="current-weather__arc-orb current-weather__arc-sun${sunOrb && sunOrb.below ? ' is-below' : ''}${sunOrb ? '' : ' is-hidden'}">${WeatherIcons._sun()}</div>
        <div class="current-weather__arc-orb current-weather__arc-moon${moonOrb && moonOrb.below ? ' is-below' : ''}${moonOrb ? '' : ' is-hidden'}">${WeatherIcons._moon()}</div>
      </div>
      ${(sunPanel || moonPanel || clocksBar) ? `
      <div class="earth-arc__facts">
        <div class="earth-arc__panels">
          ${sunPanel}${moonPanel}
        </div>
        ${clocksBar}
      </div>` : ''}`;
    }

    this._syncEarthOrientation(isDay === 0);
    this._setOrbPositions(sunOrb, moonOrb);
    this.startLiveClock();
  },
});
