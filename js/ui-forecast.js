Object.assign(UI, {
  _hourWind(hourly, idx, isNow = false) {
    const valid = (v) => v != null && v !== '' && Number.isFinite(Number(v));
    if (isNow && this._current && valid(this._current.wind_speed_10m)) return Number(this._current.wind_speed_10m);
    const w = hourly && hourly.wind_speed_10m ? hourly.wind_speed_10m[idx] : null;
    return valid(w) ? Number(w) : null;
  },

  // Highest sustained wind in the same period as the day's weather icon.
  _dayWind(date, daily, hourly, i) {
    if (!hourly || !hourly.time || !hourly.wind_speed_10m) return null;
    const isToday = String(date) === this._todayDateKey();
    const nowMs = isToday ? Date.now() : null;
    const nowKey = nowMs != null ? Utils.hourKey(nowMs, this._tz) : null;
    const rise = daily.sunrise && daily.sunrise[i];
    const set = daily.sunset && daily.sunset[i];
    const nextDate = Utils.nextDateKey(String(date));
    const nextRise = isToday
      ? ((daily.sunrise && daily.sunrise[i + 1]) || (nextDate ? `${nextDate}T06:00:00` : null))
      : null;
    const scan = (keep) => {
      let found = false;
      let max = null;
      for (let k = 0; k < hourly.time.length; k++) {
        if (!keep(hourly.time[k])) continue;
        found = true;
        const w = this._hourWind(hourly, k);
        if (w != null && (max == null || w > max)) max = w;
      }
      return found ? { max } : null;
    };
    let result = null;
    if (isToday && Utils.isAfterSunset(date, nowMs, this._tz, set)) {
      result = scan((t) => Utils.hourInOvernight(t, date, nowKey, set, nextRise, this._tz));
    }
    if (!result) result = scan((t) => Utils.hourInDaylight(t, date, nowKey, rise, set, this._tz));
    if (!result && isToday) result = scan((t) => Utils.hourOnDate(t, date, nowKey));
    return result ? result.max : null;
  },

  renderForecast(daily, units, hourly) {
    if (!daily || !daily.time || !daily.time.length) return;
    const count = Math.min(14, daily.time.length);
    const pageSize = 7;
    this._forecastDaily = daily;
    this._forecastUnits = units;
    this._forecastHourly = hourly;
    if (this._expandedForecastDay != null && this._expandedForecastDay >= count) {
      this._expandedForecastDay = null;
    }

    const todayKey = this._todayDateKey();
    const pairs = daily.time.slice(0, count).map((_, i) => Utils.dayNightTemps(daily, hourly, i, this._tz));
    const headDayNight = pairs.some((p) => p.nightWindow);
    const headTags = headDayNight ? ['Day', 'Night'] : ['High', 'Low'];
    const rowMarkup = (date, i) => {
      const pair = pairs[i];
      const tags = pair.nightWindow ? ['Day', 'Night'] : ['High', 'Low'];
      const tagClass = !!pair.nightWindow === headDayNight ? 'sr-only' : 'forecast-card__temp-tag';
      const max = pair.high != null ? Math.round(pair.high) : '—';
      const min = pair.low != null ? Math.round(pair.low) : '—';
      const outlook = this.dayOutlook(date, daily, hourly);
      const pop = outlook && outlook.pop != null ? outlook.pop : 0;
      const iconCode = outlook ? outlook.iconCode : WeatherIcons.dayIcon(date, hourly);
      const kind = outlook && outlook.kind ? outlook.kind : '';
      const windSpeed = this._dayWind(date, daily, hourly, i);
      const icon = WeatherIcons.getWithWind(iconCode, !(outlook && outlook.overnight), windSpeed, this.windUnit);
      const windLabel = WeatherIcons.windLabel(windSpeed, this.windUnit);
      const isToday = String(date) === todayKey;

      const d = Utils.parseLocal(date + 'T12:00:00', this._tz);
      const weekday = isToday ? 'Today' : d.toLocaleDateString('en-US', { timeZone: this._tz || undefined, weekday: 'short' });
      const dateLabel = d.toLocaleDateString('en-US', { timeZone: this._tz || undefined, month: 'short', day: 'numeric' });
      const label = Utils.getWeatherDescription(iconCode);
      const chance = pop > 0
        ? `<span class="forecast-card__chance-num">${pop}%</span>${kind ? `<span class="forecast-card__chance-kind">${this._esc(kind)}</span>` : ''}`
        : '';
      const isOpen = this._expandedForecastDay === i;
      const drawerInner = isOpen ? this._forecastDrawerHTML(i) : '';

      return `
        <div class="forecast-card__row${isToday ? ' forecast-card__row--today' : ''}${isOpen ? ' is-open' : ''}" role="button" data-i="${i}" tabindex="0" aria-expanded="${isOpen}">
          <div class="forecast-card__row-main">
            <div class="forecast-card__day">
              <span class="forecast-card__weekday">${weekday}</span>
              <span class="forecast-card__date">${dateLabel}</span>
            </div>
            <div class="forecast-card__row-icon">${icon}</div>
            <div class="forecast-card__row-info">
              <span class="forecast-card__row-label">${this._esc(label)}</span>${windLabel ? `<span class="forecast-card__wind${windLabel === 'Strong wind' ? ' forecast-card__wind--strong' : ''}">${windLabel}</span>` : ''}
              <span class="card-tap-hint card-tap-hint--day" aria-hidden="true"><span class="card-tap-hint__open">Tap for details</span><span class="card-tap-hint__close">Tap to close</span></span>
            </div>
            <div class="forecast-card__chance">${chance}</div>
            <div class="forecast-card__row-temps">
              <div class="forecast-card__temp-col">
                <span class="forecast-card__high">${max === '—' ? '—' : `${max}°`}</span>
                <span class="${tagClass}">${tags[0]}</span>
              </div>
              <div class="forecast-card__temp-col">
                <span class="forecast-card__low">${min === '—' ? '—' : `${min}°`}</span>
                <span class="${tagClass}">${tags[1]}</span>
              </div>
            </div>
          </div>
          <div class="forecast-card__drawer" aria-hidden="${!isOpen}">
            <div class="forecast-card__drawer-inner">${drawerInner}</div>
          </div>
        </div>
      `;
    };

    const pages = [];
    for (let start = 0; start < count; start += pageSize) {
      const rows = daily.time.slice(start, Math.min(start + pageSize, count))
        .map((date, j) => rowMarkup(date, start + j)).join('');
      pages.push(`<div class="forecast-card__page" role="group">${rows}</div>`);
    }
    const multiPage = pages.length > 1;
    const dots = multiPage
      ? pages.map((_, p) => `
      <button type="button" class="forecast-card__pagerdot${p === 0 ? ' is-active' : ''}" role="tab" aria-selected="${p === 0}" data-page="${p}"
              aria-label="Days ${p * pageSize + 1} to ${Math.min((p + 1) * pageSize, count)}"></button>`).join('')
      : '';

    this.$('forecastCards').innerHTML = `
      <div class="forecast-card forecast-card--pager">
        <div class="forecast-card__row-main forecast-card__head" aria-hidden="true">
          <div class="forecast-card__row-temps">
            ${headTags.map((t) => `<div class="forecast-card__temp-col"><span class="forecast-card__temp-tag">${t}</span></div>`).join('')}
          </div>
        </div>
        <div class="forecast-card__pages">${pages.join('')}</div>
        ${multiPage ? `<div class="forecast-card__pager">
          <div class="forecast-card__pagerdots" role="tablist" aria-label="Forecast days">${dots}</div>
          <span class="forecast-card__pagerlabel is-forward">
            <span class="forecast-card__pagerlead">Swipe <span class="forecast-card__pagerrange">days 1–7</span></span>
            <span class="swipe-arrow" aria-hidden="true"><svg class="swipe-arrow__head swipe-arrow__head--left" viewBox="0 0 20 16" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M8 3L3 8l5 5M17 3l-5 5 5 5"/></svg><span></span><svg class="swipe-arrow__head swipe-arrow__head--right" viewBox="0 0 20 16" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M3 3l5 5-5 5M12 3l5 5-5 5"/></svg></span>
          </span>
        </div>` : ''}
      </div>
    `;

    const pagerEl = this.$('forecastCards').querySelector('.forecast-card__pager');
    const pagesEl = this.$('forecastCards').querySelector('.forecast-card__pages');
    this._syncForecastPageHeight();
    if (multiPage && pagerEl && pagesEl) {
      const dotsEl = pagerEl.querySelectorAll('.forecast-card__pagerdot');
      const labelEl = pagerEl.querySelector('.forecast-card__pagerlabel');
      const rangeEl = pagerEl.querySelector('.forecast-card__pagerrange');
      let lastPage = 0;
      const syncDots = () => {
        const page = pagesEl.clientWidth ? (Math.round(pagesEl.scrollLeft / pagesEl.clientWidth) || 0) : 0;
        if (page !== lastPage) {
          lastPage = page;
          this._collapseForecastRows();
        }
        dotsEl.forEach((dot, p) => {
          const on = p === page;
          dot.classList.toggle('is-active', on);
          dot.setAttribute('aria-selected', String(on));
        });
        const other = page === 0 ? 1 : 0;
        const first = other * pageSize + 1;
        const last = Math.min((other + 1) * pageSize, count);
        if (labelEl) {
          labelEl.classList.toggle('is-back', page > 0);
          labelEl.classList.toggle('is-forward', page === 0);
        }
        if (rangeEl) rangeEl.textContent = `days ${first}–${last}`;
      };
      pagesEl.addEventListener('scroll', syncDots, { passive: true });
      pagerEl.addEventListener('click', (e) => {
        const dot = e.target.closest('.forecast-card__pagerdot');
        if (!dot) return;
        const page = parseInt(dot.dataset.page, 10) || 0;
        pagesEl.scrollTo({ left: page * pagesEl.clientWidth, behavior: 'smooth' });
      });
      syncDots();
    }

    this._bindForecastDrawer();
  },

  _syncForecastPageHeight() {
    const pagesEl = this.$('forecastCards') && this.$('forecastCards').querySelector('.forecast-card__pages');
    if (!pagesEl) return;
    requestAnimationFrame(() => {
      const pageNodes = pagesEl.querySelectorAll('.forecast-card__page');
      let maxH = 0;
      Utils.dynCSS.del('forecast-h');
      pageNodes.forEach((p) => {
        let baseH = p.offsetHeight;
        p.querySelectorAll('.forecast-card__row.is-open .forecast-card__drawer').forEach((dr) => {
          baseH -= dr.offsetHeight;
        });
        maxH = Math.max(maxH, baseH);
      });
      if (maxH > 0) Utils.dynCSS.set('forecast-h', `:root{--forecast-page-h:${maxH}px}`);
    });
  },

  _hourlyStatCell(label, value, { html = false } = {}) {
    const safeLabel = this._esc(label);
    const raw = value == null || value === '' ? '—' : value;
    const safeValue = html ? String(raw) : this._esc(String(raw));
    return `<div class="hourly-now__stat"><span class="hourly-now__stat-label">${safeLabel}</span><span class="hourly-now__stat-value">${safeValue}</span></div>`;
  },

  _hourlyDetailHTML(modalIndex) {
    const h = this._hourly;
    if (!h || !h.time) return '';
    const idx = this._hourlyStart + modalIndex;
    const time = h.time[idx];
    if (time == null) return '';
    const units = this._modalUnits || 'metric';
    const nowIdx = this._hourlyNowIdx != null ? this._hourlyNowIdx : this._hourlyStartIdx(h);
    const isNow = idx === nowIdx;
    const nowVals = isNow ? this._nowFromCurrent(this._current, h, units) : null;
    const temp = nowVals && nowVals.temp != null
      ? nowVals.temp
      : (h.temperature_2m && h.temperature_2m[idx] != null ? Utils.formatTemp(h.temperature_2m[idx], units) : '—');
    const tempRaw = nowVals && nowVals.tempRaw != null ? nowVals.tempRaw : (h.temperature_2m && h.temperature_2m[idx]);
    const tempTone = tempRaw != null ? Utils.getTempTone(tempRaw, units) : null;
    const feels = nowVals && nowVals.feels != null
      ? nowVals.feels
      : (h.apparent_temperature && h.apparent_temperature[idx] != null ? Utils.formatTemp(h.apparent_temperature[idx], units) : null);
    const dewPoint = nowVals && nowVals.dew != null
      ? nowVals.dew
      : (h.dew_point_2m && h.dew_point_2m[idx] != null ? Utils.formatTemp(h.dew_point_2m[idx], units) : null);
    const pop = isNow && nowVals ? nowVals.pop : this._meaningfulHourPop(h, idx);
    const precip = nowVals && nowVals.precip != null ? nowVals.precip : (h.precipitation && h.precipitation[idx] != null ? h.precipitation[idx] : null);
    const snow = nowVals && nowVals.snow != null ? nowVals.snow : (h.snowfall && h.snowfall[idx] != null ? h.snowfall[idx] : null);
    const rawCode = nowVals && nowVals.code != null ? nowVals.code : (h.weather_code ? h.weather_code[idx] : null);
    const cloudNow = nowVals && nowVals.cloudCover != null ? nowVals.cloudCover : (h.cloud_cover ? h.cloud_cover[idx] : null);
    const iconCode = WeatherIcons.hourIcon(rawCode, pop, precip, snow, cloudNow);
    const isDay = isNow && this._nowSummary && this._nowSummary.isDay != null
      ? this._nowSummary.isDay
      : (nowVals && nowVals.isDay != null
        ? nowVals.isDay
        : (h.is_day && h.is_day[idx] != null ? h.is_day[idx] : 1));
    const icon = WeatherIcons.getWithWind(iconCode, isDay, this._hourWind(h, idx, isNow), this.windUnit);
    this._lastSkyMood = WeatherIcons.skyMood(iconCode, isDay);
    this._lastNight = !isDay;
    const cond = Utils.getWeatherDescription(iconCode);
    const wind = nowVals && nowVals.wind != null ? nowVals.wind : (h.wind_speed_10m && h.wind_speed_10m[idx] != null ? Math.round(h.wind_speed_10m[idx]) : null);
    const windDir = nowVals && nowVals.windDir != null ? nowVals.windDir : (h.wind_direction_10m && h.wind_direction_10m[idx] != null ? Math.round(h.wind_direction_10m[idx]) : null);
    const humidity = nowVals && nowVals.humidity != null ? nowVals.humidity : (h.relative_humidity_2m && h.relative_humidity_2m[idx] != null ? `${Math.round(h.relative_humidity_2m[idx])}%` : null);
    const gust = (nowVals && nowVals.gust != null)
      ? nowVals.gust
      : (h.wind_gusts_10m && h.wind_gusts_10m[idx] != null ? Math.round(h.wind_gusts_10m[idx]) : null);
    const pressure = nowVals && nowVals.pressure != null ? nowVals.pressure : (h.pressure_msl && h.pressure_msl[idx] != null ? Utils.formatPressure(h.pressure_msl[idx], UI.pressUnit) : null);
    const cloud = nowVals && nowVals.cloud != null ? nowVals.cloud : (h.cloud_cover && h.cloud_cover[idx] != null ? `${Math.round(h.cloud_cover[idx])}%` : null);
    const visibility = nowVals && nowVals.visibility != null ? nowVals.visibility : (h.visibility && h.visibility[idx] != null ? Utils.formatVisibility(h.visibility[idx], UI.visUnit) : null);
    const windUnit = Utils.getWindUnit(UI.windUnit);
    const windVal = Utils.formatWind(wind, windDir, UI.windUnit);

    const updatedClock = Utils.formatClock(new Date(Number.isFinite(this._dataUpdatedAt) ? this._dataUpdatedAt : Date.now()), this._tz);
    let headingLabel = 'Now';
    if (!isNow) {
      const clock = Utils.formatTime(time, this._tz);
      let endClock = clock;
      try {
        const end = new Date(Utils.parseLocal(time, this._tz).getTime() + 60 * 60 * 1000);
        endClock = Utils.formatTime(end, this._tz);
      } catch { /* keep start clock */ }
      let dLabel = '';
      const dateKey = String(time).slice(0, 10);
      try {
        const dtf = new Intl.DateTimeFormat('en-CA', { timeZone: this._tz, year: 'numeric', month: '2-digit', day: '2-digit' });
        const today = dtf.format(new Date());
        const [y, m, d] = today.split('-').map(Number);
        const tomorrow = new Date(Date.UTC(y, m - 1, d + 1)).toISOString().slice(0, 10);
        if (dateKey === today) dLabel = 'Today';
        else if (dateKey === tomorrow) dLabel = 'Tomorrow';
        else dLabel = Utils.parseLocal(time, this._tz).toLocaleDateString('en-US', { timeZone: this._tz || undefined, weekday: 'short', month: 'short', day: 'numeric' });
      } catch {
        dLabel = Utils.parseLocal(time, this._tz).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });
      }
      headingLabel = `${dLabel} · ${clock} – ${endClock}`;
    }

    const rainZero = units === 'imperial' ? '0 in' : '0 mm';
    const snowZero = units === 'imperial' ? '0 in' : '0 cm';
    const isSnow = snow > 0 && (WeatherIcons._group(iconCode) === 'snow' || !(precip > 0));
    const fallLabel = isSnow ? 'Snowfall' : 'Rainfall';
    const fallText = isSnow
      ? (snow == null ? '—' : (Utils.formatSnow(snow, units) || snowZero))
      : (precip == null ? '—' : (Utils.formatPrecip(precip, units) || rainZero));
    const hasChance = pop != null && pop > 0;
    const cell = (label, value, opts) => this._hourlyStatCell(label, value, opts);
    const subParts = [];
    if (feels != null) subParts.push(`Feels like ${feels}`);
    subParts.push(hasChance ? `${Math.round(pop)}% chance` : 'Dry');

    return `
      <div class="hourly-now__top">
        <div class="hourly-now__left">
          <div class="hourly-now__kicker">
            <span class="hourly-now__badge">${this._esc(headingLabel)}</span>
            ${isNow
              ? `<span class="hourly-now__updated" id="currentUpdated">Updated ${this._esc(updatedClock)}</span>
                <button type="button" class="hourly-now__refresh" data-refresh aria-label="Refresh forecast" title="Refresh forecast">
                  <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 12a9 9 0 1 1-3-6.7L21 8"/><path d="M21 3v5h-5"/></svg>
                </button>`
              : `<button type="button" class="hourly-now__reset" data-i="0">Back to Now</button>`}
          </div>
          <div class="hourly-now__temps">
            <span class="hourly-now__temp${tempTone ? ` temp-tone-${tempTone}` : ''}">${this._esc(temp)}</span>
            <div class="hourly-now__hero-meta">
              <span class="hourly-now__desc">${this._esc(cond)}</span>
              <span class="hourly-now__subline">${this._esc(subParts.join(' · '))}</span>
            </div>
          </div>
        </div>
        <div class="hourly-now__icon" aria-hidden="true">${icon}</div>
      </div>
      ${isNow ? this._nextUpHTML(h, idx, units, iconCode) : ''}
      <div class="hourly-now__stats">
        ${cell(fallLabel, fallText)}
        ${cell('Humidity', humidity)}
        ${cell('Wind', windVal)}
        ${cell('Gusts', gust != null ? `${gust} ${windUnit}` : null)}
        ${cell('Dew point', dewPoint)}
        ${cell('Pressure', pressure)}
        ${cell('Cloud cover', cloud)}
        ${cell('Visibility', visibility)}
      </div>
    `;
  },

  selectHourly(modalIndex, { scrollStrip = false } = {}) {
    if (!this._hourly || !this._hourlyCount) return;
    const clamped = Math.max(0, Math.min(this._hourlyCount - 1, modalIndex | 0));
    this._selectedHourIdx = clamped;
    const detailEl = this.$('hourlyDetail');
    if (detailEl) {
      detailEl.innerHTML = this._hourlyDetailHTML(clamped);
      detailEl.dataset.sky = this._lastSkyMood || 'day-clear';
      detailEl.toggleAttribute('data-night', !!this._lastNight);
    }
    this._syncHourlySelection();
    if (scrollStrip) {
      const strip = this.$('hourlyScroll') && this.$('hourlyScroll').querySelector('.hourly-strip');
      if (strip) strip.scrollTo({ left: 0, behavior: 'smooth' });
    }
  },

  _syncHourlySelection() {
    const scroll = this.$('hourlyScroll');
    if (!scroll) return;
    const selected = this._selectedHourIdx || 0;
    scroll.querySelectorAll('.hourly-strip__hour').forEach((tile) => {
      const on = (parseInt(tile.dataset.i, 10) || 0) === selected;
      tile.classList.toggle('is-selected', on);
      tile.setAttribute('aria-pressed', String(on));
    });
  },

  _bindHourlySelect() {
    if (this._hourlySelectBound) return;
    const scroll = this.$('hourlyScroll');
    if (!scroll) return;
    scroll.addEventListener('click', (e) => {
      const reset = e.target.closest('.hourly-now__reset');
      if (reset) {
        this.selectHourly(0, { scrollStrip: true });
        return;
      }
      const tile = e.target.closest('.hourly-strip__hour');
      if (tile) this.selectHourly(parseInt(tile.dataset.i, 10) || 0);
    });
    scroll.addEventListener('keydown', (e) => {
      if (e.key !== 'Enter' && e.key !== ' ') return;
      const tile = e.target.closest('.hourly-strip__hour');
      if (!tile) return;
      e.preventDefault();
      this.selectHourly(parseInt(tile.dataset.i, 10) || 0);
    });
    this._hourlySelectBound = true;
  },

  renderHourly(hourly, units) {
    if (!hourly || !hourly.time || !hourly.time.length) return;
    const nowIdx = this._hourlyStartIdx(hourly);
    this._modalUnits = units;

    let todayKey = null;
    let tomorrowKey = null;
    const advanceDay = (dateStr) => {
      const [y, m, d] = dateStr.split('-').map(Number);
      return new Date(Date.UTC(y, m - 1, d + 1)).toISOString().slice(0, 10);
    };
    try {
      const dtf = new Intl.DateTimeFormat('en-CA', {
        timeZone: this._tz, year: 'numeric', month: '2-digit', day: '2-digit',
      });
      todayKey = dtf.format(new Date());
      tomorrowKey = advanceDay(todayKey);
    } catch {
      const now = new Date();
      const pad = (n) => String(n).padStart(2, '0');
      todayKey = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
      tomorrowKey = advanceDay(todayKey);
    }

    // Now → forward only (no past hours).
    // Now stays selectable in the strip so tapping any hour updates the detail band above.
    this._hourly = hourly;
    this._hourlyStart = nowIdx;
    this._hourlyCount = Math.max(0, hourly.time.length - nowIdx);
    this._hourlyNowIdx = nowIdx;
    this._selectedHourIdx = 0;

    const dayLabelFor = (dateKey) => {
      if (dateKey === todayKey) return 'Today';
      if (dateKey === tomorrowKey) return 'Tomorrow';
      return Utils.parseLocal(dateKey + 'T12:00:00', this._tz)
        .toLocaleDateString('en-US', { timeZone: this._tz || undefined, weekday: 'short' });
    };

    const dayGroups = [];
    let cur = null;
    for (let idx = nowIdx; idx < hourly.time.length; idx++) {
      const dateKey = String(hourly.time[idx]).slice(0, 10);
      if (!cur || cur.key !== dateKey) {
        cur = { key: dateKey, indices: [] };
        dayGroups.push(cur);
      }
      cur.indices.push(idx);
    }

    const hourFor = (idx) => {
      const time = hourly.time[idx];
      const isNow = idx === nowIdx;
      const nowVals = isNow ? this._nowFromCurrent(this._current, hourly, units) : null;
      let tempRaw = hourly.temperature_2m && hourly.temperature_2m[idx] != null
        ? hourly.temperature_2m[idx]
        : null;
      let temp = tempRaw != null ? `${Math.round(tempRaw)}°` : '—';
      const timeLabel = isNow ? 'Now' : Utils.formatHourShort(time, this._tz);
      let pop = isNow ? null : this._meaningfulHourPop(hourly, idx);
      let precipNow = hourly.precipitation && hourly.precipitation[idx] != null ? hourly.precipitation[idx] : null;
      let snowNow = hourly.snowfall && hourly.snowfall[idx] != null ? hourly.snowfall[idx] : null;
      if (nowVals) {
        pop = nowVals.pop;
        if (nowVals.tempRaw != null) {
          tempRaw = nowVals.tempRaw;
          temp = `${Math.round(tempRaw)}°`;
        } else if (nowVals.temp != null) {
          temp = String(nowVals.temp).replace(/\s/g, '');
        }
        if (nowVals.precip != null) precipNow = nowVals.precip;
        if (nowVals.snow != null) snowNow = nowVals.snow;
      }
      const rawCode = nowVals && nowVals.code != null ? nowVals.code : (hourly.weather_code ? hourly.weather_code[idx] : null);
      const cloudNow = nowVals && nowVals.cloudCover != null
        ? nowVals.cloudCover
        : (hourly.cloud_cover ? hourly.cloud_cover[idx] : null);
      const iconCode = WeatherIcons.hourIcon(rawCode, pop, precipNow, snowNow, cloudNow);
      const kind = WeatherIcons._isWet(iconCode) ? WeatherIcons.precipWord(iconCode) : '';
      const isDay = isNow && this._nowSummary && this._nowSummary.isDay != null
        ? this._nowSummary.isDay
        : (nowVals && nowVals.isDay != null ? nowVals.isDay
          : (hourly.is_day && hourly.is_day[idx] != null ? hourly.is_day[idx] : 1));
      const windSpeed = this._hourWind(hourly, idx, isNow);
      const icon = WeatherIcons.getWithWind(iconCode, isDay, windSpeed, this.windUnit);
      const windLabel = WeatherIcons.windLabel(windSpeed, this.windUnit);
      const rain = pop != null && pop > 0 ? `${Math.round(pop)}%` : '';
      const modalI = idx - nowIdx;
      return `
        <div class="hourly-strip__hour${isNow ? ' hourly-strip__hour--now' : ''}${modalI === this._selectedHourIdx ? ' is-selected' : ''}"
             role="button" data-i="${modalI}" tabindex="0" aria-pressed="${modalI === this._selectedHourIdx}"
             aria-label="${this._esc(`${timeLabel}, ${temp}${rain ? `, ${rain}${kind ? ` ${kind}` : ''}` : ''}${windLabel ? `, ${windLabel}` : ''}`)}">
          <span class="hourly-strip__time">${this._esc(timeLabel)}</span>
          <span class="hourly-strip__icon">${icon}</span>
          <span class="hourly-strip__temp">${this._esc(temp)}</span>
          ${rain ? `<span class="hourly-strip__rain">${this._esc(rain)}</span>` : '<span class="hourly-strip__rain hourly-strip__rain--empty" aria-hidden="true"></span>'}
          <span class="card-tap-hint" aria-hidden="true">Tap for<br>details</span>
        </div>
      `;
    };

    const items = [];
    dayGroups.forEach((g, dayIdx) => {
      if (dayIdx > 0) {
        items.push({
          kind: 'day',
          dayIdx,
          html: `
          <button type="button" class="hourly-strip__day" data-day="${dayIdx}"
                  aria-label="${this._esc(`Jump to ${dayLabelFor(g.key)}`)}">
            <span class="hourly-strip__day-label">${this._esc(dayLabelFor(g.key))}</span>
          </button>`,
        });
      }
      g.indices.forEach((idx) => {
        const modalI = idx - nowIdx;
        items.push({ kind: 'hour', dayIdx, modalI, html: hourFor(idx) });
      });
    });
    this._hourlyDayGroups = dayGroups;
    this._layoutHourly(items);

    const multiDay = dayGroups.length > 1;
    const tabs = multiDay
      ? dayGroups.map((g, i) => `
          <button type="button" class="hourly-strip__tab${i === 0 ? ' is-active' : ''}"
                  role="tab" data-day="${i}" aria-selected="${i === 0}"
                  aria-label="${this._esc(dayLabelFor(g.key))}">${this._esc(dayLabelFor(g.key))}</button>`).join('')
      : '';

    const detailHTML = this._hourlyDetailHTML(this._selectedHourIdx);
    const detailBand = `
      <div class="hourly-now" id="hourlyDetail" data-sky="${this._esc(this._lastSkyMood || 'day-clear')}"${this._lastNight ? ' data-night' : ''} aria-live="polite">
        ${detailHTML}
      </div>`;

    this.$('hourlyScroll').innerHTML = `
      <div class="hourly-card forecast-card">
        ${detailBand}
        <div class="hourly-strip" aria-label="Hourly forecast from now">
          <div class="hourly-strip__win"></div>
        </div>
        <div class="forecast-card__pager hourly-strip__pager">
          ${multiDay ? `<div class="hourly-strip__tabs" role="tablist" aria-label="Hourly days">${tabs}</div>` : ''}
          <div class="hourly-strip__hint">
            <span class="forecast-card__pagerlabel is-forward">
              <span class="forecast-card__pagerlead">${multiDay ? 'Swipe hours &amp; days' : 'Swipe hours'}</span>
              <span class="swipe-arrow" aria-hidden="true"><svg class="swipe-arrow__head swipe-arrow__head--left" viewBox="0 0 20 16" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M8 3L3 8l5 5M17 3l-5 5 5 5"/></svg><span></span><svg class="swipe-arrow__head swipe-arrow__head--right" viewBox="0 0 20 16" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M3 3l5 5-5 5M12 3l5 5-5 5"/></svg></span>
            </span>
          </div>
        </div>
      </div>
    `;

    const stripEl = this.$('hourlyScroll').querySelector('.hourly-strip');
    const pagerEl = this.$('hourlyScroll').querySelector('.hourly-strip__pager');
    this._paintHourlyWindow();
    if (stripEl) {
      const syncHint = () => this._syncHourlySwipeHint();
      stripEl.addEventListener('scroll', syncHint, { passive: true });
      syncHint();
      requestAnimationFrame(syncHint);
      if (this._hourlyHintObserver) this._hourlyHintObserver.disconnect();
      if (typeof ResizeObserver !== 'undefined') {
        this._hourlyHintObserver = new ResizeObserver(syncHint);
        this._hourlyHintObserver.observe(stripEl);
      }
    }
    if (stripEl && multiDay && pagerEl) {
      this._bindHourlyDayNav(stripEl, pagerEl, dayGroups);
    } else if (stripEl) {
      stripEl.addEventListener('scroll', () => this._paintHourlyWindow(), { passive: true });
    }

    this._bindHourlySelect();
  },

  _hourlyPieceWidth(html) {
    if (!this._hourlyProbe) {
      const probe = document.createElement('div');
      probe.className = 'hourly-strip hourly-measure';
      probe.setAttribute('aria-hidden', 'true');
      document.body.appendChild(probe);
      this._hourlyProbe = probe;
    }
    this._hourlyProbe.innerHTML = html;
    const el = this._hourlyProbe.firstElementChild;
    const w = el ? el.getBoundingClientRect().width : 0;
    this._hourlyProbe.innerHTML = '';
    return w;
  },

  _hourlyEdgePad(strip) {
    const el = strip || (this.$('hourlyScroll') && this.$('hourlyScroll').querySelector('.hourly-strip'));
    if (!el) return 8;
    const pad = parseFloat(getComputedStyle(el).scrollPaddingInlineStart);
    return Number.isFinite(pad) && pad > 0 ? pad : 8;
  },

  _layoutHourly(items) {
    let hourW = 0;
    const dayW = new Map();
    items.forEach((item) => {
      if (item.kind === 'hour') {
        if (!hourW) hourW = this._hourlyPieceWidth(item.html);
        item.width = hourW || 58;
      } else {
        if (!dayW.has(item.dayIdx)) dayW.set(item.dayIdx, this._hourlyPieceWidth(item.html));
        item.width = dayW.get(item.dayIdx) || 24;
      }
    });
    const gap = this._hourlyProbe
      ? (parseFloat(getComputedStyle(this._hourlyProbe).columnGap) || 0)
      : 0;
    const edge = this._hourlyEdgePad();
    let offset = edge;
    items.forEach((item, i) => {
      item.offset = offset;
      offset += item.width;
      if (i < items.length - 1) offset += gap;
    });
    this._hourlyLayout = items;
    this._hourlySpan = offset + edge;
    this._hourlyRange = '';
  },

  _hourlyDayOffset(dayIdx) {
    const g = this._hourlyDayGroups && this._hourlyDayGroups[dayIdx];
    if (!g || !g.indices.length || !this._hourlyLayout) return null;
    const modalI = g.indices[0] - this._hourlyStart;
    const item = this._hourlyLayout.find((it) => it.kind === 'hour' && it.modalI === modalI);
    return item ? item.offset : null;
  },

  _paintHourlyWindow() {
    const layout = this._hourlyLayout;
    const strip = this.$('hourlyScroll') && this.$('hourlyScroll').querySelector('.hourly-strip');
    const win = strip && strip.querySelector('.hourly-strip__win');
    if (!layout || !layout.length || !win) return;
    const view = strip.clientWidth || 360;
    const left = strip.scrollLeft;
    const from = left - view;
    const to = left + view * 2;
    let a = 0;
    while (a < layout.length && layout[a].offset + layout[a].width < from) a += 1;
    let b = a;
    while (b < layout.length && layout[b].offset < to) b += 1;
    if (b === a) b = Math.min(layout.length, a + 1);
    const key = `${a}:${b}`;
    if (key === this._hourlyRange) return;
    this._hourlyRange = key;
    const last = layout[b - 1];
    const padL = layout[a].offset;
    const padR = Math.max(0, this._hourlySpan - (last.offset + last.width));
    Utils.dynCSS.set('hourly-win', `.hourly-strip__win{padding-left:${padL}px;padding-right:${padR}px}`);
    win.innerHTML = layout.slice(a, b).map((item) => item.html).join('');
    this._syncHourlySelection();
  },

  _bindHourlyDayNav(stripEl, pagerEl, dayGroups) {
    const tabs = pagerEl.querySelectorAll('.hourly-strip__tab');

    const scrollToDay = (dayIdx) => {
      const left = this._hourlyDayOffset(dayIdx);
      if (left == null) return;
      const edge = this._hourlyEdgePad(stripEl);
      stripEl.scrollTo({ left: Math.max(0, left - edge), behavior: 'smooth' });
    };

    const activeDayFromScroll = () => {
      const x = stripEl.scrollLeft + 12;
      let active = 0;
      for (let i = 0; i < dayGroups.length; i++) {
        const off = this._hourlyDayOffset(i);
        if (off == null) continue;
        if (off <= x) active = i;
        else break;
      }
      return active;
    };

    const syncTabs = () => {
      const page = activeDayFromScroll();
      tabs.forEach((tab, i) => {
        const on = i === page;
        tab.classList.toggle('is-active', on);
        tab.setAttribute('aria-selected', String(on));
      });
    };

    let paintQueued = false;
    stripEl.addEventListener('scroll', () => {
      if (paintQueued) return;
      paintQueued = true;
      requestAnimationFrame(() => {
        paintQueued = false;
        this._paintHourlyWindow();
        syncTabs();
      });
    }, { passive: true });
    pagerEl.addEventListener('click', (e) => {
      const tab = e.target.closest('.hourly-strip__tab');
      if (!tab) return;
      scrollToDay(parseInt(tab.dataset.day, 10) || 0);
    });
    stripEl.addEventListener('click', (e) => {
      const dayBtn = e.target.closest('.hourly-strip__day');
      if (!dayBtn) return;
      e.preventDefault();
      scrollToDay(parseInt(dayBtn.dataset.day, 10) || 0);
    });
    syncTabs();
  },

  _syncHourlySwipeHint() {
    const host = this.$('hourlyScroll');
    const strip = host && host.querySelector('.hourly-strip');
    const hint = host && host.querySelector('.hourly-strip__hint');
    const label = hint && hint.querySelector('.forecast-card__pagerlabel');
    if (!strip || !label || !strip.clientWidth) return;
    const max = (this._hourlySpan || strip.scrollWidth) - strip.clientWidth;
    const back = strip.scrollLeft > 2;
    const forward = max - strip.scrollLeft > 2;
    hint.hidden = !back && !forward;
    label.classList.toggle('is-back', back);
    label.classList.toggle('is-forward', forward);
  },

  _updateHourlyScroll() {
    if (!this._hourlyLayout) return;
    this._layoutHourly(this._hourlyLayout);
    this._hourlyRange = '';
    this._paintHourlyWindow();
    this._syncHourlySwipeHint();
  },
});
