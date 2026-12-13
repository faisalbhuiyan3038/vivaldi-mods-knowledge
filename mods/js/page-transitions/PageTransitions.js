// Page Transitions (WinUI 3 style): a new page rises in; Back and Forward slide it in from that side.
// STYLE 'connected' also slides a snapshot of the old page out the other way.
// Navigation only: switching tabs is left alone (see mods/css/tab-switch-transition for that).
(async () => {
  'use strict';

  if (window.PageTransitions) return;
  window.PageTransitions = {}; // claimed while the options load
  // Options: Settings → Appearance → Mod Config, panel "Page Transitions" (with ModConfig); without it, the defaults below.
  const modSettings = async p => { await new Promise(r => setTimeout(r)); // ModConfig may load after this mod
    return window.ModConfig ? window.ModConfig.settings(p) : Object.fromEntries(p.fields.map(f => [f.key, f.defaultValue])); };
  const opts = await modSettings({ key: 'pageTransitions', label: 'Page Transitions', hint: 'Restart Vivaldi after changing these.', fields: [
    { key: 'style', label: 'Style', type: 'select', options: ['entrance', 'connected'], defaultValue: 'entrance',
      help: 'entrance: the new page rises or slides in. connected: a snapshot of the old page also slides out the other way.' },
  ] });
  const STYLE = opts.style;
  const DURATION = 400, EASING = 'cubic-bezier(0.1, 0.9, 0.2, 1)';
  const OFFSET = { new: [0, 48], back: [-48, 0], forward: [48, 0] };

  // Chrome says a navigation was Back/Forward but not which, so each tab keeps its own list of URLs.
  const histories = new Map(); // tabId -> { urls, at }
  function step(h, url, backForward) {
    if (!backForward) {
      h.urls.splice(h.at + 1, Infinity, url);
      h.at = h.urls.length - 1;
      return 'new';
    }
    // The nearest matching entry wins (long-press Back can jump several).
    for (let n = 1; n < h.urls.length; n++) {
      if (h.urls[h.at - n] === url) { h.at -= n; return 'back'; }
      if (h.urls[h.at + n] === url) { h.at += n; return 'forward'; }
    }
    // History from before the mod loaded (restored session): going back is by far the common case.
    h.urls.splice(h.at, 0, url);
    return 'back';
  }

  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const shownView = tabId => {
    const wv = document.querySelector(`webview[tab_id="${tabId}"]`);
    return wv?.checkVisibility({ visibilityProperty: true }) ? wv : null;
  };

  const snapshots = new Map(); // tabId -> Promise<url | null>, taken while the old page is still up
  function snapshot(tabId) {
    const wv = shownView(tabId);
    if (!wv) return;
    const { width, height } = wv.getBoundingClientRect();
    snapshots.set(tabId, new Promise(res => vivaldi.thumbnails.captureTab(tabId,
      { width: Math.round(width), height: Math.round(height), encodeFormat: 'jpg', encodeQuality: 80 },
      r => res(chrome.runtime.lastError || !r ? null : typeof r === 'string' ? r : r.url || r.dataUrl || null))));
  }

  function slideOut(wv, src, [x, y]) {
    const r = wv.getBoundingClientRect();
    const img = Object.assign(document.createElement('img'), { src, className: 'page-transition-old', alt: '' });
    Object.assign(img.style, { position: 'fixed', left: r.x + 'px', top: r.y + 'px', width: r.width + 'px', height: r.height + 'px',
      pointerEvents: 'none', zIndex: 10 });
    document.body.append(img);
    img.animate([{ opacity: 1, transform: 'none' }, { opacity: 0, transform: `translate(${-x}px, ${-y}px)` }], { duration: DURATION / 2, easing: EASING, fill: 'forwards' })
      .finished.finally(() => img.remove());
  }

  async function play(tabId, kind) {
    const old = snapshots.get(tabId);
    snapshots.delete(tabId);
    const wv = shownView(tabId);
    if (!wv || reduced.matches) return;
    const [x, y] = OFFSET[kind];
    // A snapshot that isn't ready almost at once would show up late: skip it.
    const src = old && await Promise.race([old, new Promise(r => setTimeout(r, 120, null))]);
    if (src) slideOut(wv, src, [x, y]);
    wv.animate([{ opacity: 0, transform: `translate(${x}px, ${y}px)` }, { opacity: 1, transform: 'none' }], { duration: DURATION, easing: EASING });
  }

  const history = (tabId, url) => histories.get(tabId) || histories.set(tabId, { urls: url ? [url] : [], at: 0 }).get(tabId);
  const commit = animatePush => d => {
    if (d.frameId !== 0 || d.transitionType === 'reload') return;
    const backForward = !!d.transitionQualifiers?.includes('forward_back');
    const kind = step(history(d.tabId), d.url, backForward);
    if (backForward || animatePush) play(d.tabId, kind);
  };
  chrome.webNavigation.onCommitted.addListener(commit(true));
  // Single-page apps: animate their Back/Forward, but not every pushState.
  chrome.webNavigation.onHistoryStateUpdated.addListener(commit(false));
  chrome.webNavigation.onReferenceFragmentUpdated.addListener(commit(false));
  if (STYLE === 'connected') chrome.webNavigation.onBeforeNavigate.addListener(d => { if (d.frameId === 0) snapshot(d.tabId); });
  chrome.tabs.onRemoved.addListener(id => { histories.delete(id); snapshots.delete(id); });
  chrome.tabs.query({}, tabs => tabs.forEach(t => history(t.id, t.url)));

  window.PageTransitions = { step, play, snapshot };
  (window.ModDoctorQueue ||= []).push({ mod: 'PageTransitions', apis: ['chrome.webNavigation.onCommitted', 'vivaldi.thumbnails.captureTab'] });
})();
