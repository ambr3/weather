const WeatherIcons = {
  _cache: {},

  get(code, isDay = true) {
    return this._draw(this._group(code), isDay, '', this._rainSize(code));
  },

  // Drop size shows rain amount. Drizzle small, rain medium, heavy rain larger.
  _rainSize(code) {
    const n = Number(code);
    if (n >= 51 && n <= 57) return 'drizzle';
    if (n === 65 || n === 67 || n === 82) return 'heavy';
    const g = this._group(code);
    if (g === 'rain' || g === 'thunder') return 'rain';
    return '';
  },

  _group(code) {
    const n = Number(code);
    if (!Number.isFinite(n)) return 'clear';
    if (n === 0) return 'clear';
    if (n === 1) return 'clearsome';
    if (n === 2) return 'clouds';
    if (n === 3) return 'overcast';
    if (n >= 45 && n <= 48) return 'fog';
    if (n >= 51 && n <= 57) return 'drizzle';
    if (n === 65 || n === 67 || n === 82) return 'heavy';
    if ((n >= 61 && n <= 67) || (n >= 80 && n <= 82)) return 'rain';
    if ((n >= 71 && n <= 77) || (n >= 85 && n <= 86)) return 'snow';
    if (n >= 95) return 'thunder';
    return 'clear';
  },

  skyMood(code, isDay = true) {
    const g = this._group(code);
    if (g === 'clear' || g === 'clearsome') return isDay ? 'day-clear' : 'night-clear';
    if (g === 'clouds') return isDay ? 'day-clouds' : 'night-clouds';
    if (g === 'overcast') return 'overcast';
    if (g === 'fog') return 'fog';
    if (g === 'drizzle' || g === 'rain' || g === 'heavy') return 'rain';
    if (g === 'snow') return 'snow';
    if (g === 'thunder') return 'thunder';
    return isDay ? 'day-clear' : 'night-clear';
  },

  // Wet icon and wet words only when the chance is at least this and some
  // precipitation is forecast. Below that, keep the sky Open-Meteo sent.
  WET_POP: 50,

  _isWet(code) {
    const g = this._group(code);
    return g === 'drizzle' || g === 'rain' || g === 'heavy' || g === 'snow' || g === 'thunder';
  },

  // Word on a chance line. Drizzle counts as rain.
  precipWord(code) {
    const g = this._group(code);
    if (g === 'snow') return 'snow';
    if (g === 'thunder') return 'thunder';
    return 'rain';
  },

  _nowKey(nowMs, tz) {
    if (nowMs == null || !Number.isFinite(Number(nowMs))) return '';
    if (typeof Utils === 'undefined' || !Utils.hourKey) return '';
    return Utils.hourKey(Number(nowMs), tz);
  },

  // Sky to show when a wet code is withheld. Same bands for every card.
  skyFromCover(cover) {
    const n = Number(cover);
    if (!Number.isFinite(n)) return 3;
    if (n >= 80) return 3;
    if (n >= 40) return 2;
    if (n >= 10) return 1;
    return 0;
  },

  // One rule for Now and every hour. A wet Open-Meteo code is kept only when
  // the chance is at least 50% and the amount is above zero. Otherwise the
  // sky code is kept, or cloud cover stands in for a withheld wet code.
  hourIcon(code, pop, precip, snow, cloudCover) {
    const rain = precip != null ? precip : 0;
    const sn = snow != null ? snow : 0;
    const chance = pop != null && Number(pop) >= this.WET_POP;
    if (this._isWet(code) && chance && (rain > 0 || sn > 0)) return Number(code);
    if (!this._isWet(code) && code != null) return Number(code);
    return this.skyFromCover(cloudCover);
  },

  // Most common exact code. A tie keeps the lower code.
  _modeCode(counts) {
    let best = null;
    let n = 0;
    counts.forEach((count, code) => {
      if (best == null || count > n || (count === n && Number(code) < Number(best))) {
        n = count;
        best = code;
      }
    });
    return best;
  },

  // Short word beside a day chance. Drizzle stays drizzle.
  pictureWord(code) {
    const g = this._group(code);
    if (g === 'drizzle') return 'drizzle';
    if (!this._isWet(code)) return '';
    return this.precipWord(code);
  },

  // Most common picture among hours accepted by `keep`. Null when none qualify.
  _vote(hourly, keep) {
    if (!hourly || !hourly.time || !hourly.weather_code || typeof keep !== 'function') return null;
    const groups = new Map();
    let n = 0;
    for (let k = 0; k < hourly.time.length; k++) {
      if (!keep(hourly.time[k])) continue;
      const wc = hourly.weather_code[k];
      if (wc == null) continue;
      const pop = hourly.precipitation_probability ? hourly.precipitation_probability[k] : null;
      const precip = hourly.precipitation && hourly.precipitation[k] != null ? hourly.precipitation[k] : 0;
      const snow = hourly.snowfall && hourly.snowfall[k] != null ? hourly.snowfall[k] : 0;
      const cloud = hourly.cloud_cover ? hourly.cloud_cover[k] : null;
      const icon = this.hourIcon(wc, pop, precip, snow, cloud);
      const name = this._group(icon);
      let g = groups.get(name);
      if (!g) {
        g = { count: 0, codes: new Map() };
        groups.set(name, g);
      }
      g.count += 1;
      n += 1;
      g.codes.set(icon, (g.codes.get(icon) || 0) + 1);
    }
    if (!n) return null;
    let best = null;
    groups.forEach((g) => {
      if (!best || g.count > best.count) {
        best = g;
        return;
      }
      if (g.count !== best.count) return;
      const mode = Number(this._modeCode(g.codes));
      const bestMode = Number(this._modeCode(best.codes));
      const wet = this._isWet(mode);
      const bestWet = this._isWet(bestMode);
      if (bestWet && !wet) best = g;
      else if (wet === bestWet && mode < bestMode) best = g;
    });
    if (!best) return null;
    return this._modeCode(best.codes);
  },

  // Day icon: the picture on the most hours from sunrise to sunset.
  // Today drops hours already past. At dusk (after sunset), votes dusk-to-dawn
  // when nextRiseIso is given, or falls back to hours still ahead on that date.
  // A later day does not let the night set the picture.
  dayIcon(dateStr, hourly, nowMs, tz, riseIso, setIso, nextRiseIso) {
    if (!hourly || !hourly.time || !hourly.weather_code || dateStr == null) return 3;
    const nowKey = this._nowKey(nowMs, tz);
    if (nowKey && nextRiseIso && typeof Utils !== 'undefined' && Utils.isAfterSunset && Utils.isAfterSunset(dateStr, nowMs, tz, setIso)) {
      const night = this._vote(hourly, (stamp) => Utils.hourInOvernight(stamp, dateStr, nowKey, setIso, nextRiseIso, tz));
      if (night != null) return night;
    }
    const inDay = (stamp) => typeof Utils !== 'undefined' && Utils.hourInDaylight
      ? Utils.hourInDaylight(stamp, dateStr, nowKey, riseIso, setIso, tz)
      : String(stamp || '').startsWith(String(dateStr) + 'T');
    const day = this._vote(hourly, inDay);
    if (day != null) return day;
    if (!nowKey) return 3;
    const rest = this._vote(hourly, (stamp) => typeof Utils !== 'undefined' && Utils.hourOnDate
      ? Utils.hourOnDate(stamp, dateStr, nowKey)
      : false);
    return rest == null ? 3 : rest;
  },

  // Word beside the day chance. It matches the day icon. A sky icon has no
  // rain, drizzle, snow, or thunder word.
  dayPrecipWord(dateStr, hourly, nowMs, tz, riseIso, setIso, nextRiseIso) {
    const icon = this.dayIcon(dateStr, hourly, nowMs, tz, riseIso, setIso, nextRiseIso);
    return this.pictureWord(icon);
  },

  // Amount on the daylight (or dusk-to-dawn after sunset) hours whose icon uses the day word.
  dayShownAmount(dateStr, hourly, nowMs, tz, riseIso, setIso, nextRiseIso) {
    const word = this.dayPrecipWord(dateStr, hourly, nowMs, tz, riseIso, setIso, nextRiseIso);
    const out = { word, precip: 0, snow: 0 };
    if (!word || !hourly || !hourly.time || !hourly.weather_code || dateStr == null) return out;
    const nowKey = this._nowKey(nowMs, tz);
    const dusk = !!(
      nowKey && nextRiseIso && typeof Utils !== 'undefined'
      && Utils.isAfterSunset && Utils.isAfterSunset(dateStr, nowMs, tz, setIso)
    );
    const inDay = (stamp) => typeof Utils !== 'undefined' && Utils.hourInDaylight
      ? Utils.hourInDaylight(stamp, dateStr, nowKey, riseIso, setIso, tz)
      : false;
    let any = false;
    const add = (stamp) => {
      if (dusk && typeof Utils !== 'undefined' && Utils.hourInOvernight) {
        return Utils.hourInOvernight(stamp, dateStr, nowKey, setIso, nextRiseIso, tz);
      }
      if (typeof Utils !== 'undefined' && Utils.hourInDaylight) return inDay(stamp);
      return false;
    };
    const sum = (keep) => {
      for (let k = 0; k < hourly.time.length; k++) {
        if (!keep(hourly.time[k])) continue;
        any = true;
        const wc = hourly.weather_code[k];
        if (wc == null) continue;
        const pop = hourly.precipitation_probability ? hourly.precipitation_probability[k] : null;
        const precip = hourly.precipitation && hourly.precipitation[k] != null ? Number(hourly.precipitation[k]) : 0;
        const snow = hourly.snowfall && hourly.snowfall[k] != null ? Number(hourly.snowfall[k]) : 0;
        const cloud = hourly.cloud_cover ? hourly.cloud_cover[k] : null;
        const icon = this.hourIcon(wc, pop, precip, snow, cloud);
        if (this.pictureWord(icon) !== word) continue;
        if (Number.isFinite(precip)) out.precip += precip;
        if (Number.isFinite(snow)) out.snow += snow;
      }
    };
    sum(add);
    if (!any && nowKey) {
      sum((stamp) => Utils.hourOnDate(stamp, dateStr, nowKey));
    }
    return out;
  },

  // Sustained wind thresholds in mph: breezy from 15, strong from 25.
  windLevel(speed, unit = 'mph') {
    if (speed == null || speed === '' || typeof speed === 'boolean') return '';
    const n = Number(speed);
    if (!Number.isFinite(n) || n < 0) return '';
    const toKmh = { kmh: 1, mph: 1.60934, kn: 1.852, ms: 3.6 };
    const mph = unit === 'mph' || !toKmh[unit] ? n : n * toKmh[unit] / 1.60934;
    if (mph >= 25 - 1e-6) return 'strong';
    if (mph >= 15 - 1e-6) return 'breezy';
    return '';
  },

  windLabel(speed, unit = 'mph') {
    const level = this.windLevel(speed, unit);
    return level === 'strong' ? 'Strong wind' : level === 'breezy' ? 'Breezy' : '';
  },

  getWithWind(code, isDay, speed, unit = 'mph') {
    return this._draw(this._group(code), isDay, this.windLevel(speed, unit), this._rainSize(code));
  },

  // Sheet words under a weather icon. compact is the hour-strip short form.
  iconLabel(code, isDay = true, speed, unit = 'mph', compact = false) {
    const g = this._group(code);
    const night = !isDay;
    const wind = this.windLevel(speed, unit);
    const full = {
      clear: night ? 'Clear night' : 'Clear day',
      clearsome: night ? 'Mainly clear night' : 'Mainly clear day',
      clouds: night ? 'Partly cloudy night' : 'Partly cloudy day',
      overcast: night ? 'Overcast night' : 'Overcast day',
      fog: night ? 'Fog night' : 'Fog day',
      drizzle: night ? 'Drizzle night' : 'Drizzle',
      rain: night ? 'Rain night' : 'Rain',
      heavy: night ? 'Heavy rain night' : 'Heavy rain',
      snow: night ? 'Snow night' : 'Snow',
      thunder: night ? 'Thunder night' : 'Thunder',
    };
    const short = {
      clear: night ? 'Clear night' : 'Clear',
      clearsome: 'Mainly clear',
      clouds: 'Partly cloudy',
      overcast: 'Overcast',
      fog: 'Fog',
      drizzle: 'Drizzle',
      rain: 'Rain',
      heavy: 'Heavy rain',
      snow: 'Snow',
      thunder: 'Thunder',
    };
    let word = (compact ? short : full)[g] || (compact ? 'Clear' : (night ? 'Clear night' : 'Clear day'));
    if (wind === 'breezy') word += ' breezy';
    if (wind === 'strong') word += compact ? ' strong' : ' strong wind';
    return word;
  },

  _draw(group, isDay, wind, rainSize) {
    const key = `${isDay ? 'day' : 'night'}_${group}_${wind || 'calm'}_${rainSize || ''}`;
    if (key in this._cache) return this._cache[key];
    this._cache[key] = this._paint(group, !!isDay, wind || '');
    return this._cache[key];
  },

  _tone: {
    sun: '#E4C56A',
    sunEdge: '#C49A3E',
    ray: '#E0B85A',
    moon: '#E8D9A4',
    moonEdge: '#C4B06A',
    cloud: '#E6E1D6',
    cloudBack: '#C4BEB2',
    cloudHeavy: '#B7B1A4',
    drop: '#DDD7CB',
    flake: '#F0EBE0',
    fog: '#D4CFC4',
    windLight: '#DDD7CB',
    windStrong: '#E4C56A',
    bolt: '#E4C56A',
    boltEdge: '#C49A3E',
  },

  _cloudPath: 'M18.2 43.8c-6.4 0-11.3-4.3-11.3-9.7 0-4.8 3.5-8.8 8.2-9.8.7-6.8 6.2-11.9 13.1-11.9 4.7 0 8.8 2.4 11.1 6 1.5-1.3 3.5-2.1 5.8-2.1 5.1 0 9.2 3.9 9.4 8.9 4.6.8 8.1 4.8 8.1 9.6 0 5.5-4.9 9-11.1 9H18.2z',
  _smallCloudPath: 'M40.8 48.6c-4 0-7.1-2.7-7.1-6.1 0-3 2.2-5.5 5.1-6.1.4-4.2 3.8-7.4 8-7.4 2.9 0 5.4 1.4 6.8 3.6.9-.8 2.1-1.2 3.4-1.2 3.1 0 5.6 2.4 5.8 5.4 2.9.5 5 3 5 5.9 0 3.4-3 5.9-6.8 5.9H40.8z',

  _kind(group) {
    if (group === 'clearsome') return 'mainly';
    if (group === 'clouds') return 'partly';
    return group;
  },

  _paint(group, isDay, wind) {
    const night = !isDay;
    const kind = this._kind(group);
    const windCls = wind ? ` wi-wind--${wind}` : '';
    const klass = `wi ${night ? 'wi-night' : 'wi-day'} wi-${group}${windCls}`;
    const C = this._tone;
    let body = '';
    if (kind === 'clear') {
      body = night
        ? this._moon(wind ? 26 : 32, 32, wind ? 13.6 : 14.5)
        : this._sun(wind ? 26 : 32, 32, wind ? 11.6 : 12.2);
    } else if (kind === 'mainly') {
      body = night
        ? `${this._moon(wind ? 22 : 24, 24, 12.4)}${this._smallCloud()}`
        : `${this._sun(wind ? 22 : 24, 24, 11.2)}${this._smallCloud()}`;
    } else if (kind === 'partly') {
      body = `${night ? this._moon(16, 16, 9.2) : this._sun(wind ? 40 : 46, 15, 8.2)}${this._cloud(C.cloud, wind ? -8 : 2, 6, wind ? 0.76 : 0.94)}`;
    } else if (kind === 'overcast') {
      body = `${night ? this._moon(12.5, 11, 8.4) : ''}${this._cloud(C.cloudBack, wind ? -8 : -1, -4, wind ? 0.68 : 0.84, 'wi-cloud-back')}${this._cloud(C.cloud, wind ? -4 : 4, 8, wind ? 0.74 : 0.94)}`;
    } else if (kind === 'fog') {
      body = `${night ? this._moon(13, 11.2, 8.2) : `<circle class="wi-sun-disc" cx="18" cy="14" r="7.6" fill="${C.sun}" stroke="${C.sunEdge}" stroke-width="1.1"/>`}${this._fogBands(wind)}`;
    } else {
      const fill = kind === 'heavy' ? C.cloudHeavy : C.cloud;
      body = `${night ? this._moon(14, 10, 8) : ''}${this._cloud(fill, wind ? -8 : 2, -6, wind ? 0.72 : 0.9)}${this._precipShift(kind, wind)}`;
    }
    if (wind) body += this._windPlace(kind, wind);
    return this._svg(body, klass);
  },

  _svg(body, klass = 'wi') {
    return `<svg class="${klass}" viewBox="0 0 64 64" xmlns="http://www.w3.org/2000/svg" width="100%" height="100%" aria-hidden="true">${body}</svg>`;
  },

  _sun(cx, cy, r) {
    const C = this._tone;
    const rays = [];
    for (let i = 0; i < 8; i++) {
      const a = (Math.PI / 4) * i;
      const x1 = cx + Math.cos(a) * (r + 2.4);
      const y1 = cy + Math.sin(a) * (r + 2.4);
      const x2 = cx + Math.cos(a) * (r + 7.4);
      const y2 = cy + Math.sin(a) * (r + 7.4);
      rays.push(`<line x1="${x1.toFixed(1)}" y1="${y1.toFixed(1)}" x2="${x2.toFixed(1)}" y2="${y2.toFixed(1)}" stroke="${C.ray}" stroke-width="2.5" stroke-linecap="round"/>`);
    }
    return `<g class="wi-rays">${rays.join('')}</g><circle class="wi-sun-disc" cx="${cx}" cy="${cy}" r="${r}" fill="${C.sun}" stroke="${C.sunEdge}" stroke-width="1.2"/>`;
  },

  // Sheet crescent as a path, so repeated night icons do not share a mask id.
  _moon(cx, cy, r) {
    const C = this._tone;
    const k = r / 9;
    const sw = (1 / k).toFixed(2);
    return `<g class="wi-moon" transform="translate(${Number(cx).toFixed(2)} ${Number(cy).toFixed(2)}) scale(${k.toFixed(3)}) translate(-12 -12)"><path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z" fill="${C.moon}" stroke="${C.moonEdge}" stroke-width="${sw}"/></g>`;
  },

  _cloud(fill, dx, dy, s, klass = 'wi-cloud') {
    return `<g class="${klass}"><path d="${this._cloudPath}" fill="${fill}" transform="translate(${dx} ${dy}) scale(${s})"/></g>`;
  },

  _smallCloud() {
    return `<g class="wi-cloud-sm"><path d="${this._smallCloudPath}" fill="${this._tone.cloud}"/></g>`;
  },

  _teardrop(x, y, s, n, blown) {
    const w = 2.35 * s;
    const h = 6.1 * s;
    const d = `M${x} ${y}c0 0 ${(-w).toFixed(2)} ${(h * 0.58).toFixed(2)} ${(-w).toFixed(2)} ${(h * 0.76).toFixed(2)}a${w.toFixed(2)} ${w.toFixed(2)} 0 1 0 ${(w * 2).toFixed(2)} 0c0 ${(-h * 0.18).toFixed(2)} ${(-w).toFixed(2)} ${(-h * 0.76).toFixed(2)} ${(-w).toFixed(2)} ${(-h * 0.76).toFixed(2)}z`;
    return `<path class="wi-drop wi-drop-${n}${blown ? ' wi-blown' : ''}" d="${d}" fill="${this._tone.drop}"/>`;
  },

  _flake(cx, cy, r, n, blown) {
    const d = +(r * 0.7).toFixed(2);
    return `<g class="wi-flake wi-flake-${n}${blown ? ' wi-blown' : ''}" stroke="${this._tone.flake}" stroke-width="1.85" stroke-linecap="round">
      <line x1="${cx}" y1="${(cy - r).toFixed(2)}" x2="${cx}" y2="${(cy + r).toFixed(2)}"/>
      <line x1="${(cx - r).toFixed(2)}" y1="${cy}" x2="${(cx + r).toFixed(2)}" y2="${cy}"/>
      <line x1="${(cx - d).toFixed(2)}" y1="${(cy - d).toFixed(2)}" x2="${(cx + d).toFixed(2)}" y2="${(cy + d).toFixed(2)}"/>
      <line x1="${(cx + d).toFixed(2)}" y1="${(cy - d).toFixed(2)}" x2="${(cx - d).toFixed(2)}" y2="${(cy + d).toFixed(2)}"/>
    </g>`;
  },

  _bolt() {
    const C = this._tone;
    return `<polygon class="wi-bolt" points="34.2,34.6 25.4,47.2 31.4,47.2 27.6,56.4 44.2,44.4 37.6,44.4 41.6,34.6" fill="${C.bolt}" stroke="${C.boltEdge}" stroke-width="0.8"/>`;
  },

  _fogBands(wind) {
    const C = this._tone;
    const right = wind ? 42 : 55;
    const mid = wind ? 40 : 52;
    const line = (x1, y, x2, w, op) =>
      `<line x1="${x1}" y1="${y}" x2="${x2}" y2="${y}" stroke="${C.fog}" stroke-width="${w}" stroke-linecap="round" opacity="${op}"/>`;
    return `<g class="wi-fog${wind ? ' wi-fog--blown' : ''}">
      ${this._cloud(C.cloudBack, wind ? -7 : 3, -8, wind ? 0.74 : 0.88, 'wi-cloud-back')}
      ${line(9, 34, right, 2.7, 0.95)}
      ${line(12, 40.5, mid, 2.5, 0.78)}
      ${line(9, 47, right, 2.5, 0.58)}
      ${line(16, 53.2, wind ? 36 : 48, 2.2, 0.4)}
    </g>`;
  },

  // Hooked wind mark from the approved sheet. Breezy is lighter. Strong is stronger.
  _windMark(level, ox, oy, s) {
    if (!level) return '';
    const strong = level === 'strong';
    const stroke = strong ? this._tone.windStrong : this._tone.windLight;
    const w = strong ? 2.45 : 2.05;
    const op = strong ? 1 : 0.92;
    const k = s || 1;
    const strokes = [
      'M0 3.6h10.4c2.7 0 4.3-1.3 4.3-3.2 0-1.7-1.4-2.8-3.2-2.8-1.4 0-2.4.8-2.6 2',
      'M0 8.8h12.8c2.9 0 4.6-1.4 4.6-3.4 0-1.8-1.5-3-3.4-3-1.5 0-2.6.8-2.8 2.1',
      'M0 14h10.6c2.7 0 4.3 1.3 4.3 3.2 0 1.7-1.4 2.8-3.2 2.8-1.4 0-2.4-.8-2.6-2',
    ];
    return `<g class="wi-wind-mark" transform="translate(${ox} ${oy}) scale(${k})" fill="none" stroke="${stroke}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round" opacity="${op}">${strokes.map((d) => `<path d="${d}"/>`).join('')}</g>`;
  },

  _precip(kind, wind) {
    const blown = !!wind;
    if (kind === 'drizzle') {
      return [
        this._teardrop(22.5, 40.4, 0.62, 1, blown),
        this._teardrop(30.5, 39.8, 0.62, 2, blown),
        this._teardrop(38.5, 40.4, 0.62, 3, blown),
        this._teardrop(26.5, 47.8, 0.62, 4, blown),
        this._teardrop(34.5, 47.6, 0.62, 5, blown),
      ].join('');
    }
    if (kind === 'heavy') {
      return [
        this._teardrop(20.2, 38.6, 1.38, 1, blown),
        this._teardrop(32, 37.8, 1.42, 2, blown),
        this._teardrop(43.8, 38.6, 1.38, 3, blown),
        this._teardrop(26, 50.2, 1.32, 4, blown),
        this._teardrop(38, 50.2, 1.32, 5, blown),
      ].join('');
    }
    if (kind === 'snow') {
      return `${this._flake(20, 46.5, 4.6, 1, blown)}${this._flake(32.5, 52.2, 4.3, 2, blown)}${this._flake(45, 46, 4.7, 3, blown)}`;
    }
    if (kind === 'thunder') {
      return `${this._teardrop(18, 40.2, 1.12, 1, blown)}${this._teardrop(48, 40.4, 1.12, 2, blown)}${this._bolt()}`;
    }
    return [
      this._teardrop(21, 39.4, 1.12, 1, blown),
      this._teardrop(32, 38.6, 1.18, 2, blown),
      this._teardrop(43, 39.6, 1.12, 3, blown),
      this._teardrop(26.5, 49.4, 1.08, 4, blown),
      this._teardrop(37.5, 49.6, 1.08, 5, blown),
    ].join('');
  },

  _precipShift(kind, wind) {
    const wet = kind === 'snow' ? 'wi-snow' : 'wi-rain';
    const blown = wind ? ` ${wet}--blown` : '';
    const inner = this._precip(kind, wind);
    if (!wind) return `<g class="${wet}${blown}">${inner}</g>`;
    const dx = kind === 'thunder' ? -2.4 : -3.2;
    return `<g class="${wet}${blown}" transform="translate(${dx} 0)">${inner}</g>`;
  },

  _windPlace(kind, wind) {
    const strong = wind === 'strong';
    const s = strong ? 0.92 : 0.86;
    if (kind === 'clear') return this._windMark(wind, 45.2, 23.6, s);
    if (kind === 'mainly') return this._windMark(wind, 45.4, 16.4, strong ? 0.84 : 0.78);
    if (kind === 'partly') return this._windMark(wind, 47.2, 30.6, strong ? 0.8 : 0.74);
    if (kind === 'overcast') return this._windMark(wind, 47.4, 24.8, strong ? 0.8 : 0.74);
    if (kind === 'fog') return this._windMark(wind, 46.8, 12.4, strong ? 0.8 : 0.74);
    return this._windMark(wind, 47.4, 17.6, strong ? 0.82 : 0.76);
  },
};