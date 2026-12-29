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
      'past_days=1',
      'minutely_15=precipitation',
      'forecast_minutely_15=16',
      `timezone=auto`,
    ];
    const weather = await this.fetchJSON(`${CONFIG.WEATHER_BASE}/v1/forecast?${params.join('&')}`, signal);
    this._splitOutlook(weather, days);
    if (!Utils.validForecast(weather)) {
      throw new Error('Weather data is incomplete. Try again.');
    }
    return weather;
  },

  // Keeps yesterday's temperatures and the short rain outlook apart from the forecast.
  _splitOutlook(weather, days) {
    if (!weather || typeof weather !== 'object') return;
    const { daily, hourly, minutely_15: rain } = weather;
    const num = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : null);
    const stamp = (t) => typeof t === 'string' && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(t);
    if (Array.isArray(daily?.time) && daily.time.length === days + 1 && Array.isArray(hourly?.time)) {
      const today = daily.time[1];
      const cut = hourly.time.findIndex((t) => typeof t === 'string' && t.slice(0, 10) >= today);
      if (cut > 0 && cut <= 25) {
        const temps = Array.isArray(hourly.temperature_2m) ? hourly.temperature_2m : [];
        weather.yesterday = { time: hourly.time.slice(0, cut), temperature_2m: hourly.time.slice(0, cut).map((_, i) => num(temps[i])) };
        for (const k of Object.keys(hourly)) if (Array.isArray(hourly[k])) hourly[k] = hourly[k].slice(cut);
        for (const k of Object.keys(daily)) if (Array.isArray(daily[k])) daily[k] = daily[k].slice(1);
      }
    }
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

};
