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

  _vsYesterday(weather, start) {
    const h = weather.hourly;
    const now = this._num(h.temperature_2m?.[start]);
    const stamp = String(h.time[start] || '');
    if (now == null || stamp.length < 13) return null;
    const day = new Date(Date.parse(`${stamp.slice(0, 10)}T00:00:00Z`) - 864e5).toISOString().slice(0, 10);
    const want = `${day}${stamp.slice(10, 13)}`;
    for (const src of [h, weather.yesterday]) {
      if (!Array.isArray(src?.time) || !Array.isArray(src.temperature_2m)) continue;
      const i = src.time.findIndex((t) => String(t).slice(0, 13) === want);
      const then = i < 0 ? null : this._num(src.temperature_2m[i]);
      if (then != null) return Math.round(now - then);
    }
    return null;
  },

  _bestTimeOut(h, start, units) {
    const toKmh = { kmh: 1, mph: 1.60934, kn: 1.852, ms: 3.6 }[this.windUnit] || 1.60934;
    const score = (i) => {
      const pop = this._num(h.precipitation_probability?.[i]) ?? 0;
      const rain = this._toMm(this._num(h.precipitation?.[i]) ?? 0, units);
      const wind = (this._num(h.wind_speed_10m?.[i]) ?? 0) * toKmh;
      const feels = this._num(h.apparent_temperature?.[i]) ?? this._num(h.temperature_2m?.[i]);
      const c = feels == null ? 15 : this._toC(feels, units);
      return pop + rain * 40 + wind * 1.2 + Math.abs(c - 18) * 1.5;
    };
    const today = String(h.time[start]).slice(0, 10);
    const tomorrow = Utils.nextDateKey(today);
    for (const date of [today, tomorrow]) {
      const hours = [];
      for (let i = start; i < h.time.length; i++) {
        const key = String(h.time[i]).slice(0, 10);
        if (key > date) break;
        if (key !== date) continue;
        const hour = Number(String(h.time[i]).slice(11, 13));
        const light = h.is_day?.[i] != null ? h.is_day[i] === 1 : hour >= 7 && hour < 19;
        if (light && hour >= 7 && hour < 21) hours.push(i);
      }
      if (!hours.length) continue;
      let best = hours[0];
      for (const i of hours) if (score(i) < score(best)) best = i;
      let a = best, b = best;
      const near = (i) => hours.includes(i) && score(i) <= score(best) + 8;
      while (b - a < 2 && near(b + 1)) b++;
      while (b - a < 2 && near(a - 1)) a--;
      const from = Utils.formatHourShort(h.time[a], this._tz);
      const to = Utils.formatHourShort(new Date(Utils.parseLocal(h.time[b], this._tz).getTime() + 36e5), this._tz);
      const [fa, fb] = from.split(/\s+/);
      const [ta, tb] = to.split(/\s+/);
      const span = fb && fb === tb ? `${fa} – ${ta} ${tb}` : `${from} – ${to}`;
      const wet = this._hourWet(h, best);
      const pop = this._num(h.precipitation_probability?.[best]) ?? 0;
      const wind = WeatherIcons.windLevel(h.wind_speed_10m?.[best], this.windUnit);
      const sky = wet ? `${Math.round(pop)}% chance of ${wet}` : pop >= 30 ? `${Math.round(pop)}% rain chance` : 'Dry';
      const air = wind === 'strong' ? 'strong wind' : wind === 'breezy' ? 'breezy' : 'light wind';
      return { span, note: `${date === today ? '' : 'Tomorrow · '}${sky}, ${air}` };
    }
    return null;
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

  renderOutlook(weather, units) {
    const section = this.$('outlookSection');
    const host = this.$('outlookCard');
    if (!section || !host) return;
    const h = weather?.hourly, daily = weather?.daily;
    if (!h?.time?.length || !daily?.time?.length) {
      section.classList.add('hidden');
      return;
    }
    this._outlookWeather = weather;
    this._outlookUnits = units;
    const start = this._hourlyStartIdx(h);
    this._outlookSlot = this._outlookSlotAt(Date.now());
    const tile = (label, value, note) => `<div class="outlook__tile">
      <h3 class="outlook__title">${label}</h3>
      <strong>${this._esc(value)}</strong>
      <span>${this._esc(note)}</span>
    </div>`;

    const diff = this._vsYesterday(weather, start);
    const vs = diff == null ? '' : tile('Vs yesterday',
      diff === 0 ? 'About the same' : `${Math.abs(diff)}° ${diff > 0 ? 'warmer' : 'colder'}`,
      'than this time yesterday');
    const best = this._bestTimeOut(h, start, units);
    const out = best ? tile('Best time out', best.span, best.note) : '';

    const rain = this._rainSoon(weather, units);
    let rainHTML = '';
    if (rain) {
      const peak = Math.max(...rain);
      if (peak < 0.05) {
        rainHTML = `<div class="outlook__block"><h3 class="outlook__title">Rain next 2 hours</h3><p class="outlook__note">No rain expected</p></div>`;
      } else {
        const top = Math.max(peak, 0.5);
        const bars = rain.map((v, i) => {
          const bh = v < 0.01 ? 2 : Math.max(4, (v / top) * 62);
          return `<rect x="${i * 40 + 2}" y="${(64 - bh).toFixed(1)}" width="36" height="${bh.toFixed(1)}" rx="3" fill="url(#outlookRain)"${v < 0.01 ? ' opacity="0.25"' : ''}/>`;
        }).join('');
        const firstWet = rain.findIndex((v) => v >= 0.05);
        const label = firstWet === 0 ? 'Rain now' : `Rain in about ${firstWet * 15} minutes`;
        rainHTML = `<div class="outlook__block">
          <h3 class="outlook__title">Rain next 2 hours</h3>
          <svg class="outlook__rain" viewBox="0 0 320 64" preserveAspectRatio="none" role="img" aria-label="${label}">
            <defs><linearGradient id="outlookRain" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#7fb6ff"/><stop offset="1" stop-color="#3b7fe0"/></linearGradient></defs>
            ${bars}
          </svg>
          <div class="outlook__axis" aria-hidden="true"><span>Now</span><span>1 hr</span><span>2 hrs</span></div>
        </div>`;
      }
    }

    const today = this._todayDateKey();
    const days = daily.time.map((date, i) => ({ date, ...Utils.dayNightTemps(daily, h, i, this._tz) }))
      .filter((d) => d.date >= today && this._num(d.high) != null && this._num(d.low) != null)
      .slice(0, 14);
    let rangeHTML = '';
    if (days.length) {
      const lo = Math.min(...days.map((d) => Math.min(d.low, d.high)));
      const hi = Math.max(...days.map((d) => Math.max(d.low, d.high)));
      const span = Math.max(1, hi - lo);
      const cols = days.map((d, i) => {
        const high = Math.max(d.high, d.low), low = Math.min(d.high, d.low);
        const y = ((hi - high) / span) * 84;
        const bh = Math.max(6, ((high - low) / span) * 84);
        const name = new Date(`${d.date}T12:00:00Z`).toLocaleDateString('en-GB', { weekday: 'narrow', timeZone: 'UTC' });
        const full = new Date(`${d.date}T12:00:00Z`).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'short', timeZone: 'UTC' });
        return `<li class="outlook__day${d.date === today ? ' is-today' : ''}" aria-label="${full}: ${Math.round(high)}° high, ${Math.round(low)}° low">
          <b aria-hidden="true">${Math.round(high)}°</b>
          <svg viewBox="0 0 8 90" preserveAspectRatio="none" aria-hidden="true">
            <defs><linearGradient id="outlookT${i}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${Utils.getTempColor(high, units)}"/><stop offset="1" stop-color="${Utils.getTempColor(low, units)}"/></linearGradient></defs>
            <rect width="8" height="90" rx="4" fill="rgba(255,255,255,0.07)"/>
            <rect y="${Math.min(y, 90 - bh).toFixed(1)}" width="8" height="${bh.toFixed(1)}" rx="4" fill="url(#outlookT${i})"/>
          </svg>
          <span aria-hidden="true">${Math.round(low)}°</span>
          <span class="outlook__weekday" aria-hidden="true">${name}</span>
        </li>`;
      }).join('');
      rangeHTML = `<div class="outlook__block">
        <h3 class="outlook__title">${days.length}-day temperatures</h3>
        <ol class="outlook__range">${cols}</ol>
      </div>`;
    }

    const tiles = vs || out ? `<div class="outlook__tiles">${vs}${out}</div>` : '';
    host.innerHTML = tiles + rainHTML + rangeHTML;
    section.classList.toggle('hidden', !host.innerHTML);
  },
});
