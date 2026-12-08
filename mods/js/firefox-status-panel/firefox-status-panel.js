/**
 * vivaldi-status-bar.js
 * Firefox-style bottom-left status panel for Vivaldi
 * Import via window.html modding
 *
 * Hooks into Chromium's <webview> events (Vivaldi's tabs; the Electron names like did-start-loading never fire):
 *   - loadstart / loadcommit / loadstop / loadabort
 *   - targeturlchanged  (hover link preview; Vivaldi's own status bar uses it too)
 * and chrome.webRequest for every request the loading tab makes, so the panel walks through each host it
 * talks to (CDNs, APIs, redirects) like Firefox. (<webview>.request fires nothing in Vivaldi.)
 * Only the visible webview (the active tab, or tiled tabs) updates the panel.
 *
 * Usage: Add <script src="vivaldi-status-bar.js"></script>
 *        inside window.html, before </body>
 */

(function () {
  "use strict";

  // ─── Config ────────────────────────────────────────────────────────────────
  const CONFIG = {
    hideDelay: 1800,       // ms before bar auto-hides after load complete
    maxWidth: 480,         // px max width of the panel
    hoverThrottle: 80,     // ms throttle on update-target-url events
    phases: {
      connecting:   (host) => `Connecting to ${host}…`,
      waiting:      (host) => `Waiting for ${host}…`,
      transferring: (host) => `Transferring data from ${host}…`,
      done:         (host) => `Done`,
    },
  };

  // ─── State ──────────────────────────────────────────────────────────────────
  let _hideTimer    = null;
  let _hoverTimer   = null;
  let _isHoverMode  = false;
  let _lastUrl      = "";

  // ─── DOM ────────────────────────────────────────────────────────────────────
  const bar = document.createElement("div");
  bar.id = "viv-status-bar";
  bar.innerHTML = `<span id="viv-status-text"></span>`;

  const style = document.createElement("style");
  style.textContent = `
    #viv-status-bar {
      position: fixed;
      bottom: 0;
      left: 0;
      z-index: 9999999;
      max-width: ${CONFIG.maxWidth}px;
      min-width: 80px;
      padding: 3px 10px 3px 8px;
      background: var(--colorBg, #1e1e1e);
      color: var(--colorFg, #d4d4d4);
      font: 12px/1.5 "Segoe UI", system-ui, sans-serif;
      border-top: 1px solid var(--colorBgDark, #444);
      border-right: 1px solid var(--colorBgDark, #444);
      border-radius: 0 4px 0 0;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
      box-shadow: 2px -2px 6px rgba(0,0,0,0.25);
      opacity: 0;
      transform: translateY(4px);
      transition: opacity 0.12s ease, transform 0.12s ease;
      pointer-events: none;
      user-select: none;
    }

    #viv-status-bar.visible {
      opacity: 1;
      transform: translateY(0);
    }

    #viv-status-bar.load-done #viv-status-text {
      opacity: 0.6;
    }

    #viv-status-text {
      display: block;
      transition: opacity 0.2s ease;
    }
  `;

  // ─── Helpers ────────────────────────────────────────────────────────────────
  function getHost(url) {
    try {
      return new URL(url).hostname || url;
    } catch {
      return url;
    }
  }

  function setText(msg) {
    bar.firstElementChild.textContent = msg;
  }

  function show(msg, classes = []) {
    clearTimeout(_hideTimer);
    setText(msg);
    bar.className = ["visible", ...classes].join(" ");
  }

  function hide(delay = 0) {
    clearTimeout(_hideTimer);
    _hideTimer = setTimeout(() => {
      bar.classList.remove("visible");
    }, delay);
  }

  function showPhase(phase, url) {
    const host = getHost(url);
    const msg = CONFIG.phases[phase]?.(host) ?? host;
    show(msg, phase === "done" ? ["load-done"] : []);
  }

  // ─── Webview event wiring ───────────────────────────────────────────────────
  /**
   * Vivaldi's webviews live inside #browser (the main tab area).
   * We use MutationObserver to catch newly created <webview> elements
   * and attach events to each one.
   */
  function attachToWebview(wv) {
    if (wv._statusBarAttached) return;
    wv._statusBarAttached = true;
    // Background tabs load too; only the tab you're looking at should drive the panel.
    const shown = () => wv.checkVisibility({ visibilityProperty: true }); // background tabs are visibility: hidden

    wv.addEventListener("loadstart", (e) => {
      if (!e.isTopLevel) return;
      wv._statusLoading = true;
      _lastUrl = e.url;
      if (!shown() || _isHoverMode) return;
      bar.classList.remove("load-done");
      showPhase("connecting", e.url);
    });

    wv.addEventListener("loadcommit", (e) => {
      if (!e.isTopLevel) return;
      _lastUrl = e.url;
    });

    wv.addEventListener("loadstop", () => {
      if (!wv._statusLoading) return; // same-page navigations stop without starting
      wv._statusLoading = false;
      if (!shown() || _isHoverMode) return;
      showPhase("done", _lastUrl);
      hide(CONFIG.hideDelay);
    });

    wv.addEventListener("loadabort", (e) => {
      if (!e.isTopLevel || e.code === -3) return; // -3: aborted (user navigated away)
      wv._statusLoading = false;
      if (!shown() || _isHoverMode) return;
      show(`Failed: ${e.reason || "Load error"}`);
      hide(CONFIG.hideDelay);
    });

    // Hover link preview — throttled
    wv.addEventListener("targeturlchanged", (e) => {
      clearTimeout(_hoverTimer);
      _hoverTimer = setTimeout(() => {
        if (e.newUrl) {
          _isHoverMode = true;
          show(e.newUrl, ["hover"]);
        } else {
          _isHoverMode = false;
          // Restore loading state or hide
          if (wv._statusLoading) showPhase("transferring", _lastUrl);
          else hide(200);
        }
      }, CONFIG.hoverThrottle);
    });
  }

  // ─── Requests: every host the loading tab talks to ─────────────────────────
  // Only while the visible tab is loading, as in Firefox; requests after load (analytics, polling) stay quiet.
  function wireRequests() {
    const phase = (name) => (d) => {
      if (d.tabId < 0 || _isHoverMode) return;
      const wv = document.querySelector(`webview[tab_id="${d.tabId}"]`);
      if (!wv?._statusLoading || !wv.checkVisibility({ visibilityProperty: true })) return;
      bar.classList.remove("load-done");
      showPhase(name, d.url);
    };
    const filter = { urls: ["<all_urls>"], windowId: window.vivaldiWindowId };
    chrome.webRequest.onBeforeRequest.addListener(phase("connecting"), filter);
    chrome.webRequest.onSendHeaders.addListener(phase("waiting"), filter);
    chrome.webRequest.onResponseStarted.addListener(phase("transferring"), filter);
  }

  // ─── Observer: watch for webviews ───────────────────────────────────────────
  function scanAndAttach() {
    document.querySelectorAll("webview").forEach(attachToWebview);
  }

  const observer = new MutationObserver((mutations) => {
    for (const m of mutations) {
      for (const node of m.addedNodes) {
        if (node.nodeType !== 1) continue;
        if (node.tagName === "WEBVIEW") attachToWebview(node);
        // Also search descendants in case it's wrapped
        node.querySelectorAll?.("webview").forEach(attachToWebview);
      }
    }
  });

  // ─── Init ────────────────────────────────────────────────────────────────────
  function init() {
    document.head.appendChild(style);
    document.body.appendChild(bar);

    // Observe the entire document for new webviews
    observer.observe(document.documentElement, {
      childList: true,
      subtree: true,
    });

    // Attach to any webviews already present at load time
    scanAndAttach();
    wireRequests();
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();