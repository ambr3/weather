Object.assign(UI, {
  _num(v) {
    return typeof v === 'number' && Number.isFinite(v) ? v : null;
  },

  _toC(v, units) {
    return units === 'imperial' ? ((v - 32) * 5) / 9 : v;
  },

  _toMm(v, units) {
    return units === 'imperial' ? v * 25.4 : v;
  },

  _hourWet(h, i) {
    const code = WeatherIcons.hourIcon(h.weather_code?.[i], this._meaningfulHourPop(h, i), h.precipitation?.[i], h.snowfall?.[i], h.cloud_cover?.[i]);
    return WeatherIcons._isWet(code) ? WeatherIcons.precipWord(code) : '';
  },

  // One line about the next change worth knowing in the coming 12 hours.
  _nextUp(h, start, units, wetNow) {
    const end = Math.min(h.time.length, start + 13);
    if (end - start < 13) return null;
    const at = (i) => Utils.formatHourShort(h.time[i], this._tz);
    const word = (w) => (w === 'thunder' ? 'Thunder' : w === 'snow' ? 'Snow' : 'Rain');
    if (wetNow) {
      for (let i = start + 1; i < end; i++) {
        if (!this._hourWet(h, i) && (i + 1 >= end || !this._hourWet(h, i + 1))) {
          return { kind: 'dry', text: `${word(wetNow)} easing around ${at(i)}` };
        }
      }
      return { kind: 'rain', text: `${word(wetNow)} for the next 12 hours` };
    }
    for (let i = start + 1; i < end; i++) {
      const w = this._hourWet(h, i);
      if (w) return { kind: 'rain', text: `${word(w)} likely from ${at(i)}` };
    }
    const wind = (i) => WeatherIcons.windLevel(h.wind_speed_10m?.[i], this.windUnit);
    if (wind(start) !== 'strong') {
      for (let i = start + 1; i < end; i++) {
        if (wind(i) === 'strong') return { kind: 'wind', text: `Strong wind from ${at(i)}` };
      }
    }
    const temp = (i) => {
      const v = this._num(h.temperature_2m?.[i]);
      return v == null ? null : this._toC(v, units);
    };
    const t0 = temp(start);
    if (t0 != null && t0 > 0) {
      for (let i = start + 1; i < end; i++) {
        const t = temp(i);
        if (t != null && t <= 0) return { kind: 'cold', text: `Frost likely from ${at(i)}` };
      }
    }
    return { kind: 'dry', text: 'Dry for the next 12 hours' };
  },

  _nextUpHTML(h, start, units, iconCode) {
    const wetNow = WeatherIcons._isWet(iconCode) ? WeatherIcons.precipWord(iconCode) : '';
    const next = this._nextUp(h, start, units, wetNow);
    if (!next) return '';
    const icons = {
      rain: '<path d="M12 3s6 7 6 11a6 6 0 0 1-12 0c0-4 6-11 6-11z"/>',
      dry: '<path d="M7 18h10a4 4 0 0 0 .5-8A6 6 0 0 0 6 11.5 3.3 3.3 0 0 0 7 18z"/>',
      wind: '<path d="M3 8h11a3 3 0 1 0-3-3M3 12h16a3 3 0 1 1-3 3M3 16h7"/>',
      cold: '<path d="M12 2v20M4 7l16 10M20 7L4 17"/>',
    };
    return `<p class="hourly-now__next hourly-now__next--${next.kind}">
      <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${icons[next.kind]}</svg>
      <span>${this._esc(next.text)}</span>
    </p>`;
  },

  _rainSoon(weather, units) {
    const r = weather.minutely_15;
    if (!Array.isArray(r?.time) || !Array.isArray(r.precipitation)) return null;
    const now = Date.now();
    // Each value is the rain in the 15 minutes before its time.
    const first = r.time.findIndex((t) => Utils.parseLocal(t, this._tz).getTime() > now);
    if (first < 0 || r.time.length - first < 8) return null;
    if (Utils.parseLocal(r.time[first], this._tz).getTime() - now > 15 * 60000) return null;
    const bars = r.precipitation.slice(first, first + 8).map((v) => this._num(v));
    if (bars.length < 8 || bars.some((v) => v == null)) return null;
    return bars.map((v) => Math.max(0, this._toMm(v, units)));
  },

  // The rain chart moves in 15-minute steps.
  _outlookSlotAt(now) {
    return Math.floor(now / (15 * 60000));
  },

  _outlookDays(daily, hourly) {
    const today = this._todayDateKey();
    return daily.time.map((date, i) => ({ date, ...Utils.dayNightTemps(daily, hourly, i, this._tz) }))
      .filter((d) => d.date >= today && this._num(d.high) != null && this._num(d.low) != null)
      .slice(0, 14);
  },
});
