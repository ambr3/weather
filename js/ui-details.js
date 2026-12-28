Object.assign(UI, {
  _detailGaugeSvg(id, pct, { fill = false, stops = [], wide = false, tickPct = null, labels = null } = {}) {
    if (pct == null || !Number.isFinite(Number(pct))) return '';
    const clamped = Math.max(0, Math.min(100, Number(pct)));
    const W = wide ? 280 : 200;
    const H = 12;
    const trackY = 3.5;
    const trackH = 5;
    const rx = 2.5;
    const dotX = Math.max(5, Math.min(W - 5, (clamped / 100) * W));
    const gradStops = stops.map(([off, col]) => `<stop offset="${off}%" stop-color="${col}"/>`).join('');
    const fillW = Math.max(5, (clamped / 100) * W);
    const barRect = fill
      ? `<rect x="0" y="${trackY}" width="${fillW.toFixed(1)}" height="${trackH}" rx="${rx}" fill="url(#dg-${id})"/>`
      : `<rect x="0" y="${trackY}" width="${W}" height="${trackH}" rx="${rx}" fill="url(#dg-${id})"/>`;
    const tick = tickPct != null
      ? `<line class="detail-gauge__tick" x1="${((tickPct / 100) * W).toFixed(1)}" y1="2" x2="${((tickPct / 100) * W).toFixed(1)}" y2="10"/>`
      : '';
    const scaleRow = labels
      ? `<div class="detail-gauge__labels"><span>${this._esc(labels[0])}</span><span>${this._esc(labels[1])}</span></div>`
      : '';
    return `<div class="detail-gauge${wide ? ' detail-gauge--wide' : ''}" aria-hidden="true">
      <svg class="detail-gauge__svg" viewBox="0 0 ${W} ${H}">
        <defs><linearGradient id="dg-${id}" x1="0" y1="0" x2="1" y2="0">${gradStops}</linearGradient></defs>
        <rect class="detail-gauge__track" x="0" y="${trackY}" width="${W}" height="${trackH}" rx="${rx}"/>
        ${barRect}
        ${tick}
        <circle class="detail-gauge__dot" cx="${dotX.toFixed(1)}" cy="${(H / 2).toFixed(1)}" r="4"/>
      </svg>
      ${scaleRow}
    </div>`;
  },

  renderDetailBoxes(data, aq, units) {
    this._lastWeather = data;
    this._lastAQ = aq;
    this._lastUnits = units;
    const container = this.$('detailGrid');
    if (!container || !data || !data.current) return;

    const c = data.current;
    const d = data.daily || {};
    const todayKey = this._todayDateKey();
    const todayIdx = Array.isArray(d.time) ? d.time.indexOf(todayKey) : -1;

    const precipNow = c.precipitation === 0 ? (units === 'imperial' ? '0 in' : '0 mm')
      : (Utils.formatPrecip(c.precipitation, units) || '—');
    const outlook = (d.time && d.time[todayIdx]) ? this.dayOutlook(d.time[todayIdx], d, data.hourly) : null;
    const popToday = outlook ? outlook.pop : null;
    const precipSub = [];
    if (popToday != null) precipSub.push(`${popToday}% chance ${outlook.overnight ? 'tonight' : 'today'}`);
    const shown = outlook && outlook.shown;
    if (shown && shown.word === 'snow' && shown.snow > 0) {
      const snowLabel = Utils.formatSnow(shown.snow, units);
      if (snowLabel) precipSub.push(`${snowLabel} snow`);
    } else if (shown && (shown.word === 'rain' || shown.word === 'drizzle' || shown.word === 'thunder') && shown.precip > 0) {
      const rainLabel = Utils.formatPrecip(shown.precip, units);
      if (rainLabel) precipSub.push(`${rainLabel} ${shown.word}`);
    }

    const uv = d.uv_index_max && d.uv_index_max[todayIdx] != null ? d.uv_index_max[todayIdx] : null;
    const uvClear = d.uv_index_clear_sky_max && d.uv_index_clear_sky_max[todayIdx] != null ? d.uv_index_clear_sky_max[todayIdx] : null;
    const uvInfo = uv != null ? Utils.getUVLevel(uv) : null;

    const humidity = c.relative_humidity_2m != null && Number.isFinite(Number(c.relative_humidity_2m)) ? Math.round(Number(c.relative_humidity_2m)) : null;
    const pressure = c.surface_pressure != null && Number.isFinite(Number(c.surface_pressure)) ? Number(c.surface_pressure) : null;
    const pressureMsl = c.pressure_msl != null && Number.isFinite(Number(c.pressure_msl)) ? Number(c.pressure_msl) : null;
    const dewPoint = c.dew_point_2m != null ? Utils.formatTemp(c.dew_point_2m, units) : '—';

    const humGauge = humidity != null
      ? this._detailGaugeSvg('hum', humidity, {
        fill: true,
        stops: [[0, '#38BDF8'], [100, '#0284C7']],
      })
      : '';
    const uvGauge = uv != null
      ? this._detailGaugeSvg('uv', (uv / 11) * 100, {
        stops: [[0, '#4CAF50'], [27, '#FACC15'], [55, '#F97316'], [78, '#EF4444'], [100, '#A855F7']],
      })
      : '';
    const pressRef = pressureMsl != null ? pressureMsl : pressure;
    const pressGauge = pressRef != null
      ? this._detailGaugeSvg('press', ((pressRef - 970) / (1045 - 970)) * 100, {
        stops: [[0, '#38BDF8'], [55, '#94A3B8'], [100, '#F59E0B']],
        tickPct: ((1013 - 970) / (1045 - 970)) * 100,
        labels: ['Low', 'High'],
      })
      : '';

    const pressValStr = pressureMsl != null
      ? Utils.formatPressure(pressureMsl, UI.pressUnit)
      : (pressure != null ? Utils.formatPressure(pressure, UI.pressUnit) : '—');
    const conditions = [
      { label: 'Precip', icon: this._metricIcon('precip'), value: precipNow, sub: precipSub.length ? precipSub.join(' · ') : 'Forecast chance unavailable' },
      { label: 'Humidity', icon: this._metricIcon('humidity'), value: humidity != null ? `${humidity}%` : '—', gauge: humGauge, sub: `Dew point ${dewPoint}` },
      { label: 'UV today', icon: this._metricIcon('uv'), value: uv != null ? `<span class="uv-badge tone-${uvInfo.tone}">${Math.round(uv)}</span>` : '—', gauge: uvGauge, sub: uv != null ? `Day's high · ${uvInfo.label}${uvClear != null ? ` · clear sky ${Math.round(uvClear)}` : ''}` : 'Not available' },
      { label: 'Visibility', icon: this._metricIcon('visibility'), value: Utils.formatVisibility(c.visibility, UI.visUnit), sub: 'Current visibility' },
      { label: 'Pressure', icon: this._metricIcon('pressure'), value: pressValStr, gauge: pressGauge, sub: pressureMsl != null && pressure != null ? `MSL ${Utils.formatPressure(pressureMsl, UI.pressUnit)} · Surface ${Utils.formatPressure(pressure, UI.pressUnit)}` : 'Atmospheric pressure · tap to toggle', id: 'pressureBox', ariaLabel: `Pressure ${pressValStr}, activate to switch units` },
    ];

    const cape = c.cape != null && Number.isFinite(Number(c.cape)) ? Math.round(Number(c.cape)) : null;
    if (cape != null) {
      let capeInfo;
      if (cape < 300) capeInfo = { label: 'Very low', tone: 'good' };
      else if (cape < 1000) capeInfo = { label: 'Low', tone: 'good' };
      else if (cape < 2000) capeInfo = { label: 'Moderate', tone: 'moderate' };
      else if (cape < 3000) capeInfo = { label: 'High', tone: 'high' };
      else capeInfo = { label: 'Very high', tone: 'extreme' };
      conditions.push({ label: 'Atmospheric instability', icon: this._metricIcon('bolt'), value: `<span class="tone-${capeInfo.tone}">${capeInfo.label}</span>`, sub: `CAPE ${cape} J/kg · not a storm warning` });
    }

    const aqC = aq && aq.current;
    let aqiBlock = `
      <div class="conditions-item conditions-item--wide conditions-item--empty">
        <span class="conditions-item__label"><span class="conditions-item__icon">${this._metricIcon('aqi')}</span>Air Quality</span>
        <span class="conditions-item__sub">Not available</span>
      </div>
    `;
    if (aqC && (aqC.european_aqi != null || aqC.us_aqi != null)) {
      const isEU = aqC.european_aqi != null;
      const rawAqi = isEU ? aqC.european_aqi : aqC.us_aqi;
      const aqi = rawAqi != null ? Math.round(Number(rawAqi)) : null;
      const aqLevel = aqi != null && Number.isFinite(aqi) ? Utils.getAQILevel(aqi, isEU ? 'eu' : 'us') : null;
      const chips = [
        ['PM2.5', aqC.pm2_5], ['PM10', aqC.pm10], ['NO₂', aqC.nitrogen_dioxide],
        ['O₃', aqC.ozone], ['SO₂', aqC.sulphur_dioxide], ['CO', aqC.carbon_monoxide],
      ].filter(([, v]) => v != null && Number.isFinite(Number(v))).map(([label, v]) =>
        `<span class="detail-box__chip">${label} ${Math.round(Number(v))}</span>`
      ).join('');
      const aqiMax = isEU ? 100 : 200;
      const aqiGauge = aqi != null && Number.isFinite(aqi)
        ? this._detailGaugeSvg('aqi', (aqi / aqiMax) * 100, {
          wide: true,
          stops: [[0, '#4CAF50'], [22, '#8BC34A'], [45, '#FACC15'], [68, '#F97316'], [85, '#EF4444'], [100, '#9C27B0']],
        })
        : '';
      aqiBlock = `
        <div class="conditions-item conditions-item--wide">
          <span class="conditions-item__label"><span class="conditions-item__icon">${this._metricIcon('aqi')}</span>Air Quality · ${isEU ? 'European' : 'US'} AQI</span>
          <span class="conditions-item__value">${aqLevel ? `<span class="uv-badge tone-${aqLevel.tone}">${aqi}</span> <span class="tone-${aqLevel.tone}">${aqLevel.label}</span>` : '<span class="uv-badge">—</span>'}</span>
          ${aqiGauge}
          <div class="conditions-item__chips">${chips}</div>
        </div>
      `;
    }

    const pollenTypes = aqC ? [
      ['Alder', aqC.alder_pollen], ['Birch', aqC.birch_pollen], ['Grass', aqC.grass_pollen],
      ['Mugwort', aqC.mugwort_pollen], ['Olive', aqC.olive_pollen], ['Ragweed', aqC.ragweed_pollen],
    ] : [];
    const pollenPresent = pollenTypes.filter(([, v]) => v != null && Number.isFinite(Number(v)));
    let pollenBlock = `
      <div class="conditions-item conditions-item--wide conditions-item--empty">
        <span class="conditions-item__label"><span class="conditions-item__icon">${this._metricIcon('pollen')}</span>Pollen</span>
        <span class="conditions-item__sub">Not available</span>
      </div>
    `;
    if (pollenPresent.length && !pollenPresent.some(([, v]) => v > 0)) {
      pollenBlock = `
      <div class="conditions-item conditions-item--wide">
        <span class="conditions-item__label"><span class="conditions-item__icon">${this._metricIcon('pollen')}</span>Pollen</span>
        <span class="conditions-item__value"><span class="tone-good">Low</span></span>
        <span class="conditions-item__sub">Little to no pollen</span>
      </div>
    `;
    } else if (pollenPresent.length && pollenPresent.some(([, v]) => v > 0)) {
      const top = [...pollenPresent].sort((a, b) => b[1] - a[1]);
      const pLevel = Utils.getPollenLevel(top[0][1]);
      const bars = top.slice(0, 3).map(([label, v]) => {
        const rowLevel = Utils.getPollenLevel(v);
        const pct = Math.max(0, Math.min(100, Math.round(v)));
        const w = v > 0 ? Math.max(5, Math.round(pct / 5) * 5) : 0;
        return `
          <div class="pollen-row">
            <span class="pollen-row__label">${label}</span>
            <span class="pollen-row__bar"><span class="pollen-row__fill pollen-w-${w} tone-${rowLevel.tone}"></span></span>
            <span class="pollen-row__value">${Math.round(v)}</span>
          </div>
        `;
      }).join('');
      pollenBlock = `
        <div class="conditions-item conditions-item--wide">
          <span class="conditions-item__label"><span class="conditions-item__icon">${this._metricIcon('pollen')}</span>Pollen</span>
          <span class="conditions-item__value"><span class="tone-${pLevel.tone}">${pLevel.label}</span></span>
          <span class="conditions-item__sub">${top[0][0]} is highest · grains/m³</span>
          <div class="pollen-bars">${bars}</div>
          <div class="pollen-legend">Low &lt;5 · Moderate 5–29 · High 30–99 · Very High 100+</div>
        </div>
      `;
    }

    const conditionsGrid = conditions.map((s) => `
      <div class="conditions-item${s.id ? ' conditions-item--press' : ''}"${s.id ? ` id="${s.id}" role="button" tabindex="0" aria-label="${this._esc(s.ariaLabel || 'Toggle pressure units')}"` : ''}>
        <span class="conditions-item__label">${s.icon ? `<span class="conditions-item__icon">${s.icon}</span>` : ''}${s.label}</span>
        <span class="conditions-item__value">${s.value}</span>
        ${s.gauge || ''}
        <span class="conditions-item__sub">${s.sub || ''}${s.id ? `<span class="conditions-item__swap" title="Tap to toggle pressure units">${this._metricIcon('swap')}</span>` : ''}</span>
      </div>
    `).join('');

    container.innerHTML = `
      <div class="detail-grid">
        <div class="detail-box detail-box--conditions">
          <div class="conditions-grid">
            ${conditionsGrid}
            ${aqiBlock}
            ${pollenBlock}
          </div>
        </div>
      </div>`;
    const detailSec = this.$('detailSection');
    if (detailSec) detailSec.classList.remove('hidden');
    container.classList.remove('hidden');

    const pressBox = document.getElementById('pressureBox');
    if (pressBox) {
      const togglePress = (refocus) => {
        UI.pressUnit = UI.pressUnit === 'inHg' ? 'hPa' : 'inHg';
        Utils.safeSet('pressUnit', UI.pressUnit);
        UI.renderDetailBoxes(UI._lastWeather, UI._lastAQ, UI._lastUnits);
        if (UI._hourly) UI.selectHourly(UI._selectedHourIdx || 0);
        if (refocus) {
          const next = document.getElementById('pressureBox');
          if (next) next.focus();
        }
      };
      pressBox.addEventListener('click', () => togglePress(false));
      pressBox.addEventListener('keydown', (e) => {
        if (e.key !== 'Enter' && e.key !== ' ') return;
        e.preventDefault();
        togglePress(true);
      });
    }
  },

  renderWindCompass(lat, lon, windLabel, windDir, gustLabel, todayWind) {
    const container = this.$('compassContainer');
    const section = this.$('compassSection');
    const windSec = this.$('windSection');
    if (!container || !section) return;

    if (windSec) windSec.classList.remove('hidden');
    section.classList.remove('hidden');

    const dirDeg = windDir != null && Number.isFinite(Number(windDir))
      ? Math.round(((Number(windDir) % 360) + 360) % 360)
      : null;
    const fromDir = dirDeg != null ? Utils.getWindDirection(dirDeg, true) : null;
    const toDeg = dirDeg != null ? (dirDeg + 180) % 360 : null;
    const toDir = toDeg != null ? Utils.getWindDirection(toDeg, true) : null;

    const point = (deg, radius) => {
      const r = (deg * Math.PI) / 180;
      return `${(50 + Math.sin(r) * radius).toFixed(2)},${(50 - Math.cos(r) * radius).toFixed(2)}`;
    };
    const radial = (deg, outer, inner) => `M${point(deg, outer)}L${point(deg, inner)}`;

    let knurling = '';
    for (let d = 0; d < 360; d += 3) knurling += radial(d, 48.9, 47.5);
    const ticks = [];
    for (let d = 0; d < 360; d += 5) {
      const cardinal = d % 90 === 0;
      const major = !cardinal && d % 30 === 0;
      const mid = !cardinal && !major && d % 10 === 0;
      const len = cardinal ? 2.8 : major ? 2.4 : mid ? 1.7 : 1;
      ticks.push(
        `<path class="weather-compass__tick${cardinal ? ' weather-compass__tick--cardinal' : ''}"` +
        ` d="${radial(d, 44.8, 44.8 - len)}" stroke-width="${cardinal ? 1 : major ? 0.65 : 0.35}"` +
        ` opacity="${cardinal ? 1 : major ? 0.9 : mid ? 0.65 : 0.4}" stroke-linecap="round"/>`
      );
    }

    // Faceted compass rose: small points sit behind the eight main points.
    const rosePoint = (d, length, width, kind) => {
      const tip = point(d, length);
      const left = point(d - 90, width);
      const right = point(d + 90, width);
      return `<g class="weather-compass__star weather-compass__star--${kind}">` +
        `<polygon class="weather-compass__facet-light" points="50,50 ${left} ${tip}"/>` +
        `<polygon class="weather-compass__facet-dark" points="50,50 ${tip} ${right}"/>` +
        `</g>`;
    };
    const rose = [];
    for (let d = 22.5; d < 360; d += 45) rose.push(rosePoint(d, 19, 3.2, 'minor'));
    for (let d = 45; d < 360; d += 90) rose.push(rosePoint(d, 25, 4.8, 'middle'));
    for (let d = 0; d < 360; d += 90) rose.push(rosePoint(d, 32.5, 6.4, 'major'));

    const cardinals = [0, 45, 90, 135, 180, 225, 270, 315].map((d) => {
      const r = (d * Math.PI) / 180;
      const major = d % 90 === 0;
      const label = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'][d / 45];
      const x = 50 + Math.sin(r) * 37.4;
      const y = 50 - Math.cos(r) * 37.4;
      const north = label === 'N';
      return `<text class="weather-compass__label${north ? ' weather-compass__label--n' : major ? ' weather-compass__label--major' : ''}"` +
        ` x="${x.toFixed(2)}" y="${(y + 0.15).toFixed(2)}" text-anchor="middle" dominant-baseline="central"` +
        ` font-size="${north ? 7.6 : major ? 6.6 : 3.9}" font-weight="${north ? 800 : major ? 700 : 600}">${label}</text>`;
    }).join('');

    const windFlow = dirDeg != null
      ? `<g transform="rotate(${toDeg} 50 50)" clip-path="url(#compassClip)" aria-hidden="true">
           <path class="weather-compass__flow" d="M29 80 C21 65 34 57 29 43 C26 34 28 25 33 17"/>
           <path class="weather-compass__flow" d="M24 66 C19 57 24 51 23 43"/>
           <path class="weather-compass__flow" d="M71 80 C63 65 76 57 71 43 C68 34 70 25 75 17"/>
           <path class="weather-compass__flow" d="M77 66 C72 57 77 51 76 43"/>
         </g>`
      : '';

    const arrow = dirDeg != null
      ? `<g transform="rotate(${toDeg} 50 50)">
           <path class="weather-compass__bearing" d="M${point(-9, 45.3)} A45.3 45.3 0 0 1 ${point(9, 45.3)}"/>
         </g>
         <g class="weather-compass__needle" transform="rotate(${toDeg} 50 50)">
           <polygon class="weather-compass__tail-light" points="50,50 46.8,50 50,72"/>
           <polygon class="weather-compass__tail-dark" points="50,50 50,72 53.2,50"/>
           <polygon class="weather-compass__shaft-light" points="50,27 47.8,50 50,50"/>
           <polygon class="weather-compass__shaft-dark" points="50,27 50,50 52.2,50"/>
           <polygon class="weather-compass__head" points="50,18 50,30 44,33.2"/>
           <polygon class="weather-compass__head weather-compass__head--dark" points="50,18 56,33.2 50,30"/>
         </g>`
      : '';

    const safeWind = this._esc(windLabel || 'Wind —');
    const safeGust = gustLabel ? this._esc(gustLabel) : '';
    const safeToday = todayWind ? {
      maxGust: todayWind.maxGust ? this._esc(todayWind.maxGust) : '',
      maxWind: todayWind.maxWind ? this._esc(todayWind.maxWind) : '',
      minWind: todayWind.minWind ? this._esc(todayWind.minWind) : '',
      prevailing: todayWind.prevailing ? this._esc(todayWind.prevailing) : '',
    } : null;

    container.innerHTML = `
      <div class="weather-compass">
        <div class="weather-compass__wind">
          <span class="weather-compass__wind-speed">${safeWind}</span>
          ${safeGust ? `<span class="weather-compass__gust">Gusts ${safeGust}</span>` : ''}
          ${dirDeg != null ? `<span class="weather-compass__wind-dir">From ${this._esc(fromDir)} · Toward ${this._esc(toDir)}</span>` : ''}
        </div>
        <div class="weather-compass__rose">
          <svg viewBox="0 0 100 100" class="weather-compass__svg" role="img"
               aria-label="${dirDeg != null ? this._esc(`Wind from ${fromDir}, blowing toward ${toDir}`) : 'Wind direction not available'}">
            <defs>
              <radialGradient id="compassFace" cx="38%" cy="30%" r="75%">
                <stop offset="0%" class="weather-compass__face-1"/>
                <stop offset="55%" class="weather-compass__face-2"/>
                <stop offset="100%" class="weather-compass__face-3"/>
              </radialGradient>
              <linearGradient id="compassBezel" x1="0" y1="0" x2="1" y2="1">
                <stop offset="0%" stop-color="#f6d3a4"/>
                <stop offset="16%" stop-color="#b8753d"/>
                <stop offset="32%" stop-color="#70401f"/>
                <stop offset="48%" stop-color="#e8ac70"/>
                <stop offset="62%" stop-color="#f4ce9e"/>
                <stop offset="78%" stop-color="#9d5b2e"/>
                <stop offset="100%" stop-color="#d99a5c"/>
              </linearGradient>
              <linearGradient id="compassInnerRim" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stop-color="#000" stop-opacity="0.65"/>
                <stop offset="100%" stop-color="#000" stop-opacity="0.15"/>
              </linearGradient>
              <radialGradient id="compassShade" cx="50%" cy="50%" r="50%">
                <stop offset="72%" stop-color="#000" stop-opacity="0"/>
                <stop offset="100%" class="weather-compass__shade"/>
              </radialGradient>
              <linearGradient id="compassGlass" x1="0" y1="0" x2="0.3" y2="1">
                <stop offset="0%" stop-color="#fff" stop-opacity="0.13"/>
                <stop offset="100%" stop-color="#fff" stop-opacity="0"/>
              </linearGradient>
              <linearGradient id="compassFlow" gradientUnits="userSpaceOnUse" x1="0" y1="90" x2="0" y2="10">
                <stop offset="0%" stop-color="#e08a3c" stop-opacity="0"/>
                <stop offset="35%" stop-color="#e08a3c" stop-opacity="0.32"/>
                <stop offset="75%" stop-color="#e8a15e" stop-opacity="0.55"/>
                <stop offset="100%" stop-color="#e08a3c" stop-opacity="0"/>
              </linearGradient>
              <radialGradient id="compassPivot" cx="35%" cy="28%" r="75%">
                <stop offset="0%" stop-color="#fff0d5"/>
                <stop offset="35%" stop-color="#efb77c"/>
                <stop offset="70%" stop-color="#c77c3d"/>
                <stop offset="100%" stop-color="#70401f"/>
              </radialGradient>
              <linearGradient id="compassRoseLight" gradientUnits="userSpaceOnUse" x1="20" y1="18" x2="80" y2="82">
                <stop offset="0%" class="weather-compass__rose-light-1"/>
                <stop offset="100%" class="weather-compass__rose-light-2"/>
              </linearGradient>
              <clipPath id="compassClip"><circle cx="50" cy="50" r="32.8"/></clipPath>
            </defs>
            <circle cx="50" cy="50" r="49.7" fill="#49301f"/>
            <circle cx="50" cy="50" r="49.3" fill="url(#compassBezel)"/>
            <path d="${knurling}" fill="none" stroke="#4b2c18" stroke-opacity="0.48" stroke-width="0.38"/>
            <circle cx="50" cy="50" r="47.1" fill="none" stroke="#ffe2bb" stroke-opacity="0.65" stroke-width="0.3"/>
            <circle cx="50" cy="50" r="46.5" fill="url(#compassInnerRim)" stroke="#5e3b23" stroke-width="0.4"/>
            <circle cx="50" cy="50" r="45.7" fill="url(#compassFace)"/>
            <circle cx="50" cy="50" r="45.7" fill="url(#compassShade)"/>
            <circle class="weather-compass__ring" cx="50" cy="50" r="41.4" fill="none"/>
            <circle class="weather-compass__ring" cx="50" cy="50" r="33.3" fill="none"/>
            <circle class="weather-compass__ring weather-compass__ring--fine" cx="50" cy="50" r="32.5" fill="none"/>
            <circle class="weather-compass__ring weather-compass__ring--fine" cx="50" cy="50" r="22" fill="none"/>
            ${ticks.join('')}
            <g aria-hidden="true">${rose.join('')}</g>
            ${windFlow}
            ${arrow}
            ${cardinals}
            <path d="M9 33 C17 10 36 4.5 50 4.5 C68 4.5 84 14 91 33 C73 17 29 17 9 33Z" fill="url(#compassGlass)" pointer-events="none"/>
            <polygon class="weather-compass__north" points="50,0.8 52.3,5.5 50,4.5 47.7,5.5"/>
            <circle cx="50" cy="50" r="4.4" fill="#000" opacity="0.22"/>
            <circle cx="50" cy="49.7" r="3.9" fill="url(#compassPivot)" stroke="#75451f" stroke-width="0.4"/>
            <circle cx="50" cy="49.7" r="2.3" fill="none" stroke="#fff0d5" stroke-opacity="0.6" stroke-width="0.35"/>
            <circle cx="50" cy="49.7" r="1.05" fill="#5d371e"/>
          </svg>
        </div>
        ${safeToday ? `
        <div class="weather-compass__today" aria-label="Today's wind detail">
          <span class="weather-compass__today-title">Today's wind</span>
          ${safeToday.maxGust ? `<span class="weather-compass__stat"><span class="weather-compass__stat-label">Gustiest</span><span class="weather-compass__stat-value">${safeToday.maxGust}</span></span>` : ''}
          ${safeToday.maxWind ? `<span class="weather-compass__stat"><span class="weather-compass__stat-label">Strongest</span><span class="weather-compass__stat-value">${safeToday.maxWind}</span></span>` : ''}
          ${safeToday.minWind ? `<span class="weather-compass__stat"><span class="weather-compass__stat-label">Calmest</span><span class="weather-compass__stat-value">${safeToday.minWind}</span></span>` : ''}
          ${safeToday.prevailing ? `<span class="weather-compass__stat"><span class="weather-compass__stat-label">Prevailing</span><span class="weather-compass__stat-value">From ${safeToday.prevailing}</span></span>` : ''}
        </div>` : ''}
      </div>
    `;
  },

  hideCompass() {
    const section = this.$('compassSection');
    const windSec = this.$('windSection');
    if (section) section.classList.add('hidden');
    if (windSec) windSec.classList.add('hidden');
  },

  // Day-row chance is the highest hourly chance from sunrise up to sunset,
  // switching to dusk-to-dawn on today after sunset. The daily maximum is a
  // fallback only when today's window has no hourly stamps at all, or when
  // a later day has no hourly chances — not when stamps exist with null pop.
  meaningfulDayPop(dateStr, daily, hourly) {
    const isToday = String(dateStr) === this._todayDateKey();
    let rise;
    let set;
    let nextRise;
    let dailyMax = null;
    if (daily && daily.time) {
      const idx = daily.time.indexOf(String(dateStr));
      if (idx >= 0) {
        rise = daily.sunrise && daily.sunrise[idx];
        set = daily.sunset && daily.sunset[idx];
        if (isToday) {
          const nextDate = Utils.nextDateKey(String(dateStr));
          nextRise = (daily.sunrise && daily.sunrise[idx + 1])
            || (nextDate ? `${nextDate}T06:00:00` : null);
        }
        if (daily.precipitation_probability_max) dailyMax = daily.precipitation_probability_max[idx];
      }
    }
    const span = Utils.windowMaxPop(dateStr, hourly, isToday ? Date.now() : null, this._tz, rise, set, nextRise);
    return Utils.resolveDayPop(span, dailyMax);
  },

  // Chance for the current hour. Current weather has no chance of its own,
  // so this is that hour's forecast chance, including when the amount is 0.
  _meaningfulNowPop(cur, hourly, startIdx) {
    if (!cur) return null;
    return this._meaningfulHourPop(hourly, startIdx);
  },

  // That hour's chance, including when the rain or snow amount is 0.
  _meaningfulHourPop(hourly, idx) {
    if (!hourly || idx == null || idx < 0) return null;
    const prob = hourly.precipitation_probability ? hourly.precipitation_probability[idx] : null;
    if (prob == null || prob <= 0) return null;
    return Math.round(prob);
  },

  // Day row and day modal: the icon on the most daylight hours (sunrise to
  // sunset), switching to dusk-to-dawn on today after sunset.
  dayOutlook(dateStr, daily, hourly) {
    if (!daily || !daily.time || dateStr == null) return null;
    const idx = daily.time.indexOf(String(dateStr));
    if (idx < 0) return null;
    const pop = this.meaningfulDayPop(dateStr, daily, hourly);
    const isToday = String(dateStr) === this._todayDateKey();
    const nowMs = isToday ? Date.now() : null;
    const rise = daily.sunrise && daily.sunrise[idx];
    const set = daily.sunset && daily.sunset[idx];
    const nextDate = Utils.nextDateKey(String(dateStr));
    const nextRise = isToday
      ? ((daily.sunrise && daily.sunrise[idx + 1]) || (nextDate ? `${nextDate}T06:00:00` : null))
      : null;
    const overnight = !!(isToday && Utils.isAfterSunset(dateStr, nowMs, this._tz, set));
    const iconCode = WeatherIcons.dayIcon(dateStr, hourly, nowMs, this._tz, rise, set, nextRise);
    const shown = WeatherIcons.dayShownAmount(dateStr, hourly, nowMs, this._tz, rise, set, nextRise);
    return { pop, iconCode, kind: shown.word, shown, overnight };
  },
});
