/*
 * Seclusa app — local storage.
 *
 * Everything this file stores lives on this device. There is no account and
 * no server. This file itself makes no network calls.
 *
 * STORAGE CAN BE BLOCKED, AND NOTHING BREAKS
 *
 * Private browsing and "block all cookies" modes throw on *access* to
 * localStorage, not just on use, so even the existence check has to be inside
 * the try. When storage is unavailable the app falls back to an in-memory map:
 * the session still works, the data just does not survive a reload. That is a
 * far better failure than a blank screen, and it is why every read and write
 * below is wrapped.
 *
 * The namespaced keys below are the ones the app owns. "Clear all data" in the
 * app's settings removes exactly these, and nothing else. Place coordinates
 * live on seclusa.weather.lastCity / lastLat / lastLon / lastPlaceAt,
 * separately from units. Old shared copies are never
 * modified; a Weather erasure marker prevents importing them again.
 */

(function () {
  "use strict";

  var KEY_DATA = "seclusa.weather.data";
  var KEY_SETTINGS = "seclusa.weather.settings";
  var ERASE_KEY = "seclusa.weather.erased";
  var LEGACY_SHARED_DATA = "seclusa.data";
  var LEGACY_SHARED_SETTINGS = "seclusa.settings";

  /*
   * Weather does not read or write the shared theme key. The app is always
   * dark, and other Seclusa apps keep whatever they saved there.
   */
  /* Flat keys used before prefs lived in seclusa.settings — migrated once. */
  var LEGACY_PREF_KEYS = [
    "units",
    "windUnit",
    "visUnit",
    "pressUnit",
    "chartMode",
    "chartRange"
  ];

  /*
   * Fallback for blocked storage. Same shape as localStorage, so the rest of
   * the file does not need to know which one it is talking to.
   */
  var memory = Object.create(null);

  function backing() {
    try {
      // Touching localStorage at all is enough to throw in blocked modes.
      var ls = window.localStorage;
      var probe = "seclusa.weather.storageProbe";
      ls.setItem(probe, "1");
      ls.removeItem(probe);
      return ls;
    } catch (err) {
      return null;
    }
  }

  var store = backing();

  function readRaw(key) {
    try {
      if (key in memory) return memory[key];
      return store ? store.getItem(key) : null;
    } catch (err) {
      return key in memory ? memory[key] : null;
    }
  }

  function writeRaw(key, value) {
    try {
      if (store) {
        store.setItem(key, value);
        delete memory[key];
        return true;
      }
    } catch (err) {
      /* Falls through to the in-memory copy below. */
    }
    memory[key] = value;
    return false;
  }

  function removeRaw(key) {
    try {
      if (store) store.removeItem(key);
    } catch (err) {
      /* Nothing to do; the in-memory copy is cleared either way. */
    }
    delete memory[key];
  }

  function isPlainObject(v) {
    return !!v && typeof v === "object" && !Array.isArray(v);
  }

  function readJSON(key, fallback, legacy) {
    var raw = readRaw(key);
    if (raw === null || raw === "") return fallback;
    if (raw.length > 512 * 1024) {
      if (!legacy) removeRaw(key);
      return fallback;
    }
    try {
      var parsed = JSON.parse(raw);
      return parsed === null || parsed === undefined ? fallback : parsed;
    } catch (err) {
      // Corrupt data must not take the app down. The bad value is dropped so
      // the next write replaces it with something readable.
      if (!legacy) removeRaw(key);
      return fallback;
    }
  }

  function writeJSON(key, value) {
    try {
      return writeRaw(key, JSON.stringify(value));
    } catch (err) {
      return false;
    }
  }

  // ---------------------------------------------------------------- settings

  function eraseRevision() {
    return readRaw(ERASE_KEY);
  }

  function migrateLegacyPrefs(stored) {
    for (var i = 0; i < LEGACY_PREF_KEYS.length; i++) {
      var key = LEGACY_PREF_KEYS[i];
      if (stored[key] != null && stored[key] !== "") continue;
      var legacy = readRaw(key);
      if (legacy == null || legacy === "") continue;
      stored[key] = legacy;
    }
  }

  function getSettings() {
    var rawExisting = readRaw(KEY_SETTINGS);
    var stored = readJSON(KEY_SETTINGS, {});
    if (!isPlainObject(stored)) stored = {};
    if (rawExisting === null && !eraseRevision()) {
      // Non-destructive one-time copy from legacy shared key (leave shared key intact for sibling apps).
      var shared = readJSON(LEGACY_SHARED_SETTINGS, null, true);
      if (isPlainObject(shared)) {
        for (var j = 0; j < LEGACY_PREF_KEYS.length; j++) {
          var ak = LEGACY_PREF_KEYS[j];
          if (shared[ak] != null && shared[ak] !== "") {
            stored[ak] = shared[ak];
          }
        }
      }
      migrateLegacyPrefs(stored);
      writeJSON(KEY_SETTINGS, stored);
    }

    var units = stored.units === "imperial" || stored.units === "metric" ? stored.units : null;
    var wind = ["kmh", "mph", "kn", "ms"].indexOf(stored.windUnit) >= 0 ? stored.windUnit : null;
    var vis = stored.visUnit === "mi" || stored.visUnit === "km" ? stored.visUnit : null;
    var press = stored.pressUnit === "inHg" || stored.pressUnit === "hPa" ? stored.pressUnit : null;
    var chart = ["temp", "rain", "solar"].indexOf(stored.chartMode) >= 0 ? stored.chartMode : null;
    var chartRange = ["2h", "1d", "7d", "14d"].indexOf(stored.chartRange) >= 0 ? stored.chartRange : null;
    var dimNum = typeof stored.dim === "number" ? stored.dim : parseInt(stored.dim, 10);
    var dim = dimNum >= 40 && dimNum <= 100 ? dimNum : 100;
    // The old 2-hour rain chart now lives under Rain chance.
    if (stored.chartMode === "soon") {
      chart = "rain";
      chartRange = "2h";
    }
    // The old 14-day temperatures chart now lives under Temperature.
    if (stored.chartMode === "days") {
      chart = "temp";
      chartRange = "14d";
    }

    return {
      units: units,
      windUnit: wind,
      visUnit: vis,
      pressUnit: press,
      chartMode: chart,
      chartRange: chartRange,
      dim: dim,
      autoRefresh: stored.autoRefresh === "true",
      sections: typeof stored.sections === "string" ? stored.sections.slice(0, 200) : null,
      installDismissed: stored.installDismissed === "true"
    };
  }

  function setSettings(patch) {
    var stored = readJSON(KEY_SETTINGS, {});
    if (!isPlainObject(stored)) stored = {};
    if (stored.chartMode === "soon") {
      stored.chartMode = "rain";
      stored.chartRange = "2h";
    }
    if (stored.chartMode === "days") {
      stored.chartMode = "temp";
      stored.chartRange = "14d";
    }
    for (var k in patch) {
      if (Object.prototype.hasOwnProperty.call(patch, k) && patch[k] != null) {
        stored[k] = patch[k];
      }
    }
    writeJSON(KEY_SETTINGS, stored);
  }

  // -------------------------------------------------------------------- data

  function getData() {
    var rawExisting = readRaw(KEY_DATA);
    var value = readJSON(KEY_DATA, {});
    if (!isPlainObject(value)) value = {};
    if (rawExisting === null && !eraseRevision()) {
      var shared = readJSON(LEGACY_SHARED_DATA, null, true);
      if (isPlainObject(shared) && isPlainObject(shared.weatherCache)) {
        value.weatherCache = shared.weatherCache;
      } else {
        var oldCache = readJSON("weatherCache", null, true);
        if (isPlainObject(oldCache)) value.weatherCache = oldCache;
      }
      writeJSON(KEY_DATA, value);
    }
    return value;
  }

  function setData(value) {
    writeJSON(KEY_DATA, isPlainObject(value) ? value : {});
  }

  function patchData(patch) {
    var next = getData();
    for (var k in patch) {
      if (Object.prototype.hasOwnProperty.call(patch, k)) {
        if (patch[k] === undefined) delete next[k];
        else next[k] = patch[k];
      }
    }
    setData(next);
  }

  /** Removes the Weather snapshot and preferences, and blocks legacy imports. */
  function clearAll() {
    removeRaw(KEY_DATA);
    removeRaw(KEY_SETTINGS);
    writeRaw(ERASE_KEY, String(Math.max(Date.now(), Number(eraseRevision()) + 1 || 0)));
  }

  window.Store = {
    getData: getData,
    patchData: patchData,
    getSettings: getSettings,
    setSettings: setSettings,
    clearAll: clearAll,
    eraseRevision: eraseRevision,
    settingsKey: KEY_SETTINGS
  };
})();
