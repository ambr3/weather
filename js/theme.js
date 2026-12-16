/*
 * Seclusa app — theme switching.
 *
 * Weather stays dark. theme-boot.js paints that before the first frame, and
 * this file keeps the browser bar in step. It does not write the shared
 * theme key, so other Seclusa apps keep their own choice.
 */

(function () {
  "use strict";

  var DARK = "#0a0a0a";

  function resolve() {
    return "dark";
  }

  /**
   * Paints the theme.
   *
   * The browser bar is told about it too. There are two theme-color meta tags
   * and the browser is free to pick either, so both are given the same value
   * — whichever one it chooses, it is right.
   */
  function apply(mode) {
    var theme = resolve(mode);
    var root = document.documentElement;
    if (root.getAttribute("data-theme") !== theme) {
      root.setAttribute("data-theme", theme);
    }
    var colour = DARK;
    var metas = document.querySelectorAll('meta[name="theme-color"]');
    for (var i = 0; i < metas.length; i++) {
      metas[i].setAttribute("content", colour);
    }
    return theme;
  }

  function current() {
    return "dark";
  }

  function set() {
    return apply("dark");
  }

  window.Theme = {
    apply: apply,
    current: current,
    set: set
  };
})();