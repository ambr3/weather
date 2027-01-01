const UI = {
  $: (id) => document.getElementById(id),

  _chartMode: 'temp',
  _chartRange: '1d',
  _chartDaily: null,
  _measureCanvas: null,
  _measureCtx: null,
  _hourly: null,
  _hourlyStart: 0,
  _hourlyCount: 0,
  _selectedHourIdx: 0,
  _hourlySelectBound: false,
  _forecastDaily: null,
  _forecastUnits: 'metric',
  _forecastHourly: null,
  _modalUnits: 'metric',
  _expandedForecastDay: null,
  _forecastDrawerBound: false,
  _lastPlaceKey: null,
  _tz: null,
  _chartSwipeBound: false,
  _current: null,
  CHART_MODES: ['temp', 'rain', 'solar'],
  CHART_RANGES: ['2h', '1d', '7d', '14d'],

  _getMeasureCtx() {
    if (!this._measureCanvas) {
      this._measureCanvas = document.createElement('canvas');
      this._measureCtx = this._measureCanvas.getContext('2d');
    }
    this._measureCtx.font = '600 14px system-ui, sans-serif';
    return this._measureCtx;
  },

  // Hour that contains now (last stamp at or before now). The strip starts
  // here, so Now is this hour rather than the next one.
  _hourlyStartIdx(hourly) {
    if (!hourly || !hourly.time || !hourly.time.length) return 0;
    const now = Date.now();
    let idx = 0;
    for (let i = 0; i < hourly.time.length; i++) {
      const t = Utils.parseLocal(hourly.time[i], this._tz).getTime();
      if (Number.isNaN(t)) continue;
      if (t <= now) idx = i;
      else break;
    }
    return idx;
  },

  _clearActivePlace() {
    this._activePlaceLabel = '';
    this._activeCityName = '';
    const searchSec = this.$('searchSection');
    const meta = this.$('searchMeta');
    const upd = this.$('lastUpdated');
    if (upd) {
      upd.textContent = '';
      upd.classList.add('hidden');
    }
    if (meta) meta.classList.add('hidden');
    const input = this.$('searchInput');
    if (input && document.activeElement !== input) input.value = '';
    if (searchSec) searchSec.classList.remove('has-place');
    this.syncSearchChrome();
  },

  _setActivePlace(cityName, country) {
    const searchSec = this.$('searchSection');
    const meta = this.$('searchMeta');
    if (!cityName) {
      this._clearActivePlace();
      return;
    }
    const placeLabel = country ? `${cityName}, ${country}` : cityName;
    this._activePlaceLabel = placeLabel;
    this._activeCityName = cityName;
    const input = this.$('searchInput');
    if (input && document.activeElement !== input) input.value = placeLabel;
    if (meta) meta.classList.remove('hidden');
    if (searchSec) searchSec.classList.add('has-place');
    this.syncSearchChrome();
  },

  syncSearchChrome() {
    const input = this.$('searchInput');
    const field = input && input.closest('.search-field');
    if (!field) return;
    field.classList.toggle('is-blank', !input.value.trim());
  },

  showLoading() {
    this.$('loading').classList.remove('hidden');
    this.$('errorMessage').classList.add('hidden');
    this.$('weatherContent').classList.add('hidden');
    this._clearActivePlace();
    const arcSec = this.$('earthArcSection');
    const arc = this.$('earthArc');
    if (arcSec) arcSec.classList.add('hidden');
    if (arc) arc.innerHTML = '';
  },

  hideLoading() {
    this.$('loading').classList.add('hidden');
  },

  _stopLiveClock() {
    if (this._liveClockTimer) {
      clearInterval(this._liveClockTimer);
      this._liveClockTimer = null;
    }
    this._arc = null;
    this._chartWeather = null;
    this._moon = null;
    this._clearOrbitSky();
    this._clearDaylight();
    this._tz = null;
    this._forecastClock = null;
  },

  showError(msg) {
    this.hideLoading();
    this._stopLiveClock();
    this.$('weatherContent').classList.add('hidden');
    this._clearActivePlace();
    const arcSec = this.$('earthArcSection');
    const arc = this.$('earthArc');
    if (arcSec) arcSec.classList.add('hidden');
    if (arc) arc.innerHTML = '';
    const el = this.$('errorMessage');
    el.textContent = msg;
    el.classList.remove('error-message--quiet');
    el.setAttribute('role', 'alert');
    el.classList.remove('hidden');
  },

  hideError() {
    this.$('errorMessage').classList.add('hidden');
  },

  showEmptyStart() {
    this.hideLoading();
    this._stopLiveClock();
    this.$('weatherContent').classList.add('hidden');
    this._clearActivePlace();
    const arcSec = this.$('earthArcSection');
    const arc = this.$('earthArc');
    if (arcSec) arcSec.classList.add('hidden');
    if (arc) arc.innerHTML = '';
    const el = this.$('errorMessage');
    el.textContent = 'Search for a city to see the forecast.';
    el.classList.add('error-message--quiet');
    el.setAttribute('role', 'status');
    el.classList.remove('hidden');
  },

  markOffline(show) {
    const el = this.$('offlineNotice');
    if (el) el.classList.toggle('hidden', !show);
  },

  markStale(show, message) {
    const el = this.$('staleNotice');
    if (el) {
      if (message) this.$('staleNoticeText').textContent = message;
      el.classList.toggle('hidden', !show);
    }
  },

  setUpdatedAt(ts) {
    const el = this.$('lastUpdated');
    const current = this.$('currentUpdated');
    if (!Number.isFinite(ts)) {
      if (el) {
        el.textContent = '';
        el.classList.add('hidden');
      }
      return;
    }
    this._dataUpdatedAt = ts;
    const diffMs = Date.now() - ts;
    const mins = Math.floor(diffMs / (60 * 1000));
    const d = new Date(ts);
    const time = Utils.formatClock(d, this._tz);
    let label;
    if (mins < 1) label = 'just now';
    else if (mins < 60) label = `${mins} min ago`;
    else if (mins < 60 * 24) label = time;
    else label = d.toLocaleDateString([], { day: 'numeric', month: 'short' });
    // The Now card shows this, so the search bar only steps in when that card is hidden.
    if (el) {
      el.textContent = label;
      el.classList.toggle('hidden', !this._hourlyOff);
    }
    if (current) current.textContent = `Updated ${Utils.formatClock(d, this._tz)}`;
  },

  // Values for the "Now" tile. Icon and chance are this hour, same as the
  // summary card. The chance stays visible below 50%.
  _nowFromCurrent(cur, hourly, units) {
    if (!cur) return null;
    const startIdx = this._hourlyStartIdx(hourly);
    const pop = this._meaningfulNowPop(cur, hourly, startIdx);
    const amount = (curKey, hourKey) => {
      if (cur[curKey] != null && Number.isFinite(Number(cur[curKey]))) return Number(cur[curKey]);
      if (hourly && hourly[hourKey] && startIdx != null && hourly[hourKey][startIdx] != null
        && Number.isFinite(Number(hourly[hourKey][startIdx]))) return Number(hourly[hourKey][startIdx]);
      return null;
    };
    return {
      pop,
      temp: cur.temperature_2m != null ? Utils.formatTemp(cur.temperature_2m, units) : null,
      tempRaw: cur.temperature_2m != null ? cur.temperature_2m : null,
      feels: cur.apparent_temperature != null ? Utils.formatTemp(cur.apparent_temperature, units) : null,
      humidity: cur.relative_humidity_2m != null ? `${Math.round(cur.relative_humidity_2m)}%` : null,
      wind: cur.wind_speed_10m != null ? Math.round(cur.wind_speed_10m) : null,
      windDir: cur.wind_direction_10m != null ? Math.round(cur.wind_direction_10m) : null,
      gust: cur.wind_gusts_10m != null ? Math.round(cur.wind_gusts_10m) : null,
      precip: amount('precipitation', 'precipitation'),
      snow: amount('snowfall', 'snowfall'),
      dew: cur.dew_point_2m != null ? Utils.formatTemp(cur.dew_point_2m, units) : null,
      pressure: cur.pressure_msl != null ? Utils.formatPressure(cur.pressure_msl, UI.pressUnit) : null,
      cloud: cur.cloud_cover != null ? `${Math.round(cur.cloud_cover)}%` : null,
      cloudCover: cur.cloud_cover != null ? cur.cloud_cover
        : (hourly && hourly.cloud_cover && startIdx != null && hourly.cloud_cover[startIdx] != null
          ? hourly.cloud_cover[startIdx] : null),
      visibility: cur.visibility != null ? Utils.formatVisibility(cur.visibility, UI.visUnit) : null,
      code: cur.weather_code != null ? cur.weather_code
        : (hourly && hourly.weather_code ? hourly.weather_code[startIdx] : null),
      isDay: cur.is_day != null ? cur.is_day : null,
    };
  },

  startLiveClock(now, sky) {
    if (this._liveClockTimer) clearInterval(this._liveClockTimer);
    this.updateLiveClock(now, sky);
    this._liveClockTimer = setInterval(() => { if (!document.hidden) this.updateLiveClock(); }, 60000);
  },

  updateLiveClock(now = Date.now(), initialSky = null) {
    this._clockNow = now;
    const content = this.$('weatherContent');
    if (!content || content.classList.contains('hidden')) return;
    if (Number.isFinite(this._dataUpdatedAt)) {
      this.setUpdatedAt(this._dataUpdatedAt);
    }
    if (!initialSky && this._forecastClock && this._forecastDaily) {
      const state = this._forecastClockKey(this._forecastDaily, now);
      if (state !== this._forecastClock) {
        this._forecastClock = state;
        this.renderForecast(this._forecastDaily, this._forecastUnits, this._forecastHourly);
        this.renderDetailBoxes(this._lastWeather, this._lastAQ, this._lastUnits);
        this.renderHourlyChart(this._forecastHourly, this._forecastUnits, this._forecastDaily);
        this.renderHistoryCard(this._lastHistory, this._lastUnits || this._forecastUnits);
      }
    }
    if (!initialSky && this._chartWeather && this._chartMode === 'rain' && this._chartRange === '2h' && this._outlookSlot !== this._outlookSlotAt(now)) {
      this.renderHourlyChart(this._chartHourly, this._chartUnits, this._chartDaily);
    }
    if (!this._arc) return;
    const { lat, lon, located, weatherCode } = this._arc;
    const sky = initialSky || (located ? EarthSky.at(now, lat, lon) : null);
    this._updateEarthCard(this._arc, sky, now);
    this.updateOrbitSky(sky, sky ? Number(sky.sun.horizon >= 0) : this._arc.isDay);
    // Swap the icon to its night version when the sun crosses the horizon.
    if (sky && weatherCode != null) {
      const isDay = Number(sky.sun.horizon >= 0);
      if (this._arc.isDay !== isDay) {
        this._arc.isDay = isDay;
        if (this._nowSummary) this._nowSummary.isDay = isDay;
        const nowWind = this._hourWind(this._hourly, this._hourlyStart, true);
        const nowStripHour = document.querySelector('.hourly-strip__hour--now');
        const nowStripIcon = nowStripHour && nowStripHour.querySelector('.hourly-strip__icon');
        const nowIcon = WeatherIcons.getWithWind(weatherCode, isDay, nowWind, this.windUnit);
        if (nowStripIcon) nowStripIcon.innerHTML = nowIcon;
        const nowStripSky = nowStripHour && nowStripHour.querySelector('.hourly-strip__sky');
        if (nowStripSky) nowStripSky.textContent = WeatherIcons.iconLabel(weatherCode, isDay, nowWind, this.windUnit, true);
        if ((this._selectedHourIdx || 0) === 0) {
          const iconEl = document.querySelector('.hourly-now__icon');
          if (iconEl) {
            iconEl.innerHTML = nowIcon;
          }
          const nowWords = WeatherIcons.iconLabel(weatherCode, isDay, nowWind, this.windUnit);
          const nowDesc = document.querySelector('.hourly-now__desc');
          if (nowDesc) nowDesc.textContent = nowWords;
          const detailEl = this.$('hourlyDetail');
          if (detailEl) {
            detailEl.dataset.sky = WeatherIcons.skyMood(weatherCode, isDay);
            detailEl.toggleAttribute('data-night', !isDay);
          }
        }
      }
    }
  },

  _forecastClockKey(daily, now) {
    const date = this._todayDateKey(now);
    const i = Array.isArray(daily?.time) ? daily.time.indexOf(date) : -1;
    const overnight = i >= 0 && Utils.isAfterSunset(date, now, this._tz, daily.sunset?.[i]);
    return `${date}|${overnight}`;
  },

  _clearOrbitSky() {
    document.documentElement.removeAttribute('data-orbit-when');
    const host = this.$('orbitSky');
    if (host) host.hidden = true;
  },

  updateOrbitSky(sky, isDay) {
    const host = this.$('orbitSky');
    if (!host || !sky) {
      this._clearOrbitSky();
      return;
    }
    const day = !!Number(isDay);
    document.documentElement.setAttribute('data-orbit-when', day ? 'day' : 'night');
    host.hidden = false;
    if (day) return;
    const lit = host.querySelector('#orbitSkyMoonLitPath');
    if (!lit) return;
    const f = Math.max(0, Math.min(1, Number(sky.moonIllumination) || 0));
    const r = 46;
    const w = Math.max(0.001, r * Math.abs(2 * f - 1));
    const shape = `M50 ${50 - r} A${r} ${r} 0 0 1 50 ${50 + r} A${w.toFixed(3)} ${r} 0 0 ${f >= 0.5 ? 1 : 0} 50 ${50 - r} Z`;
    const southern = this._arc && this._arc.lat < 0;
    const flip = (Number(sky.cycle) > 0.5) !== southern;
    lit.setAttribute('d', shape);
    if (flip) lit.setAttribute('transform', 'rotate(180 50 50)');
    else lit.removeAttribute('transform');
  },

  _validTz(tz) {
    if (!tz || typeof tz !== 'string') return null;
    try {
      new Intl.DateTimeFormat('en-US', { timeZone: tz });
      return tz;
    } catch {
      return null;
    }
  },

  renderWeather(weatherData, aqData, units, cityName, country, lat, lon) {
    if (!weatherData) return;
    const placeKey = `${cityName || ''}|${country || ''}|${lat ?? ''}|${lon ?? ''}`;
    if (this._lastPlaceKey !== placeKey) {
      this._expandedForecastDay = null;
      this._lastPlaceKey = placeKey;
    }
    if (!window.__appRendered) {
      window.__appRendered = true;
      if (typeof window.__onFirstRender === 'function') window.__onFirstRender();
    }
    this.hideLoading();
    this.hideError();
    this._tz = this._validTz(weatherData.timezone);
    this._forecastClock = null;
    this._forecastDaily = null;
    this._current = weatherData.current || null;
    this._setActivePlace(cityName, country);
    this.$('weatherContent').classList.remove('hidden');
    this.$('weatherContent').classList.add('weather-content--visible');
    this.renderCurrentWeather(weatherData, units, lat, lon);
    this.renderForecast(weatherData.daily, units, weatherData.hourly);
    this.renderHourly(weatherData.hourly, units);
    this._chartWeather = weatherData;
    this.renderHourlyChart(weatherData.hourly, units, weatherData.daily);
    const moonHost = this.$('earthArc');
    if (moonHost) this._syncMoon(moonHost);
    this.renderDetailBoxes(weatherData, aqData, units);
    this._forecastClock = this._forecastClockKey(weatherData.daily, Date.now());
    const windUnit = Utils.getWindUnit(this.windUnit);
    const cur = weatherData.current;
    const windSpeed = cur && cur.wind_speed_10m != null ? Math.round(cur.wind_speed_10m) : null;
    UI._compassWindLabel = windSpeed != null ? `${windSpeed} ${windUnit}` : '';
    UI._compassWindDir = cur && cur.wind_direction_10m != null
      ? Math.round(cur.wind_direction_10m)
      : null;
    const gust = cur && cur.wind_gusts_10m != null ? Math.round(cur.wind_gusts_10m) : null;
    UI._compassGustLabel = gust != null ? `${gust} ${windUnit}` : '';
    const todayWind = this._todayWindStats(weatherData.hourly, windUnit);
    UI._compassTodayWind = todayWind;
    UI._compassTrail = this._todayNeedleTrail(weatherData.hourly);
    if (lat != null && lon != null) {
      this.renderWindCompass(UI._compassWindLabel, UI._compassWindDir, UI._compassGustLabel, todayWind, UI._compassTrail);
    } else {
      this.hideCompass();
    }
    this.renderPlaceCards(units);
  },

  _todayDateKey(now = Date.now()) {
    return Utils.hourKey(now, this._tz).slice(0, 10);
  },

  _dominantDir(dirs) {
    let sx = 0, sy = 0;
    for (const d of dirs) {
      const r = (d * Math.PI) / 180;
      sx += Math.cos(r);
      sy += Math.sin(r);
    }
    // Directions that cancel have no prevailing wind. atan2(0, 0) is North.
    if (sx * sx + sy * sy < 1e-6) return null;
    return (Math.round(Math.atan2(sy, sx) * 180 / Math.PI) % 360 + 360) % 360;
  },

  _todayNeedleTrail(hourly) {
    if (!hourly || !hourly.time || !hourly.wind_direction_10m) return [];
    const prefix = this._todayDateKey() + 'T';
    const heads = [];
    for (let k = 0; k < hourly.time.length; k++) {
      if (!String(hourly.time[k] || '').startsWith(prefix)) continue;
      const d = hourly.wind_direction_10m[k];
      if (d == null || !Number.isFinite(d)) continue;
      heads.push((Math.round(d) + 180) % 360);
    }
    return heads;
  },

  _todayWindStats(hourly, windUnit) {
    if (!hourly || !hourly.time || !hourly.wind_speed_10m) return null;
    const prefix = this._todayDateKey() + 'T';
    let maxWind = null;
    let maxGust = null;
    let minWind = null;
    const dirs = [];
    for (let k = 0; k < hourly.time.length; k++) {
      if (!String(hourly.time[k] || '').startsWith(prefix)) continue;
      const w = hourly.wind_speed_10m[k];
      if (w != null && Number.isFinite(w)) {
        if (maxWind == null || w > maxWind.v) maxWind = { v: w, k };
        if (minWind == null || w < minWind.v) minWind = { v: w, k };
      }
      const g = hourly.wind_gusts_10m ? hourly.wind_gusts_10m[k] : null;
      if (g != null && Number.isFinite(g) && (maxGust == null || g > maxGust.v)) maxGust = { v: g, k };
      const d = hourly.wind_direction_10m ? hourly.wind_direction_10m[k] : null;
      if (d != null && Number.isFinite(d)) dirs.push(d);
    }
    if (!maxWind && !maxGust) return null;
    const fmt = (t) => Utils.formatHourShort(hourly.time[t], this._tz);
    const dom = dirs.length ? this._dominantDir(dirs) : null;
    return {
      maxWind: maxWind ? `${Math.round(maxWind.v)} ${windUnit} at ${fmt(maxWind.k)}` : null,
      maxGust: maxGust ? `${Math.round(maxGust.v)} ${windUnit} at ${fmt(maxGust.k)}` : null,
      minWind: minWind ? `${Math.round(minWind.v)} ${windUnit} at ${fmt(minWind.k)}` : null,
      prevailing: dom != null ? Utils.getWindDirection(dom, true) : null,
    };
  },

  setUnitLabel(units) {
    const label = units === 'imperial' ? '°F' : '°C';
    this.$('unitLabel').textContent = label;
    const btn = this.$('unitToggle');
    if (btn) btn.setAttribute('aria-label', `Temperature unit: ${label}`);
  },

  setWindUnitLabel(code) {
    this.windUnit = code;
    const unit = Utils.getWindUnit(code);
    const el = this.$('windLabel');
    if (el) el.textContent = unit;
    const btn = this.$('windToggle');
    if (btn) btn.setAttribute('aria-label', `Wind speed unit: ${unit}`);
  },

  setVisLabel(code) {
    this.visUnit = code;
    const unit = code === 'mi' ? 'mi' : 'km';
    const el = this.$('visLabel');
    if (el) el.textContent = unit;
    const btn = this.$('visToggle');
    if (btn) btn.setAttribute('aria-label', `Visibility unit: ${unit}`);
  },

  setPressUnit(code) {
    this.pressUnit = code === 'inHg' ? 'inHg' : 'hPa';
  },

  _esc(str) {
    if (str == null) return '';
    return String(str).replace(/[&<>"']/g, (ch) => (
      ch === '&' ? '&amp;'
        : ch === '<' ? '&lt;'
          : ch === '>' ? '&gt;'
            : ch === '"' ? '&quot;'
              : '&#39;'
    ));
  },

  _metricIcon(name) {
    const icons = {
      precip: `<path d="M4 14.899A7 7 0 1 1 15.71 8h1.79a4.5 4.5 0 0 1 2.5 8.242"/><path d="M16 14v6"/><path d="M8 14v6"/><path d="M12 16v6"/>`,
      humidity: `<path d="M7 16.3c2.2 0 4-1.83 4-4.05 0-1.16-.57-2.26-1.71-3.19S7.29 6.75 7 5.3c-.29 1.45-1.14 2.84-2.29 3.76S3 11.1 3 12.25c0 2.22 1.8 4.05 4 4.05z"/><path d="M12.56 6.6A10.97 10.97 0 0 0 14 3.02c.5 2.5 2 4.9 4 6.5s3 3.5 3 5.5a6.98 6.98 0 0 1-11.91 4.97"/>`,
      uv: `<circle cx="12" cy="12" r="4"/><path d="M12 2v2"/><path d="M12 20v2"/><path d="M4.93 4.93l1.41 1.41"/><path d="M17.66 17.66l1.41 1.41"/><path d="M2 12h2"/><path d="M20 12h2"/><path d="M6.34 17.66l-1.41 1.41"/><path d="M19.07 4.93l-1.41 1.41"/>`,
      visibility: `<path d="M2 12s3-7 10-7 10 7 10 7-3 7-10 7-10-7-10-7Z"/><circle cx="12" cy="12" r="3"/>`,
      pressure: `<path d="m12 14 4-4"/><path d="M3.34 19a10 10 0 1 1 17.32 0"/>`,
      bolt: `<path d="M13 2 3 14h7l-1 8 10-14h-7l1-8z"/>`,
      aqi: `<path d="M11 20A7 7 0 0 1 9.8 6.1C15.6 5 17 4.48 19 2c1 2 2 4.18 2 8 0 5.5-4.78 10-10 10Z"/><path d="M2 21c0-3 1.85-5.36 5.08-6C9.5 14.52 12 13 13 12"/>`,
      pollen: `<circle cx="12" cy="12" r="2.5"/><path d="M12 5v-2"/><path d="M12 21v-2"/><path d="M5 12H3"/><path d="M21 12h-2"/><path d="M6.8 6.8 5.4 5.4"/><path d="M18.6 18.6l-1.4-1.4"/><path d="M17.2 6.8l1.4-1.4"/><path d="M5.4 18.6l1.4-1.4"/>`,
      swap: `<path d="M7 3v14"/><path d="M4 14l3 3 3-3"/><path d="M17 21V7"/><path d="M14 10l-3-3-3 3"/>`,
    };
    const body = icons[name] || '';
    if (!body) return '';
    return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`;
  },
};
