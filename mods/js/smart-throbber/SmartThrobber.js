/* MPL-2.0. Smart Throbber (from Lumen): a tab's icon pops once when its page finishes, and sits in a red ring
 * when the load failed. The ring that fills while loading is Vivaldi's own: set Loading indicator to Progress Icon. */
(() => {
  'use strict';

  if (window.SmartThrobber) return;
  const state = new Map(); // tabId -> 'done' | 'error'

  const style = document.createElement('style');
  style.id = 'smart-throbber';
  style.textContent = `
    #tabs-tabbar-container .tab-wrapper[data-load="done"] .favicon:not(.progress, .spinner) { animation: smart-throbber-pop .55s ease-out; }
    @keyframes smart-throbber-pop {
      0% { scale: .6; filter: drop-shadow(0 0 0 transparent); }
      45% { scale: 1.18; filter: drop-shadow(0 0 5px var(--colorHighlightBg, #8b7bff)); }
      100% { scale: 1; filter: drop-shadow(0 0 0 transparent); }
    }
    #tabs-tabbar-container .tab-wrapper[data-load="error"] .favicon:not(.progress, .spinner) { outline: 2px solid #ff5d73; outline-offset: -1px; border-radius: 50%; }
    @media (prefers-reduced-motion: reduce) { #tabs-tabbar-container .tab-wrapper[data-load="done"] .favicon { animation: none; } }`;
  document.head.append(style);

  const apply = (el, value) => { value ? el.setAttribute('data-load', value) : el.removeAttribute('data-load'); };
  const set = (tabId, value) => {
    value ? state.set(tabId, value) : state.delete(tabId);
    const el = document.querySelector(`#tabs-tabbar-container .tab-wrapper[data-id="tab-${tabId}"]`);
    if (el) apply(el, value);
  };

  const top = fn => d => { if (d.frameId === 0) fn(d); };
  chrome.webNavigation.onBeforeNavigate.addListener(top(d => set(d.tabId)));
  chrome.webNavigation.onCompleted.addListener(top(d => {
    if (state.get(d.tabId) === 'error') return; // Chromium's own error page also "completes"
    set(d.tabId, 'done');
    setTimeout(() => { if (state.get(d.tabId) === 'done') set(d.tabId); }, 700);
  }));
  chrome.webNavigation.onErrorOccurred.addListener(top(d => { if (d.error !== 'net::ERR_ABORTED') set(d.tabId, 'error'); }));
  chrome.tabs.onRemoved.addListener(id => state.delete(id));

  // Vivaldi re-creates tab elements (scrolling, workspace switches): put the error ring back.
  new MutationObserver(records => {
    if (!state.size || !records.some(r => r.addedNodes.length)) return;
    for (const [id, value] of state) {
      const el = document.querySelector(`#tabs-tabbar-container .tab-wrapper[data-id="tab-${id}"]`);
      if (el && el.getAttribute('data-load') !== value) apply(el, value);
    }
  }).observe(document.body, { childList: true, subtree: true });

  window.SmartThrobber = { state };
  (window.ModDoctorQueue ||= []).push({ mod: 'SmartThrobber', apis: ['chrome.webNavigation.onErrorOccurred'],
    selectors: ['#tabs-tabbar-container .tab-wrapper[data-id^="tab-"] .favicon'] });
})();
