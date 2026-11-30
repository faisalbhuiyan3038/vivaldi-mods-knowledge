// Tab Heat: tabs fade gradually the longer you haven't looked at them, so the tabs you actually use stand
// out. Hovering a tab shows how long ago it was last active.
// Uses each tab's lastAccessed, which Chrome keeps (and restores with the session), so nothing is tracked.
(() => {
  'use strict';

  // [minutes since last active, opacity]. Tabs under the first threshold stay fully visible.
  const STEPS = [[15, 1], [60, 0.85], [6 * 60, 0.72], [24 * 60, 0.6], [Infinity, 0.48]];
  const REFRESH_MS = 60 * 1000;

  const last = new Map(); // tabId -> lastAccessed (ms)
  const playing = new Set(); // audible tabs stay fully visible
  const ago = ms => {
    const m = Math.round(ms / 60000);
    if (m < 1) return 'now';
    if (m < 60) return `${m}m`;
    const h = Math.round(m / 60);
    if (h < 24) return `${h}h`;
    const d = Math.round(h / 24);
    return d < 14 ? `${d}d` : `${Math.round(d / 7)}w`;
  };
  const level = minutes => STEPS.findIndex(([max]) => minutes < max);

  const paint = () => {
    const now = Date.now();
    for (const wrap of document.querySelectorAll('#tabs-container .tab-wrapper[data-id^="tab-"]')) {
      const id = Number(wrap.dataset.id.slice(4)), tab = wrap.querySelector('.tab'), pos = wrap.closest('.tab-position');
      const t = last.get(id);
      if (!tab || !pos || t == null) continue;
      const hot = tab.classList.contains('active') || playing.has(id) || pos.classList.contains('is-pinned');
      const i = hot ? 0 : level((now - t) / 60000);
      if (tab.dataset.heat !== String(i)) tab.dataset.heat = i;
      tab.style.setProperty('--heat-opacity', STEPS[i][1]);
      const header = tab.querySelector('.tab-header'), label = hot ? '' : ago(now - t);
      if (header && header.dataset.heatAgo !== label) header.dataset.heatAgo = label; // drawn by .tab-header::after
    }
  };

  const load = () => chrome.tabs.query({}, tabs => {
    tabs.forEach(t => { last.set(t.id, t.lastAccessed ?? Date.now()); if (t.audible) playing.add(t.id); });
    schedule();
  });
  chrome.tabs.onUpdated.addListener((id, change) => {
    if (!('audible' in change)) return;
    change.audible ? playing.add(id) : (playing.delete(id), last.set(id, Date.now())); // just stopped playing: counts as used
    schedule();
  });
  chrome.tabs.onCreated.addListener(t => { last.set(t.id, t.lastAccessed ?? Date.now()); schedule(); });
  chrome.tabs.onRemoved.addListener(id => { last.delete(id); playing.delete(id); });
  chrome.tabs.onActivated.addListener(({ tabId, previousTabId }) => {
    const now = Date.now();
    last.set(tabId, now);
    if (previousTabId != null) last.set(previousTabId, now); // you were just looking at it
    schedule();
  });

  let queued = false;
  const schedule = () => {
    if (queued) return;
    queued = true;
    requestAnimationFrame(() => { queued = false; paint(); });
  };
  // Vivaldi re-creates tab elements (scrolling, workspace switches, tab bar moves): repaint them.
  new MutationObserver(records => {
    if (records.some(r => [...r.addedNodes].some(n => n.nodeType === 1 && (n.matches?.('.tab-position, span') || n.querySelector?.('.tab-wrapper'))))) schedule();
  }).observe(document.body, { childList: true, subtree: true });
  setInterval(schedule, REFRESH_MS);

  const style = document.createElement('style');
  style.id = 'tab-heat-style';
  style.textContent = `
    #tabs-container .tab[data-heat] :is(.favicon, .title) { opacity: var(--heat-opacity, 1); transition: opacity .4s ease; }
    #tabs-container .tab[data-heat] .favicon img { filter: saturate(calc(var(--heat-opacity, 1) * 1.4 - .4)); }
    #tabs-container .tab-position:hover .tab[data-heat] :is(.favicon, .title) { opacity: 1; }
    /* How long ago, on hover, next to the close button. */
    #tabs-container .tab-position:hover .tab-header[data-heat-ago]:not([data-heat-ago=""])::after {
      content: attr(data-heat-ago); flex: none; order: 9; margin-inline: 4px 2px; font-size: 10.5px; opacity: .6;
      font-variant-numeric: tabular-nums;
    }
    #tabs-container .tab-position:hover .tab .tab-header > .close { order: 10; }
    @media (prefers-reduced-motion: reduce) { #tabs-container .tab[data-heat] :is(.favicon, .title) { transition: none; } }`;
  document.head.append(style);

  window.TabHeat = { refresh: paint, _last: last }; // _last: for the test

  (window.ModDoctorQueue ||= []).push({ mod: 'TabHeat', selectors: ['#tabs-container .tab-wrapper[data-id^="tab-"]'],
    test: () => typeof last.values().next().value === 'number' || 'Tabs have no lastAccessed time' });
  load();
})();
