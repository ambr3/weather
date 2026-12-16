/*
 * Seclusa app theme boot — sets the saved appearance before the first paint.
 *
 * Copy this file as-is. It is the one piece of a Seclusa app that genuinely has to
 * run before anything else, and getting it wrong is visible rather than theoretical.
 *
 * The document above declares `data-theme="dark"`. Weather has no light mode.
 * A saved choice on the shared theme key is ignored, so this app stays dark
 * without changing that key for other Seclusa apps.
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
  try {
    var html = document.documentElement;
    html.setAttribute("data-theme", "dark");

    html.setAttribute("data-bg", "grid");
    html.removeAttribute("data-bg-tone");
    try { html.removeAttribute("style"); } catch (err) { /* ignore */ }
  } catch (err) {
    /* Storage blocked, or no matchMedia. The dark default in the markup stands. */
  }
})();