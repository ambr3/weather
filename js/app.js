const App = {
  units: (() => {
    const u = Utils.safeGet('units', null);
    return u === 'imperial' || u === 'metric' ? u : CONFIG.DEFAULT_UNITS;
  })(),
  windUnit: (() => {
    const allowed = ['kmh', 'mph', 'kn', 'ms'];
    const w = Utils.safeGet('windUnit', null);
    if (allowed.includes(w)) return w;
    return CONFIG.DEFAULT_WIND_UNIT;
  })(),
  visUnit: Utils.safeGet('visUnit', null) === 'km' ? 'km' : CONFIG.DEFAULT_VIS_UNIT,
  pressUnit: Utils.safeGet('pressUnit', null) === 'inHg' ? 'inHg' : 'hPa',
  chartMode: (() => {
    const m = Utils.safeGet('chartMode', 'temp');
    return ['temp', 'rain', 'solar'].includes(m) ? m : 'temp';
  })(),
  chartRange: (() => {
    const r = Utils.safeGet('chartRange', '1d');
    return ['2h', '1d', '7d', '14d'].includes(r) ? r : '1d';
  })(),
  autoRefresh: Utils.safeGet('autoRefresh', false) === true,
  dim: 100,
  sections: [],
  places: [],
  lastCity: (() => {
    const c = Utils.safeGet('lastCity', null);
    return c == null ? null : String(c).slice(0, 80);
  })(),
  lastCountry: String(Utils.safeGet('lastCountry', '') || '').slice(0, 8),
  lastLat: (() => {
    const la = parseFloat(Utils.safeGet('lastLat', ''));
    return Number.isFinite(la) && la >= -90 && la <= 90 ? la : NaN;
  })(),
  lastLon: (() => {
    const lo = parseFloat(Utils.safeGet('lastLon', ''));
    return Number.isFinite(lo) && lo >= -180 && lo <= 180 ? lo : NaN;
  })(),
  deferredPrompt: null,
  dropdownResults: [],
  dropdownIndex: -1,
  _weatherSeq: 0,
  _searchSeq: 0,
  _userBusy: 0,
  _blurTimer: null,
  _last: null,
  _eraseRevision: null,
  _network: new AbortController(),

  _forgetPlace() {
    if (this._refreshTimer) { clearInterval(this._refreshTimer); this._refreshTimer = null; }
    this._weatherSeq += 1;
    this._searchSeq += 1;
    this._network.abort();
    this._network = new AbortController();
    this._last = null;
    this.lastCity = null;
    this.lastCountry = '';
    this.lastLat = NaN;
    this.lastLon = NaN;
    this.hideDropdown();
    UI.showEmptyStart();
    UI.markStale(false);
    UI.markOffline(false);
    this._renderPlaces();
  },

  _checkErased() {
    const revision = window.Store?.eraseRevision() ?? null;
    if (revision === this._eraseRevision) return false;
    this._eraseRevision = revision;
    this.places = [];
    this.sections = UI.readSections('');
    UI.applySections(this.sections);
    this._forgetPlace();
    this.$('searchInput').value = '';
    this.$('searchDropdown').replaceChildren();
    UI.syncSearchChrome();
    this.autoRefresh = false;
    this._applyDim(100, false);
    this.units = CONFIG.DEFAULT_UNITS;
    this.windUnit = CONFIG.DEFAULT_WIND_UNIT;
    this.visUnit = CONFIG.DEFAULT_VIS_UNIT;
    this.pressUnit = 'hPa';
    this.chartMode = 'temp';
    this.chartRange = '1d';
    UI.setUnitLabel(this.units);
    UI.setWindUnitLabel(this.windUnit);
    UI.setVisLabel(this.visUnit);
    UI.setPressUnit(this.pressUnit);
    UI.setChartMode(this.chartMode);
    UI.setChartRange(this.chartRange);
    this._syncRefreshSetting();
    return true;
  },

  _syncRefreshSetting() {
    const button = this.$('autoRefreshToggle');
    button.setAttribute('aria-pressed', String(this.autoRefresh));
    button.textContent = this.autoRefresh ? 'On' : 'Off';
  },

  _clampDim(value) {
    const n = Number(value);
    if (!Number.isFinite(n)) return 100;
    return Math.max(40, Math.min(100, Math.round(n)));
  },

  _applyDim(value, save) {
    const dim = this._clampDim(value);
    this.dim = dim;
    document.documentElement.dataset.dim = String(dim);
    const slider = this.$('dimSlider');
    if (slider) {
      slider.value = String(dim);
      slider.setAttribute('aria-valuenow', String(dim));
      slider.setAttribute('aria-valuetext', dim === 100 ? 'Full brightness' : `Dimmed to ${dim}%`);
    }
    if (dim >= 100) {
      Utils.dynCSS.del('dim');
    } else {
      Utils.dynCSS.set('dim', `html[data-theme="dark"][data-bg="orbit"]{--font-keep:${dim}%}`);
    }
    if (save) Utils.safeSet('dim', dim);
  },


  init() {
    // Best-effort anti-framing on hosts without a frame-ancestors header.
    if (window.top !== window.self) {
      if (document.body) document.body.replaceChildren();
      return;
    }

    this._eraseRevision = window.Store?.eraseRevision() ?? null;

    UI.setUnitLabel(this.units);
    UI.setWindUnitLabel(this.windUnit);
    UI.setVisLabel(this.visUnit);
    UI.setPressUnit(this.pressUnit);
    this._syncRefreshSetting();
    this._applyDim(Utils.safeGet('dim', 100), false);
    this._initLayout();

    window.__onFirstRender = () => this.dismissSplash();
    setTimeout(() => this.dismissSplash(), 3200);
    this.$('splash').addEventListener('pointerdown', () => this.dismissSplash(true));
    document.addEventListener('keydown', () => this.dismissSplash(true), { once: true });

    this.$('searchForm').addEventListener('submit', (e) => {
      e.preventDefault();
      const input = this.$('searchInput');
      const city = input.value.trim();
      if (city) {
        this.hideDropdown();
        if (UI._activePlaceLabel && city === UI._activePlaceLabel) {
          input.blur();
          if (navigator.onLine) this.reloadCurrent({ soft: true });
          else UI.markOffline(true);
          return;
        }
        this.searchCity(city);
      }
    });

    this.$('searchInput').addEventListener('input', () => {
      this._searchSeq += 1;
      this.hideDropdown();
      if (this._geocoding) UI.hideLoading();
      UI.syncSearchChrome();
    });

    this.$('searchInput').addEventListener('keydown', (e) => this.handleDropdownKeys(e));
    this.$('searchInput').addEventListener('blur', () => {
      const input = this.$('searchInput');
      if (input && !input.value.trim() && UI._activePlaceLabel) {
        input.value = UI._activePlaceLabel;
      }
      UI.syncSearchChrome();
      if (this._blurTimer) clearTimeout(this._blurTimer);
      this._blurTimer = setTimeout(() => {
        this.hideDropdown();
      }, 150);
    });
    this.$('searchInput').addEventListener('focus', () => {
      if (this._blurTimer) { clearTimeout(this._blurTimer); this._blurTimer = null; }
      const input = this.$('searchInput');
      if (input && UI._activePlaceLabel && input.value === UI._activePlaceLabel) {
        input.value = '';
        UI.syncSearchChrome();
        this.hideDropdown();
        return;
      }
      UI.syncSearchChrome();
      const q = input ? input.value.trim() : '';
      if (q.length >= 2 && this.dropdownResults.length) this.showDropdownList();
    });

    document.addEventListener('click', (e) => {
      if (!e.target.closest('.search-form') && !e.target.closest('.search-dropdown')) {
        this.hideDropdown();
      }
      if (!e.target.closest('#settingsMenu')) this.closeSettingsMenu();
    });

    this.$('unitToggle').addEventListener('click', () => {
      const prev = this.units;
      this.units = this.units === 'metric' ? 'imperial' : 'metric';
      Utils.safeSet('units', this.units);
      UI.setUnitLabel(this.units);
      this.applyUnitChange(prev, this.units, this.windUnit, this.windUnit);
    });

    this.$('windToggle').addEventListener('click', () => {
      const cycle = ['kmh', 'mph', 'kn', 'ms'];
      const prev = this.windUnit;
      this.windUnit = cycle[(cycle.indexOf(this.windUnit) + 1) % cycle.length];
      Utils.safeSet('windUnit', this.windUnit);
      UI.setWindUnitLabel(this.windUnit);
      this.applyUnitChange(this.units, this.units, prev, this.windUnit);
    });

    this.$('visToggle').addEventListener('click', () => {
      this.visUnit = this.visUnit === 'km' ? 'mi' : 'km';
      Utils.safeSet('visUnit', this.visUnit);
      UI.setVisLabel(this.visUnit);
      this.rerenderLocal();
    });

    this.$('dimSlider').addEventListener('input', () => {
      if (this._checkErased()) return;
      this._applyDim(this.$('dimSlider').value, true);
    });

    this.$('autoRefreshToggle').addEventListener('click', () => {
      this._checkErased();
      this.autoRefresh = !this.autoRefresh;
      Utils.safeSet('autoRefresh', this.autoRefresh);
      this._syncRefreshSetting();
      if (this.autoRefresh) {
        this.startAutoRefresh();
        this.refreshSilently();
      } else if (this._refreshTimer) {
        clearInterval(this._refreshTimer);
        this._refreshTimer = null;
      }
    });

    this.$('placesBtn').addEventListener('click', (e) => {
      e.stopPropagation();
      if (this._checkErased()) return;
      this.toggleSettingsMenu();
      if (e.detail === 0 && !this.$('settingsDropdown').classList.contains('hidden')) {
        this.$('settingsDropdown').querySelector('button')?.focus();
      }
    });

    UI.setChartMode(this.chartMode);
    UI.setChartRange(this.chartRange);

    this.$('helpToggle').addEventListener('click', () => {
      this.closeSettingsMenu();
      this.toggleInstructions(true);
    });
    this.$('helpClose').addEventListener('click', () => this.toggleInstructions(false));
    this.$('aboutToggle').addEventListener('click', () => {
      this.closeSettingsMenu();
      this.toggleInstructions(true, 'about');
    });
    this.$('aboutClose').addEventListener('click', () => this.toggleInstructions(false, 'about'));
    this.$('termsToggle').addEventListener('click', () => {
      this.closeSettingsMenu();
      this.toggleInstructions(true, 'terms');
    });
    this.$('termsClose').addEventListener('click', () => this.toggleInstructions(false, 'terms'));
    this.$('footerTerms').addEventListener('click', (e) => {
      e.preventDefault();
      this.toggleInstructions(true, 'terms');
      const panel = this.$('terms');
      const show = () => window.scrollTo({ top: panel.getBoundingClientRect().top + window.scrollY - 8, behavior: 'instant' });
      show();
      requestAnimationFrame(show);
    });

    this.$('installDismiss').addEventListener('click', () => {
      Utils.safeSet('installDismissed', true);
      this.$('installBanner').classList.add('hidden');
    });

    this.$('clearDataBtn').addEventListener('click', () => {
      if (!window.confirm('Erase all local data and cached forecasts?')) return;
      Utils.clearPlaceKeys();
      Utils.clearPrefFallbacks();
      Utils._dropWeatherCache();
      window.Store?.clearAll();
      this._checkErased();
      window.location.reload();
    });

    window.addEventListener('storage', (e) => {
      if (this._checkErased()) return;
      if (e.key === window.Store?.settingsKey) {
        this.autoRefresh = Utils.safeGet('autoRefresh', false) === true;
        this._syncRefreshSetting();
        this._applyDim(Utils.safeGet('dim', 100), false);
        const sections = UI.readSections(Utils.safeGet('sections', ''));
        if (UI.writeSections(sections) !== UI.writeSections(this.sections)) this._setSections(sections, false);
        if (this.autoRefresh) this.startAutoRefresh();
        else if (this._refreshTimer) {
          clearInterval(this._refreshTimer);
          this._refreshTimer = null;
        }
      }
    });

    this.$('installBtn').addEventListener('click', () => {
      if (this.deferredPrompt) {
        this.deferredPrompt.prompt().catch(() => {});
        this.deferredPrompt.userChoice
          .then(() => {
            this.deferredPrompt = null;
            this.$('installBanner').classList.add('hidden');
          })
          .catch((e) => { console.debug('Install prompt failed:', e); });
      }
    });

    window.addEventListener('beforeinstallprompt', (e) => {
      e.preventDefault();
      this.deferredPrompt = e;
      if (!Utils.safeGet('installDismissed', false)) this.$('installBanner').classList.remove('hidden');
    });

    window.addEventListener('online', () => {
      this.$('refreshStaleBtn').disabled = false;
      UI.markOffline(false);
      this.startAutoRefresh();
      this.refreshSilently();
    });
    window.addEventListener('offline', () => {
      this.$('refreshStaleBtn').disabled = true;
      if (this._last) UI.markOffline(true);
    });
    document.addEventListener('visibilitychange', () => {
      if (!document.hidden && !this._checkErased()) {
        UI.updateLiveClock();
        this._catchUpAutoRefresh();
      }
    });
    window.addEventListener('pageshow', (e) => {
      if (e.persisted && !this._checkErased()) this._catchUpAutoRefresh();
    });

    this.$('refreshStaleBtn').disabled = !navigator.onLine;
    this.$('refreshStaleBtn').addEventListener('click', () => {
      if (navigator.onLine) this.reloadCurrent({ soft: true });
    });

    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        const menuOpen = !this.$('settingsDropdown').classList.contains('hidden');
        this.hideDropdown();
        this.closeSettingsMenu();
        if (menuOpen) this.$('placesBtn').focus();
        this.toggleInstructions(false);
        this.toggleInstructions(false, 'about');
        this.toggleInstructions(false, 'terms');
      }
    });

    window.addEventListener('resize', Utils.debounce(() => {
      if (!this._last) return;
      UI.renderHourlyChart(this._last.weather.hourly, this._last.units, this._last.weather.daily);
      UI._updateHourlyScroll();
      UI._syncForecastPageHeight();
      if (this._last.lat != null && this._last.lon != null) {
        UI.renderWindCompass(UI._compassWindLabel || '', UI._compassWindDir, UI._compassGustLabel || '', UI._compassTodayWind || '', UI._compassTrail || []);
      }
    }, 250));

    const cached = Utils.loadWeatherCache();
    if (cached && cached.weather) {
      try {
        const savedAt = Utils.safeGet('lastPlaceAt', null);
        if (savedAt == null || Number(savedAt) === 0) {
          Utils.safeSet('lastPlaceAt', Number(cached.savedAt));
        }
        // The weather payload and its timezone belong to the cached place.
        // Separate last-place preferences may have changed before a save failed.
        const coord = (value) => typeof value === 'string' && value.trim() ? Number(value) : value;
        const cachedLat = coord(cached.lat);
        const cachedLon = coord(cached.lon);
        const hasCachedPlace = Number.isFinite(cachedLat) && Number.isFinite(cachedLon);
        const lat = hasCachedPlace ? cachedLat : null;
        const lon = hasCachedPlace ? cachedLon : null;
        const matchesSavedPlace = hasCachedPlace && lat === this.lastLat && lon === this.lastLon;
        const name = cached.name || (matchesSavedPlace ? this.lastCity : '') || 'Location';
        const country = cached.country || (matchesSavedPlace ? this.lastCountry : '') || '';
        if (hasCachedPlace) {
          this.lastLat = lat;
          this.lastLon = lon;
          this.lastCity = name;
          this.lastCountry = country;
        }
        /* Keep prefs (°C/mph/mi defaults). Rescale cache — do not adopt stale cache units. */
        let weather = cached.weather;
        const cacheUnits = cached.units || this.units;
        const cacheWind = cached.windUnit || this.windUnit;
        if (cacheUnits !== this.units || cacheWind !== this.windUnit) {
          weather = Utils.convertWeatherUnits(weather, cacheUnits, this.units, cacheWind, this.windUnit);
        }
        UI.setUnitLabel(this.units);
        UI.setWindUnitLabel(this.windUnit);
        UI.setVisLabel(this.visUnit);
        UI._lastSea = cached.sea || null;
        UI._lastHistory = cached.history || null;
        UI._lastSeasonal = cached.seasonal || null;
        UI.renderWeather(weather, cached.aq || null, this.units, name, country, lat, lon);
        this._last = { weather, aq: cached.aq || null, units: this.units, name, country, lat, lon };
        UI.setUpdatedAt(cached.savedAt);
        UI.markOffline(!navigator.onLine);
      } catch (e) {
        console.debug('Cached render failed; dropping cache:', e);
        Utils._dropWeatherCache();
      }
    }

    this._renderPlaces();

    // No silent default place — wait for search or a restored cache.
    if (navigator.onLine && Number.isFinite(this.lastLat) && Number.isFinite(this.lastLon)) {
      this.startAutoRefresh();
      this.refreshSilently();
      // Cached weather can paint first. History still needs a live fetch so
      // recent days pick up this year's rain and temperature.
      if (this._last && !this.autoRefresh) {
        this._loadPlaceCards(this.lastLat, this.lastLon, this._weatherSeq);
      }
    }

    if (!this._last) {
      this.dismissSplash();
      UI.showEmptyStart();
    }

    if ('serviceWorker' in navigator) {
      const hadController = !!navigator.serviceWorker.controller;
      let refreshing = false;
      navigator.serviceWorker.addEventListener('controllerchange', () => {
        if (!hadController || refreshing) return;
        refreshing = true;
        window.location.reload();
      });
      navigator.serviceWorker.register('./sw.js').catch((e) => { console.debug('SW registration failed:', e); });
    }

    this._bindPullToRefresh();
  },

  _initLayout() {
    this.sections = UI.readSections(Utils.safeGet('sections', ''));
    UI.applySections(this.sections);
    this.$('sectionsToggle').addEventListener('click', () => {
      this._setSectionsOpen(this.$('sectionsList').classList.contains('hidden'));
    });
    this.$('sectionsList').addEventListener('click', (e) => {
      const btn = e.target.closest('button');
      if (!btn || btn.disabled || this._checkErased()) return;
      e.stopPropagation();
      const list = this.sections.map((s) => ({ ...s }));
      const id = btn.dataset.sectionId || btn.dataset.sectionToggle;
      const i = list.findIndex((s) => s.id === id);
      if (i < 0) return;
      let focus;
      if (btn.dataset.sectionMove) {
        const j = i + Number(btn.dataset.sectionMove);
        if (j < 0 || j >= list.length) return;
        [list[i], list[j]] = [list[j], list[i]];
        focus = `[data-section-id="${id}"][data-section-move="${btn.dataset.sectionMove}"]`;
      } else {
        list[i].off = !list[i].off;
        focus = `[data-section-toggle="${id}"]`;
      }
      this._setSections(list, true);
      const next = this.$('sectionsList').querySelector(focus);
      (next && !next.disabled ? next : this.$('sectionsList').querySelector(`[data-section-toggle="${id}"]`))?.focus();
    });

    this.places = this._loadPlaces();
    const menu = this.$('savedPlaces');
    const toggle = this.$('placesBtn');
    this.$('searchInput').addEventListener('focus', () => this.closeSettingsMenu());
    menu.addEventListener('click', (e) => {
      e.stopPropagation();
      const btn = e.target.closest('button');
      if (!btn || this._checkErased()) return;
      const refocus = () => (menu.querySelector('button') || toggle).focus();
      if (btn.hasAttribute('data-place-add')) {
        const place = this._currentPlace();
        if (!place || this.places.length >= 5 || this.places.some((p) => p.lat === place.lat && p.lon === place.lon)) return;
        this._savePlaces([...this.places, place]);
        if (e.detail === 0) refocus();
      } else if (btn.dataset.placeRemove != null) {
        this._savePlaces(this.places.filter((_, i) => i !== Number(btn.dataset.placeRemove)));
        if (e.detail === 0) refocus();
      } else if (btn.dataset.place != null) {
        const p = this.places[Number(btn.dataset.place)];
        const cur = this._currentPlace();
        this.closeSettingsMenu();
        if (e.detail === 0) toggle.focus();
        if (!p || (cur && cur.lat === p.lat && cur.lon === p.lon)) return;
        this._searchSeq += 1;
        this.hideDropdown();
        this.loadWeather(p.lat, p.lon, p.name, p.country, p.name).catch((err) => { console.debug('Background load failed:', err); });
      }
    });

    this.$('hourlyScroll').addEventListener('click', (e) => {
      const btn = e.target.closest('[data-refresh]');
      if (!btn || btn.classList.contains('is-busy') || this._checkErased()) return;
      if (!navigator.onLine) {
        UI.markOffline(true);
        return;
      }
      btn.classList.add('is-busy');
      this.reloadCurrent({ soft: true });
      if (!this._userBusy) btn.classList.remove('is-busy');
    });
  },

  _setSections(list, save) {
    const before = new Set(this.sections.filter((s) => s.off).map((s) => s.id));
    this.sections = UI.readSections(UI.writeSections(list));
    if (save) Utils.safeSet('sections', UI.writeSections(this.sections));
    UI.applySections(this.sections);
    if (this.sections.some((s) => !s.off && before.has(s.id))) this.rerenderLocal();
    if (this._last && this.sections.some((s) => !s.off && before.has(s.id) && (s.id === 'waves' || s.id === 'history' || s.id === 'seasonal'))) {
      this._loadPlaceCards(this._last.lat, this._last.lon, this._weatherSeq);
    }
  },

  _sectionOn(id) {
    return !this.sections.some((s) => s.id === id && s.off);
  },

  _cleanPlace(p) {
    if (!p || typeof p !== 'object' || typeof p.name !== 'string') return null;
    const name = p.name.trim().slice(0, 80);
    if (!name || typeof p.lat !== 'number' || typeof p.lon !== 'number' || !API._validCoords(p.lat, p.lon)) return null;
    return {
      name,
      country: typeof p.country === 'string' ? p.country.slice(0, 8) : '',
      lat: API._roundCoord(p.lat),
      lon: API._roundCoord(p.lon),
    };
  },

  _loadPlaces() {
    try {
      const raw = window.Store?.getData()?.savedPlaces;
      if (!Array.isArray(raw)) return [];
      const out = [];
      for (const item of raw.slice(0, 5)) {
        const p = this._cleanPlace(item);
        if (p && !out.some((o) => o.lat === p.lat && o.lon === p.lon)) out.push(p);
      }
      return out;
    } catch {
      return [];
    }
  },

  _savePlaces(list) {
    this.places = list.slice(0, 5);
    try { window.Store?.patchData({ savedPlaces: this.places }); } catch { /* best effort */ }
    this._renderPlaces();
  },

  _currentPlace() {
    const last = this._last;
    if (!last || this.$('weatherContent').classList.contains('hidden')) return null;
    return this._cleanPlace({ name: last.name || this.lastCity, country: last.country || '', lat: last.lat, lon: last.lon });
  },

  _renderPlaces() {
    UI.renderPlaces(this.places, this._currentPlace());
  },

  dismissSplash(skip = false) {
    const el = this.$('splash');
    if (!el || el.classList.contains('is-leaving') || (this._splashLeaving && !skip)) return;
    // Let the intro animation play out unless the user taps or presses a key.
    const reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const MIN_SHOW_MS = reduce || skip ? 0 : 1800;
    const wait = Math.max(0, MIN_SHOW_MS - Math.round(performance.now()));
    this._splashLeaving = true;
    clearTimeout(this._splashTimer);
    this._splashTimer = setTimeout(() => {
      el.classList.add('is-leaving');
      setTimeout(() => { el.classList.add('hidden'); }, 520);
    }, wait);
  },

  startAutoRefresh() {
    if (!this.autoRefresh || !Number.isFinite(this.lastLat) || !Number.isFinite(this.lastLon) || this._refreshTimer) return;
    this._refreshTimer = setInterval(() => this.refreshSilently(), 30 * 60 * 1000);
  },

  // Timers are skipped while hidden, so refresh on return once the forecast is due.
  _catchUpAutoRefresh() {
    if (!this.autoRefresh || document.hidden || !navigator.onLine) return;
    if (!Number.isFinite(this.lastLat) || !Number.isFinite(this.lastLon)) return;
    const age = Date.now() - UI._dataUpdatedAt;
    if (age >= 0 && age < 30 * 60 * 1000) {
      this.startAutoRefresh();
      return;
    }
    if (this._refreshTimer) { clearInterval(this._refreshTimer); this._refreshTimer = null; }
    this.startAutoRefresh();
    this.refreshSilently();
  },

  _bindPullToRefresh() {
    if (!('ontouchstart' in window)) return;
    const PULL_DIST_PROGRESS = 80;
    const PULL_DIST_MAX = 130;
    const TRIGGER = 70;
    const start = { y: null, x: null };
    let pulling = false;
    let dist = 0;

    const resetTracking = () => { start.y = null; start.x = null; pulling = false; dist = 0; };

    document.addEventListener('touchstart', (e) => {
      if (window.scrollY > 0) return;
      if (e.touches.length > 1) { resetTracking(); return; }
      if (e.target && e.target.closest && e.target.closest('.search-dropdown, .toolbar__dropdown, .places')) return;
      const t = e.touches[0];
      if (!t) return;
      start.y = t.clientY;
      start.x = t.clientX;
      pulling = false;
      dist = 0;
    }, { passive: true });

    document.addEventListener('touchmove', (e) => {
      if (start.y == null) return;
      if (e.touches.length > 1) { resetTracking(); this._resetPullIndicator(); return; }
      const t = e.touches[0];
      if (!t) return;
      if (window.scrollY > 0) { resetTracking(); this._resetPullIndicator(); return; }
      const dy = t.clientY - start.y;
      const dx = t.clientX - start.x;
      if (!pulling) {
        if (dy <= 6) return;
        if (Math.abs(dx) > Math.abs(dy) * 1.2) { resetTracking(); return; }
        pulling = true;
      }
      if (dy <= 0) {
        resetTracking();
        this._resetPullIndicator();
        return;
      }
      e.preventDefault();
      dist = Math.min(PULL_DIST_MAX, PULL_DIST_PROGRESS * (1 - Math.exp(-dy / PULL_DIST_PROGRESS)));
      this._updatePullIndicator(dist, TRIGGER);
    }, { passive: false });

    const finish = () => {
      if (start.y == null) return;
      const triggered = pulling && dist >= TRIGGER;
      resetTracking();
      this._resetPullIndicator();
      if (!triggered) return;
      if (navigator.onLine) {
        this.reloadCurrent({ soft: true });
      } else if (this._last) {
        UI.markOffline(true);
      } else {
        UI.showError('You are offline — check your connection to refresh.');
      }
    };

    document.addEventListener('touchend', finish, { passive: true });
    document.addEventListener('touchcancel', finish, { passive: true });
  },

  _updatePullIndicator(dist, triggerAt) {
    const el = this.$('ptrIndicator');
    if (!el) return;
    el.classList.add('is-pulling');
    Utils.dynCSS.set('ptr', `:root{--ptr-y:${Math.max(0, dist - 44)}px}`);
    const label = el.querySelector('.ptr-indicator__label');
    if (label) label.textContent = dist >= triggerAt ? 'Release to refresh' : 'Pull to refresh';
  },

  _resetPullIndicator() {
    const el = this.$('ptrIndicator');
    if (!el) return;
    el.classList.remove('is-pulling');
    Utils.dynCSS.del('ptr');
    const label = el.querySelector('.ptr-indicator__label');
    if (label) label.textContent = 'Pull to refresh';
  },

  async refreshSilently() {
    if (this._checkErased() || !this.autoRefresh) return;
    if (document.hidden) return;
    if (!Number.isFinite(this.lastLat) || !Number.isFinite(this.lastLon)) return;
    if (!navigator.onLine) return;
    if (this._userBusy > 0 || this._autoRefreshing) return;
    const snap = this._weatherSeq;
    const lat = this.lastLat;
    const lon = this.lastLon;
    const units = this.units;
    const windUnit = this.windUnit;
    const city = this.lastCity || 'Saved place';
    const country = this.lastCountry || '';
    this._autoRefreshing = true;
    try {
      const [weather, aq] = await Promise.all([
        API.getWeather(lat, lon, units, windUnit, this._network.signal),
        API.getAirQuality(lat, lon, this._network.signal).catch(() => null),
      ]);
      if (this._checkErased() || !this.autoRefresh
        || this._userBusy > 0 || snap !== this._weatherSeq || units !== this.units || windUnit !== this.windUnit) return;
      if (!weather) return;
      UI.markStale(false);
      UI.markOffline(false);
      UI.renderWeather(weather, aq, units, city, country, lat, lon);
      this._last = { weather, aq, units, name: city, country, lat, lon };
      UI.setUpdatedAt(Date.now());
      Utils.saveWeatherCache({ savedAt: Date.now(), units, windUnit, name: city, country, lat, lon, weather, aq, sea: UI._lastSea, history: UI._lastHistory, seasonal: UI._lastSeasonal });
      this._loadPlaceCards(lat, lon, this._weatherSeq);
    } catch (e) {
      /* silent background refresh; keep existing data on failure */
    } finally {
      this._autoRefreshing = false;
    }
  },

  rerenderLocal() {
    if (this._checkErased()) return;
    if (!this._last || !this._last.weather) return;
    const { weather, aq, name, country, lat, lon } = this._last;
    UI.renderWeather(weather, aq, this.units, name || this.lastCity, country || this.lastCountry || '', lat, lon);
    this._last.units = this.units;
  },

  applyUnitChange(fromUnits, toUnits, fromWind, toWind) {
    if (this._checkErased()) return;
    if (this._last && this._last.weather) {
      this._last.weather = Utils.convertWeatherUnits(this._last.weather, fromUnits, toUnits, fromWind, toWind);
      this._last.units = toUnits;
      this.rerenderLocal();
      const cached = Utils.loadWeatherCache() || {};
      Utils.saveWeatherCache({
        ...cached,
        savedAt: cached.savedAt || Date.now(),
        units: toUnits,
        windUnit: toWind,
        name: this._last.name || this.lastCity,
        country: this._last.country || this.lastCountry || '',
        lat: this._last.lat,
        lon: this._last.lon,
        weather: this._last.weather,
        aq: this._last.aq || null,
      });
    }
  },

  showDropdownList() {
    const dd = this.$('searchDropdown');
    dd.innerHTML = this.dropdownResults.map((r, i) => {
      const region = [r.admin1, r.country].filter(Boolean).join(', ');
      const active = i === this.dropdownIndex;
      return `<div class="search-dropdown__item${active ? ' search-dropdown__item--active' : ''}"
                   role="option" id="suggest-${i}" data-index="${i}"
                   aria-selected="${active}">
        <span class="search-dropdown__item-name">${UI._esc(r.name)}</span>
        <span class="search-dropdown__item-region">${UI._esc(region)}</span>
      </div>`;
    }).join('');

    dd.querySelectorAll('.search-dropdown__item').forEach(el => {
      const pick = (e) => {
        e.preventDefault();
        const idx = parseInt(el.dataset.index, 10);
        if (this.dropdownResults[idx]) this.selectDropdown(idx);
      };
      el.addEventListener('mousedown', pick);
      el.addEventListener('click', pick);
    });

    dd.classList.remove('hidden');
    this.setComboboxState();
  },

  setComboboxState() {
    const input = this.$('searchInput');
    const dd = this.$('searchDropdown');
    const open = !dd.classList.contains('hidden') && this.dropdownResults.length > 0;
    input.setAttribute('aria-expanded', open);
    if (open && this.dropdownIndex >= 0 && this.dropdownResults[this.dropdownIndex]) {
      input.setAttribute('aria-activedescendant', `suggest-${this.dropdownIndex}`);
    } else {
      input.removeAttribute('aria-activedescendant');
    }
  },

  selectDropdown(idx) {
    const r = this.dropdownResults[idx];
    if (!r) return;
    // Drop an in-flight search so it cannot replace this pick.
    this._searchSeq += 1;
    const displayName = r.name || 'Location';
    const input = this.$('searchInput');
    if (input) {
      input.value = displayName;
      input.blur();
    }
    this.hideDropdown();
    this.loadWeather(r.lat, r.lon, displayName, r.country, displayName).catch((e) => { console.debug('Background load failed:', e); });
  },

  hideDropdown() {
    if (this._blurTimer) { clearTimeout(this._blurTimer); this._blurTimer = null; }
    this.$('searchDropdown').classList.add('hidden');
    this.dropdownResults = [];
    this.dropdownIndex = -1;
    this.setComboboxState();
  },

  handleDropdownKeys(e) {
    const dd = this.$('searchDropdown');
    if (dd.classList.contains('hidden')) return;

    if (e.key === 'ArrowDown') {
      e.preventDefault();
      this.dropdownIndex = Math.min(this.dropdownIndex + 1, this.dropdownResults.length - 1);
      this.updateDropdownHighlight();
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      this.dropdownIndex = Math.max(this.dropdownIndex - 1, -1);
      this.updateDropdownHighlight();
    } else if (e.key === 'Enter' && this.dropdownIndex >= 0) {
      e.preventDefault();
      this.selectDropdown(this.dropdownIndex);
    } else if (e.key === 'Escape') {
      this.hideDropdown();
    }
  },

  updateDropdownHighlight() {
    const items = this.$('searchDropdown').querySelectorAll('.search-dropdown__item');
    items.forEach((el, i) => {
      const active = i === this.dropdownIndex;
      el.classList.toggle('search-dropdown__item--active', active);
      el.setAttribute('aria-selected', active);
      if (active) el.scrollIntoView({ block: 'nearest' });
    });
    this.setComboboxState();
  },

  async searchCity(city) {
    this._checkErased();
    const input = this.$('searchInput');
    input.focus();
    input.value = city;
    const searchId = ++this._searchSeq;
    this._weatherSeq += 1;
    this._userBusy += 1;
    this._geocoding = searchId;
    UI.hideError();
    this.$('loading').classList.remove('hidden');
    try {
      const results = await API.searchCities(city, this._network.signal);
      if (this._checkErased() || searchId !== this._searchSeq) return;
      if (!results.length) throw new Error('City not found. Check the spelling.');
      if (results.length === 1) {
        this.dropdownResults = results;
        this.selectDropdown(0);
      } else {
        this.dropdownResults = results;
        this.dropdownIndex = -1;
        this.showDropdownList();
      }
    } catch (err) {
      if (this._checkErased() || searchId !== this._searchSeq) return;
      const msg = !navigator.onLine ? 'You are offline — search needs a connection.'
        : (err && err.message ? err.message : 'Something went wrong.');
      if (!this._last) UI.showError(msg);
      else {
        const error = this.$('errorMessage');
        error.textContent = msg;
        error.classList.remove('hidden', 'error-message--quiet');
        error.setAttribute('role', 'alert');
      }
    } finally {
      if (this._geocoding === searchId) {
        this._geocoding = null;
        if (searchId === this._searchSeq) UI.hideLoading();
      }
      this._userBusy = Math.max(0, this._userBusy - 1);
    }
  },

  reloadCurrent(opts) {
    if (this._checkErased()) return;
    let lat = this.lastLat;
    let lon = this.lastLon;
    let name = this.lastCity;
    let country = this.lastCountry || '';
    if ((!Number.isFinite(lat) || !Number.isFinite(lon)) && this._last) {
      lat = this._last.lat;
      lon = this._last.lon;
      name = name || this._last.name;
      country = country || this._last.country || '';
    }
    if (Number.isFinite(lat) && Number.isFinite(lon)) {
      const label = name || 'Saved place';
      this.loadWeather(lat, lon, label, country, label, opts)
        .catch((e) => { console.debug('Background load failed:', e); });
    } else if (name) {
      this.searchCity(name)
        .catch((e) => { console.debug('Background load failed:', e); });
    } else {
      UI.showError('Search for a city to refresh.');
    }
  },

  async loadWeather(lat, lon, name, country, cityKey, opts) {
    if (this._checkErased()) return;
    lat = Math.round(lat * 100) / 100;
    lon = Math.round(lon * 100) / 100;
    this._userBusy++;
    const seq = ++this._weatherSeq;
    const reqUnits = this.units;
    const reqWind = this.windUnit;
    name = String(name || '').slice(0, 80);
    country = String(country || '').slice(0, 8);
    cityKey = String(cityKey || name || '').slice(0, 80);
    const soft = !!(opts && opts.soft);
    const content = this.$('weatherContent');
    const alreadyShowing = content && !content.classList.contains('hidden');
    const samePlace = this._last && this._last.lat === lat && this._last.lon === lon;
    if (!samePlace) {
      UI._lastSea = null;
      UI._lastHistory = null;
      UI._lastSeasonal = null;
      UI._historyToday = null;
      UI._historyDay = null;
      UI._historyYear = null;
      UI._historyYearOpen = false;
      UI._historyDateOpen = false;
      UI._historyCalMonth = null;
      UI.hidePlaceCards();
    }
    if (!(soft && alreadyShowing)) UI.showLoading();
    let weather;
    let aq = null;
    try {
      try {
        [weather, aq] = await Promise.all([
          API.getWeather(lat, lon, reqUnits, reqWind, this._network.signal),
          API.getAirQuality(lat, lon, this._network.signal).catch(() => null),
        ]);
      } catch (err) {
        if (this._checkErased() || seq !== this._weatherSeq) return;
        const cached = Utils.loadWeatherCache();
        const sameSpot = !!(cached && cached.weather && cached.lat != null && cached.lon != null)
          && Math.abs(Number(cached.lat) - lat) < 0.0001
          && Math.abs(Number(cached.lon) - lon) < 0.0001;
        if (sameSpot) {
          weather = cached.weather;
          aq = cached.aq || null;
          name = cached.name || name;
          country = cached.country || country;
          UI.markOffline(!navigator.onLine);
          const ageMs = cached.savedAt ? Date.now() - cached.savedAt : 0;
          const ageHrs = Math.floor(ageMs / (60 * 60 * 1000));
          if (navigator.onLine) UI.markStale(true, 'Could not refresh the forecast. Showing the last saved one.');
          else if (ageHrs >= 6) UI.markStale(true, `Forecast data is ${ageHrs}h old.`);

          try {
            // Keep the user's current unit preference; rescale the cached payload
            // so the toggle is not silently undone while offline.
            let cacheUnits = cached.units || this.units;
            let cacheWind = cached.windUnit || this.windUnit;
            if (cacheUnits !== this.units || cacheWind !== this.windUnit) {
              weather = Utils.convertWeatherUnits(weather, cacheUnits, this.units, cacheWind, this.windUnit);
              cacheUnits = this.units;
              cacheWind = this.windUnit;
            }
            UI.setUnitLabel(cacheUnits);
            UI.setWindUnitLabel(cacheWind);
            UI._lastSea = cached.sea || null;
            UI._lastHistory = cached.history || null;
            UI._lastSeasonal = cached.seasonal || null;
            UI.renderWeather(weather, aq, cacheUnits, name, country, cached.lat, cached.lon);
            this._last = { weather, aq, units: cacheUnits, name, country, lat: cached.lat, lon: cached.lon };
            UI.setUpdatedAt(cached.savedAt);
            if (Number.isFinite(cached.lat) && Number.isFinite(cached.lon)) {
              this.lastCity = name;
              this.lastCountry = country;
              this.lastLat = cached.lat;
              this.lastLon = cached.lon;
              Utils.safeSet('lastCity', name);
              Utils.safeSet('lastCountry', country);
              Utils.safeSet('lastLat', cached.lat);
              Utils.safeSet('lastLon', cached.lon);
            }
          } catch {
            UI.showError('Something went wrong.');
          }
          return;
        }
        if (soft && alreadyShowing) {
          UI.markOffline(!navigator.onLine);
          UI.markStale(true, navigator.onLine
            ? 'Could not refresh the forecast. Showing the last loaded one.'
            : 'You are offline — showing the last loaded forecast.');
          return;
        }
        if (!navigator.onLine) {
          UI.showError('You are offline — this place is not saved on this device.');
        } else {
          UI.showError(err && err.message ? err.message : 'Something went wrong.');
        }
        return;
      }

      if (this._checkErased() || seq !== this._weatherSeq) return;

      if (reqUnits !== this.units || reqWind !== this.windUnit) {
        weather = Utils.convertWeatherUnits(weather, reqUnits, this.units, reqWind, this.windUnit);
      }

      try {
        UI.markStale(false);
        UI.markOffline(false);
        UI.renderWeather(weather, aq, this.units, name, country, lat, lon);
        this._last = { weather, aq, units: this.units, name, country, lat, lon };
        this.lastCity = cityKey;
        this.lastCountry = country;
        this.lastLat = lat;
        this.lastLon = lon;
        UI.setUpdatedAt(Date.now());
        Utils.safeSet('lastCity', cityKey);
        Utils.safeSet('lastCountry', country);
        Utils.safeSet('lastLat', lat);
        Utils.safeSet('lastLon', lon);
        Utils.safeSet('lastPlaceAt', Date.now());
        Utils.saveWeatherCache({ savedAt: Date.now(), units: this.units, windUnit: this.windUnit, name, country, lat, lon, weather, aq });
        this._loadPlaceCards(lat, lon, seq);
        this.startAutoRefresh();
      } catch {
        UI.showError('Something went wrong.');
      }
    } finally {
      this._userBusy = Math.max(0, this._userBusy - 1);
      document.querySelector('[data-refresh]')?.classList.remove('is-busy');
      this._renderPlaces();
    }
  },

  async _loadPlaceCards(lat, lon, seq) {
    const [nextSea, nextHistory, nextSeasonal] = await Promise.all([
      this._sectionOn('waves') ? API.getMarine(lat, lon, this._network.signal).catch(() => null) : Promise.resolve(UI._lastSea || null),
      this._sectionOn('history') ? API.getHistory(lat, lon, this._network.signal).catch(() => null) : Promise.resolve(UI._lastHistory || null),
      this._sectionOn('seasonal') ? API.getSeasonal(lat, lon, this._network.signal).catch(() => null) : Promise.resolve(UI._lastSeasonal || null),
    ]);
    if (this._checkErased() || seq !== this._weatherSeq) return;
    const sea = nextSea || UI._lastSea || null;
    const history = nextHistory || UI._lastHistory || null;
    const seasonal = nextSeasonal || UI._lastSeasonal || null;
    UI.renderSeaCard(sea, this.units);
    UI.renderHistoryCard(history, this.units);
    UI.renderSeasonalCard(seasonal, this.units);
    if (!this._last) return;
    const cached = Utils.loadWeatherCache() || {};
    Utils.saveWeatherCache({
      ...cached,
      savedAt: cached.savedAt || Date.now(),
      units: this.units,
      windUnit: this.windUnit,
      name: this._last.name,
      country: this._last.country || '',
      lat: this._last.lat,
      lon: this._last.lon,
      weather: this._last.weather,
      aq: this._last.aq || null,
      sea,
      history,
      seasonal,
    });
  },

  $(id) {
    return document.getElementById(id);
  },

  toggleInstructions(show, id = 'instructions') {
    const ids = { instructions: ['helpToggle', 'helpClose'], about: ['aboutToggle', 'aboutClose'], terms: ['termsToggle', 'termsClose'] };
    const panel = this.$(id);
    if (!panel) return;
    const [btnId, closeId] = ids[id];
    const open = show != null ? show : panel.classList.contains('hidden');
    if (open) {
      for (const other of Object.keys(ids)) if (other !== id) this.toggleInstructions(false, other);
    }
    if (open === !panel.classList.contains('hidden')) return;
    const hadFocus = panel.contains(document.activeElement);
    panel.classList.toggle('hidden', !open);
    this.$(btnId).setAttribute('aria-expanded', String(open));
    if (open) this.$(closeId).focus();
    else if (hadFocus) this.$('placesBtn').focus();
  },

  toggleSettingsMenu() {
    this.hideDropdown();
    const dd = this.$('settingsDropdown');
    if (!dd) return;
    const open = dd.classList.contains('hidden');
    if (open) this._setSectionsOpen(false);
    UI.setPlacesOpen(open);
  },

  _setSectionsOpen(open) {
    this.$('sectionsList').classList.toggle('hidden', !open);
    this.$('sectionsToggle').setAttribute('aria-expanded', String(open));
  },

  closeSettingsMenu() {
    UI.setPlacesOpen(false);
  },
};

document.addEventListener('DOMContentLoaded', () => {
  try {
    App.init();
  } catch (e) {
    console.debug('Init failed:', e);
  }
});
