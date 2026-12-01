// Adaptive Accent: a better "Accent from page". Picks the colour the page actually shows at its top edge
// (like Firefox's Adaptive Tab Bar Color), re-picks on every switch and load so it never lags a tab behind,
// and paints the tab bar, address row and bookmark bar with it. Works only while the theme's own
// "Accent from page" is on, so it never touches themes that keep their own colours.
(() => {
  'use strict';
  window.AdaptiveAccent?.stop?.(); // loaded again (tests, manual injection): one copy runs at a time
  let stopped = false;

  // 'frame': tab bar, address row and bookmark bar take the page colour; the active tab and address field
  //          lift slightly from it. 'tab': only the active tab, as Vivaldi does, with better picking.
  const MODE = 'frame';

  // Runs inside the page. Returns {rgb, source}: what's painted along the top edge (majority of 5 points),
  // else a theme-color matching the current colour scheme, else the page's canvas colour.
  function readPage() {
    const cv = document.createElement('canvas');
    cv.width = cv.height = 1;
    const g = cv.getContext('2d', { willReadFrequently: true });
    const rgba = s => { g.clearRect(0, 0, 1, 1); g.fillStyle = '#000'; g.fillStyle = s || '#0000'; g.fillRect(0, 0, 1, 1); return [...g.getImageData(0, 0, 1, 1).data]; };
    const root = new Set([document.documentElement, document.body]);
    // First opaque background at a point, walking up; `deep` = it came from the page root, not an element on top.
    const bgAt = (x, y) => {
      // Web components paint inside their (open) shadow root: go down to what's really under the point.
      let e = document.elementFromPoint(x, y);
      for (let inner; e?.shadowRoot && (inner = e.shadowRoot.elementFromPoint(x, y)) && inner !== e;) e = inner;
      for (; e; e = e.parentElement || e.getRootNode().host) {
        const c = rgba(getComputedStyle(e).backgroundColor);
        if (c[3] >= 230) return { rgb: c.slice(0, 3), deep: root.has(e) };
      }
      return null;
    };
    // Two rows: the very top, and just below a body margin (Hacker News draws its bar 8 px down).
    // Elements painted there outvote the bare page background behind them.
    const votes = new Map();
    for (const y of [2, 14]) for (const fx of [0.1, 0.3, 0.5, 0.7, 0.9]) {
      const hit = bgAt(innerWidth * fx, y);
      if (!hit) continue;
      const key = hit.rgb.map(v => v >> 3).join() + hit.deep;
      const v = votes.get(key) || { ...hit, n: 0 };
      v.n++;
      votes.set(key, v);
    }
    const ranked = [...votes.values()].sort((a, b) => (a.deep - b.deep) || (b.n - a.n));
    const top = ranked[0];
    const meta = [...document.querySelectorAll('meta[name="theme-color"]')].find(m => !m.media || matchMedia(m.media).matches);
    const metaRgb = meta && rgba(meta.content);
    // An element painted at the top wins. If only the page root showed there (a hero image, a transparent nav),
    // the page's own theme-color is the better guess.
    if (top && !top.deep) return { rgb: top.rgb, source: 'top' };
    if (metaRgb && metaRgb[3] >= 230) return { rgb: metaRgb.slice(0, 3), source: 'theme-color' };
    if (top) return { rgb: top.rgb, source: 'page' };
    const dark = /dark/.test(getComputedStyle(document.documentElement).colorScheme) && matchMedia('(prefers-color-scheme: dark)').matches;
    return { rgb: dark ? [18, 18, 18] : [255, 255, 255], source: 'canvas' };
  }

  const lum = rgb => { const [r, g, b] = rgb.map(v => { v /= 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
  const contrast = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
  const textOn = rgb => (contrast(rgb, [0, 0, 0]) >= contrast(rgb, [255, 255, 255]) ? [0, 0, 0] : [255, 255, 255]);
  console.assert(textOn([255, 106, 0]).join() === '0,0,0' && textOn([26, 115, 232]).join() === '255,255,255' && textOn([18, 18, 18]).join() === '255,255,255', '[AdaptiveAccent] textOn');

  const style = document.createElement('style');
  style.id = 'adaptive-accent';
  document.head.append(style);
  const ON = '#browser.color-accent-from-page';

  function css(rgb) {
    const bg = `rgb(${rgb.join(' ')})`, fg = `rgb(${textOn(rgb).join(' ')})`;
    const mix = (pct, other = 'var(--aa-fg)') => `color-mix(in oklab, var(--aa-bg), ${other} ${pct}%)`;
    const accent = MODE === 'frame' ? mix(16) : 'var(--aa-bg)';
    let out = `${ON} {
  --aa-bg: ${bg}; --aa-fg: ${fg};
  --aa-theme-fg: var(--colorFg); --aa-theme-fg-intense: var(--colorFgIntense);
  --aa-theme-fg-faded: var(--colorFgFaded); --aa-theme-fg-faded-more: var(--colorFgFadedMore);
  --colorAccentBg: ${accent} !important; --colorAccentBgAlphaBlur: ${accent} !important;
  --colorAccentBgDark: color-mix(in oklab, ${accent}, black 12%) !important; --colorAccentBgDarker: color-mix(in oklab, ${accent}, black 30%) !important;
  --colorAccentBgFaded: color-mix(in oklab, ${accent}, var(--aa-fg) 8%) !important; --colorAccentBgFadedMore: color-mix(in oklab, ${accent}, var(--aa-fg) 16%) !important;
  --colorAccentBgFadedMost: color-mix(in oklab, ${accent}, var(--aa-fg) 28%) !important;
  --colorAccentBorder: ${accent} !important; --colorAccentBorderDark: color-mix(in oklab, ${accent}, black 10%) !important;
  --colorAccentFg: var(--aa-fg) !important; --colorAccentFgFaded: color-mix(in oklab, var(--aa-fg), ${accent} 25%) !important;
}`;
    if (MODE === 'frame') out += `
${ON}.tabs-top #header, ${ON} .mainbar, ${ON} .bookmark-bar {
  background-color: var(--aa-bg) !important; color: var(--aa-fg) !important;
  --colorFg: var(--aa-fg); --colorFgIntense: var(--aa-fg); --colorFgFaded: ${mix(22, 'var(--aa-bg)')}; --colorFgFadedMore: ${mix(35, 'var(--aa-bg)')};
  /* transparent tab bar themes colour their text with the background-image vars */
  --colorImageFg: var(--aa-fg); --colorImageTopFg: var(--aa-fg);
}
${ON} .mainbar .UrlBar-AddressField { background-color: ${mix(10)} !important; color: var(--aa-fg) !important; }
/* popups opened from the frame keep the theme's background, so they get the theme's text back */
${ON} .mainbar .UrlBar-AddressField:has(.OmniDropdown), ${ON} :is(#header, .mainbar, .bookmark-bar) .button-popup {
  color: var(--aa-theme-fg) !important;
  --colorFg: var(--aa-theme-fg); --colorFgIntense: var(--aa-theme-fg-intense);
  --colorFgFaded: var(--aa-theme-fg-faded); --colorFgFadedMore: var(--aa-theme-fg-faded-more);
}
${ON} .tab-position .tab:not(.active) { --colorFg: var(--aa-fg); color: var(--aa-fg); }
@media (prefers-reduced-motion: no-preference) {
  ${ON}.tabs-top #header, ${ON} .mainbar, ${ON} .bookmark-bar { transition: background-color .25s, color .25s; }
}`;
    return out;
  }

  const cache = new Map(); // tabId -> {url, rgb, source}
  let shown = null;
  const apply = pick => {
    const key = pick ? pick.rgb.join() : '';
    if (key === shown) return;
    shown = key;
    style.textContent = pick ? css(pick.rgb) : ''; // nothing: Vivaldi's own accent
  };

  const active = () => chrome.tabs.query({ active: true, windowId: window.vivaldiWindowId }).then(([t]) => t);
  async function refresh() {
    if (stopped) return;
    const tab = await active();
    if (!tab || !document.getElementById('browser')?.classList.contains('color-accent-from-page')) return apply(null);
    const hit = cache.get(tab.id);
    if (hit && hit.url === tab.url) apply(hit); // instant on switch, then confirm below
    let pick = null;
    try {
      const [r] = await chrome.scripting.executeScript({ target: { tabId: tab.id }, func: readPage });
      pick = r?.result || null;
    } catch {} // pages scripts can't reach (vivaldi://, the extension store): keep Vivaldi's accent
    if (pick) cache.set(tab.id, { ...pick, url: tab.url });
    if (!stopped && (await active())?.id === tab.id) apply(pick);
  }

  let timer = 0;
  const schedule = (ms = 60) => { clearTimeout(timer); timer = setTimeout(refresh, ms); };
  chrome.tabs.onActivated.addListener(({ windowId }) => { if (windowId === window.vivaldiWindowId) schedule(0); });
  chrome.tabs.onUpdated.addListener((id, info, tab) => {
    if (!tab.active || tab.windowId !== window.vivaldiWindowId) return;
    if (info.url) schedule(400);
    // Pages that colour themselves after load (single-page apps): look again a little later.
    if (info.status === 'complete') { schedule(100); setTimeout(() => schedule(0), 1200); }
  });
  chrome.tabs.onRemoved.addListener(id => cache.delete(id));
  chrome.windows.onFocusChanged.addListener(() => schedule());
  vivaldi.tabsPrivate.onThemeColorChanged?.addListener(() => schedule(100));
  // The theme's "Accent from page" switch lives on #browser's class; Vivaldi changes other classes there all
  // the time (focus...), so react only when that one flips.
  const watch = () => {
    const b = document.getElementById('browser');
    if (!b) return false;
    let on = null;
    const check = () => { const now = b.classList.contains('color-accent-from-page'); if (now !== on) { on = now; schedule(); } };
    new MutationObserver(check).observe(b, { attributes: true, attributeFilter: ['class'] });
    check();
    return true;
  };
  if (!watch()) { const w = new MutationObserver(() => watch() && w.disconnect()); w.observe(document.body, { childList: true, subtree: true }); }

  const stop = () => { stopped = true; clearTimeout(timer); style.remove(); };
  window.AdaptiveAccent = { readPage, refresh, cache, MODE, stop }; // for the test
})();
