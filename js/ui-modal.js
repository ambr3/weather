Object.assign(UI, {
  _bindForecastDrawer() {
    if (this._forecastDrawerBound) return;
    const fScroll = this.$('forecastCards');
    if (!fScroll) return;

    fScroll.addEventListener('click', (e) => {
      if (e.target.closest('.forecast-card__pager')) return;
      const row = e.target.closest('.forecast-card__row');
      if (!row) return;
      const idx = parseInt(row.dataset.i, 10);
      if (Number.isFinite(idx)) this._toggleForecastRow(row, idx);
    });

    fScroll.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        this._collapseForecastRows();
        return;
      }
      if (e.key !== 'Enter' && e.key !== ' ') return;
      const row = e.target.closest('.forecast-card__row');
      if (!row) return;
      e.preventDefault();
      const idx = parseInt(row.dataset.i, 10);
      if (Number.isFinite(idx)) this._toggleForecastRow(row, idx);
    });

    this._forecastDrawerBound = true;
  },

  _collapseForecastRows() {
    const fScroll = this.$('forecastCards');
    if (!fScroll) return;
    fScroll.querySelectorAll('.forecast-card__row.is-open').forEach((openRow) => {
      openRow.classList.remove('is-open');
      openRow.setAttribute('aria-expanded', 'false');
      const drawer = openRow.querySelector('.forecast-card__drawer');
      if (drawer) drawer.setAttribute('aria-hidden', 'true');
    });
    const card = fScroll.querySelector('.forecast-card--pager');
    if (card) card.classList.remove('is-day-open');
    this._expandedForecastDay = null;
  },

  _toggleForecastRow(row, idx) {
    if (!row) return;
    const wasOpen = row.classList.contains('is-open');
    this._collapseForecastRows();
    if (wasOpen) return;

    const inner = row.querySelector('.forecast-card__drawer-inner');
    if (inner && !inner.childElementCount) {
      inner.innerHTML = this._forecastDrawerHTML(idx);
    }
    row.classList.add('is-open');
    row.setAttribute('aria-expanded', 'true');
    const drawer = row.querySelector('.forecast-card__drawer');
    if (drawer) drawer.setAttribute('aria-hidden', 'false');
    const card = row.closest('.forecast-card--pager');
    if (card) card.classList.add('is-day-open');
    this._expandedForecastDay = idx;
  },

  _forecastDrawerHTML(idx) {
    const d = this._forecastDaily;
    if (!d || !d.time) return '';
    const date = d.time[idx];
    if (date == null) return '';

    const units = this._forecastUnits || 'metric';
    const pair = Utils.dayNightTemps(d, this._forecastHourly, idx, this._tz);
    const feelsHigh = pair.feelsHigh != null ? Utils.formatTemp(pair.feelsHigh, units) : null;
    const feelsLow = pair.feelsLow != null ? Utils.formatTemp(pair.feelsLow, units) : null;
    const feelsVal = feelsHigh != null && feelsLow != null
      ? `<span class="temp-tone-${Utils.getTempTone(pair.feelsHigh, units)}">${this._esc(feelsHigh)} / ${this._esc(feelsLow)}</span>`
      : '—';

    const outlook = this.dayOutlook(date, d, this._forecastHourly);
    const sunrise = d.sunrise && d.sunrise[idx] ? Utils.formatTime(d.sunrise[idx], this._tz) : '—';
    const sunset = d.sunset && d.sunset[idx] ? Utils.formatTime(d.sunset[idx], this._tz) : '—';
    const daylight = d.daylight_duration && d.daylight_duration[idx] != null
      ? Utils.formatDuration(d.daylight_duration[idx])
      : '—';
    const sunRaw = d.sunshine_duration && d.sunshine_duration[idx];
    const sunshine = sunRaw === 0
      ? 'None'
      : (sunRaw != null ? Utils.formatDuration(sunRaw) : null);

    const uv = d.uv_index_max && d.uv_index_max[idx] != null ? d.uv_index_max[idx] : null;
    const uvInfo = uv != null ? Utils.getUVLevel(uv) : null;
    const uvVal = uv != null
      ? `<span class="tone-${uvInfo.tone}">${Math.round(uv)} · ${this._esc(uvInfo.label)}</span>`
      : '—';

    const isToday = String(date) === this._todayDateKey();
    const nextDate = Utils.nextDateKey(String(date));
    const sun = {
      rise: d.sunrise && d.sunrise[idx],
      set: d.sunset && d.sunset[idx],
      nextRise: isToday
        ? ((d.sunrise && d.sunrise[idx + 1]) || (nextDate ? `${nextDate}T06:00:00` : null))
        : null,
    };
    const hourly = this._forecastHourly;
    const nowMs = isToday ? Date.now() : null;
    const nowKey = nowMs != null ? Utils.hourKey(nowMs, this._tz) : null;
    const overnight = !!(outlook && outlook.overnight);
    let winPrecip = 0;
    let winSnow = 0;
    let winWind = null;
    const winDirs = [];
    if (hourly && hourly.time) {
      for (let k = 0; k < hourly.time.length; k++) {
        const stamp = hourly.time[k];
        const inWindow = overnight
          ? Utils.hourInOvernight(stamp, date, nowKey, sun.set, sun.nextRise, this._tz)
          : Utils.hourInDaylight(stamp, date, nowKey, sun.rise, sun.set, this._tz);
        if (!inWindow) continue;
        const p = hourly.precipitation && hourly.precipitation[k];
        const s = hourly.snowfall && hourly.snowfall[k];
        if (p != null && Number.isFinite(Number(p))) winPrecip += Number(p);
        if (s != null && Number.isFinite(Number(s))) winSnow += Number(s);
        const w = hourly.wind_speed_10m && hourly.wind_speed_10m[k];
        if (w != null && Number.isFinite(Number(w)) && (winWind == null || Number(w) > winWind)) winWind = Number(w);
        const wd = hourly.wind_direction_10m && hourly.wind_direction_10m[k];
        if (wd != null && Number.isFinite(Number(wd))) winDirs.push(Number(wd));
      }
    }

    // Arrow points where the wind is going (Open-Meteo gives the direction it comes from).
    const fromDeg = winDirs.length ? this._dominantDir(winDirs) : null;
    let windVal = '—';
    if (winWind != null) {
      const speed = `${Math.round(winWind)} ${Utils.getWindUnit(UI.windUnit)}`;
      if (fromDeg != null) {
        const toDeg = (fromDeg + 180) % 360;
        const label = this._esc(`from ${Utils.getWindDirection(fromDeg, true)}`);
        const toLabel = Utils.getWindDirection(toDeg);
        windVal = `${this._esc(speed)} ${this._esc(toLabel)} <svg class="wind-arrow" viewBox="0 0 24 24" role="img" aria-label="${label}" focusable="false"><title>${label}</title><g transform="rotate(${toDeg} 12 12)" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path d="M12 21V4M6 10l6-6 6 6"/></g></svg>`;
      } else {
        windVal = this._esc(speed);
      }
    }

    const rainZero = units === 'imperial' ? '0 in' : '0 mm';
    const snowZero = units === 'imperial' ? '0 in' : '0 cm';
    let fallLabel = 'Rainfall';
    let fallText = rainZero;
    if (winSnow > 0 && ((outlook && outlook.kind === 'snow') || winPrecip <= 0)) {
      fallLabel = 'Snowfall';
      fallText = Utils.formatSnow(winSnow, units) || snowZero;
    } else if (winPrecip > 0) {
      fallText = Utils.formatPrecip(winPrecip, units) || rainZero;
    }
    const hasFall = winSnow > 0 || winPrecip > 0;

    return `
      <div class="forecast-card__drawer-content">
        <div class="forecast-card__drawer-grid">
          <div class="forecast-card__kv">
            <span class="forecast-card__kv-k">Feels like</span>
            <span class="forecast-card__kv-v">${feelsVal}</span>
          </div>
          <div class="forecast-card__kv${hasFall ? ' is-accent' : ''}">
            <span class="forecast-card__kv-k">${this._esc(fallLabel)}</span>
            <span class="forecast-card__kv-v">${this._esc(fallText)}</span>
          </div>
          <div class="forecast-card__kv">
            <span class="forecast-card__kv-k">UV high</span>
            <span class="forecast-card__kv-v">${uvVal}</span>
          </div>
          <div class="forecast-card__kv">
            <span class="forecast-card__kv-k">Wind</span>
            <span class="forecast-card__kv-v">${windVal}</span>
          </div>
        </div>
        <div class="forecast-card__drawer-sun">
          <span>Rise <strong>${this._esc(sunrise)}</strong></span>
          <span>Set <strong>${this._esc(sunset)}</strong></span>
          <span>Daylight <strong>${this._esc(daylight)}</strong></span>
          ${sunshine != null ? `<span>Sun <strong>${this._esc(sunshine)}</strong></span>` : ''}
        </div>
      </div>
    `;
  },
});
