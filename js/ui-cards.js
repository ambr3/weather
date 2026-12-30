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
      if (Math.abs(temp) < 0.5) bits.push(`<span class="seasonal-card__bit">${this._outlookIcon('usual')}Temperature about the same</span>`);
      else bits.push(`<span class="seasonal-card__bit">${this._outlookIcon(temp > 0 ? 'warmer' : 'colder')}About ${Math.abs(temp)}° ${temp > 0 ? 'warmer' : 'colder'}</span>`);
    }
    if (rain != null) {
      if (Math.abs(rain) < rainNear) bits.push(`<span class="seasonal-card__bit">${this._outlookIcon('rain')}Rain about the same</span>`);
      else bits.push(`<span class="seasonal-card__bit">${this._outlookIcon(rain > 0 ? 'wetter' : 'drier')}${rain > 0 ? 'Wetter' : 'Drier'}</span>`);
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
    return month && day ? `${day} ${month}` : key;
  },

  _shiftDayKey(key, delta) {
    const date = new Date(`${key}T12:00:00Z`);
    if (Number.isNaN(date.getTime())) return key;
    date.setUTCDate(date.getUTCDate() + delta);
    return date.toISOString().slice(0, 10);
  },

  _shiftHistoryDay(key, delta) {
    const year = String(key).slice(0, 4);
    const md = String(key).slice(5);
    if (md === '02-29') return `${year}-${delta > 0 ? '03-01' : '02-28'}`;
    if (delta > 0 && md === '02-28') return `${year}-02-29`;
    if (delta < 0 && md === '03-01') return `${year}-02-29`;
    return this._shiftDayKey(key, delta);
  },

  _historyYears(seen) {
    if (!Array.isArray(seen)) return [];
    return [...new Set(seen.map((row) => Number(row && row[0])).filter((year) => Number.isInteger(year) && year >= 1900 && year <= 2100))].sort((a, b) => b - a);
  },

  renderHistoryCard(history, units) {
    this._lastHistory = history || null;
    const section = this.$('historySection');
    const card = this.$('historyCard');
    if (!section || !card) return;
    if (!history || history.high == null || history.low == null) {
      section.classList.add('hidden');
      card.replaceChildren();
      return;
    }
    const today = history.day || this._todayDateKey();
    if (this._historyToday !== today || !this._historyDay) {
      this._historyToday = today;
      this._historyDay = today;
      this._historyYear = null;
      this._historyYearOpen = false;
    }
    this._historySource = history;
    const picked = history.days ? history.days[this._historyDay.slice(5)] : null;
    const view = picked || history;
    const years = this._historyYears(view.seen);
    if (this._historyYear != null && years.length && !years.includes(this._historyYear)) this._historyYear = null;
    const reading = this._historyYear == null ? null : (view.seen || []).find((row) => Number(row && row[0]) === this._historyYear) || null;
    const temp = (c) => Utils.formatTemp(units === 'imperial' ? c * 9 / 5 + 32 : c, units);
    const row = (icon, label, value) => `<div class="place-card__row"><span class="place-card__label">${label}</span><span class="place-card__value">${this._outlookIcon(icon)}${value}</span></div>`;
    const last = !reading && view.last
      ? row('warmer', 'Last year', this._esc(`${temp(view.last.high)} / ${temp(view.last.low)}`))
      : '';
    const wet = !reading && Number.isFinite(view.wet) && Number.isFinite(view.years)
      ? row('rain', 'Wet days', this._esc(`${view.wet} of ${view.years}`))
      : '';
    const rainMm = reading ? Number(reading[3]) : null;
    const rainAmt = rainMm == null || !Number.isFinite(rainMm) ? null : (units === 'imperial' ? rainMm / 25.4 : rainMm);
    const rain = reading
      ? row('rain', 'Rain', this._esc(Utils.formatPrecip(rainAmt, units) || 'Dry'))
      : '';
    const when = !this._historyYear && this._historyDay === today ? `Today · ${this._historyDateLabel(this._historyDay)}` : this._historyDateLabel(this._historyDay);
    const pastYear = this._historyYear != null && this._historyYear < Number(today.slice(0, 4));
    const nextOff = !pastYear && this._historyDay >= today;
    const yearLabel = this._historyYear == null ? 'Average' : String(this._historyYear);
    const yearOpen = !!this._historyYearOpen;
    const yearMenu = years.length ? `<div class="history-card__year" data-history-year>
        <button type="button" class="history-card__year-btn" data-history-year-toggle aria-haspopup="listbox" aria-expanded="${yearOpen}" aria-label="Year">
          <span>${this._esc(yearLabel)}</span>
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="M6 9l6 6 6-6"/></svg>
        </button>
        <div class="history-card__year-list${yearOpen ? '' : ' hidden'}" role="listbox" aria-label="Year">
          <button type="button" class="history-card__year-pick" role="option" data-history-pick="" aria-selected="${this._historyYear == null}">Average</button>
          ${years.map((year) => `<button type="button" class="history-card__year-pick" role="option" data-history-pick="${this._esc(year)}" aria-selected="${this._historyYear === year}">${this._esc(year)}</button>`).join('')}
        </div>
      </div>` : '';
    const highLabel = reading ? 'High' : 'Usual high';
    const lowLabel = reading ? 'Low' : 'Usual low';
    const high = reading ? reading[1] : view.high;
    const low = reading ? reading[2] : view.low;
    const note = reading
      ? `${this._historyDateLabel(this._historyDay)} ${this._historyYear}.`
      : this._historyYear != null
        ? `No reading for ${this._historyDateLabel(this._historyDay)} ${this._historyYear}.`
        : `Average for ${this._historyDateLabel(this._historyDay)}, ${view.from} to ${view.to}.`;
    card.innerHTML = `
      <div class="history-card__date">
        <button type="button" class="daylight__step" data-history-step="-1" aria-label="Previous date">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="M15 18l-6-6 6-6"/></svg>
        </button>
        <strong>${this._esc(when)}</strong>
        ${yearMenu}
        <button type="button" class="daylight__step" data-history-step="1" aria-label="Next date" aria-disabled="${nextOff}">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="M9 18l6-6-6-6"/></svg>
        </button>
      </div>
      ${row('warmer', highLabel, this._esc(temp(high)))}
      ${row('colder', lowLabel, this._esc(temp(low)))}
      ${wet}
      ${last}
      ${rain}
      <p class="place-card__note">${this._esc(note)}</p>`;
    if (!card.dataset.historyBound) {
      card.dataset.historyBound = '1';
      const showDay = (next) => {
        const todayKey = this._lastHistory.day || this._todayDateKey();
        const pastYear = this._historyYear != null && this._historyYear < Number(todayKey.slice(0, 4));
        if (!next || (!pastYear && next > todayKey) || (this._lastHistory.days && !this._lastHistory.days[next.slice(5)])) return false;
        this._historyDay = next;
        return true;
      };
      const pickYear = (value) => {
        const year = Number(value);
        this._historyYear = Number.isInteger(year) && year >= 1900 && year <= 2100 ? year : null;
        this._historyYearOpen = false;
        this.renderHistoryCard(this._lastHistory, this._lastUnits || units);
        card.querySelector('[data-history-year-toggle]')?.focus({ preventScroll: true });
      };
      card.addEventListener('click', (e) => {
        const toggle = e.target.closest('[data-history-year-toggle]');
        if (toggle && this._lastHistory) {
          e.stopPropagation();
          this._historyYearOpen = !this._historyYearOpen;
          this.renderHistoryCard(this._lastHistory, this._lastUnits || units);
          card.querySelector('[data-history-year-toggle]')?.focus({ preventScroll: true });
          return;
        }
        const pick = e.target.closest('[data-history-pick]');
        if (pick && this._lastHistory) {
          e.stopPropagation();
          pickYear(pick.dataset.historyPick);
          return;
        }
        const btn = e.target.closest('[data-history-step]');
        if (!btn || !this._lastHistory) return;
        const step = Number(btn.dataset.historyStep);
        const todayKey = this._lastHistory.day || this._todayDateKey();
        const pastYear = this._historyYear != null && this._historyYear < Number(todayKey.slice(0, 4));
        let next = this._shiftHistoryDay(this._historyDay, step);
        if (pastYear && next.slice(0, 4) !== this._historyDay.slice(0, 4)) next = `${this._historyDay.slice(0, 4)}-${next.slice(5)}`;
        if (this._lastHistory.days) {
          for (let n = 0; n < 4 && !this._lastHistory.days[next.slice(5)]; n++) {
            next = this._shiftHistoryDay(next, step);
            if (pastYear && next.slice(0, 4) !== this._historyDay.slice(0, 4)) next = `${this._historyDay.slice(0, 4)}-${next.slice(5)}`;
          }
        }
        if (!showDay(next)) return;
        this._historyYearOpen = false;
        this.renderHistoryCard(this._lastHistory, this._lastUnits || units);
        card.querySelector(`[data-history-step="${step}"]`)?.focus({ preventScroll: true });
      });
      document.addEventListener('click', (e) => {
        if (!this._historyYearOpen || card.contains(e.target)) return;
        this._historyYearOpen = false;
        if (this._lastHistory) this.renderHistoryCard(this._lastHistory, this._lastUnits || units);
      });
      document.addEventListener('keydown', (e) => {
        if (e.key !== 'Escape' || !this._historyYearOpen) return;
        this._historyYearOpen = false;
        if (this._lastHistory) this.renderHistoryCard(this._lastHistory, this._lastUnits || units);
        card.querySelector('[data-history-year-toggle]')?.focus({ preventScroll: true });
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
