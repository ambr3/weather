const API = {
  _validCoords(lat, lon) {
    if (lat == null || lon == null || typeof lat === 'boolean' || typeof lon === 'boolean') return false;
    if (typeof lat === 'string' && !lat.trim()) return false;
    if (typeof lon === 'string' && !lon.trim()) return false;
    const la = Number(lat);
    const lo = Number(lon);
    return Number.isFinite(la) && Number.isFinite(lo) && la >= -90 && la <= 90 && lo >= -180 && lo <= 180;
  },

  _roundCoord(v) {
    return Math.round(Number(v) * 100) / 100;
  },

  async fetchJSON(url, signal) {
    const controller = new AbortController();
    const abort = () => controller.abort();
    if (signal?.aborted) abort();
    else signal?.addEventListener('abort', abort, { once: true });
    const timer = setTimeout(() => controller.abort(), 15000);
    try {
      const res = await fetch(url, {
        signal: controller.signal,
        cache: 'no-store',
        credentials: 'omit',
        redirect: 'error',
        referrerPolicy: 'no-referrer',
      });
      if (!res.ok) {
        if (res.status === 400) throw new Error('Invalid request. Check your search.');
        if (res.status === 404) throw new Error('City not found. Check the spelling.');
        if (res.status === 429) throw new Error('Too many requests. Wait a moment.');
        throw new Error('Unable to fetch weather data.');
      }
      return await res.json();
    } catch (e) {
      if (e && e.name === 'AbortError') throw new Error('Request timed out. Check your connection.');
      throw e;
    } finally {
      clearTimeout(timer);
      signal?.removeEventListener('abort', abort);
    }
  },

  async searchCities(query, signal) {
    const q = String(query || '').trim().slice(0, 80);
    if (q.length < 2) return [];
    const url = `${CONFIG.GEOCODING_BASE}/v1/search?name=${encodeURIComponent(q)}&count=8&language=en&format=json`;
    const data = await this.fetchJSON(url, signal);
    if (!data || !Array.isArray(data.results)) return [];
    return data.results.filter(r => r && typeof r === 'object').slice(0, 8).map(r => ({
      lat: r.latitude,
      lon: r.longitude,
      name: String(r.name || '').slice(0, 80),
      country: String(r.country_code || '').slice(0, 8),
      admin1: String(r.admin1 || '').slice(0, 80),
    })).filter((r) => this._validCoords(r.lat, r.lon) && r.name);
  },

  async getWeather(lat, lon, units, windUnit, signal) {
    if (!this._validCoords(lat, lon)) throw new Error('Invalid location coordinates.');
    const la = this._roundCoord(lat);
    const lo = this._roundCoord(lon);
    const tempUnit = units === 'imperial' ? 'fahrenheit' : 'celsius';
    const precipUnit = units === 'imperial' ? 'inch' : 'mm';
    const winds = ['kmh', 'mph', 'kn', 'ms'];
    const wind = winds.includes(windUnit) ? windUnit : CONFIG.DEFAULT_WIND_UNIT;
    const days = 14;
    const params = [
      `latitude=${la}`,
      `longitude=${lo}`,
      `current=temperature_2m,relative_humidity_2m,apparent_temperature,weather_code,wind_speed_10m,wind_direction_10m,wind_gusts_10m,is_day,surface_pressure,pressure_msl,cloud_cover,precipitation,snowfall,visibility,dew_point_2m,cape`,
      `hourly=temperature_2m,apparent_temperature,dew_point_2m,weather_code,precipitation_probability,precipitation,snowfall,wind_speed_10m,wind_direction_10m,wind_gusts_10m,relative_humidity_2m,cloud_cover,visibility,pressure_msl,shortwave_radiation,is_day`,
      `daily=temperature_2m_max,temperature_2m_min,apparent_temperature_max,apparent_temperature_min,sunrise,sunset,precipitation_probability_max,uv_index_max,uv_index_clear_sky_max,sunshine_duration,daylight_duration,shortwave_radiation_sum`,
      `temperature_unit=${tempUnit}`,
      `wind_speed_unit=${wind}`,
      `precipitation_unit=${precipUnit}`,
      `forecast_days=${days}`,
      'minutely_15=precipitation',
      'forecast_minutely_15=16',
      `timezone=auto`,
    ];
    const weather = await this.fetchJSON(`${CONFIG.WEATHER_BASE}/v1/forecast?${params.join('&')}`, signal);
    this._keepRainSoon(weather);
    if (!Utils.validForecast(weather)) {
      throw new Error('Weather data is incomplete. Try again.');
    }
    return weather;
  },

  // Keeps only a well-formed short rain forecast.
  _keepRainSoon(weather) {
    if (!weather || typeof weather !== 'object') return;
    const rain = weather.minutely_15;
    const num = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : null);
    const stamp = (t) => typeof t === 'string' && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(t);
    if (Array.isArray(rain?.time) && Array.isArray(rain.precipitation) && rain.time.length <= 32 && rain.time.every(stamp)) {
      weather.minutely_15 = { time: rain.time, precipitation: rain.time.map((_, i) => num(rain.precipitation[i])) };
    } else {
      delete weather.minutely_15;
    }
  },

  async getAirQuality(lat, lon, signal) {
    if (!this._validCoords(lat, lon)) throw new Error('Invalid location coordinates.');
    const la = this._roundCoord(lat);
    const lo = this._roundCoord(lon);
    const params = [
      `latitude=${la}`,
      `longitude=${lo}`,
      `current=european_aqi,us_aqi,pm10,pm2_5,nitrogen_dioxide,sulphur_dioxide,ozone,carbon_monoxide,alder_pollen,birch_pollen,grass_pollen,mugwort_pollen,olive_pollen,ragweed_pollen`,
      `timezone=auto`,
    ];
    return this.fetchJSON(`${CONFIG.AIR_QUALITY_BASE}/v1/air-quality?${params.join('&')}`, signal);
  },

  _num(v) {
    return typeof v === 'number' && Number.isFinite(v) ? v : null;
  },

  _day(v) {
    return typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : null;
  },

  async getMarine(lat, lon, signal) {
    if (!this._validCoords(lat, lon)) throw new Error('Invalid location coordinates.');
    const params = [
      `latitude=${this._roundCoord(lat)}`,
      `longitude=${this._roundCoord(lon)}`,
      'current=wave_height,wave_direction,wave_period,swell_wave_height,swell_wave_direction,swell_wave_period,sea_surface_temperature',
      'timezone=auto',
      'cell_selection=sea',
    ];
    const data = await this.fetchJSON(`${CONFIG.MARINE_BASE}/v1/marine?${params.join('&')}`, signal);
    const c = data && data.current;
    const wave = this._num(c && c.wave_height);
    if (wave == null) return null;
    return {
      wave,
      waveDir: this._num(c.wave_direction),
      wavePeriod: this._num(c.wave_period),
      swell: this._num(c.swell_wave_height),
      swellDir: this._num(c.swell_wave_direction),
      swellPeriod: this._num(c.swell_wave_period),
      seaTemp: this._num(c.sea_surface_temperature),
    };
  },

  async getHistory(lat, lon, signal) {
    if (!this._validCoords(lat, lon)) throw new Error('Invalid location coordinates.');
    const end = new Date(Date.now() - 6 * 86400000);
    const endKey = end.toISOString().slice(0, 10);
    const startKey = `${end.getUTCFullYear() - 15}-01-01`;
    const params = [
      `latitude=${this._roundCoord(lat)}`,
      `longitude=${this._roundCoord(lon)}`,
      `start_date=${startKey}`,
      `end_date=${endKey}`,
      'daily=temperature_2m_max,temperature_2m_min,precipitation_sum',
      'timezone=auto',
      'models=era5',
    ];
    const data = await this.fetchJSON(`${CONFIG.ARCHIVE_BASE}/v1/archive?${params.join('&')}`, signal);
    const summary = this._summarizeHistory(data);
    if (!summary) return null;
    try {
      const recentParams = [
        `latitude=${this._roundCoord(lat)}`,
        `longitude=${this._roundCoord(lon)}`,
        'daily=temperature_2m_max,temperature_2m_min,precipitation_sum',
        'past_days=7',
        'forecast_days=1',
        'temperature_unit=celsius',
        'precipitation_unit=mm',
        'timezone=auto',
      ];
      const recent = await this.fetchJSON(`${CONFIG.WEATHER_BASE}/v1/forecast?${recentParams.join('&')}`, signal);
      this._mergeRecentHistory(summary, recent);
    } catch {}
    return summary;
  },

  _mergeRecentHistory(summary, data) {
    const daily = data && data.daily;
    if (!summary || !summary.days || !daily || !Array.isArray(daily.time)) return summary;
    const today = summary.day;
    const tenth = (n) => Math.round(n * 10) / 10;
    for (let i = 0; i < daily.time.length; i++) {
      const day = this._day(daily.time[i]);
      if (!day || !today || day >= today) continue;
      const high = this._num(daily.temperature_2m_max && daily.temperature_2m_max[i]);
      const low = this._num(daily.temperature_2m_min && daily.temperature_2m_min[i]);
      const rain = this._num(daily.precipitation_sum && daily.precipitation_sum[i]);
      if (high == null || low == null) continue;
      const bucket = summary.days[day.slice(5)];
      if (!bucket || !Array.isArray(bucket.seen)) continue;
      const year = Number(day.slice(0, 4));
      if (bucket.seen.some((row) => Number(row && row[0]) === year)) continue;
      bucket.seen.push([year, tenth(high), tenth(low), rain == null ? null : tenth(rain)]);
      bucket.seen.sort((a, b) => Number(a[0]) - Number(b[0]));
      const newest = bucket.seen[bucket.seen.length - 1];
      if (newest) bucket.last = { high: newest[1], low: newest[2], rain: newest[3] };
    }
    const current = summary.days[today.slice(5)];
    if (current) {
      summary.last = current.last;
      summary.seen = current.seen;
    }
    return summary;
  },

  _summarizeHistory(data) {
    const daily = data && data.daily;
    if (!daily || !Array.isArray(daily.time) || daily.time.length < 300 || daily.time.length > 8000) return null;
    const tz = typeof data.timezone === 'string' ? data.timezone : 'UTC';
    let today;
    try {
      today = new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
    } catch {
      today = new Date().toISOString().slice(0, 10);
    }
    if (!this._day(today)) return null;
    const buckets = new Map();
    for (let i = 0; i < daily.time.length; i++) {
      const day = this._day(daily.time[i]);
      if (!day || day >= today) continue;
      const high = this._num(daily.temperature_2m_max && daily.temperature_2m_max[i]);
      const low = this._num(daily.temperature_2m_min && daily.temperature_2m_min[i]);
      const rain = this._num(daily.precipitation_sum && daily.precipitation_sum[i]);
      if (high == null || low == null) continue;
      const key = day.slice(5);
      if (!buckets.has(key)) buckets.set(key, { highs: [], lows: [], wet: 0, years: [], seen: [], last: null, lastDay: '' });
      const bucket = buckets.get(key);
      const year = Number(day.slice(0, 4));
      const tenth = (n) => Math.round(n * 10) / 10;
      bucket.highs.push(high);
      bucket.lows.push(low);
      bucket.years.push(year);
      bucket.seen.push([year, tenth(high), tenth(low), rain == null ? null : tenth(rain)]);
      if (rain != null && rain >= 1) bucket.wet += 1;
      if (day > bucket.lastDay) {
        bucket.lastDay = day;
        bucket.last = { high, low, rain };
      }
    }
    const mean = (list) => list.reduce((sum, n) => sum + n, 0) / list.length;
    const days = {};
    for (const [key, bucket] of buckets) {
      if (bucket.highs.length < (key === '02-29' ? 1 : 8)) continue;
      days[key] = {
        years: bucket.highs.length,
        from: Math.min(...bucket.years),
        to: Math.max(...bucket.years),
        high: mean(bucket.highs),
        low: mean(bucket.lows),
        wet: bucket.wet,
        last: bucket.last,
        seen: bucket.seen,
      };
    }
    const current = days[today.slice(5)];
    if (!current) return null;
    return { ...current, day: today, days };
  },

  async getSeasonal(lat, lon, signal) {
    if (!this._validCoords(lat, lon)) throw new Error('Invalid location coordinates.');
    const params = [
      `latitude=${this._roundCoord(lat)}`,
      `longitude=${this._roundCoord(lon)}`,
      'weekly=temperature_2m_anomaly,precipitation_anomaly',
      'monthly=temperature_2m_anomaly,precipitation_anomaly',
      'forecast_days=150',
      'timezone=auto',
    ];
    const data = await this.fetchJSON(`${CONFIG.SEASONAL_BASE}/v1/seasonal?${params.join('&')}`, signal);
    const rows = (block, cap) => {
      if (!block || !Array.isArray(block.time) || block.time.length > cap) return [];
      return block.time.map((time, i) => ({
        time: this._day(time),
        temp: this._num(block.temperature_2m_anomaly && block.temperature_2m_anomaly[i]),
        rain: this._num(block.precipitation_anomaly && block.precipitation_anomaly[i]),
      })).filter((row) => row.time && (row.temp != null || row.rain != null));
    };
    const weeks = rows(data && data.weekly, 30).slice(0, 6);
    const months = rows(data && data.monthly, 12).slice(0, 5);
    if (!weeks.length && !months.length) return null;
    return { weeks, months };
  },

};
