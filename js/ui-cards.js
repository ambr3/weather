Object.assign(UI, {
  hidePlaceCards() {
    for (const id of ['seaSection', 'historySection', 'seasonalSection']) {
      this.$(id)?.classList.add('hidden');
    }
  },

  _waveText(metres, units) {
    if (metres == null || !Number.isFinite(metres)) return '—';
    if (units === 'imperial') return `${(metres * 3.28084).toFixed(1)} ft`;
    return `${metres.toFixed(1)} m`;
  },

  _periodText(seconds) {
    if (seconds == null || !Number.isFinite(seconds)) return '';
    return `${Math.round(seconds)} s`;
  },

  _fromText(deg) {
    if (deg == null || !Number.isFinite(deg)) return '';
    return `from ${Utils.getWindDirection(deg)}`;
  },

  _tempDelta(kelvin, units) {
    if (kelvin == null || !Number.isFinite(kelvin)) return null;
    const n = units === 'imperial' ? kelvin * 9 / 5 : kelvin;
    return Math.round(n * 10) / 10;
  },

  _rainDelta(mm, units) {
    if (mm == null || !Number.isFinite(mm)) return null;
    const n = units === 'imperial' ? mm / 25.4 : mm;
    return units === 'imperial' ? Math.round(n * 100) / 100 : Math.round(n * 10) / 10;
  },

  _outlookIcon(kind) {
    const icons = {
      warmer: '<path d="M12 4v10.2a3.2 3.2 0 1 0 2 0V4a1 1 0 0 0-2 0z"/><path d="M16 7h3M16 10h2"/>',
      colder: '<path d="M12 4v10.2a3.2 3.2 0 1 0 2 0V4a1 1 0 0 0-2 0z"/><path d="M8 7H5M8 10H6"/>',
      usual: '<path d="M5 12h14"/>',
      wetter: '<path d="M12 3s6 6.2 6 10a6 6 0 1 1-12 0c0-3.8 6-10 6-10z"/>',
      drier: '<path d="M12 3s6 6.2 6 10a6 6 0 1 1-12 0c0-3.8 6-10 6-10z"/><path d="M6 18L18 6"/>',
      rain: '<path d="M7 15a4 4 0 0 1 .4-8 5 5 0 0 1 9.4 1.4A3.4 3.4 0 0 1 17 15H7z"/>',
    };
    return `<svg class="seasonal-card__icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${icons[kind] || icons.usual}</svg>`;
  },

  _outlookWords(temp, rain, rainNear) {
    const bits = [];
    if (temp != null) {
      if (Math.abs(temp) < 0.5) bits.push(`<span class="seasonal-card__bit">${this._outlookIcon('usual')}Temperature about the same as usual</span>`);
      else bits.push(`<span class="seasonal-card__bit">${this._outlookIcon(temp > 0 ? 'warmer' : 'colder')}About ${Math.abs(temp)}° ${temp > 0 ? 'warmer' : 'colder'} than usual</span>`);
    }
    if (rain != null) {
      if (Math.abs(rain) < rainNear) bits.push(`<span class="seasonal-card__bit">${this._outlookIcon('rain')}Rain about the same as usual</span>`);
      else bits.push(`<span class="seasonal-card__bit">${this._outlookIcon(rain > 0 ? 'wetter' : 'drier')}${rain > 0 ? 'Wetter' : 'Drier'} than usual</span>`);
    }
    return bits.join('') || '—';
  },

  _monthName(day) {
    const months = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
    const m = Number(String(day).slice(5, 7));
    return months[m - 1] || day;
  },

  _weekName(day) {
    const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    const m = Number(String(day).slice(5, 7));
    const d = Number(String(day).slice(8, 10));
    return months[m - 1] ? `${d} ${months[m - 1]}` : day;
  },

  renderSeaCard(sea, units) {
    this._lastSea = sea || null;
    const section = this.$('seaSection');
    const card = this.$('seaCard');
    if (!section || !card) return;
    if (!sea || sea.wave == null) {
      section.classList.add('hidden');
      card.replaceChildren();
      return;
    }
    const line = (label, height, dir, period) => {
      const bits = [this._waveText(height, units), this._fromText(dir), this._periodText(period)].filter(Boolean);
      return `<div class="place-card__row"><span class="place-card__label">${label}</span><span class="place-card__value">${this._esc(bits.join(' · '))}</span></div>`;
    };
    const seaTemp = sea.seaTemp == null ? '' : `<div class="place-card__row"><span class="place-card__label">Sea</span><span class="place-card__value">${this._esc(Utils.formatTemp(units === 'imperial' ? sea.seaTemp * 9 / 5 + 32 : sea.seaTemp, units))}</span></div>`;
    card.innerHTML = `
      <h2 class="hourly-later__title">Waves &amp; Swell</h2>
      ${line('Waves', sea.wave, sea.waveDir, sea.wavePeriod)}
      ${sea.swell == null ? '' : line('Swell', sea.swell, sea.swellDir, sea.swellPeriod)}
      ${seaTemp}
      <p class="place-card__note">Not for navigation.</p>`;
    section.classList.remove('hidden');
  },

  _historyDateLabel(key) {
    const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    const month = months[Number(String(key).slice(5, 7)) - 1];
    const day = Number(String(key).slice(8, 10));
    const year = String(key).slice(0, 4);
    return month && day && year ? `${day} ${month} ${year}` : key;
  },

  _historyTodayKey(history) {
    return (this._todayDateKey && this._todayDateKey()) || (history && history.day) || '';
  },

  _historyMonthTitle(ym) {
    const months = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
    const year = String(ym).slice(0, 4);
    const month = months[Number(String(ym).slice(5, 7)) - 1];
    return month && year ? `${month} ${year}` : ym;
  },

  _shiftHistoryMonth(ym, delta) {
    const year = Number(String(ym).slice(0, 4));
    const month = Number(String(ym).slice(5, 7));
    if (!Number.isInteger(year) || !Number.isInteger(month)) return ym;
    const date = new Date(Date.UTC(year, month - 1 + delta, 1));
    return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, '0')}`;
  },

  _historyEarliestMonth(today) {
    const year = Number(String(today).slice(0, 4));
    return Number.isInteger(year) ? `${year - 16}-01` : '2010-01';
  },

  _historyDateExists(dayKey) {
    const year = Number(String(dayKey).slice(0, 4));
    const month = Number(String(dayKey).slice(5, 7));
    const day = Number(String(dayKey).slice(8, 10));
    if (!Number.isInteger(year) || !Number.isInteger(month) || !Number.isInteger(day)) return false;
    const date = new Date(Date.UTC(year, month - 1, day));
    return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
  },

  _historyCanPick(dayKey, today, history) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(dayKey || '')) || !today || dayKey > today) return false;
    if (!this._historyDateExists(dayKey)) return false;
    if (history && history.days && !history.days[String(dayKey).slice(5)]) return false;
    return true;
  },

  _historyMonthDays(year, month) {
    const last = new Date(Date.UTC(year, month, 0)).getUTCDate();
    const days = [];
    for (let day = 1; day <= last; day++) {
      days.push(`${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`);
    }
    return days;
  },

  _historyCalendar(today, history) {
    const selected = this._historyDay || today;
    const month = this._historyCalMonth || String(selected).slice(0, 7);
    const year = Number(month.slice(0, 4));
    const monthNum = Number(month.slice(5, 7));
    const earliest = this._historyEarliestMonth(today);
    const latest = String(today).slice(0, 7);
    const prevOff = month <= earliest;
    const nextOff = month >= latest;
    const first = new Date(Date.UTC(year, monthNum - 1, 1));
    const pad = (first.getUTCDay() + 6) % 7;
    const weekdays = ['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su'].map((name) => `<span class="history-card__cal-weekday">${name}</span>`).join('');
    const blanks = Array.from({ length: pad }, () => '<span class="history-card__cal-blank"></span>').join('');
    const days = this._historyMonthDays(year, monthNum).map((key) => {
      const pick = this._historyCanPick(key, today, history);
      const on = key === selected;
      return `<button type="button" class="history-card__cal-day${on ? ' is-selected' : ''}" data-history-day="${this._esc(key)}" aria-pressed="${on}" aria-disabled="${!pick}"${pick ? '' : ' disabled'}>${Number(key.slice(8, 10))}</button>`;
    }).join('');
    return `<div class="history-card__cal" data-history-cal role="dialog" aria-label="Pick a date">
        <div class="history-card__cal-head">
          <button type="button" class="daylight__step" data-history-month="-1" aria-label="Previous month" aria-disabled="${prevOff}">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="M15 18l-6-6 6-6"/></svg>
          </button>
          <strong>${this._esc(this._historyMonthTitle(month))}</strong>
          <button type="button" class="daylight__step" data-history-month="1" aria-label="Next month" aria-disabled="${nextOff}">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="M9 18l6-6-6-6"/></svg>
          </button>
        </div>
        <div class="history-card__cal-grid">${weekdays}${blanks}${days}</div>
      </div>`;
  },

  _historyRainText(amount, units, metric = true) {
    if (amount == null || !Number.isFinite(Number(amount))) return '—';
    const shown = metric && units === 'imperial' ? Number(amount) / 25.4 : Number(amount);
    return Utils.formatPrecip(shown, units) || 'Dry';
  },

  _historyTempText(value, units, metric = true) {
    if (value == null || !Number.isFinite(Number(value))) return '—';
    const shown = metric && units === 'imperial' ? Number(value) * 9 / 5 + 32 : Number(value);
    return Utils.formatTemp(shown, units);
  },

  _historyThisYear(dayKey, view) {
    const daily = this._forecastDaily;
    const index = daily && Array.isArray(daily.time) ? daily.time.indexOf(dayKey) : -1;
    if (index >= 0) {
      const high = daily.temperature_2m_max && daily.temperature_2m_max[index];
      const low = daily.temperature_2m_min && daily.temperature_2m_min[index];
      const hourly = this._forecastHourly || this._hourly;
      let rain = null;
      if (hourly && Array.isArray(hourly.time) && Array.isArray(hourly.precipitation)) {
        let sum = 0;
        let any = false;
        for (let i = 0; i < hourly.time.length; i++) {
          if (!String(hourly.time[i]).startsWith(dayKey)) continue;
          const value = hourly.precipitation[i];
          if (value == null || !Number.isFinite(Number(value))) continue;
          sum += Number(value);
          any = true;
        }
        if (any) rain = sum;
      }
      if (high != null && low != null) return { high: Number(high), low: Number(low), rain, metric: false };
    }
    const archived = this._historyYearReading(dayKey, view, 0);
    return archived ? { ...archived, metric: true } : null;
  },

  _historyYearReading(dayKey, view, offset) {
    const year = Number(String(dayKey).slice(0, 4)) + offset;
    return this._historySeenReading(view, year);
  },

  _historySeenReading(view, year) {
    const row = (view && view.seen || []).find((item) => Number(item && item[0]) === year);
    if (!row) return null;
    return { high: row[1], low: row[2], rain: row[3], metric: true };
  },

  _historyYears(seen) {
    if (!Array.isArray(seen)) return [];
    return [...new Set(seen.map((row) => Number(row && row[0])).filter((year) => Number.isInteger(year) && year >= 1900 && year <= 2100))].sort((a, b) => b - a);
  },

  _historyPrevYears(dayKey, view) {
    const thisYear = Number(String(dayKey).slice(0, 4));
    return this._historyYears(view && view.seen).filter((year) => year < thisYear);
  },

  _historyPickYear(dayKey, years) {
    if (this._historyYear != null && years.includes(this._historyYear)) return this._historyYear;
    const ago = Number(String(dayKey).slice(0, 4)) - 1;
    if (years.includes(ago)) return ago;
    return years.length ? years[0] : null;
  },

  renderHistoryCard(history, units) {
    this._lastHistory = history || null;
    const section = this.$('historySection');
    const card = this.$('historyCard');
    if (!section || !card) return;
    if (!history || !history.last) {
      section.classList.add('hidden');
      card.replaceChildren();
      return;
    }
    const today = this._historyTodayKey(history);
    if (this._historyToday !== today || !this._historyDay) {
      this._historyToday = today;
      this._historyDay = today;
      this._historyYear = null;
      this._historyYearOpen = false;
      this._historyDateOpen = false;
      this._historyCalMonth = String(today).slice(0, 7);
    }
    this._historySource = history;
    const picked = history.days ? history.days[this._historyDay.slice(5)] : null;
    const view = picked || history;
    const pair = (reading) => reading && reading.high != null && reading.low != null
      ? `${this._historyTempText(reading.high, units, reading.metric !== false)} / ${this._historyTempText(reading.low, units, reading.metric !== false)}`
      : '—';
    const years = this._historyPrevYears(this._historyDay, view);
    this._historyYear = this._historyPickYear(this._historyDay, years);
    const now = this._historyThisYear(this._historyDay, view);
    const then = this._historyYear == null ? null : this._historySeenReading(view, this._historyYear);
    const when = this._historyDay === today ? `Today · ${this._historyDateLabel(this._historyDay)}` : this._historyDateLabel(this._historyDay);
    const yearOpen = !!this._historyYearOpen;
    const dateOpen = !!this._historyDateOpen;
    const yearMenu = years.length ? `<div class="history-card__year" data-history-year>
        <button type="button" class="history-card__year-btn" data-history-year-toggle aria-haspopup="listbox" aria-expanded="${yearOpen}" aria-label="Previous year">
          <span>${this._esc(this._historyYear)}</span>
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="M6 9l6 6 6-6"/></svg>
        </button>
        <div class="history-card__year-list${yearOpen ? '' : ' hidden'}" role="listbox" aria-label="Previous year">
          ${years.map((year) => `<button type="button" class="history-card__year-pick" role="option" data-history-pick="${this._esc(year)}" aria-selected="${this._historyYear === year}">${this._esc(year)}</button>`).join('')}
        </div>
      </div>` : `<span class="history-card__label">${this._esc(this._historyYear || '')}</span>`;
    card.innerHTML = `
      <h2 class="hourly-later__title">History</h2>
      <div class="history-card__pair">
        <div class="history-card__now">
          <div class="history-card__date" data-history-date>
            <button type="button" class="history-card__date-btn" data-history-date-toggle aria-haspopup="dialog" aria-expanded="${dateOpen}" aria-label="Pick a date">
              <span>${this._esc(when)}</span>
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="M6 9l6 6 6-6"/></svg>
            </button>
          </div>
          <strong>${this._esc(pair(now))}</strong>
          <span>${this._esc(this._historyRainText(now && now.rain, units, !now || now.metric !== false))}</span>
        </div>
        <div class="history-card__then">
          ${yearMenu}
          <strong>${this._esc(pair(then))}</strong>
          <span>${this._esc(this._historyRainText(then && then.rain, units, !then || then.metric !== false))}</span>
        </div>
      </div>
      ${dateOpen ? this._historyCalendar(today, history) : ''}`;
    if (!card.dataset.historyBound) {
      card.dataset.historyBound = '1';
      const closeMenus = () => {
        if (!this._historyYearOpen && !this._historyDateOpen) return;
        this._historyYearOpen = false;
        this._historyDateOpen = false;
        if (this._lastHistory) this.renderHistoryCard(this._lastHistory, this._lastUnits || units);
      };
      card.addEventListener('click', (e) => {
        const dateToggle = e.target.closest('[data-history-date-toggle]');
        if (dateToggle && this._lastHistory) {
          e.stopPropagation();
          this._historyDateOpen = !this._historyDateOpen;
          this._historyYearOpen = false;
          if (this._historyDateOpen) this._historyCalMonth = String(this._historyDay || this._lastHistory.day || '').slice(0, 7);
          this.renderHistoryCard(this._lastHistory, this._lastUnits || units);
          card.querySelector('[data-history-date-toggle]')?.focus({ preventScroll: true });
          return;
        }
        const monthBtn = e.target.closest('[data-history-month]');
        if (monthBtn && this._lastHistory) {
          e.stopPropagation();
          const step = Number(monthBtn.dataset.historyMonth);
          const todayKey = this._historyTodayKey(this._lastHistory);
          const earliest = this._historyEarliestMonth(todayKey);
          const latest = String(todayKey).slice(0, 7);
          const next = this._shiftHistoryMonth(this._historyCalMonth || String(this._historyDay).slice(0, 7), step);
          if (!next || next < earliest || next > latest) return;
          this._historyCalMonth = next;
          this._historyDateOpen = true;
          this.renderHistoryCard(this._lastHistory, this._lastUnits || units);
          card.querySelector(`[data-history-month="${step}"]`)?.focus({ preventScroll: true });
          return;
        }
        const dayBtn = e.target.closest('[data-history-day]');
        if (dayBtn && this._lastHistory) {
          e.stopPropagation();
          const todayKey = this._historyTodayKey(this._lastHistory);
          const next = dayBtn.dataset.historyDay;
          if (!this._historyCanPick(next, todayKey, this._lastHistory)) return;
          this._historyDay = next;
          this._historyDateOpen = false;
          this._historyYearOpen = false;
          this._historyCalMonth = String(next).slice(0, 7);
          this.renderHistoryCard(this._lastHistory, this._lastUnits || units);
          card.querySelector('[data-history-date-toggle]')?.focus({ preventScroll: true });
          return;
        }
        const toggle = e.target.closest('[data-history-year-toggle]');
        if (toggle && this._lastHistory) {
          e.stopPropagation();
          this._historyYearOpen = !this._historyYearOpen;
          this._historyDateOpen = false;
          this.renderHistoryCard(this._lastHistory, this._lastUnits || units);
          card.querySelector('[data-history-year-toggle]')?.focus({ preventScroll: true });
          return;
        }
        const pick = e.target.closest('[data-history-pick]');
        if (pick && this._lastHistory) {
          e.stopPropagation();
          const year = Number(pick.dataset.historyPick);
          this._historyYear = Number.isInteger(year) && year >= 1900 && year <= 2100 ? year : null;
          this._historyYearOpen = false;
          this.renderHistoryCard(this._lastHistory, this._lastUnits || units);
          card.querySelector('[data-history-year-toggle]')?.focus({ preventScroll: true });
        }
      });
      document.addEventListener('click', (e) => {
        if ((!this._historyYearOpen && !this._historyDateOpen) || card.contains(e.target)) return;
        closeMenus();
      });
      document.addEventListener('keydown', (e) => {
        if (e.key !== 'Escape' || (!this._historyYearOpen && !this._historyDateOpen)) return;
        const dateWasOpen = this._historyDateOpen;
        closeMenus();
        card.querySelector(dateWasOpen ? '[data-history-date-toggle]' : '[data-history-year-toggle]')?.focus({ preventScroll: true });
      });
    }
    section.classList.remove('hidden');
  },

  renderSeasonalCard(seasonal, units) {
    this._lastSeasonal = seasonal || null;
    const section = this.$('seasonalSection');
    const card = this.$('seasonalCard');
    if (!section || !card) return;
    if (!seasonal || (!(seasonal.weeks && seasonal.weeks.length) && !(seasonal.months && seasonal.months.length))) {
      section.classList.add('hidden');
      card.replaceChildren();
      return;
    }
    const rainNearMonth = units === 'imperial' ? 0.2 : 5;
    const months = (seasonal.months || []).map((item) => {
      const temp = this._tempDelta(item.temp, units);
      const rain = this._rainDelta(item.rain, units);
      return `<div class="seasonal-card__row"><span class="place-card__label">${this._esc(this._monthName(item.time))}</span><span class="seasonal-card__text">${this._outlookWords(temp, rain, rainNearMonth)}</span></div>`;
    }).join('');
    if (!months) {
      section.classList.add('hidden');
      card.replaceChildren();
      return;
    }
    card.innerHTML = `
      <h2 class="hourly-later__title">Looking Ahead</h2>
      ${months}
      <p class="place-card__note">A broad look at the months ahead, compared with usual. Not a daily forecast.</p>`;
    section.classList.remove('hidden');
  },

  renderPlaceCards(units) {
    this.renderSeaCard(this._lastSea, units);
    this.renderHistoryCard(this._lastHistory, units);
    this.renderSeasonalCard(this._lastSeasonal, units);
  },
});
