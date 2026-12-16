/*
 * Seclusa app theme boot — sets the saved appearance before the first paint.
 *
 * Copy this file as-is. It is the one piece of a Seclusa app that genuinely has to
 * run before anything else, and getting it wrong is visible rather than theoretical.
 *
 * The document above declares `data-theme="dark"`. That is this app's default, and
 * it is also the right answer for a browser with no JavaScript. A saved Light or
 * Dark choice still wins. System is stored on this app's own settings key; only
 * then does the page follow the operating system.
 *
 * This runs instead. It is deliberately tiny, synchronous, and in <head> ahead of the
 * stylesheets. That is the whole trick: by the time any rule that reads `data-theme`
 * can apply, the attribute is already correct.
 *
 * Two rules it follows, both of which have been learned the hard way:
 *
 *   1. Never throw. This is the first script on the page; an exception here stops
 *      later scripts loading and can leave the page unstyled entirely.
 *   2. Never assume storage exists. Private browsing and blocked-storage modes throw
 *      on *access*, not just on use, so even the existence check is inside the try.
 */

(function () {
  var KEY_THEME = "ssc.pref_key_night_mode";
  var KEY_SETTINGS = "seclusa.weather.settings";

  /** A saved Light or Dark choice. Anything else is not a choice. */
  function readPref() {
    try {
      var v = localStorage.getItem(KEY_THEME);
      return v === "light" || v === "dark" ? v : null;
    } catch (err) {
      return null;
    }
  }

  /** "system" only when this app saved that choice. Missing means dark. */
  function settingsTheme() {
    try {
      var raw = localStorage.getItem(KEY_SETTINGS);
      if (!raw) return null;
      var parsed = JSON.parse(raw);
      return parsed && parsed.theme === "system" ? "system" : null;
    } catch (err) {
      return null;
    }
  }

  try {
    var html = document.documentElement;
    var saved = readPref();

    if (saved) {
      html.setAttribute("data-theme", saved);
    } else if (settingsTheme() === "system" && window.matchMedia && window.matchMedia("(prefers-color-scheme: light)").matches) {
      html.setAttribute("data-theme", "light");
    } else {
      html.setAttribute("data-theme", "dark");
    }

    html.setAttribute("data-bg", "grid");
    html.removeAttribute("data-bg-tone");
    try { html.removeAttribute("style"); } catch (err) { /* ignore */ }
  } catch (err) {
    /* Storage blocked, or no matchMedia. The dark default in the markup stands. */
  }
})();