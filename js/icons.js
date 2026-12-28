const WeatherIcons = {
  _cache: {},

  get(code, isDay = true) {
    const n = isDay ? 'day' : 'night';
    const key = `${n}_${this._group(code)}`;
    if (key in this._cache) return this._cache[key];
    const icons = {
      day_clear: this._sun,
      night_clear: this._moon,
      day_clearsome: this._sunFewCloud,
      night_clearsome: this._moonFewCloud,
      day_clouds: this._cloudSun,
      night_clouds: this._cloudMoon,
      day_overcast: this._cloudOvercast,
      night_overcast: this._cloudOvercast,
      day_fog: this._fogDay,
      night_fog: this._fogNight,
      day_drizzle: this._drizzleDay,
      night_drizzle: this._drizzleNight,
      day_rain: this._rainDay,
      night_rain: this._rainNight,
      day_snow: this._snowDay,
      night_snow: this._snowNight,
      day_thunder: this._thunderDay,
      night_thunder: this._thunderNight,
    };
    this._cache[key] = (icons[key] || icons.day_clear)();
    return this._cache[key];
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
    if (g === 'drizzle' || g === 'rain') return 'rain';
    if (g === 'snow') return 'snow';
    if (g === 'thunder') return 'thunder';
    return isDay ? 'day-clear' : 'night-clear';
  },

  // Wet icon and wet words only when the chance is at least this and some
  // precipitation is forecast. Below that, keep the sky Open-Meteo sent.
  WET_POP: 50,

  _isWet(code) {
    const g = this._group(code);
    return g === 'drizzle' || g === 'rain' || g === 'snow' || g === 'thunder';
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
    const base = this.get(code, isDay);
    const level = this.windLevel(speed, unit);
    if (!level) return base;
    const key = `wind_${level}_${isDay ? 'day' : 'night'}_${this._group(code)}`;
    if (key in this._cache) return this._cache[key];
    const h = Number(base.match(/viewBox="0 0 64 (\d+)"/)[1]);
    const body = base.slice(base.indexOf('>') + 1, base.lastIndexOf('</svg>'));
    const group = this._group(code);
    let scale = 0.86;
    let y = 0;
    if (group === 'clear') {
      scale = isDay ? 0.94 : 0.88;
      y = 19.5 - 32 * scale;
    } else if (group === 'fog') {
      scale = 0.74;
      y = isDay ? -2 : -13;
    } else if (group === 'overcast') {
      scale = 1;
      y = -4;
    } else if (h === 72) {
      scale = 0.74;
      y = isDay ? -4 : -2;
    }
    const x = 32 - 32 * scale;
    const strong = level === 'strong';
    const paths = strong
      ? 'M8 48H47c6 0 8-4 4-5c-3-1-5 0-4 2M4 55H54c7 0 8 6 2 6c-3 0-5-2-4-3M15 61H43'
      : 'M10 49H46c6 0 8-5 4-6c-3-1-5 0-4 2M10 58H39';
    const label = strong ? 'Strong wind' : 'Breezy';
    const svg = this._svg(`<title>${label}</title><g transform="translate(${x.toFixed(2)} ${y.toFixed(2)}) scale(${scale.toFixed(4)})">${body}</g><g class="wi-wind wi-wind--${level}" fill="none" stroke="${strong ? '#F97316' : '#38A3C7'}" stroke-width="${strong ? 4.6 : 4.2}" stroke-linecap="round" stroke-linejoin="round"><path d="${paths}"/></g>`);
    this._cache[key] = svg;
    return svg;
  },

  _svg(body, viewBox = '0 0 64 64') {
    return `<svg viewBox="${viewBox}" xmlns="http://www.w3.org/2000/svg" width="100%" height="100%" aria-hidden="true">${body}</svg>`;
  },

  // Cloud silhouette: three separate puffs, each a different size and offset,
  // no connecting path or flat bottom.
  _cloud: (fill = '#FFFFFF') => `
    <g class="wi-cloud">
      <g transform="translate(0,1.5)" opacity="0.65">
        <circle cx="17" cy="27" r="7.5" fill="#8FA6BB"/>
        <circle cx="31" cy="22" r="14"   fill="#8FA6BB"/>
        <circle cx="46" cy="26" r="9.5"  fill="#8FA6BB"/>
      </g>
      <circle cx="17" cy="27" r="7.5" fill="${fill}"/>
      <circle cx="31" cy="22" r="14"   fill="${fill}"/>
      <circle cx="46" cy="26" r="9.5"  fill="${fill}"/>
    </g>
  `,

  // Small cloud used on "mainly clear" icons, tucked in the lower-right.
  _smallCloud: () => `
    <g class="wi-cloud-sm">
      <g transform="translate(0,1.5)" opacity="0.55">
        <circle cx="47" cy="40" r="8"   fill="#9FB3C4"/>
        <circle cx="60" cy="36" r="9.5" fill="#9FB3C4"/>
      </g>
      <circle cx="47" cy="40" r="8"   fill="#FFFFFF"/>
      <circle cx="60" cy="36" r="9.5" fill="#FFFFFF"/>
    </g>
  `,

  // Sun disc with rays.
  _sunBody: (cx = 32, cy = 32, r = 13) => {
    const ray = 6;
    const s = Math.round(r * 0.7071);
    const e = Math.round((r + ray) * 0.7071);
    return `
      <g class="wi-rays" stroke="#FFC93C" stroke-width="2.4" stroke-linecap="round">
        <line x1="${cx}" y1="${cy - r - ray}" x2="${cx}" y2="${cy - r}"/>
        <line x1="${cx}" y1="${cy + r}" x2="${cx}" y2="${cy + r + ray}"/>
        <line x1="${cx - r - ray}" y1="${cy}" x2="${cx - r}" y2="${cy}"/>
        <line x1="${cx + r}" y1="${cy}" x2="${cx + r + ray}" y2="${cy}"/>
        <line x1="${cx - e}" y1="${cy - e}" x2="${cx - s}" y2="${cy - s}"/>
        <line x1="${cx + e}" y1="${cy - e}" x2="${cx + s}" y2="${cy - s}"/>
        <line x1="${cx - e}" y1="${cy + e}" x2="${cx - s}" y2="${cy + s}"/>
        <line x1="${cx + e}" y1="${cy + e}" x2="${cx + s}" y2="${cy + s}"/>
      </g>
      <circle class="wi-sun-disc" cx="${cx}" cy="${cy}" r="${r}" fill="#FFD93D" stroke="#F0A520" stroke-width="1.4"/>
    `;
  },

  // True crescent moon: two arcs, no hand-drawn bezier wobble.
  _crescent: (s = 2.3, cx = 32, cy = 32) => {
    const off = 11.5 * s;
    return `<g class="wi-moon"><path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z" fill="#F6E78B" stroke="#D9B94A" stroke-width="0.7" transform="translate(${(cx - off).toFixed(1)}, ${(cy - off).toFixed(1)}) scale(${s})"/></g>`;
  },

  _sun: () => WeatherIcons._svg(`${WeatherIcons._sunBody(32, 32, 13)}`),

  _moon: () => WeatherIcons._svg(`${WeatherIcons._crescent(2.3, 32, 32)}`),

  // Code 1 - mainly clear: sun/moon prominent, small cloud in the corner.
  _sunFewCloud: () => WeatherIcons._svg(`
    ${WeatherIcons._sunBody(30, 30, 13)}
    ${WeatherIcons._smallCloud()}
  `),

  _moonFewCloud: () => WeatherIcons._svg(`
    ${WeatherIcons._crescent(1.6, 30, 30)}
    ${WeatherIcons._smallCloud()}
  `),

  // Code 2 - partly cloudy: sun/moon peeks from BEHIND the cloud.
  _cloudSun: () => WeatherIcons._svg(`
    ${WeatherIcons._sunBody(45, 16, 8)}
    ${WeatherIcons._cloud()}
  `),

  _cloudMoon: () => WeatherIcons._svg(`
    ${WeatherIcons._crescent(1.3, 24, 14)}
    ${WeatherIcons._cloud()}
  `),

  // Code 3 - overcast: a plain cloud with no sun/moon, clearly distinct from
  // the "partly cloudy" icons and visible on pale backgrounds.
  _cloudOvercast: () => WeatherIcons._svg(`${WeatherIcons._cloud()}`),

  // A single raindrop: teardrop path (pointed top, rounded bulb) with a small
  // gloss highlight, rotated along its fall direction. A pale white rim keeps
  // the drop readable on any card background.
  _drop: (x, y, angle = -16, r = 4.6) => `
    <g transform="translate(${x},${y}) rotate(${angle})">
      <path d="M0 ${(-r * 1.4).toFixed(1)} C ${(r * 0.9).toFixed(1)} ${(-r * 0.2).toFixed(1)} ${(r * 0.9).toFixed(1)} ${(r * 0.75).toFixed(1)} 0 ${(r * 1.05).toFixed(1)} C ${(-r * 0.9).toFixed(1)} ${(r * 0.75).toFixed(1)} ${(-r * 0.9).toFixed(1)} ${(-r * 0.2).toFixed(1)} 0 ${(-r * 1.4).toFixed(1)} Z" fill="#2E7FD4" stroke="#FFFFFF" stroke-width="0.8"/>
      <circle cx="${(-r * 0.3).toFixed(1)}" cy="${(r * 0.12).toFixed(1)}" r="${(r * 0.3).toFixed(1)}" fill="#C9E2FF" opacity="0.9"/>
    </g>
  `,

  // Heavy rain: a staggered pour of droplets tumbling out from under the cloud.
  _drops: () => `
    <g class="wi-drop wi-drop-1">${WeatherIcons._drop(22, 52, -16)}</g>
    <g class="wi-drop wi-drop-2">${WeatherIcons._drop(32, 47, -16)}</g>
    <g class="wi-drop wi-drop-3">${WeatherIcons._drop(42, 51, -16)}</g>
  `,

  // Drizzle: a couple of fine teardrops in a staggered pair, angled like the
  // rain drops so all rain-icons share the same drop language.
  _drizzleDrops: () => `
    <g class="wi-drop wi-drop-1">${WeatherIcons._drop(27, 48, -16, 3.4)}</g>
    <g class="wi-drop wi-drop-2">${WeatherIcons._drop(39, 51, -16, 3.4)}</g>
  `,

  // Snowflakes peek from under the cloud; a pale blue outline keeps the white
  // flakes readable on bright cards.
  _snowDots: () => `
    <circle class="wi-flake wi-flake-1" cx="22" cy="55" r="3" fill="#FFFFFF" stroke="#C9DFF2" stroke-width="1"/>
    <circle class="wi-flake wi-flake-2" cx="33" cy="58" r="2.6" fill="#FFFFFF" stroke="#C9DFF2" stroke-width="1"/>
    <circle class="wi-flake wi-flake-3" cx="43" cy="54" r="3.1" fill="#FFFFFF" stroke="#C9DFF2" stroke-width="1"/>
    <circle class="wi-flake wi-flake-4" cx="52" cy="57.5" r="2.4" fill="#FFFFFF" stroke="#C9DFF2" stroke-width="1"/>
  `,

  _bolt: () => `
    <polygon class="wi-bolt" points="33,47 26,57 31,57 28,62 42,54 36,54 39,47" fill="#FFC93C" stroke="#E8A10E" stroke-width="0.8"/>
  `,

  _moonPeek: () => `${WeatherIcons._crescent(1.2, 22, 15)}`,

  // Precipitation icons use a taller viewBox so long drops/dots are never clipped.
  _precipSvg: (body) => WeatherIcons._svg(body, '0 0 64 72'),

  _drizzleDay: () => WeatherIcons._precipSvg(`
    ${WeatherIcons._drizzleDrops()}
    ${WeatherIcons._cloud()}
  `),

  _drizzleNight: () => WeatherIcons._precipSvg(`
    ${WeatherIcons._moonPeek()}
    ${WeatherIcons._drizzleDrops()}
    ${WeatherIcons._cloud()}
  `),

  _rainDay: () => WeatherIcons._precipSvg(`
    ${WeatherIcons._drops()}
    ${WeatherIcons._cloud()}
  `),

  _rainNight: () => WeatherIcons._precipSvg(`
    ${WeatherIcons._moonPeek()}
    ${WeatherIcons._drops()}
    ${WeatherIcons._cloud()}
  `),

  _snowDay: () => WeatherIcons._precipSvg(`
    ${WeatherIcons._snowDots()}
    ${WeatherIcons._cloud()}
  `),

  _snowNight: () => WeatherIcons._precipSvg(`
    ${WeatherIcons._moonPeek()}
    ${WeatherIcons._snowDots()}
    ${WeatherIcons._cloud()}
  `),

  _thunderDay: () => WeatherIcons._precipSvg(`
    ${WeatherIcons._cloud()}
    ${WeatherIcons._drops()}
    ${WeatherIcons._bolt()}
  `),

  _thunderNight: () => WeatherIcons._precipSvg(`
    ${WeatherIcons._moonPeek()}
    ${WeatherIcons._cloud()}
    ${WeatherIcons._drops()}
    ${WeatherIcons._bolt()}
  `),

  _fogDay: () => WeatherIcons._svg(`
    <circle class="wi-sun-disc" cx="32" cy="15" r="9" fill="#FFD93D" opacity="0.5"/>
    <g class="wi-fog">
      <line x1="10" y1="31" x2="54" y2="31" stroke="#D8E0EA" stroke-width="2.5" stroke-linecap="round" opacity="0.9"/>
      <line x1="14" y1="38" x2="50" y2="38" stroke="#D8E0EA" stroke-width="2.5" stroke-linecap="round" opacity="0.7"/>
      <line x1="10" y1="45" x2="54" y2="45" stroke="#D8E0EA" stroke-width="2.5" stroke-linecap="round" opacity="0.5"/>
      <line x1="18" y1="52" x2="46" y2="52" stroke="#D8E0EA" stroke-width="2" stroke-linecap="round" opacity="0.4"/>
    </g>
  `),

  _fogNight: () => WeatherIcons._svg(`
    <g class="wi-fog">
      <line x1="10" y1="29" x2="54" y2="29" stroke="#D8E0EA" stroke-width="2.5" stroke-linecap="round" opacity="0.8"/>
      <line x1="14" y1="36" x2="50" y2="36" stroke="#D8E0EA" stroke-width="2.5" stroke-linecap="round" opacity="0.6"/>
      <line x1="10" y1="43" x2="54" y2="43" stroke="#D8E0EA" stroke-width="2.5" stroke-linecap="round" opacity="0.45"/>
      <line x1="18" y1="50" x2="46" y2="50" stroke="#D8E0EA" stroke-width="2" stroke-linecap="round" opacity="0.35"/>
      <line x1="14" y1="56" x2="50" y2="56" stroke="#D8E0EA" stroke-width="2" stroke-linecap="round" opacity="0.25"/>
    </g>
  `),
};