// ==UserScript==
// @name         Single page
// @description  The Herdr Browser tab shows one page at a time: links that would open a new tab (target="_blank", Ctrl/Shift/middle-click, window.open with just a URL) open in the same page instead. Back returns.
// @match        *://*/*
// @run-at       document-start
// ==/UserScript==

(() => {
  "use strict";

  const usable = (url) => /^(https?|file):/i.test(url);
  const otherTarget = (t) => t && !/^_(self|top|parent)$/i.test(t);

  function link(e) {
    const path = e.composedPath ? e.composedPath() : [e.target];
    return path.find((n) => n instanceof Element && n.matches?.("a[href], area[href]")) ?? null;
  }

  // Plain clicks on target="_blank" links: drop the target, keep the page's own handling.
  // Modified clicks (Ctrl/Shift/Meta) and middle clicks: open the link here.
  function onClick(e) {
    const a = link(e);
    if (!a || a.hasAttribute("download") || !usable(a.href)) return;
    const modified = e.ctrlKey || e.metaKey || e.shiftKey || e.button === 1;
    if (modified) {
      e.preventDefault();
      e.stopImmediatePropagation();
      location.assign(a.href);
    } else if (otherTarget(a.target)) {
      a.target = "_self";
    }
  }
  addEventListener("click", onClick, true);
  addEventListener("auxclick", (e) => e.button === 1 && onClick(e), true);

  // Forms that post into a new tab.
  addEventListener("submit", (e) => {
    if (otherTarget(e.target?.target)) e.target.target = "_self";
  }, true);

  // window.open(url) without window features is "open this in a new tab".
  // Popups (with features, e.g. sign-in windows) and window.open() without a URL keep working.
  // unsafeWindow: qutebrowser gives user scripts a stand-in `window`; the page uses the real one.
  const page = typeof unsafeWindow !== "undefined" ? unsafeWindow : window;
  const open = page.open;
  page.open = function (url, name, features) {
    if (url && !features && (!name || otherTarget(name))) {
      const abs = new URL(url, location.href).href;
      if (usable(abs)) {
        location.assign(abs);
        return null;
      }
    }
    return open.apply(this, arguments);
  };
})();
