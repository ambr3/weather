Object.assign(UI, {
  renderForecast(daily, units, hourly) {
    if (!daily || !daily.time || !daily.time.length) return;
    if (this._modalOpen) this.closeHourlyDetail();
    const count = Math.min(14, daily.time.length);
    const pageSize = 7;
    this._forecastDaily = daily;
    this._forecastCount = count;
    this._forecastUnits = units;
    this._forecastHourly = hourly;

    const rowMarkup = (date, i) => {
      const pair = Utils.dayNightTemps(daily, hourly, i, this._tz);
      const max = pair.high != null ? Math.round(pair.high) : '—';
      const min = pair.low != null ? Math.round(pair.low) : '—';
      const outlook = this.dayOutlook(date, daily, hourly, units);
      const pop = outlook && outlook.pop != null ? outlook.pop : 0;
      const iconCode = outlook ? outlook.iconCode : WeatherIcons.dayIcon(date, hourly);
      const kind = outlook && outlook.kind ? outlook.kind : '';
      const icon = WeatherIcons.get(iconCode, !(outlook && outlook.overnight));

      const d = Utils.parseLocal(date + 'T00:00:00', this._tz);
      const weekday = i === 0 ? 'Today' : d.toLocaleDateString('en-US', { timeZone: this._tz || undefined, weekday: 'short' });
      const dateLabel = d.toLocaleDateString('en-US', { timeZone: this._tz || undefined, month: 'short', day: 'numeric' });
      const label = Utils.getWeatherDescription(iconCode);
      const chance = pop > 0
        ? `<span class="forecast-card__chance-num">${pop}%</span>${kind ? `<span class="forecast-card__chance-kind">${this._esc(kind)}</span>` : ''}`
        : '';

      return `
        <div class="forecast-card__row${i === 0 ? ' forecast-card__row--today' : ''}" role="listitem" data-i="${i}">
          <div class="forecast-card__day">
            <span class="forecast-card__weekday">${weekday}</span>
            <span class="forecast-card__date">${dateLabel}</span>
          </div>
          <div class="forecast-card__row-icon">${icon}</div>
          <div class="forecast-card__row-info">
            <span class="forecast-card__row-label">${this._esc(label)}</span>
          </div>
          <div class="forecast-card__chance">${chance}</div>
          <div class="forecast-card__row-temps">
            <span class="forecast-card__high">${max === '—' ? '' : max}${max === '—' ? '' : '°'}</span>
            <span class="forecast-card__low">${min === '—' ? '' : min}${min === '—' ? '' : '°'}</span>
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
    const dots = pages.map((_, p) => `
      <button type="button" class="forecast-card__pagerdot${p === 0 ? ' is-active' : ''}" data-page="${p}"
              aria-label="Days ${p * pageSize + 1} to ${Math.min((p + 1) * pageSize, count)}"></button>`).join('');

    this.$('forecastCards').innerHTML = `
      <div class="forecast-card forecast-card--pager">
        <div class="forecast-card__pages" role="list">${pages.join('')}</div>
        <div class="forecast-card__pager forecast-card__pager--stack" role="tablist" aria-label="Forecast days">
          <div class="forecast-card__pagerdots">${dots}</div>
          <span class="forecast-card__pagerlabel">
            <svg class="forecast-card__pagericon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 6l6 6-6 6"/><path d="M15 6l6 6-6 6"/></svg>
            <span class="forecast-card__pagerlead">Swipe</span>
            <span class="forecast-card__pagerrange">days 1–7</span>
          </span>
          <span class="forecast-card__pagertap">Tap a day for more</span>
        </div>
      </div>
    `;

    const pagerEl = this.$('forecastCards').querySelector('.forecast-card__pager');
    const pagesEl = this.$('forecastCards').querySelector('.forecast-card__pages');
    if (pagesEl) {
      requestAnimationFrame(() => {
        const pageNodes = pagesEl.querySelectorAll('.forecast-card__page');
        let maxH = 0;
        Utils.dynCSS.del('forecast-h');
        pageNodes.forEach((p) => { maxH = Math.max(maxH, p.offsetHeight); });
        if (maxH > 0) Utils.dynCSS.set('forecast-h', `:root{--forecast-page-h:${maxH}px}`);
      });
    }
    if (pages.length > 1 && pagerEl && pagesEl) {
      const dotsEl = pagerEl.querySelectorAll('.forecast-card__pagerdot');
      const labelEl = pagerEl.querySelector('.forecast-card__pagerlabel');
      const rangeEl = pagerEl.querySelector('.forecast-card__pagerrange');
      const syncDots = () => {
        const page = Math.round(pagesEl.scrollLeft / pagesEl.clientWidth) || 0;
        dotsEl.forEach((dot, p) => dot.classList.toggle('is-active', p === page));
        const other = page === 0 ? 1 : 0;
        const first = other * pageSize + 1;
        const last = Math.min((other + 1) * pageSize, count);
        if (labelEl) labelEl.classList.toggle('is-back', page === 1);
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
  },

  renderHourly(hourly, units) {
    if (!hourly || !hourly.time || !hourly.time.length) return;
    if (this._modalOpen) this.closeHourlyDetail();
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
    // Now sits at the top of the card; the strip below starts at the next hour.
    const listStart = nowIdx;
    const nowSummary = this._nowSummary || null;
    const stripStart = (nowSummary && nowIdx + 1 < hourly.time.length) ? nowIdx + 1 : nowIdx;
    this._hourly = hourly;
    this._hourlyStart = listStart;
    this._hourlyCount = Math.max(0, hourly.time.length - listStart);
    this._hourlyNowIdx = nowIdx;

    const dayLabelFor = (dateKey) => {
      if (dateKey === todayKey) return 'Today';
      if (dateKey === tomorrowKey) return 'Tomorrow';
      return Utils.parseLocal(dateKey + 'T00:00:00', this._tz)
        .toLocaleDateString('en-US', { timeZone: this._tz || undefined, weekday: 'short' });
    };

    const dayGroups = [];
    let cur = null;
    for (let idx = stripStart; idx < hourly.time.length; idx++) {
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
      let precipNow = hourly.precipitation && hourly.precipitation[idx] != null ? hourly.precipitation[idx] : 0;
      let snowNow = hourly.snowfall && hourly.snowfall[idx] != null ? hourly.snowfall[idx] : 0;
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
      const rawCode = nowVals && nowVals.code != null ? nowVals.code : hourly.weather_code[idx];
      const cloudNow = nowVals && nowVals.cloudCover != null
        ? nowVals.cloudCover
        : (hourly.cloud_cover ? hourly.cloud_cover[idx] : null);
      const iconCode = WeatherIcons.hourIcon(rawCode, pop, precipNow, snowNow, cloudNow);
      const kind = WeatherIcons._isWet(iconCode) ? WeatherIcons.precipWord(iconCode) : '';
      const icon = WeatherIcons.get(
        iconCode,
        nowVals && nowVals.isDay != null ? nowVals.isDay
          : (hourly.is_day && hourly.is_day[idx] != null ? hourly.is_day[idx] : 1)
      );
      const rain = pop != null && pop > 0 ? `${Math.round(pop)}%` : '';
      const modalI = idx - listStart;
      return `
        <div class="hourly-strip__hour${isNow ? ' hourly-strip__hour--now' : ''}"
             role="listitem" data-i="${modalI}" tabindex="0"
             aria-label="${this._esc(`${timeLabel}, ${temp}${rain ? `, ${rain}${kind ? ` ${kind}` : ''}` : ''}`)}">
          <span class="hourly-strip__time">${this._esc(timeLabel)}</span>
          <span class="hourly-strip__icon">${icon}</span>
          <span class="hourly-strip__temp">${this._esc(temp)}</span>
          ${rain ? `<span class="hourly-strip__rain">${this._esc(rain)}</span>` : '<span class="hourly-strip__rain hourly-strip__rain--empty" aria-hidden="true"></span>'}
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
        const modalI = idx - listStart;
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

    const updatedClock = Utils.formatClock(new Date(Number.isFinite(this._dataUpdatedAt) ? this._dataUpdatedAt : Date.now()));
    const nowHeader = nowSummary ? `
      <div class="hourly-now" role="button" tabindex="0" data-i="0"
           aria-label="${this._esc(`Now, ${nowSummary.temp}, ${nowSummary.desc}, feels like ${nowSummary.feels}${nowSummary.pop ? `, ${nowSummary.pop}% chance` : ''} — tap to enlarge`)}">
        <div class="hourly-now__left">
          <div class="hourly-now__kicker">
            <span class="hourly-now__badge">Now</span>
            <span class="hourly-now__desc">${this._esc(nowSummary.desc)}</span>
            <span class="hourly-now__updated" id="currentUpdated">Updated ${this._esc(updatedClock)}</span>
          </div>
          <div class="hourly-now__temps">
            <span class="hourly-now__temp">${this._esc(nowSummary.temp)}</span>
            ${(nowSummary.dayHigh || nowSummary.dayLow) ? `<span class="hourly-now__range" aria-label="Today's high and low">
              ${nowSummary.dayHigh ? `<span class="hourly-now__high">${this._esc(nowSummary.dayHigh)}</span>` : ''}
              ${nowSummary.dayLow ? `<span class="hourly-now__low">${this._esc(nowSummary.dayLow)}</span>` : ''}
            </span>` : ''}
            <span class="hourly-now__meta">
              <span class="hourly-now__feels">Feels like ${this._esc(nowSummary.feels)}</span>
              ${nowSummary.pop ? `<span class="hourly-now__rain">${nowSummary.pop}%</span>` : ''}
            </span>
          </div>
        </div>
        <div class="hourly-now__icon${nowSummary.isDay === 0 ? ' is-night' : ''}">${nowSummary.iconLive}</div>
      </div>` : '';

    Utils.dynCSS.del('hourly-h');
    this.$('hourlyScroll').innerHTML = `
      <div class="hourly-card forecast-card">
        ${nowHeader}
        <div class="hourly-strip" role="list" aria-label="Hourly forecast from now">
          <div class="hourly-strip__win"></div>
        </div>
        <div class="hourly-strip__pager forecast-card__pager forecast-card__pager--stack"${multiDay ? ' role="tablist" aria-label="Hourly days"' : ''}>
          ${multiDay ? `
          <span class="forecast-card__pagerlabel hourly-strip__hint-hours">
            <svg class="forecast-card__pagericon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 6l6 6-6 6"/><path d="M15 6l6 6-6 6"/></svg>
            <span class="forecast-card__pagerlead">Swipe</span>
            <span class="forecast-card__pagerrange">hours</span>
          </span>
          <div class="hourly-strip__tabs">${tabs}</div>
          <span class="forecast-card__pagerlabel hourly-strip__hint-days">
            <svg class="forecast-card__pagericon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 6l6 6-6 6"/><path d="M15 6l6 6-6 6"/></svg>
            <span class="forecast-card__pagerlead">Swipe</span>
            <span class="forecast-card__pagerrange">days</span>
          </span>` : ''}
          <span class="forecast-card__pagertap">Tap an hour to enlarge</span>
        </div>
      </div>
    `;

    const stripEl = this.$('hourlyScroll').querySelector('.hourly-strip');
    const pagerEl = this.$('hourlyScroll').querySelector('.hourly-strip__pager');
    this._paintHourlyWindow();
    if (stripEl && multiDay && pagerEl) {
      this._bindHourlyDayNav(stripEl, pagerEl, dayGroups);
    } else if (stripEl) {
      stripEl.addEventListener('scroll', () => this._paintHourlyWindow(), { passive: true });
    }

    if (!this._hourlyModalBound) this._bindHourlyModal();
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

  _updateHourlyScroll() {
    Utils.dynCSS.del('hourly-h');
    if (!this._hourlyLayout) return;
    this._layoutHourly(this._hourlyLayout);
    this._hourlyRange = '';
    this._paintHourlyWindow();
  },
});
