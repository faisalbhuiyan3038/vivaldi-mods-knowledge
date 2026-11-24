// Prism: site colour for the frame, as in Lumen. Vivaldi's "Accent from page" gives the page's
// theme-color; when that is grey (Spotify, GitHub...), Lumen falls back to the favicon's main colour.
// This file adds that fallback by setting --prism-site on #browser. Prism.css clamps it and works
// without this file (grey theme-colors then use --prism-accent).
(() => {
  const lin = c => (c /= 255) <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  // OKLCH chroma of an sRGB colour (from Lumen's rgbToOklch).
  const chroma = rgb => {
    const [R, G, B] = rgb.map(lin);
    const l = Math.cbrt(0.4122214708 * R + 0.5363325363 * G + 0.0514459929 * B);
    const m = Math.cbrt(0.2119034982 * R + 0.6806995451 * G + 0.1073969566 * B);
    const s = Math.cbrt(0.0883024619 * R + 0.2817188376 * G + 0.6299787005 * B);
    return Math.hypot(1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s);
  };
  const colourful = rgb => !!rgb && chroma(rgb) >= 0.045; // Lumen's grey threshold

  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 16;
  const g = canvas.getContext('2d', { willReadFrequently: true });

  const parse = str => {
    if (!str || !CSS.supports('color', str)) return null;
    g.clearRect(0, 0, 1, 1);
    g.fillStyle = str;
    g.fillRect(0, 0, 1, 1);
    const [r, gg, b, a] = g.getImageData(0, 0, 1, 1).data;
    return a < 200 ? null : [r, gg, b];
  };

  // Dominant saturated colour of the favicon: a colourful logo beats its white/black background.
  const faviconColour = img => {
    if (!img.naturalWidth) return null;
    try {
      g.clearRect(0, 0, 16, 16);
      g.drawImage(img, 0, 0, 16, 16);
      const d = g.getImageData(0, 0, 16, 16).data;
      let r = 0, gr = 0, b = 0, w = 0;
      for (let i = 0; i < d.length; i += 4) {
        if (d[i + 3] < 128) continue;
        const wt = (Math.max(d[i], d[i + 1], d[i + 2]) - Math.min(d[i], d[i + 1], d[i + 2])) / 255 + 0.02;
        r += d[i] * wt; gr += d[i + 1] * wt; b += d[i + 2] * wt; w += wt;
      }
      return w > 0.5 ? [r / w, gr / w, b / w].map(Math.round) : null;
    } catch { return null; }
  };

  // Favicon colour per icon URL, read through chrome://favicon2 (the source Vivaldi's own tabs use; canvas-safe).
  const icons = new Map(); // favIconUrl -> [r,g,b] | null, or 'loading'
  const iconColour = url => {
    if (!url) return null;
    if (icons.has(url)) return icons.get(url) === 'loading' ? null : icons.get(url);
    icons.set(url, 'loading');
    const img = new Image();
    img.onload = () => { icons.set(url, faviconColour(img)); schedule(); };
    img.onerror = () => icons.set(url, null);
    img.src = 'chrome://favicon2/?size=32&iconUrl=' + encodeURIComponent(url);
    return null;
  };

  // The active tab comes from chrome.tabs, not the DOM: on a switch, tabs.onActivated fires before Vivaldi moves .active.
  const update = () => chrome.tabs.query({ active: true, currentWindow: true }, ([tab]) => {
    const browser = document.getElementById('browser');
    if (chrome.runtime.lastError || !browser) return;
    let pick = null;
    // Only stand in for the page colour: with "Accent from page" off, the theme's accent stays.
    if (tab && browser.classList.contains('color-accent-from-page')) {
      const accent = parse(getComputedStyle(browser).getPropertyValue('--colorAccentBg').trim());
      if (!colourful(accent)) {
        const fav = iconColour(tab.favIconUrl);
        if (colourful(fav)) pick = `rgb(${fav.join(' ')})`;
      }
    }
    // Compare with the live value: Vivaldi may rewrite #browser's inline style and drop ours.
    if ((pick || '') === browser.style.getPropertyValue('--prism-site')) return;
    if (pick) browser.style.setProperty('--prism-site', pick);
    else browser.style.removeProperty('--prism-site'); // Prism.css: the page accent, or --prism-accent if grey
  });

  let queued = false;
  function schedule() {
    if (queued) return;
    queued = true;
    setTimeout(() => { queued = false; update(); }, 50); // not rAF: it stalls while the window is in the background
  }

  // Vivaldi rewrites #browser's style when the page accent changes; tab events cover favicon changes.
  const watch = () => {
    const b = document.getElementById('browser');
    if (!b) return false;
    new MutationObserver(schedule).observe(b, { attributes: true, attributeFilter: ['style', 'class'] });
    schedule();
    return true;
  };
  if (!watch()) {
    const wait = new MutationObserver(() => watch() && wait.disconnect());
    wait.observe(document.body, { childList: true, subtree: true });
  }
  chrome.tabs.onActivated.addListener(schedule);
  chrome.tabs.onUpdated.addListener((id, info, tab) => { if (tab.active && (info.favIconUrl || info.status)) setTimeout(schedule, 150); });
  chrome.windows.onFocusChanged.addListener(schedule);
})();
