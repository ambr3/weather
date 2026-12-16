const Utils = {
  IntlCache: new Map(),

  _dtf(tz, opts) {
    const key = `${tz || ''}|${JSON.stringify(opts)}`;
    let f = this.IntlCache.get(key);
    if (!f) {
      f = new Intl.DateTimeFormat('en-US', { timeZone: tz, ...opts });
      this.IntlCache.set(key, f);
    }
    return f;
  },

  formatTemp(value, units) {
    if (value == null || value === '' || typeof value === 'boolean' || !Number.isFinite(Number(value))) return '—';
    const rounded = Math.round(Number(value));
    return units === 'imperial' ? `${rounded}°F` : `${rounded}°C`;
  },

  // Next calendar YYYY-MM-DD (UTC date math — fine for date-only strings).
  nextDateKey(dateStr) {
    const parts = String(dateStr || '').split('-').map(Number);
    if (parts.length < 3 || parts.some((n) => !Number.isFinite(n))) return null;
    const dt = new Date(Date.UTC(parts[0], parts[1] - 1, parts[2] + 1));
    return dt.toISOString().slice(0, 10);
  },

  // BBC / NWS-style pair for a forecast day:
  // high = max from sunrise→sunset (else 06:00–18:00 local)
  // low  = min from sunset→next sunrise (else 18:00→next 06:00) — the coming night
  // Only replaces the Open-Meteo calendar pair when BOTH windows have samples and
  // hourly coverage reaches within 1h of each window end (avoids a mild last-day
  // evening-only “low”, and mixed calendar/day-night semantics).
  dayNightTemps(daily, hourly, dayIndex, tz) {
    const i = dayIndex | 0;
    const date = daily && daily.time && daily.time[i];
    const apiHigh = daily && daily.temperature_2m_max && daily.temperature_2m_max[i];
    const apiLow = daily && daily.temperature_2m_min && daily.temperature_2m_min[i];
    const apiFeelsHigh = daily && daily.apparent_temperature_max && daily.apparent_temperature_max[i];
    const apiFeelsLow = daily && daily.apparent_temperature_min && daily.apparent_temperature_min[i];
    const out = {
      high: apiHigh != null && Number.isFinite(Number(apiHigh)) ? Number(apiHigh) : null,
      low: apiLow != null && Number.isFinite(Number(apiLow)) ? Number(apiLow) : null,
      feelsHigh: apiFeelsHigh != null && Number.isFinite(Number(apiFeelsHigh)) ? Number(apiFeelsHigh) : null,
      feelsLow: apiFeelsLow != null && Number.isFinite(Number(apiFeelsLow)) ? Number(apiFeelsLow) : null,
    };
    if (!date || !hourly || !Array.isArray(hourly.time) || !Array.isArray(hourly.temperature_2m)) {
      return out;
    }

    const HOUR_MS = 3600000;
    const riseIso = daily.sunrise && daily.sunrise[i];
    const setIso = daily.sunset && daily.sunset[i];
    const nextRiseIso = daily.sunrise && daily.sunrise[i + 1];
    const nextDate = (daily.time && daily.time[i + 1]) || this.nextDateKey(date);

    const dayStart = riseIso
      ? this.parseLocal(riseIso, tz)
      : this.parseLocal(`${date}T06:00:00`, tz);
    const dayEnd = setIso
      ? this.parseLocal(setIso, tz)
      : this.parseLocal(`${date}T18:00:00`, tz);
    const nightEnd = nextRiseIso
      ? this.parseLocal(nextRiseIso, tz)
      : (nextDate ? this.parseLocal(`${nextDate}T06:00:00`, tz) : null);

    const dayOk = !isNaN(dayStart) && !isNaN(dayEnd) && dayEnd.getTime() > dayStart.getTime();
    const nightOk = dayOk && nightEnd && !isNaN(nightEnd) && nightEnd.getTime() > dayEnd.getTime();
    if (!dayOk && !nightOk) return out;

    const dayStartMs = dayOk ? dayStart.getTime() : 0;
    const dayEndMs = dayOk ? dayEnd.getTime() : 0;
    const nightStartMs = nightOk ? dayEnd.getTime() : 0;
    const nightEndMs = nightOk ? nightEnd.getTime() : 0;

    let high = null;
    let low = null;
    let feelsHigh = null;
    let feelsLow = null;
    let lastMs = null;
    const temps = hourly.temperature_2m;
    const feels = hourly.apparent_temperature;

    for (let h = 0; h < hourly.time.length; h++) {
      const tIso = hourly.time[h];
      if (!tIso) continue;
      const t = this.parseLocal(tIso, tz);
      if (isNaN(t)) continue;
      const ms = t.getTime();
      lastMs = ms;
      const temp = temps[h];
      const feel = feels && feels[h];

      if (dayOk && ms >= dayStartMs && ms < dayEndMs) {
        if (temp != null && Number.isFinite(Number(temp))) {
          const v = Number(temp);
          if (high == null || v > high) high = v;
        }
        if (feel != null && Number.isFinite(Number(feel))) {
          const v = Number(feel);
          if (feelsHigh == null || v > feelsHigh) feelsHigh = v;
        }
      }
      if (nightOk && ms >= nightStartMs && ms < nightEndMs) {
        if (temp != null && Number.isFinite(Number(temp))) {
          const v = Number(temp);
          if (low == null || v < low) low = v;
        }
        if (feel != null && Number.isFinite(Number(feel))) {
          const v = Number(feel);
          if (feelsLow == null || v < feelsLow) feelsLow = v;
        }
      }
    }

    // Coverage: hourly must reach within 1h of the window end (dawn for overnight).
    const dayCovered = dayOk && lastMs != null && lastMs >= dayEndMs - HOUR_MS;
    const nightCovered = nightOk && lastMs != null && lastMs >= nightEndMs - HOUR_MS;
    const highOk = high != null && dayCovered;
    const lowOk = low != null && nightCovered;
    // Commit as a pair only — never mix calendar min with daytime max.
    if (highOk && lowOk) {
      out.nightWindow = true;
      out.high = high;
      out.low = low;
      if (feelsHigh != null) out.feelsHigh = feelsHigh;
      if (feelsLow != null) out.feelsLow = feelsLow;
    }
    return out;
  },

  // 'YYYY-MM-DDTHH' for the hour containing epoch ms, in tz or device local.
  // Hourly stamps are location-local, so this lines up with time.slice(0, 13).
  hourKey(ms, tz) {
    const d = new Date(ms);
    if (!Number.isFinite(d.getTime())) return '';
    let year;
    let month;
    let day;
    let hour;
    if (tz) {
      try {
        const parts = {};
        for (const part of this._dtf(tz, {
          hourCycle: 'h23', year: 'numeric', month: '2-digit',
          day: '2-digit', hour: '2-digit',
        }).formatToParts(d)) {
          if (part.type !== 'literal') parts[part.type] = part.value;
        }
        year = parts.year;
        month = parts.month;
        day = parts.day;
        hour = parts.hour;
      } catch {
        year = null;
      }
    }
    if (!year) {
      const p = (n) => String(n).padStart(2, '0');
      year = String(d.getFullYear());
      month = p(d.getMonth() + 1);
      day = p(d.getDate());
      hour = p(d.getHours());
    }
    return this.rollHour24(year, month, day, hour);
  },

  // CLDR h24 reports hour 24 for 00:00–00:59 of the SAME calendar day.
  rollHour24(year, month, day, hour) {
    const p = (n) => String(n).padStart(2, '0');
    const y = String(year);
    const m = p(month);
    const d = p(day);
    let h = p(hour);
    if (h === '24') h = '00';
    return `${y}-${m}-${d}T${h}`;
  },

  // Hour on dateStr only. nowKey set: from the current hour forward.
  // Past hours stay out. The next calendar day does not count.
  hourOnDate(stamp, dateStr, nowKey) {
    const t = String(stamp || '');
    if (t.length < 13 || !dateStr || !t.startsWith(String(dateStr) + 'T')) return false;
    if (nowKey && t.slice(0, 13) < nowKey) return false;
    return true;
  },

  // Sunrise up to sunset. Missing sun uses 06:00–18:00 local. Past hours stay out.
  // Polar/post-midnight sunset (end <= start) falls back to the date window.
  hourInDaylight(stamp, dateStr, nowKey, riseIso, setIso, tz) {
    if (!this.hourOnDate(stamp, dateStr, nowKey)) return false;
    const t = this.parseLocal(stamp, tz);
    if (!t || !Number.isFinite(t.getTime())) return false;
    const start = riseIso
      ? this.parseLocal(riseIso, tz)
      : this.parseLocal(`${dateStr}T06:00:00`, tz);
    const end = setIso
      ? this.parseLocal(setIso, tz)
      : this.parseLocal(`${dateStr}T18:00:00`, tz);
    if (!start || !end || !Number.isFinite(start.getTime()) || !Number.isFinite(end.getTime())) return false;
    const sMs = start.getTime();
    const eMs = end.getTime();
    if (eMs <= sMs) return true;
    const ms = t.getTime();
    return ms >= sMs && ms < eMs;
  },

  // True at or past that day's sunset (dusk). Missing sunset uses 18:00 local.
  isAfterSunset(dateStr, nowMs, tz, setIso) {
    if (!dateStr || nowMs == null || !Number.isFinite(Number(nowMs))) return false;
    const end = setIso
      ? this.parseLocal(setIso, tz)
      : this.parseLocal(`${dateStr}T18:00:00`, tz);
    if (!end || !Number.isFinite(end.getTime())) return false;
    return Number(nowMs) >= end.getTime();
  },

  // Hours from dusk (sunset) up to dawn (next morning's sunrise).
  // Drops hours already past when nowKey is set. Missing sun uses 18:00–06:00 local.
  hourInOvernight(stamp, dateStr, nowKey, setIso, nextRiseIso, tz) {
    const s = String(stamp || '');
    if (!dateStr || s.length < 13) return false;
    if (nowKey && s.slice(0, 13) < nowKey) return false;
    const t = this.parseLocal(s, tz);
    const start = setIso
      ? this.parseLocal(setIso, tz)
      : this.parseLocal(`${dateStr}T18:00:00`, tz);
    const nextDate = this.nextDateKey(dateStr);
    const end = nextRiseIso
      ? this.parseLocal(nextRiseIso, tz)
      : (nextDate ? this.parseLocal(`${nextDate}T06:00:00`, tz) : null);
    if (!t || !start || !end) return false;
    const ms = t.getTime();
    if (!Number.isFinite(ms) || !Number.isFinite(start.getTime()) || !Number.isFinite(end.getTime())) return false;
    return ms >= start.getTime() && ms < end.getTime();
  },

  // Highest chance from sunrise to sunset. Today drops hours already past.
  // At dusk (after sunset), switches to dusk-to-dawn when nextRiseIso is given,
  // or falls back to hours still ahead on that date.
  // A later day with only night hours does not take that night chance.
  windowMaxPop(dateStr, hourly, nowMs, tz, riseIso, setIso, nextRiseIso) {
    const empty = { max: null, hasHours: false };
    if (!dateStr || !hourly || !Array.isArray(hourly.time)) return empty;
    const nowKey = nowMs != null && Number.isFinite(Number(nowMs)) ? this.hourKey(Number(nowMs), tz) : '';
    const scan = (fn) => {
      const out = { max: null, hasHours: false };
      const probs = hourly.precipitation_probability;
      for (let k = 0; k < hourly.time.length; k++) {
        if (!fn(hourly.time[k])) continue;
        out.hasHours = true;
        const p = probs ? probs[k] : null;
        if (p != null && Number.isFinite(Number(p)) && (out.max == null || Number(p) > out.max)) out.max = Number(p);
      }
      return out;
    };
    if (nowKey && nextRiseIso && this.isAfterSunset(dateStr, nowMs, tz, setIso)) {
      const night = scan((stamp) => this.hourInOvernight(stamp, dateStr, nowKey, setIso, nextRiseIso, tz));
      if (night.hasHours) return night;
    }
    const day = scan((stamp) => this.hourInDaylight(stamp, dateStr, nowKey, riseIso, setIso, tz));
    if (day.hasHours) return day;
    if (!nowKey) return empty;
    return scan((stamp) => this.hourOnDate(stamp, dateStr, nowKey));
  },

  // Daily maximum fills in only when that day has no hourly stamps.
  // Stamps with a null or zero chance do not fall through to the daily maximum.
  resolveDayPop(span, dailyMax) {
    if (span && span.max != null && span.max > 0) return Math.round(span.max);
    if (span && span.hasHours) return null;
    if (dailyMax == null || !(Number(dailyMax) > 0)) return null;
    return Math.round(Number(dailyMax));
  },

  formatTime(isoString, tz) {
    const d = isoString instanceof Date ? isoString : new Date(isoString);
    let out;
    if (tz) {
      try {
        const input = isoString instanceof Date ? d : this.parseLocal(isoString, tz);
        out = this._dtf(tz, { hour: 'numeric', minute: '2-digit', hour12: true }).format(input);
      } catch {
        out = null;
      }
    }
    if (!out) out = d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', hour12: true });
    // Keep "8:00 AM" on one line (narrow no-break space before AM/PM).
    return String(out).replace(/\s+(AM|PM)/i, '\u202F$1');
  },

  // Compact clock for tight UI (celestial row / arc labels).
  formatTimeCompact(isoString, tz) {
    return this.formatTime(isoString, tz)
      .replace(/\u202F/g, ' ')
      .replace(/\s+(AM|PM)/i, '\u00A0$1')
      .replace(/\bAM\b/i, 'am')
      .replace(/\bPM\b/i, 'pm');
  },

  formatHourShort(isoString, tz) {
    const d = isoString instanceof Date ? isoString : new Date(isoString);
    if (tz) {
      try {
        const input = isoString instanceof Date ? d : this.parseLocal(isoString, tz);
        return this._dtf(tz, { hour: 'numeric', hour12: true }).format(input);
      } catch {
        /* invalid tz — fall through to device-local formatting */
      }
    }
    return d.toLocaleTimeString('en-US', { hour: 'numeric', hour12: true });
  },

  // Wall-clock ISO string → epoch, in the given IANA timezone.
  // Digits are read as text. new Date(iso) would apply the device zone first,
  // and a spring-forward gap on this device rewrites the hour for every city.
  // Falls back to a device-local Date when tz is missing.
  parseLocal(iso, tz) {
    if (iso instanceof Date) return iso;
    const s = String(iso || '');
    const m = /^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2})(?::(\d{2}))?)?/.exec(s);
    if (!m) return new Date(NaN);
    const year = Number(m[1]);
    const month = Number(m[2]);
    const day = Number(m[3]);
    const hour = m[4] != null ? Number(m[4]) : 0;
    const minute = m[5] != null ? Number(m[5]) : 0;
    const second = m[6] != null ? Number(m[6]) : 0;
    if (!tz) return new Date(year, month - 1, day, hour, minute, second);
    if (/Z$|[+-]\d\d:\d\d$/.test(s)) return new Date(s);
    const asUTC = Date.UTC(year, month - 1, day, hour, minute, second);
    let guess = asUTC;
    try {
      for (let i = 0; i < 3; i++) {
        const offsetMs = this.tzOffsetMs(tz, guess);
        const next = asUTC - offsetMs;
        if (next === guess) break;
        guess = next;
      }
      return new Date(guess);
    } catch {
      return new Date(asUTC);
    }
  },

  // tz offset in ms at a given epoch (UTC fields of the tz-local wall-clock
  // minus the epoch itself). Falls back to 0 on invalid input.
  tzOffsetMs(tz, epoch) {
    if (!tz) return 0;
    const parts = {};
    for (const part of this._dtf(tz, {
      hourCycle: 'h23', year: 'numeric', month: '2-digit',
      day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit',
    }).formatToParts(new Date(epoch))) {
      if (part.type !== 'literal') parts[part.type] = parseInt(part.value, 10);
    }
    const hour = Number.isFinite(parts.hour) ? (parts.hour % 24) : parts.hour;
    const wall = Date.UTC(parts.year, parts.month - 1, parts.day, hour, parts.minute, parts.second);
    return Number.isFinite(wall) ? wall - epoch : 0;
  },

  getWindDirection(deg, detailed = false) {
    if (deg == null || deg === '' || typeof deg === 'boolean' || !Number.isFinite(Number(deg))) return '—';
    const dirs = detailed
      ? ['N', 'NNE', 'NE', 'ENE', 'E', 'ESE', 'SE', 'SSE', 'S', 'SSW', 'SW', 'WSW', 'W', 'WNW', 'NW', 'NNW']
      : ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
    const n = dirs.length;
    return dirs[((Math.round(Number(deg) / (360 / n)) % n) + n) % n];
  },

  formatWind(speed, deg, unitCode) {
    if (speed == null || speed === '' || typeof speed === 'boolean' || !Number.isFinite(Number(speed))) return null;
    const unit = this.getWindUnit(unitCode);
    const rounded = Math.round(Number(speed));
    if (deg == null || deg === '' || typeof deg === 'boolean' || !Number.isFinite(Number(deg))) return `${rounded} ${unit}`;
    return `${rounded} ${unit} ${this.getWindDirection(deg)}`;
  },

  getWindUnit(code) {
    const map = { kmh: 'km/h', mph: 'mph', kn: 'kn', ms: 'm/s' };
    return map[code] || map[CONFIG.DEFAULT_WIND_UNIT] || 'mph';
  },

  formatVisibility(metres, unit) {
    if (metres == null || metres === '' || typeof metres === 'boolean' || !Number.isFinite(Number(metres))) return '—';
    const val = Number(metres);
    if (unit === 'mi') {
      const miles = val / 1609.34;
      if (miles >= 10) return `${Math.round(miles)} mi`;
      return `${miles.toFixed(1)} mi`;
    }
    const km = val / 1000;
    if (km >= 10) return `${Math.round(km)} km`;
    return `${km.toFixed(1)} km`;
  },

  formatPrecip(value, units) {
    if (value == null || value === '' || typeof value === 'boolean') return null;
    const n = Number(value);
    if (!Number.isFinite(n) || n <= 0) return null;
    if (units === 'imperial') {
      const v = Math.round(n * 100) / 100;
      return v > 0 ? `${v} in` : '<0.01 in';
    }
    const v = Math.round(n * 10) / 10;
    return v > 0 ? `${v} mm` : '<0.1 mm';
  },

  formatClock(date, tz) {
    try {
      return this._dtf(tz, { hour: 'numeric', minute: '2-digit' }).format(date);
    } catch {
      return date.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
    }
  },

  formatDuration(seconds) {
    if (seconds == null || !Number.isFinite(Number(seconds))) return '—';
    let h = Math.floor(seconds / 3600);
    let m = Math.round((seconds % 3600) / 60);
    if (m === 60) { h += 1; m = 0; }
    if (h === 0) return `${m}m`;
    return m === 0 ? `${h}h` : `${h}h ${m}m`;
  },

  // UTC offset (minutes) for an IANA zone at an instant — used for DST scans.
  tzOffsetMinutes(tz, date) {
    if (!tz || !(date instanceof Date) || Number.isNaN(date.getTime())) return null;
    try {
      const parts = this._dtf(tz, { timeZoneName: 'longOffset' }).formatToParts(date);
      const name = (parts.find((p) => p.type === 'timeZoneName') || {}).value || '';
      if (name === 'GMT' || name === 'UTC') return 0;
      const m = name.match(/([+-])(\d{1,2})(?::(\d{2}))?/);
      if (!m) return null;
      const sign = m[1] === '-' ? -1 : 1;
      return sign * (parseInt(m[2], 10) * 60 + parseInt(m[3] || '0', 10));
    } catch {
      return null;
    }
  },

  // Summer / winter clock-change dates for a place's IANA timezone.
  // With a fixed numeric year, returns that calendar year's dates.
  // Otherwise (default or Date ref), advances any past change to the next
  // upcoming occurrence. Uses Intl tzdata — no network.
  getClockChanges(tz, yearOrRef) {
    if (!tz) return null;
    const fixedYear = typeof yearOrRef === 'number' && Number.isFinite(yearOrRef) ? yearOrRef : null;
    const refDate = yearOrRef instanceof Date && !Number.isNaN(yearOrRef.getTime()) ? yearOrRef : new Date();
    let y = fixedYear;
    if (y == null) {
      try {
        y = Number(new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric' }).format(refDate));
      } catch {
        y = refDate.getFullYear();
      }
    }
    if (!Number.isFinite(y)) return null;

    const fmtDay = (d) => {
      try {
        return d.toLocaleDateString('en-GB', {
          timeZone: tz, day: 'numeric', month: 'short', year: 'numeric',
        });
      } catch {
        return d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
      }
    };

    const scanYear = (yr) => {
      const STEP_MS = 7 * 24 * 60 * 60 * 1000;
      const startMs = Date.UTC(yr, 0, 1, 12, 0, 0);
      const endMs = Date.UTC(yr, 11, 31, 23, 59, 0);
      let prevMs = startMs;
      let prevOff = this.tzOffsetMinutes(tz, new Date(prevMs));
      if (prevOff == null) return null;
      const events = [];
      let curMs = startMs;
      while (curMs < endMs) {
        curMs = Math.min(endMs, curMs + STEP_MS);
        const off = this.tzOffsetMinutes(tz, new Date(curMs));
        if (off == null) return null;
        if (off !== prevOff) {
          let lo = prevMs;
          let hi = curMs;
          while (hi - lo > 60000) {
            const mid = Math.floor((lo + hi) / 2);
            const mOff = this.tzOffsetMinutes(tz, new Date(mid));
            if (mOff === prevOff) lo = mid;
            else hi = mid;
          }
          const at = new Date(hi);
          events.push({
            kind: off > prevOff ? 'summer' : 'winter',
            at,
            label: fmtDay(at),
          });
        }
        prevOff = off;
        prevMs = curMs;
      }
      return events;
    };

    try {
      const curEvents = scanYear(y);
      if (curEvents == null) return null;
      if (fixedYear != null) {
        const summerEv = curEvents.find((e) => e.kind === 'summer') || null;
        const winterEv = curEvents.find((e) => e.kind === 'winter') || null;
        return {
          year: y,
          summer: summerEv ? summerEv.label : null,
          winter: winterEv ? winterEv.label : null,
          observes: !!(summerEv || winterEv),
        };
      }

      const nowMs = refDate.getTime();
      let summerEv = curEvents.find((e) => e.kind === 'summer' && e.at.getTime() > nowMs) || null;
      let winterEv = curEvents.find((e) => e.kind === 'winter' && e.at.getTime() > nowMs) || null;
      if (!summerEv || !winterEv) {
        const nextEvents = scanYear(y + 1);
        if (nextEvents) {
          if (!summerEv) summerEv = nextEvents.find((e) => e.kind === 'summer') || null;
          if (!winterEv) winterEv = nextEvents.find((e) => e.kind === 'winter') || null;
        }
      }
      let next = null;
      if (summerEv && winterEv) {
        next = summerEv.at.getTime() <= winterEv.at.getTime() ? 'summer' : 'winter';
      } else if (summerEv) {
        next = 'summer';
      } else if (winterEv) {
        next = 'winter';
      }
      return {
        year: y,
        summer: summerEv ? summerEv.label : null,
        winter: winterEv ? winterEv.label : null,
        next,
        observes: !!(summerEv || winterEv),
      };
    } catch {
      return null;
    }
  },

  formatPressure(hPa, unit) {
    if (hPa == null || !Number.isFinite(hPa)) return '—';
    if (unit === 'inHg') return `${(hPa * 0.02953).toFixed(2)} inHg`;
    return `${Math.round(hPa)} hPa`;
  },

  // Open-Meteo returns snowfall in cm for metric requests but in inches when
  // `precipitation_unit=inch` is used — never unit-convert, just relabel.
  formatSnow(v, units) {
    if (v == null || v === '' || typeof v === 'boolean') return null;
    const n = Number(v);
    if (!Number.isFinite(n) || n <= 0) return null;
    if (units === 'imperial') {
      const r = Math.round(n * 100) / 100;
      return r > 0 ? `${r} in` : '<0.01 in';
    }
    const r = Math.round(n * 10) / 10;
    return r > 0 ? `${r} cm` : '<0.1 cm';
  },

  getAQILevel(aqi, scale) {
    if (aqi == null || !Number.isFinite(Number(aqi))) {
      return { label: '—', tone: 'good' };
    }
    if (scale === 'us') {
      if (aqi <= 50) return { label: 'Good', tone: 'good' };
      if (aqi <= 100) return { label: 'Moderate', tone: 'moderate' };
      if (aqi <= 150) return { label: 'Unhealthy for sensitive', tone: 'high' };
      if (aqi <= 200) return { label: 'Unhealthy', tone: 'very-high' };
      if (aqi <= 300) return { label: 'Very Unhealthy', tone: 'extreme' };
      return { label: 'Hazardous', tone: 'hazard' };
    }
    if (aqi <= 20) return { label: 'Good', tone: 'good' };
    if (aqi <= 40) return { label: 'Fair', tone: 'fair' };
    if (aqi <= 60) return { label: 'Moderate', tone: 'moderate' };
    if (aqi <= 80) return { label: 'Poor', tone: 'high' };
    if (aqi <= 100) return { label: 'Very Poor', tone: 'very-high' };
    return { label: 'Extremely Poor', tone: 'extreme' };
  },

  getUVLevel(uvi) {
    if (uvi == null || !Number.isFinite(Number(uvi))) {
      return { label: '—', tone: 'good' };
    }
    if (uvi <= 2) return { label: 'Low', tone: 'good' };
    if (uvi <= 5) return { label: 'Moderate', tone: 'moderate' };
    if (uvi <= 7) return { label: 'High', tone: 'high' };
    if (uvi <= 10) return { label: 'Very High', tone: 'very-high' };
    return { label: 'Extreme', tone: 'extreme' };
  },

  getTempColor(value, units) {
    const c = units === 'imperial' ? ((value - 32) * 5) / 9 : value;
    if (c <= -15) return '#5b6ee1';
    if (c <= -5) return '#3b7dd8';
    if (c <= 3) return '#4aa3df';
    if (c <= 10) return '#34a0a4';
    if (c <= 16) return '#e3cb5c';
    if (c <= 21) return '#f2a541';
    if (c <= 27) return '#e76f2e';
    if (c <= 33) return '#d0342c';
    return '#a4161a';
  },

  // Discrete tone class for HTML (keeps CSP free of style= color attrs). Hex stays for SVG.
  getTempTone(value, units) {
    const c = units === 'imperial' ? ((value - 32) * 5) / 9 : value;
    if (c <= -15) return 't0';
    if (c <= -5) return 't1';
    if (c <= 3) return 't2';
    if (c <= 10) return 't3';
    if (c <= 16) return 't4';
    if (c <= 21) return 't5';
    if (c <= 27) return 't6';
    if (c <= 33) return 't7';
    return 't8';
  },

  // CSP-safe dynamic CSS via constructable stylesheet (not element.style / style=).
  dynCSS: {
    _sheet: null,
    _map: new Map(),
    _ensure() {
      if (this._sheet) return this._sheet;
      try {
        this._sheet = new CSSStyleSheet();
        document.adoptedStyleSheets = [...document.adoptedStyleSheets, this._sheet];
        return this._sheet;
      } catch {
        this._sheet = null;
        return null;
      }
    },
    set(key, rule) {
      this._map.set(key, rule);
      this._flush();
    },
    del(key) {
      if (!this._map.delete(key)) return;
      this._flush();
    },
    _flush() {
      const sheet = this._ensure();
      if (!sheet) return;
      try {
        while (sheet.cssRules.length) sheet.deleteRule(0);
        for (const rule of this._map.values()) {
          try { sheet.insertRule(rule, sheet.cssRules.length); } catch { /* skip bad rule */ }
        }
      } catch { /* best-effort */ }
    },
  },

  getMoonPhaseName(phase) {
    if (phase == null || phase === '' || !Number.isFinite(Number(phase))) return '—';
    const p = ((Number(phase) % 1) + 1) % 1;
    if (p < 0.0625 || p >= 0.9375) return 'New Moon';
    if (p < 0.1875) return 'Waxing Crescent';
    if (p < 0.3125) return 'First Quarter';
    if (p < 0.4375) return 'Waxing Gibbous';
    if (p < 0.5625) return 'Full Moon';
    if (p < 0.6875) return 'Waning Gibbous';
    if (p < 0.8125) return 'Last Quarter';
    return 'Waning Crescent';
  },

  getMoonIllumination(phase) {
    if (phase == null || phase === '' || !Number.isFinite(Number(phase))) return 0;
    const p = ((Number(phase) % 1) + 1) % 1;
    return Math.round(((1 - Math.cos(2 * Math.PI * p)) / 2) * 100);
  },

  getPollenLevel(value) {
    if (value == null) return null;
    if (value < 5) return { label: 'Low', tone: 'good' };
    if (value < 30) return { label: 'Moderate', tone: 'moderate' };
    if (value < 100) return { label: 'High', tone: 'high' };
    return { label: 'Very High', tone: 'extreme' };
  },

  getWeatherDescription(code) {
    const descriptions = {
      0: 'Clear sky', 1: 'Mainly clear', 2: 'Partly cloudy', 3: 'Overcast',
      45: 'Fog', 48: 'Rime fog',
      51: 'Light drizzle', 53: 'Moderate drizzle', 55: 'Dense drizzle',
      56: 'Light freezing drizzle', 57: 'Dense freezing drizzle',
      61: 'Rain', 63: 'Moderate rain', 65: 'Heavy rain',
      66: 'Light freezing rain', 67: 'Heavy freezing rain',
      71: 'Slight snow', 73: 'Moderate snow', 75: 'Heavy snow',
      77: 'Snow grains',
      80: 'Slight showers', 81: 'Moderate showers', 82: 'Violent showers',
      85: 'Slight snow showers', 86: 'Heavy snow showers',
      95: 'Thunderstorm', 96: 'Thunderstorm with slight hail', 99: 'Thunderstorm with heavy hail',
    };
    return descriptions[code] || 'Unknown';
  },

  debounce(fn, ms) {
    let timer;
    return (...args) => {
      clearTimeout(timer);
      timer = setTimeout(() => fn(...args), ms);
    };
  },

  PREF_KEYS: ['units', 'windUnit', 'visUnit', 'pressUnit', 'chartMode', 'chartRange'],
  PLACE_KEYS: ['lastCity', 'lastCountry', 'lastLat', 'lastLon', 'lastPlaceAt'],

  placeStorageKey(key) {
    return 'seclusa.weather.' + key;
  },

  safeGet(key, fallback) {
    if (this.PREF_KEYS.includes(key) && window.Store && window.Store.getSettings) {
      try {
        const s = window.Store.getSettings();
        if (s && s[key] != null && s[key] !== '') return s[key];
      } catch {
        /* fall through to flat key */
      }
    }
    try {
      if (this.PLACE_KEYS.includes(key)) {
        const namespaced = localStorage.getItem(this.placeStorageKey(key));
        if (namespaced != null) return namespaced;
        const legacy = localStorage.getItem(key);
        if (legacy != null) {
          localStorage.setItem(this.placeStorageKey(key), legacy);
          localStorage.removeItem(key);
          return legacy;
        }
        return fallback;
      }
      const v = localStorage.getItem(key);
      return v == null ? fallback : v;
    } catch {
      return fallback;
    }
  },

  safeSet(key, value) {
    if (this.PREF_KEYS.includes(key) && window.Store && window.Store.setSettings) {
      try {
        const patch = {};
        patch[key] = String(value);
        window.Store.setSettings(patch);
        return;
      } catch {
        /* fall through to flat key */
      }
    }
    try {
      if (this.PLACE_KEYS.includes(key)) {
        localStorage.setItem(this.placeStorageKey(key), value);
        localStorage.removeItem(key);
        return;
      }
      localStorage.setItem(key, value);
    } catch {
      // storage full or unavailable — best effort
    }
  },

  clearPlaceKeys() {
    const keys = this.PLACE_KEYS;
    for (let i = 0; i < keys.length; i++) {
      try { localStorage.removeItem(this.placeStorageKey(keys[i])); } catch (e) { /* ignore */ }
      try { localStorage.removeItem(keys[i]); } catch (e) { /* ignore */ }
    }
  },

  // Cap on-device forecast snapshot size; drop if larger (quota / abuse).
  WEATHER_CACHE_MAX_BYTES: 512 * 1024,
  // Drop stale snapshots so coords + payloads do not linger indefinitely.
  WEATHER_CACHE_TTL_MS: 3 * 24 * 60 * 60 * 1000,

  _validateWeatherCache(data) {
    if (!data || typeof data !== 'object' || Array.isArray(data)) return null;
    if (!data.weather || typeof data.weather !== 'object' || Array.isArray(data.weather)) return null;
    if (data.lat != null) {
      const la = Number(data.lat);
      if (!Number.isFinite(la) || la < -90 || la > 90) return null;
    }
    if (data.lon != null) {
      const lo = Number(data.lon);
      if (!Number.isFinite(lo) || lo < -180 || lo > 180) return null;
    }
    if (data.name != null && (typeof data.name !== 'string' || data.name.length > 80)) return null;
    if (data.country != null && (typeof data.country !== 'string' || data.country.length > 8)) return null;
    if (data.units != null && data.units !== 'metric' && data.units !== 'imperial') return null;
    if (data.windUnit != null && ['kmh', 'mph', 'kn', 'ms'].indexOf(data.windUnit) < 0) return null;
    const savedAt = Number(data.savedAt);
    if (!Number.isFinite(savedAt) || savedAt <= 0 || savedAt > Date.now() + 300000 || Date.now() - savedAt > this.WEATHER_CACHE_TTL_MS) return null;
    const w = data.weather;
    if (!w.current || typeof w.current !== 'object' || Array.isArray(w.current)) return null;
    if (!w.hourly || !Array.isArray(w.hourly.time) || !w.hourly.time.every((t) => typeof t === 'string')) return null;
    if (w.hourly.weather_code != null && !Array.isArray(w.hourly.weather_code)) return null;
    if (!w.daily || !Array.isArray(w.daily.time) || !w.daily.time.every((t) => typeof t === 'string')) return null;
    if (data.aq != null && (typeof data.aq !== 'object' || Array.isArray(data.aq))) return null;
    return data;
  },

  _dropWeatherCache() {
    try {
      if (window.Store && window.Store.patchData) window.Store.patchData({ weatherCache: undefined });
    } catch (e) { /* ignore */ }
    try { localStorage.removeItem('weatherCache'); } catch (e) { /* ignore */ }
  },

  saveWeatherCache(entry) {
    try {
      const raw = JSON.stringify(entry);
      if (raw.length > this.WEATHER_CACHE_MAX_BYTES) return;
      if (window.Store && window.Store.patchData) {
        window.Store.patchData({ weatherCache: entry });
        try { localStorage.removeItem('weatherCache'); } catch (e) { /* ignore */ }
        return;
      }
      localStorage.setItem('weatherCache', raw);
    } catch (err) {
      // storage full or unavailable — cache is best-effort
    }
  },

  loadWeatherCache() {
    try {
      let data = null;
      if (window.Store && window.Store.getData) {
        const bag = window.Store.getData();
        if (bag && bag.weatherCache) data = bag.weatherCache;
      }
      if (!data) {
        const raw = localStorage.getItem('weatherCache');
        if (!raw) return null;
        if (raw.length > this.WEATHER_CACHE_MAX_BYTES) {
          this._dropWeatherCache();
          return null;
        }
        data = JSON.parse(raw);
        // Promote legacy flat key into Store when available.
        if (data && window.Store && window.Store.patchData) {
          window.Store.patchData({ weatherCache: data });
          try { localStorage.removeItem('weatherCache'); } catch (e) { /* ignore */ }
        }
      }
      const ok = this._validateWeatherCache(data);
      if (!ok) {
        this._dropWeatherCache();
        return null;
      }
      return ok;
    } catch (err) {
      this._dropWeatherCache();
      return null;
    }
  },

  // Client-side unit conversion for offline unit/wind toggles. Open-Meteo
  // returns values already converted for the requested units, so a cached
  // payload must be rescaled when the user changes preference without a fetch.
  convertWeatherUnits(weather, fromUnits, toUnits, fromWind, toWind) {
    if (!weather) return weather;
    const clone = JSON.parse(JSON.stringify(weather));
    const tempKeys = [
      'temperature_2m', 'apparent_temperature', 'dew_point_2m',
      'temperature_2m_max', 'temperature_2m_min',
      'apparent_temperature_max', 'apparent_temperature_min',
    ];
    const precipKeys = ['precipitation'];
    const snowKeys = ['snowfall'];
    const windKeys = ['wind_speed_10m', 'wind_gusts_10m'];

    const mapArr = (obj, key, fn) => {
      if (!obj || obj[key] == null) return;
      if (Array.isArray(obj[key])) obj[key] = obj[key].map((v) => (v == null ? v : fn(v)));
      else obj[key] = fn(obj[key]);
    };

    const convertTemp = (v) => {
      if (fromUnits === toUnits) return v;
      if (fromUnits === 'metric' && toUnits === 'imperial') return v * 9 / 5 + 32;
      if (fromUnits === 'imperial' && toUnits === 'metric') return (v - 32) * 5 / 9;
      return v;
    };
    const convertPrecip = (v) => {
      if (fromUnits === toUnits) return v;
      if (fromUnits === 'metric' && toUnits === 'imperial') return v / 25.4;
      if (fromUnits === 'imperial' && toUnits === 'metric') return v * 25.4;
      return v;
    };
    const convertSnow = (v) => {
      if (fromUnits === toUnits) return v;
      if (fromUnits === 'metric' && toUnits === 'imperial') return v / 2.54;
      if (fromUnits === 'imperial' && toUnits === 'metric') return v * 2.54;
      return v;
    };
    const toKmh = { kmh: 1, mph: 1.60934, kn: 1.852, ms: 3.6 };
    const convertWind = (v) => {
      if (fromWind === toWind) return v;
      const kmh = v * (toKmh[fromWind] || 1);
      return kmh / (toKmh[toWind] || 1);
    };

    const sections = [clone.current, clone.hourly, clone.daily].filter(Boolean);
    for (const sec of sections) {
      for (const k of tempKeys) mapArr(sec, k, convertTemp);
      for (const k of precipKeys) mapArr(sec, k, convertPrecip);
      for (const k of snowKeys) mapArr(sec, k, convertSnow);
      for (const k of windKeys) mapArr(sec, k, convertWind);
    }
    return clone;
  },
};

/* Classic-script `const` is not a window property — expose like Store/Theme. */
if (typeof window !== 'undefined') window.Utils = Utils;
