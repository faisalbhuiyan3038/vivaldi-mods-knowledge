// Adaptive Accent: a better "Accent from page". Picks the colour the page actually shows at its top edge,
// the way Firefox's Adaptive Tab Bar Colour does (theme-color ignored by default, the browser theme's colour when
// the page shows none, nudged lighter or darker for readable text), re-picks on every switch and load so it never lags a tab behind,
// and paints the tab bar, address row and bookmark bar with it. Works only while the theme's own
// "Accent from page" is on, so it never touches themes that keep their own colours.
(async () => {
  'use strict';
  window.AdaptiveAccent?.stop?.(); // loaded again (tests, manual injection): one copy runs at a time
  let stopped = false;

  // 'frame': tab bar, address row and bookmark bar take the page colour; the active tab and address field
  //          lift slightly from it. 'tab': only the active tab, as Vivaldi does, with better picking.
  // Options: Settings → Appearance → Mod Config, panel "Adaptive Accent" (with ModConfig); without it, the defaults below.
  const modSettings = async p => { await new Promise(r => setTimeout(r)); // ModConfig may load after this mod
    return window.ModConfig ? window.ModConfig.settings(p) : Object.fromEntries(p.fields.map(f => [f.key, f.defaultValue])); };
  const opts = await modSettings({ key: 'adaptiveAccent', label: 'Adaptive Accent', hint: 'Restart Vivaldi after changing these.', fields: [
    { key: 'mode', label: 'Paint', type: 'select', options: ['frame', 'tab'], defaultValue: 'frame',
      help: 'frame: tab bar, address row and bookmark bar take the page colour. tab: only the active tab, as Vivaldi does.' },
  ] });
  if (stopped) return; // replaced while the options loaded
  const MODE = opts.mode;

  // 'top' (default, as Firefox's Adaptive Tab Bar Colour): what's painted at the top; the page's theme-color is
  // ignored, since it often isn't what the page shows. 'theme-color': the page's <meta name="theme-color"> first.
  // Switch with the Quick Commands entries (F2) below.
  const SOURCE_KEY = 'adaptiveAccentSource';
  let prefer = 'top';
  const ready = chrome.storage.local.get(SOURCE_KEY).then(r => { if (r[SOURCE_KEY]) prefer = r[SOURCE_KEY]; }, () => {});

  // Runs inside the page. Returns {rgb, source}: what's painted along the top edge (majority of 10 points), with
  // a theme-color matching the current colour scheme first when `prefer` says so. rgb is null when the page paints
  // no solid colour there (only a gradient or image, or nothing): the frame then takes the browser theme's colour.
  function readPage(prefer = 'top') {
    const cv = document.createElement('canvas');
    cv.width = cv.height = 1;
    const g = cv.getContext('2d', { willReadFrequently: true });
    const rgba = s => { g.clearRect(0, 0, 1, 1); g.fillStyle = '#000'; g.fillStyle = s || '#0000'; g.fillRect(0, 0, 1, 1); return [...g.getImageData(0, 0, 1, 1).data]; };
    const root = new Set([document.documentElement, document.body]);
    // Background at a point: every element painted there, top to bottom (not just the top one's parents, so a
    // fixed header's gaps show the section scrolled under it), blending see-through layers until opaque; `deep` =
    // it came from the page root, not an element on top. Like Firefox's Adaptive Tab Bar Colour, only bars count:
    // buttons, logos, badges and thin accent stripes are skipped, so their colour never becomes the frame's.
    const bgAt = (x, y) => {
      // Web components paint inside their (open) shadow roots: their insides come first.
      const stack = document.elementsFromPoint(x, y);
      for (let host = stack[0], inner; host?.shadowRoot && (inner = host.shadowRoot.elementsFromPoint(x, y).filter(e => !stack.includes(e))).length; host = inner[0])
        stack.unshift(...inner);
      let acc = null, keep = 1, deep = true; // colour so far, and how much of what's below still shows through
      for (const e of stack) {
        const isRoot = root.has(e), s = getComputedStyle(e);
        if (!isRoot) { const r = e.getBoundingClientRect(); if (r.width < innerWidth * 0.5 || r.height < 20 || s.opacity === '0') continue; }
        const c = rgba(s.backgroundColor), a = c[3] / 255;
        if (!a) continue;
        acc = (acc || [0, 0, 0]).map((v, i) => v + keep * a * c[i]);
        keep *= 1 - a;
        deep &&= isRoot;
        if (keep < 0.1) return { rgb: acc.map(v => Math.round(v / (1 - keep))), deep };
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
    if (prefer === 'theme-color' && metaRgb && metaRgb[3] >= 230) return { rgb: metaRgb.slice(0, 3), source: 'theme-color' };
    if (top) return { rgb: top.rgb, source: top.deep ? 'page' : 'top' };
    return { rgb: null, source: 'browser theme' };
  }

  // Runs inside the page, once per document: tells the UI when the page may have changed colour, as the Firefox
  // extension's dynamic mode does (a loading screen fading out, a theme toggle, a header recolouring on scroll).
  // Throttled to one message per 250 ms; the UI then reads the colour again with readPage.
  function watchPage() {
    if (window.__adaptiveAccentWatch) return;
    window.__adaptiveAccentWatch = true;
    let timer = 0, last = 0;
    const send = () => {
      clearTimeout(timer);
      timer = setTimeout(() => {
        if (document.visibilityState !== 'visible') return;
        last = Date.now();
        chrome.runtime.sendMessage({ adaptiveAccent: 'changed' }).catch(() => {}); // UI gone (mod stopped, window closed)
      }, Math.max(0, 250 + last - Date.now()));
    };
    for (const e of ['click', 'resize', 'scroll', 'visibilitychange', 'transitionend', 'transitioncancel', 'animationend', 'animationcancel'])
      addEventListener(e, send, { capture: true, passive: true });
    const mo = new MutationObserver(send);
    // Theme switches (class, style, data-theme on the root), overlays added or removed, theme-color and stylesheet changes.
    for (const el of [document.documentElement, document.body].filter(Boolean)) mo.observe(el, { attributes: true, childList: true });
    if (document.head) mo.observe(document.head, { childList: true, subtree: true, attributes: true, attributeFilter: ['content', 'media', 'href'] });
  }

  const lum = rgb => { const [r, g, b] = rgb.map(v => { v /= 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
  const contrast = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
  // Frame colours for a page colour, with Firefox's Adaptive Tab Bar Colour defaults: black text when it reaches
  // 9:1, else white text when it reaches 4.5:1. A colour that fits neither is darkened just enough for white text
  // on a dark browser theme, or lightened just enough for black text on a light one.
  const W = [255, 255, 255], K = [0, 0, 0];
  const fit = (rgb, darkTheme) => {
    for (let t = 0; t <= 1; t += 0.02) {
      const c = rgb.map(v => Math.round(darkTheme ? v * (1 - t) : v + (255 - v) * t));
      if (contrast(c, K) >= 9) return { bg: c, fg: K };
      if (contrast(c, W) >= 4.5) return { bg: c, fg: W };
    }
    return darkTheme ? { bg: K, fg: W } : { bg: W, fg: K };
  };
  console.assert(fit([255, 255, 255], true).fg === K && fit([18, 18, 18], false).fg === W && fit([122, 16, 16], false).bg.join() === '122,16,16'
    && fit([26, 115, 232], true).bg.join() === '26,115,232' && contrast(fit([255, 106, 0], true).bg, W) >= 4.5 && contrast(fit([255, 106, 0], false).bg, K) >= 9, '[AdaptiveAccent] fit');

  const style = document.createElement('style');
  style.id = 'adaptive-accent';
  document.head.append(style);
  const ON = '#browser.color-accent-from-page';

  function css(rgb, darkTheme) {
    const f = fit(rgb, darkTheme), bg = `rgb(${f.bg.join(' ')})`, fg = `rgb(${f.fg.join(' ')})`;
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
/* inactive and hovered tabs lay the theme's background colours over the frame (dark ones on a dark theme, under
   black text): use the frame colour moved slightly towards the text instead, so text stays readable */
${ON} .tab-position .tab:not(.active) {
  --colorFg: var(--aa-fg); color: var(--aa-fg);
  --aa-shade: ${mix(12)};
  --colorBgIntenser: var(--aa-shade); --colorBgAlphaHeavy: var(--aa-shade); --colorBgAlpha: var(--aa-shade);
  --colorImageBg: var(--aa-shade); --colorImageBgAlpha: var(--aa-shade);
}
@media (prefers-reduced-motion: no-preference) {
  ${ON}.tabs-top #header, ${ON} .mainbar, ${ON} .bookmark-bar { transition: background-color .25s, color .25s; }
}`;
    return out;
  }

  const cache = new Map(); // tabId -> {url, prefer, rgb, source}
  let shown = null;
  // The browser theme's own colour (our CSS never sets --colorBg): the frame colour for pages that show none,
  // and whether the theme is dark, which decides which way a colour is nudged for readable text.
  const themeBg = () => {
    const c = document.createElement('canvas').getContext('2d');
    c.fillStyle = getComputedStyle(document.getElementById('browser')).getPropertyValue('--colorBg').trim() || '#fff';
    c.fillRect(0, 0, 1, 1);
    return [...c.getImageData(0, 0, 1, 1).data].slice(0, 3);
  };
  const apply = pick => {
    const theme = pick && themeBg(), rgb = pick && (pick.rgb || theme), dark = !!pick && contrast(theme, W) > contrast(theme, K);
    const key = pick ? rgb.join() + dark : '';
    if (key === shown) return;
    shown = key;
    style.textContent = pick ? css(rgb, dark) : ''; // nothing: Vivaldi's own accent
  };

  const active = () => chrome.tabs.query({ active: true, windowId: window.vivaldiWindowId }).then(([t]) => t);
  async function refresh() {
    await ready;
    if (stopped) return;
    const tab = await active();
    if (!tab || !document.getElementById('browser')?.classList.contains('color-accent-from-page')) return apply(null);
    const hit = cache.get(tab.id);
    if (hit && hit.url === tab.url && hit.prefer === prefer) apply(hit); // instant on switch, then confirm below
    let pick = null;
    try {
      const [r] = await chrome.scripting.executeScript({ target: { tabId: tab.id }, func: readPage, args: [prefer] });
      pick = r?.result || null;
      chrome.scripting.executeScript({ target: { tabId: tab.id }, func: watchPage }).catch(() => {});
    } catch {} // pages scripts can't reach (vivaldi://, the extension store): keep Vivaldi's accent
    if (pick) cache.set(tab.id, { ...pick, url: tab.url, prefer });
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
  const onPage = (msg, sender) => {
    if (msg?.adaptiveAccent === 'changed' && sender.tab?.active && sender.tab.windowId === window.vivaldiWindowId) schedule(0);
  };
  chrome.runtime.onMessage.addListener(onPage);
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

  const setPrefer = async source => { prefer = source; await chrome.storage.local.set({ [SOURCE_KEY]: source }); schedule(0); };
  // Quick Commands entries through the ModCommands library (mods/js/mod-commands). They call through
  // window.AdaptiveAccent so they keep working when the mod is loaded again.
  (window.ModCommandsQueue ||= []).push(
    { id: 'adaptiveAccentThemeColor', label: 'Adaptive Accent: Prefer theme-color', run: () => window.AdaptiveAccent?.setPrefer('theme-color') },
    { id: 'adaptiveAccentTopColor', label: 'Adaptive Accent: Prefer top colour', run: () => window.AdaptiveAccent?.setPrefer('top') });

  const stop = () => { stopped = true; clearTimeout(timer); style.remove(); chrome.runtime.onMessage.removeListener(onPage); };
  window.AdaptiveAccent = { readPage, refresh, cache, MODE, stop, setPrefer, prefer: () => prefer }; // for the test and Quick Commands
})();
