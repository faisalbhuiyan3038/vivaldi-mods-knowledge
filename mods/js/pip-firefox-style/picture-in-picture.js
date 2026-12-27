// Firefox-style Picture-in-Picture for Vivaldi  v1.2.0
//
// Drop-in replacement for Vivaldi's internal component script:
//   <Vivaldi>\Application\<version>\resources\vivaldi\components\picture-in-picture\picture-in-picture.js
//
// What it does
//  - Hover button on videos (like stock Vivaldi) that opens an enhanced PiP window.
//  - The PiP window is a Document Picture-in-Picture window (not Chromium's native video PiP),
//    so Vivaldi's "title stuck on top of the PiP window" bug does not occur.
//  - Own controls inside PiP: play/pause, seek, progress, volume, captions (CC) toggle,
//    fullscreen / maximize toggle, back-to-tab, close. Keyboard shortcuts too.
//  - Captions: native <track> captions, and mirrored site captions (YouTube, Netflix, Prime Video,
//    Disney+, Twitch, Vimeo) like Firefox's PiP does.
//  - Auto-PiP when switching tabs (Firefox / Yandex behaviour), closes again when you come back.
//  - Right-click the hover button for settings. Alt+P toggles PiP for the best video on the page.
//
// See README.md next to this file for install steps and the required vivaldi://flags.

'use strict';

(() => {
  if (window.__vivaldiFirefoxPip) return;
  window.__vivaldiFirefoxPip = true;

  const VERSION = '1.2.0';
  const LOG = (...a) => console.debug('[FPiP]', ...a);

  // —— Constants ——
  const Z_MAX = 2147483647;
  const BUTTON_SIZE = 38;
  const BUTTON_MARGIN = 12;
  const HOVER_HIDE_MS = 2200;
  const CONTROLS_HIDE_MS = 2500;
  const SETTINGS_KEY = 'vivaldi.fpip.settings';
  const SIZE_KEY = 'vivaldi.fpip.size';
  const SVG_NS = 'http://www.w3.org/2000/svg';

  const POSITIONS = [
    'top-left', 'top-center', 'top-right',
    'mid-left', 'mid-right',
    'bot-left', 'bot-center', 'bot-right'
  ];

  // Choices offered by the gear panel (same as PiP Plus's settings.sys.mjs).
  const ACCENTS = ['#8b7cff', '#3fb6ff', '#2ed3a0', '#ffb020', '#ff5c7a', '#ffffff'];
  const SUB_COLORS = ['#ffffff', '#ffe45c', '#7df9ff', '#b8ff7a'];
  const FONTS = [
    ['system-ui', 'System'],
    ['Georgia, serif', 'Serif'],
    ["'Segoe UI Rounded', 'Arial Rounded MT Bold', system-ui", 'Rounded'],
    ['ui-monospace, Consolas, monospace', 'Mono']
  ];
  const SKIPS = [5, 10, 15, 30];
  const SIZE_PRESETS = [['S', 0.25], ['M', 0.35], ['L', 0.45], ['XL', 0.6]];

  // What the PiP button does for a player embedded from another site.
  const EMBED_MODES = [
    ['native', 'Native PiP'],
    ['mirror', 'Live mirror in the enhanced window'],
    ['window', 'Small window (not always on top)'],
    ['reload', 'Reload into the enhanced window'],
    ['reload-own', 'Reload, keep the site’s player']
  ];

  // —— Settings schema (defaults + validation) ——
  const SCHEMA = {
    autoPip:             { type: 'bool', def: true },
    exitOnReturn:        { type: 'bool', def: true },
    requireAudio:        { type: 'bool', def: true },
    autoDelay:           { type: 'num', min: 0, max: 10000, step: 100, def: 300 },
    preferDocumentPip:   { type: 'bool', def: true },
    embedMode:           { type: 'enum', values: EMBED_MODES.map((m) => m[0]), def: 'native' },
    rememberPlacement:   { type: 'bool', def: true },
    pauseOnClose:        { type: 'bool', def: true },
    captionsOnByDefault: { type: 'bool', def: false },
    seekInterval:        { type: 'num', min: 1, max: 120, step: 1, def: 10 },
    // Player options from PiP Plus (firefox-pip-fix); edited in the PiP window's gear panel.
    // Colors and fonts are enums, so nothing user-typed ever reaches the player's CSS.
    accent:              { type: 'enum', values: ACCENTS, def: ACCENTS[0] },
    compact:             { type: 'bool', def: false },
    showTitle:           { type: 'bool', def: true },
    wheel:               { type: 'bool', def: true },
    dblSeek:             { type: 'bool', def: true },
    speedBtn:            { type: 'bool', def: true },
    loopBtn:             { type: 'bool', def: true },
    snapshotBtn:         { type: 'bool', def: true },
    fit:                 { type: 'enum', values: ['contain', 'cover', 'fill'], def: 'contain' },
    zoom:                { type: 'num', min: 100, max: 200, step: 5, def: 100 },
    subsBridge:          { type: 'bool', def: true },
    subSize:             { type: 'num', min: 50, max: 250, step: 5, def: 100 },
    subBg:               { type: 'num', min: 0, max: 100, step: 5, def: 65 },
    subLift:             { type: 'num', min: 0, max: 60, step: 1, def: 0 },
    subOffset:           { type: 'num', min: -30000, max: 30000, step: 100, def: 0 },
    subFont:             { type: 'enum', values: FONTS.map((f) => f[0]), def: FONTS[0][0] },
    subColor:            { type: 'enum', values: SUB_COLORS, def: SUB_COLORS[0] },
    minDuration:         { type: 'num', min: 0, max: 86400, step: 1, def: 10 },
    minWidth:            { type: 'num', min: 50, max: 2000, step: 10, def: 200 },
    minHeight:           { type: 'num', min: 50, max: 2000, step: 10, def: 150 },
    position:            { type: 'enum', values: POSITIONS, def: 'top-right' },
    opacity:             { type: 'num', min: 0.1, max: 1, step: 0.05, def: 0.8, range: true },
    shortcut:            { type: 'str', max: 40, def: 'Alt+P' },
    blacklist:           { type: 'str', max: 10000, def: 'tiktok.com\nyoutube.com/shorts' }
  };

  function normalize(raw) {
    const out = {};
    const src = raw && typeof raw === 'object' ? { ...raw } : {};
    // v1.0 stored the caption size as a factor (1 = 100 %).
    if (src.subSize === undefined && Number.isFinite(Number(src.captionScale))) src.subSize = Number(src.captionScale) * 100;
    // Up to v1.1 embedded players had two checkboxes.
    if (src.embedMode === undefined && src.iframeReload === true) src.embedMode = src.iframeNativePlayer === true ? 'reload-own' : 'reload';
    for (const [k, s] of Object.entries(SCHEMA)) {
      const has = Object.prototype.hasOwnProperty.call(src, k);
      const v = has ? src[k] : undefined;
      switch (s.type) {
        case 'bool':
          out[k] = typeof v === 'boolean' ? v : s.def;
          break;
        case 'num': {
          const n = Number(v);
          out[k] = v !== undefined && v !== null && v !== '' && Number.isFinite(n)
            ? Math.min(s.max, Math.max(s.min, n)) : s.def;
          break;
        }
        case 'enum':
          out[k] = s.values.includes(v) ? v : s.def;
          break;
        case 'str':
          out[k] = typeof v === 'string' ? v.slice(0, s.max) : s.def;
          break;
      }
    }
    return out;
  }

  let S = normalize(null);
  const embedReloads = () => S.embedMode === 'reload' || S.embedMode === 'reload-own';
  let scaleCache = null;

  // —— Storage: chrome.storage.local (shared by all sites) → localStorage (per site) → memory ——
  const Store = {
    backend: 'memory',
    mem: {},
    chromeArea() {
      try {
        return (typeof chrome !== 'undefined' && chrome.storage && chrome.storage.local) || null;
      } catch (_) { return null; }
    },
    call(area, method, arg) {
      return new Promise((resolve, reject) => {
        try {
          const p = area[method](arg, (r) => {
            const err = chrome.runtime && chrome.runtime.lastError;
            err ? reject(err) : resolve(r);
          });
          if (p && typeof p.then === 'function') p.then(resolve, reject);
        } catch (e) { reject(e); }
      });
    },
    async get(key) {
      const area = this.chromeArea();
      if (area) {
        try {
          const r = await this.call(area, 'get', key);
          this.backend = 'chrome';
          return r && r[key] !== undefined ? r[key] : null;
        } catch (_) { /* fall through */ }
      }
      try {
        const s = localStorage.getItem(key);
        this.backend = 'local';
        return s ? JSON.parse(s) : null;
      } catch (_) { /* fall through */ }
      this.backend = 'memory';
      return this.mem[key] ?? null;
    },
    async set(key, val) {
      if (this.backend === 'chrome') {
        try { await this.call(this.chromeArea(), 'set', { [key]: val }); return; } catch (_) { /* fall through */ }
      }
      if (this.backend !== 'memory') {
        try { localStorage.setItem(key, JSON.stringify(val)); return; } catch (_) { /* fall through */ }
      }
      this.mem[key] = val;
    }
  };

  // —— PiP window size ——
  // Remembered as a "scale" (√(width × height) of the content area), not a shape: every video then gets a window
  // of its own aspect ratio (no black bars) at about the size the user last chose. Older {w,h} values convert.
  const DEFAULT_SCALE = Math.round(Math.sqrt(480 * 270));
  function validScale(v) {
    if (!v || typeof v !== 'object') return null;
    let s = Number(v.s);
    if (!Number.isFinite(s)) {
      const w = Number(v.w), h = Number(v.h);
      if (Number.isFinite(w) && Number.isFinite(h) && w > 0 && h > 0) s = Math.sqrt(w * h);
    }
    if (!Number.isFinite(s) || s < 110 || s > 3000) return null;
    return Math.round(s);
  }

  // The video's aspect ratio, or null while its size is still unknown.
  function videoAspect(v) {
    const w = v && v.videoWidth, h = v && v.videoHeight;
    return w > 0 && h > 0 ? w / h : null;
  }

  // Content size for aspect `ar` at scale `s`, shrunk (keeping the shape) to fit maxW×maxH, at least ~150×90.
  function fitSize(ar, s, maxW, maxH) {
    // A tab in transit (e.g. coming back from the fullscreen window) can report a 0×0 screen.
    if (!(maxW > 200)) maxW = 10000;
    if (!(maxH > 120)) maxH = 10000;
    let w = s * Math.sqrt(ar), h = s / Math.sqrt(ar);
    const down = Math.min(1, maxW / w, maxH / h);
    w *= down; h *= down;
    const up = Math.max(1, Math.min(150 / w, 90 / h));
    w *= up; h *= up;
    return { w: Math.round(w), h: Math.round(h) };
  }

  const RATES = [0.25, 0.5, 0.75, 1, 1.25, 1.5, 1.75, 2, 2.5, 3];
  const fmtRate = (x) => String(Number(x.toFixed(2)));
  const volumeIcon = (v) => (v.muted || v.volume === 0 ? 'muted' : v.volume < 0.5 ? 'volumeLow' : 'volume');

  // Player preferences that aren't in the settings dialog (elapsed vs remaining time).
  const UI_KEY = 'vivaldi.fpip.ui';
  let uiPrefs = {};

  // —— Icons (Material icon paths; built with createElementNS — no innerHTML, Trusted-Types safe) ——
  const ICONS = {
    pip: 'M19 11h-8v6h8v-6zm4 8V4.98C23 3.88 22.1 3 21 3H3c-1.1 0-2 .88-2 1.98V19c0 1.1.9 2 2 2h18c1.1 0 2-.9 2-2zm-2 .02H3V4.97h18v14.05z',
    play: 'M8 5v14l11-7z',
    pause: 'M6 19h4V5H6v14zm8-14v14h4V5h-4z',
    rewind: 'M11 18V6l-8.5 6 8.5 6zm.5-6l8.5 6V6l-8.5 6z',
    forward: 'M4 18l8.5-6L4 6v12zm9-12v12l8.5-6L13 6z',
    volume: 'M3 9v6h4l5 5V4L7 9H3zm13.5 3c0-1.77-1.02-3.29-2.5-4.03v8.05c1.48-.73 2.5-2.25 2.5-4.02zM14 3.23v2.06c2.89.86 5 3.54 5 6.71s-2.11 5.85-5 6.71v2.06c4.01-.91 7-4.49 7-8.77s-2.99-7.86-7-8.77z',
    muted: 'M16.5 12c0-1.77-1.02-3.29-2.5-4.03v2.21l2.45 2.45c.03-.2.05-.41.05-.63zm2.5 0c0 .94-.2 1.82-.54 2.64l1.51 1.51C20.63 14.91 21 13.5 21 12c0-4.28-2.99-7.86-7-8.77v2.06c2.89.86 5 3.54 5 6.71zM4.27 3L3 4.27 7.73 9H3v6h4l5 5v-6.73l4.25 4.25c-.67.52-1.42.93-2.25 1.18v2.06c1.38-.31 2.63-.95 3.69-1.81L19.73 21 21 19.73l-9-9L4.27 3zM12 4L9.91 6.09 12 8.18V4z',
    cc: 'M19 4H5c-1.11 0-2 .9-2 2v12c0 1.1.89 2 2 2h14c1.1 0 2-.9 2-2V6c0-1.1-.9-2-2-2zm-8 7H9.5v-.5h-2v3h2V13H11v1c0 .55-.45 1-1 1H7c-.55 0-1-.45-1-1v-4c0-.55.45-1 1-1h3c.55 0 1 .45 1 1v1zm7 0h-1.5v-.5h-2v3h2V13H18v1c0 .55-.45 1-1 1h-3c-.55 0-1-.45-1-1v-4c0-.55.45-1 1-1h3c.55 0 1 .45 1 1v1z',
    fullscreen: 'M7 14H5v5h5v-2H7v-3zm-2-4h2V7h3V5H5v5zm12 7h-3v2h5v-5h-2v3zM14 5v2h3v3h2V5h-5z',
    fullscreenExit: 'M5 16h3v3h2v-5H5v2zm3-8H5v2h5V5H8v3zm6 11h2v-3h3v-2h-5v5zm2-11V5h-2v5h5V8h-3z',
    backToTab: 'M21 3.01H3c-1.1 0-2 .9-2 2V9h2V4.99h18v14.03H3V15H1v4.01c0 1.1.9 1.98 2 1.98h18c1.1 0 2-.88 2-1.98v-14a2 2 0 0 0-2-2zM11 16l4-4-4-4v3H1v2h10v3z',
    close: 'M19 6.41L17.59 5 12 10.59 6.41 5 5 6.41 10.59 12 5 17.59 6.41 19 12 13.41 17.59 19 19 17.59 13.41 12z',
    replay: 'M12 5V1L7 6l5 5V7c3.31 0 6 2.69 6 6s-2.69 6-6 6-6-2.69-6-6H4c0 4.42 3.58 8 8 8s8-3.58 8-8-3.58-8-8-8z',
    volumeLow: 'M18.5 12c0-1.77-1.02-3.29-2.5-4.03v8.05c1.48-.73 2.5-2.25 2.5-4.02zM5 9v6h4l5 5V4L9 9H5z',
    speed: 'M20.38 8.57l-1.23 1.85a8 8 0 0 1-.22 7.58H5.07A8 8 0 0 1 15.58 6.85l1.85-1.23A10 10 0 0 0 3.35 19a2 2 0 0 0 1.72 1h13.85a2 2 0 0 0 1.74-1 10 10 0 0 0-.27-10.44zm-9.79 6.84a2 2 0 0 0 2.83 0l5.66-8.49-8.49 5.66a2 2 0 0 0 0 2.83z',
    zoom: 'M3 5v4h2V5h4V3H5c-1.1 0-2 .9-2 2zm2 10H3v4c0 1.1.9 2 2 2h4v-2H5v-4zm14 4h-4v2h4c1.1 0 2-.9 2-2v-4h-2v4zm0-16h-4v2h4v4h2V5c0-1.1-.9-2-2-2z',
    loop: 'M7 7h10v3l4-4-4-4v3H5v6h2V7zm10 10H7v-3l-4 4 4 4v-3h12v-6h-2v4z',
    camera: 'M12 15.2a3.2 3.2 0 1 0 0-6.4 3.2 3.2 0 0 0 0 6.4zM9 2L7.17 4H4c-1.1 0-2 .9-2 2v12c0 1.1.9 2 2 2h16c1.1 0 2-.9 2-2V6c0-1.1-.9-2-2-2h-3.17L15 2H9zm3 15c-2.76 0-5-2.24-5-5s2.24-5 5-5 5 2.24 5 5-2.24 5-5 5z',
    gear: 'M19.14 12.94c.04-.3.06-.61.06-.94 0-.32-.02-.64-.07-.94l2.03-1.58a.49.49 0 0 0 .12-.61l-1.92-3.32a.49.49 0 0 0-.59-.22l-2.39.96c-.5-.38-1.03-.7-1.62-.94l-.36-2.54a.48.48 0 0 0-.48-.41h-3.84c-.24 0-.43.17-.47.41l-.36 2.54c-.59.24-1.13.57-1.62.94l-2.39-.96a.49.49 0 0 0-.59.22L2.74 8.87c-.12.21-.08.47.12.61l2.03 1.58c-.05.3-.09.63-.09.94s.02.64.07.94l-2.03 1.58a.49.49 0 0 0-.12.61l1.92 3.32c.12.22.37.29.59.22l2.39-.96c.5.38 1.03.7 1.62.94l.36 2.54c.05.24.24.41.48.41h3.84c.24 0 .44-.17.47-.41l.36-2.54c.59-.24 1.13-.56 1.62-.94l2.39.96c.22.08.47 0 .59-.22l1.92-3.32c.12-.22.07-.47-.12-.61l-2.01-1.58zM12 15.6a3.6 3.6 0 1 1 0-7.2 3.6 3.6 0 0 1 0 7.2z'
  };

  function icon(doc, name) {
    const svg = doc.createElementNS(SVG_NS, 'svg');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('aria-hidden', 'true');
    const path = doc.createElementNS(SVG_NS, 'path');
    path.setAttribute('d', ICONS[name]);
    svg.appendChild(path);
    return svg;
  }

  function setIcon(button, name) {
    const path = button.querySelector('path');
    if (path) path.setAttribute('d', ICONS[name]);
  }

  // Tiny DOM builder (no innerHTML).
  function h(doc, tag, props, ...kids) {
    const el = doc.createElement(tag);
    for (const [k, v] of Object.entries(props || {})) {
      if (v === null || v === undefined || v === false) continue;
      if (k === 'class') el.className = v;
      else if (k === 'text') el.textContent = v;
      else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2), v);
      else el.setAttribute(k, v === true ? '' : String(v));
    }
    for (const c of kids.flat()) {
      if (c === null || c === undefined || c === false) continue;
      el.appendChild(typeof c === 'object' ? c : doc.createTextNode(String(c)));
    }
    return el;
  }

  // —— Helpers ——
  const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n));

  function fmtTime(t) {
    if (!Number.isFinite(t)) return '--:--';
    t = Math.max(0, Math.floor(t));
    const hh = Math.floor(t / 3600);
    const mm = Math.floor((t % 3600) / 60);
    const ss = String(t % 60).padStart(2, '0');
    return hh ? `${hh}:${String(mm).padStart(2, '0')}:${ss}` : `${mm}:${ss}`;
  }

  function isBlacklisted() {
    const here = (location.hostname + location.pathname).toLowerCase();
    return S.blacklist.split('\n')
      .map((s) => s.trim().toLowerCase())
      .filter(Boolean)
      .some((entry) => here.includes(entry));
  }

  function comboFromEvent(e) {
    if (['Control', 'Alt', 'Shift', 'Meta'].includes(e.key)) return null;
    const parts = [];
    if (e.ctrlKey) parts.push('Ctrl');
    if (e.altKey) parts.push('Alt');
    if (e.shiftKey) parts.push('Shift');
    if (e.metaKey) parts.push('Meta');
    let key;
    if (e.code && e.code.startsWith('Key')) key = e.code.slice(3);
    else if (e.code && e.code.startsWith('Digit')) key = e.code.slice(5);
    else key = e.key.length === 1 ? e.key.toUpperCase() : e.key;
    parts.push(key);
    return parts.join('+');
  }

  // —— Video discovery ——
  const getVideos = () => Array.from(document.querySelectorAll('video'));
  const area = (v) => { const r = v.getBoundingClientRect(); return r.width * r.height; };

  function isEligible(v, { forAuto = false } = {}) {
    if (!v || !v.isConnected || v.readyState < 1) return false;
    const d = v.duration;
    if (Number.isFinite(d) && d > 0 && d < S.minDuration) return false;
    const r = v.getBoundingClientRect();
    if (r.width < S.minWidth || r.height < S.minHeight) return false;
    if (forAuto) {
      if (v.paused || v.ended) return false;
      if (S.requireAudio && (v.muted || v.volume === 0)) return false;
    }
    return true;
  }

  function isOnScreen(v) {
    const r = v.getBoundingClientRect();
    return r.width > 0 && r.height > 0 && r.bottom > 0 && r.right > 0 &&
      r.top < window.innerHeight && r.left < window.innerWidth;
  }

  const largest = (list) => list.sort((a, b) => area(b) - area(a))[0] || null;

  function findVideoAt(x, y) {
    return largest(getVideos().filter((v) => {
      const r = v.getBoundingClientRect();
      return x >= r.left && x <= r.right && y >= r.top && y <= r.bottom && isEligible(v);
    }));
  }

  function findAutoVideo() {
    return largest(getVideos().filter((v) => isEligible(v, { forAuto: true })));
  }

  function findBestVideo() {
    const videos = getVideos().filter((v) => isEligible(v));
    const playing = videos.filter((v) => !v.paused && !v.ended);
    if (playing.length) return largest(playing);
    if (Hover.video && Hover.video.isConnected) return Hover.video;
    return largest(videos.filter(isOnScreen));
  }

  // —— Site caption mirroring rules (like Firefox's per-site PiP wrappers) ——
  //  root:   player container to observe (scoped to the video when possible)
  //  lines:  elements whose text is one or more caption lines
  //  toggle: the site's own CC button (aria-pressed="true|false"), clicked to turn captions on/off
  const SITE_CAPTIONS = [
    {
      host: /(^|\.)youtube(-nocookie)?\.com$/,
      root: '#movie_player, .html5-video-player',
      lines: '.ytp-caption-window-container .caption-visual-line',
      toggle: '.ytp-subtitles-button'
    },
    {
      host: /(^|\.)netflix\.com$/,
      root: '.watch-video, .NFPlayer',
      lines: '.player-timedtext-text-container'
    },
    {
      host: /(^|\.)(primevideo\.com|amazon\.[a-z.]+)$/,
      root: '.webPlayerSDKContainer, .webPlayerUIContainer',
      lines: '.atvwebplayersdk-captions-text'
    },
    {
      host: /(^|\.)disneyplus\.com$/,
      root: null,
      lines: '.dss-subtitle-renderer-line'
    },
    {
      host: /(^|\.)twitch\.tv$/,
      root: '.video-player',
      lines: '[data-a-target="player-captions-text"]'
    },
    {
      host: /(^|\.)vimeo\.com$/,
      root: '.vp-player-layout, .player',
      lines: '.vp-captions > span, .vp-captions-line'
    }
  ];

  // >>> synced from firefox-pip-fix profile/chrome/pipplus/content/subtitle-core.js (+ anchor patch)
  /* This Source Code Form is subject to the terms of the Mozilla Public
   * License, v. 2.0. */

  /**
   * PiP Plus subtitle core. Finds the subtitles a web player shows for a
   * <video> and reports the current line of text, however the site renders it.
   *
   * It is plain web JavaScript with no privileges, so the same file runs:
   *   - inside PiP Plus (loaded into a sandbox whose prototype is the page's
   *     window, from the PiP player frame script), and
   *   - inside the standalone userscript (userscript/pipplus-subtitles.user.js).
   *
   * Sources, best first:
   *   1. "track": a <track>/TextTrack in mode "hidden" that the player renders
   *      itself (Video.js, Plyr, Shaka, ...). Exact timing.
   *   2. "dom":   the HTML element the player draws captions into (Playerjs,
   *      Kodik, Alloha, JW, custom players). Found by known selectors and by
   *      watching which element near the video changes its text while it plays.
   *   3. "file":  .vtt/.srt/.ass files the page downloaded (seen through the
   *      Resource Timing API), parsed and timed against video.currentTime.
   *      Used when there is no DOM caption box, or when a sync offset is set.
   *
   * API: PipPlusSubtitleCore.create(video, { onText(text), onLog(msg), offsetMs })
   *      -> { setOffset(ms), stop(), state() }
   * onText receives the full current text ("" when nothing is shown), only
   * when it changes.
   */
  var PipPlusSubtitleCore = (function () {
    "use strict";

    // Named players: an element matching one of these is trusted at once.
    const KNOWN_SELECTORS = [
      ".vjs-text-track-display",
      ".jw-captions",
      ".jw-text-track-container",
      ".plyr__captions",
      ".shaka-text-container",
      ".fp-captions",
      ".mejs__captions-text",
      ".mejs-captions-text",
      ".player-timedtext",
      ".dplayer-subtitle",
      ".art-subtitle",
      ".xgplayer-subtitles",
      ".media-captions",
      "[id$='_subtitle']",
      "[id$='_subtitles']",
    ];
    // Generic names: trusted after the element shows two different lines.
    const GENERIC_RE = /(subtitle|caption|texttrack|text-track|\bsubs?\b|[-_]subs?\b|\bcue)/i;

    // Elements whose class/id says "caption" (checked live with querySelectorAll at start).
    const GENERIC_SEL = "[class*='subtit' i],[class*='caption' i],[class*='cue' i],[id*='subtit' i],[id*='caption' i]";
    const FILE_RE = /\.(vtt|srt|ass|ssa|webvtt)(?:$|[?#&])/i;
    // Seek-preview sprites are WebVTT too (cues like "sprite.jpg#xywh=0,0,160,90").
    const THUMB_RE = /(thumb|sprite|storyboard|preview)/i;
    const FILE_HINT_RE = /(subtitle|caption|\/subs?\/|[?&](sub|subs|caption)=)/i;
    const TIME_ONLY_RE = /^[\s\d:.,/%+\-–|]*$/;
    const MAX_TEXT = 420;
    const MAX_FILES = 16;

    function cssPath(el) {
      const parts = [];
      for (let n = el, i = 0; n && n.nodeType === 1 && i < 6; n = n.parentElement, i++) {
        let p = n.localName;
        if (n.id) {
          p += "#" + n.id;
          parts.unshift(p);
          break;
        }
        const cls = (typeof n.className === "string" ? n.className : "").trim().split(/\s+/).filter(Boolean).slice(0, 3);
        if (cls.length) p += "." + cls.join(".");
        parts.unshift(p);
      }
      return parts.join(" > ");
    }

    function textOf(el) {
      // innerText respects display:none and <br>; fall back to textContent.
      let t = "";
      try {
        t = el.innerText;
      } catch (e) {}
      if (typeof t !== "string") t = el.textContent || "";
      return t.replace(/\r/g, "").replace(/[ \t ]+/g, " ").replace(/ *\n */g, "\n").replace(/\n{2,}/g, "\n").trim();
    }

    function isShown(el, win) {
      if (!el || !el.isConnected) return false;
      try {
        if (typeof el.checkVisibility === "function" && !el.checkVisibility({ opacityProperty: true, visibilityProperty: true })) return false;
        const cs = win.getComputedStyle(el);
        if (cs.display === "none" || cs.visibility === "hidden" || parseFloat(cs.opacity) === 0) return false;
        const r = el.getBoundingClientRect();
        return r.width > 0 && r.height > 0;
      } catch (e) {
        return true;
      }
    }

    function intersects(a, b, pad) {
      return a.left < b.right + pad && a.right > b.left - pad && a.top < b.bottom + pad && a.bottom > b.top - pad;
    }

    // ---------- Subtitle file parsing ----------

    function parseTime(s) {
      s = s.trim().replace(",", ".");
      const p = s.split(":").map(Number);
      if (p.some(isNaN)) return NaN;
      if (p.length === 3) return p[0] * 3600 + p[1] * 60 + p[2];
      if (p.length === 2) return p[0] * 60 + p[1];
      return p[0];
    }

    function stripTags(t) {
      return t
        .replace(/<br\s*\/?>/gi, "\n")
        .replace(/<[^>]+>/g, "")
        .replace(/\{\\[^}]*\}/g, "")
        .replace(/&amp;/g, "&")
        .replace(/&lt;/g, "<")
        .replace(/&gt;/g, ">")
        .replace(/&nbsp;/g, " ")
        .trim();
    }

    function parseVttSrt(text) {
      const cues = [];
      const blocks = text.replace(/\r/g, "").replace(/^﻿/, "").split(/\n{2,}/);
      for (const block of blocks) {
        const lines = block.split("\n");
        const i = lines.findIndex(l => l.includes("-->"));
        if (i < 0) continue;
        const [a, b] = lines[i].split("-->");
        const start = parseTime(a);
        const end = parseTime(b.trim().split(/\s+/)[0]);
        const body = stripTags(lines.slice(i + 1).join("\n"));
        if (!isNaN(start) && !isNaN(end) && body) cues.push({ start, end, text: body });
      }
      return cues;
    }

    function parseAss(text) {
      const cues = [];
      let format = null;
      for (const raw of text.replace(/\r/g, "").split("\n")) {
        const line = raw.trim();
        if (/^Format:/i.test(line) && !format) {
          format = line.slice(7).split(",").map(s => s.trim().toLowerCase());
        } else if (/^Dialogue:/i.test(line)) {
          const f = format || ["layer", "start", "end", "style", "name", "marginl", "marginr", "marginv", "effect", "text"];
          const parts = line.slice(9).split(",");
          const fields = parts.slice(0, f.length - 1).concat(parts.slice(f.length - 1).join(","));
          const get = k => fields[f.indexOf(k)] || "";
          const body = stripTags(get("text").replace(/\\N/gi, "\n").replace(/\\h/g, " "));
          const start = parseTime(get("start"));
          const end = parseTime(get("end"));
          if (!isNaN(start) && !isNaN(end) && body) cues.push({ start, end, text: body });
        }
      }
      return cues;
    }

    function parseSubtitleFile(text) {
      if (/^\s*\[Script Info\]/i.test(text) || /^Dialogue:/im.test(text)) return { format: "ass", cues: parseAss(text) };
      return { format: /^\s*(﻿)?WEBVTT/.test(text) ? "vtt" : "srt", cues: parseVttSrt(text) };
    }

    function cueTextAt(cues, t) {
      // Cues are few thousand at most; binary search on start then scan overlap.
      let lo = 0, hi = cues.length - 1, idx = -1;
      while (lo <= hi) {
        const mid = (lo + hi) >> 1;
        if (cues[mid].start <= t) {
          idx = mid;
          lo = mid + 1;
        } else hi = mid - 1;
      }
      const out = [];
      for (let i = idx; i >= 0 && i > idx - 8; i--) {
        if (cues[i].start <= t && cues[i].end > t) out.unshift(cues[i].text);
      }
      return out.join("\n");
    }

    const norm = s => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "");

    // ---------- The bridge ----------

    function create(video, opts) {
      opts = opts || {};
      // Vivaldi copy: opts.anchor marks the video's place in the page (the PiP placeholder) once the video
      // itself has moved into the PiP window. Without it, the video is its own anchor (upstream behaviour).
      const anchor = opts.anchor || video;
      const doc = anchor.ownerDocument;
      const win = doc.defaultView;
      let offsetMs = Number(opts.offsetMs) || 0;
      let stopped = false;
      let lastText = null;
      const history = [];
      const timers = [];
      const cleanups = [];

      const log = msg => {
        try {
          opts.onLog && opts.onLog(String(msg));
        } catch (e) {}
      };

      const st = {
        mode: "none",
        track: null,
        box: null,
        boxPath: "",
        boxHow: "",
        candidates: new Map(), // element -> { changes, texts:Set, last }
        files: [], // { url, format, cues, at }
        fileUrls: new Set(),
        matchedFile: null,
      };

      function emit(text, source) {
        text = text || "";
        if (text.length > MAX_TEXT) text = text.slice(0, MAX_TEXT);
        if (text === lastText) return;
        lastText = text;
        history.push({ t: Math.round(video.currentTime * 10) / 10, source, text: text.slice(0, 120) });
        if (history.length > 40) history.shift();
        try {
          opts.onText && opts.onText(text);
        } catch (e) {
          log("onText failed: " + e);
        }
      }

      // ----- 1. hidden text tracks rendered by the player itself -----
      function pickTrack() {
        const list = video.textTracks;
        if (!list) return null;
        let best = null;
        for (let i = 0; i < list.length; i++) {
          const tr = list[i];
          if (!tr || tr.label === "PiP Plus") continue;
          if (tr.kind !== "subtitles" && tr.kind !== "captions") continue;
          if (tr.mode === "showing") return null; // Firefox PiP shows these natively
          if (tr.mode === "hidden" && tr.cues && tr.cues.length) best = tr;
        }
        return best;
      }

      function readTrack() {
        const tr = st.track;
        if (!tr) return;
        const cues = tr.activeCues ? Array.from(tr.activeCues) : [];
        emit(cues.map(c => stripTags(c.text || "")).filter(Boolean).join("\n"), "track");
      }

      // ----- 2. DOM caption box -----
      function playerRoot() {
        // Highest ancestor that is still roughly the video's size: the player box.
        const vr = anchor.getBoundingClientRect();
        let root = anchor.parentElement || doc.body;
        for (let n = anchor.parentElement, i = 0; n && n !== doc.documentElement && i < 12; n = n.parentElement, i++) {
          const r = n.getBoundingClientRect();
          if (r.width > vr.width * 1.6 + 40 || r.height > vr.height * 1.6 + 40) break;
          root = n;
        }
        return root || doc.body;
      }

      function badElement(el) {
        if (!el || el.nodeType !== 1) return true;
        if (el === video || el.contains(video) || el === anchor || el.contains(anchor)) return true;
        const tag = el.localName;
        if (tag === "script" || tag === "style" || tag === "noscript" || tag === "svg" || tag === "button" || tag === "input" || tag === "select" || tag === "option" || tag === "textarea" || tag === "video" || tag === "audio" || tag === "canvas" || tag === "img") return true;
        if (el.closest && el.closest("button, input, select, textarea, [role='slider'], [role='menu'], [role='menuitem'], [role='button'], [role='tooltip'], [contenteditable='true']")) return true;
        return false;
      }

      function boxFor(el) {
        // Climb to the element that wraps all caption lines, without swallowing
        // unrelated UI (stop when the parent has much more text or holds the video).
        let box = el;
        for (let i = 0; i < 4; i++) {
          const p = box.parentElement;
          if (!p || p === doc.body || p.contains(video) || p.contains(anchor)) break;
          const pt = (p.textContent || "").trim().length;
          const bt = (box.textContent || "").trim().length;
          if (pt > Math.max(MAX_TEXT, bt * 1.6 + 8)) break;
          if (p.querySelector("button, input, select, [role='slider']")) break;
          box = p;
        }
        return box;
      }

      function plausibleText(t) {
        if (!t || t.length > MAX_TEXT) return false;
        if (TIME_ONLY_RE.test(t)) return false;
        return /\p{L}/u.test(t);
      }

      function nearVideo(el) {
        try {
          const vr = anchor.getBoundingClientRect();
          const r = el.getBoundingClientRect();
          if (!r.width || !r.height) return true; // empty right now, judge by later text
          return intersects(r, vr, 24);
        } catch (e) {
          return false;
        }
      }

      // Captions sit in the lower part of the picture; titles and labels with "caption" in their class usually don't.
      function inLowerPart(el) {
        try {
          const vr = anchor.getBoundingClientRect();
          const r = el.getBoundingClientRect();
          return r.top + r.height / 2 > vr.top + vr.height * 0.4;
        } catch (e) {
          return false;
        }
      }

      function looksLikeCaption(el) {
        for (let n = el, i = 0; n && i < 3; n = n.parentElement, i++) {
          const id = n.id || "";
          const cls = typeof n.className === "string" ? n.className : "";
          if (GENERIC_RE.test(id) || GENERIC_RE.test(cls)) return true;
        }
        return false;
      }

      function lockBox(el, how) {
        if (st.box === el) return;
        st.box = el;
        st.boxSure = true;
        st.boxPath = cssPath(el);
        st.boxHow = how;
        log(`caption box locked (${how}): ${st.boxPath}`);
        if (st.mode !== "track") st.mode = "dom";
      }

      function considerMutation(node) {
        let el = node && (node.nodeType === 3 ? node.parentElement : node);
        if (!el || badElement(el)) return;
        const box = boxFor(el);
        if (badElement(box)) return;
        // Cheap filter before innerText (which forces layout): most page mutations are long text or none.
        const raw = box.textContent || "";
        if (raw.length > MAX_TEXT * 2) return;
        const text = raw.trim() ? textOf(box) : "";
        let c = st.candidates.get(box);
        if (!c) {
          if (st.candidates.size > 60) st.candidates.clear();
          c = { changes: 0, texts: new Set(), last: "", path: "" };
          st.candidates.set(box, c);
        }
        if (text === c.last) return;
        c.last = text;
        if (!text) {
          c.changes++;
          return;
        }
        if (!plausibleText(text)) return;
        c.changes++;
        c.texts.add(text.slice(0, 80));
        // Locks when the element showed several different lines near the video
        // while it played (fewer needed when its class/id says "subtitle").
        if ((st.box && st.boxSure) || !nearVideo(box)) return;
        // Text equal to the current cue of a captured subtitle file: certain.
        if (st.files.length && textMatchesFile(text)) return lockBox(box, "file-match");
        // A caption-named element (it or the element that changed, e.g. span.vp-cue) changing its text near the
        // playing video is trusted on its first line, so PiP shows subtitles right away.
        if ((looksLikeCaption(box) || looksLikeCaption(el)) && !video.paused) lockBox(box, "name+watch");
        else if (!video.paused && c.texts.size >= 3) lockBox(box, "watch");
      }

      function scanKnown(withGeneric) {
        const root = playerRoot();
        const scopes = root === doc.body ? [doc] : [root, doc];
        const sels = withGeneric ? KNOWN_SELECTORS.concat(GENERIC_SEL) : KNOWN_SELECTORS;
        for (const scope of scopes) {
          for (const sel of sels) {
            let list;
            try {
              list = scope.querySelectorAll(sel);
            } catch (e) {
              continue;
            }
            for (const el of list) {
              if (badElement(el)) continue;
              if (el.querySelector("video, button, input")) continue;
              if (!nearVideo(el)) continue;
              if (sel === GENERIC_SEL && !inLowerPart(el)) continue;
              const t = textOf(el);
              if (t && plausibleText(t) && isShown(el, win)) {
                // A name match alone is only a guess until the element changes while playing (see the observer).
                lockBox(boxFor(el), sel === GENERIC_SEL ? "name, showing" : "selector " + sel);
                st.boxSure = sel !== GENERIC_SEL;
                return true;
              }
            }
          }
        }
        return false;
      }

      function readBox() {
        const box = st.box;
        if (!box) return;
        if (!box.isConnected) {
          log("caption box removed from the page; searching again");
          st.box = null;
          st.boxPath = "";
          return;
        }
        emit(isShown(box, win) ? textOf(box) : "", "dom");
      }

      // ----- 3. subtitle files -----
      function collectFileUrls() {
        // Vivaldi copy: files handed in by the caller (a subtitle the player showed before the Frame route reloaded it).
        const urls = (opts.fileUrls || []).map(url => ({ url, at: Number.MAX_SAFE_INTEGER }));
        try {
          for (const e of win.performance.getEntriesByType("resource")) {
            const n = e.name;
            if (FILE_RE.test(n) || (FILE_HINT_RE.test(n) && (e.initiatorType === "xmlhttprequest" || e.initiatorType === "fetch") && !/\.(m3u8|mpd|ts|m4s|mp4|js|css|png|jpe?g|webp|gif|json)(\?|$)/i.test(n))) {
              urls.push({ url: n, at: e.startTime });
            }
          }
        } catch (e) {}
        try {
          for (const t of doc.querySelectorAll("track[src]")) urls.push({ url: t.src, at: 0 });
        } catch (e) {}
        return urls;
      }

      async function loadFiles() {
        for (const { url, at } of collectFileUrls()) {
          if (st.fileUrls.has(url) || st.fileUrls.size >= MAX_FILES) continue;
          st.fileUrls.add(url);
          if (THUMB_RE.test(url.split("?")[0])) continue;
          try {
            // Vivaldi copy: CDNs that answer "Access-Control-Allow-Origin: *" refuse credentialed requests, so try
            // without cookies first (that's how players load them), then with.
            let res;
            try {
              res = await win.fetch(url);
            } catch (e) {
              res = await win.fetch(url, { credentials: "include" });
            }
            const text = await res.text();
            if (!/-->|Dialogue:/.test(text)) continue;
            const parsed = parseSubtitleFile(text);
            if (parsed.cues.length && parsed.cues.filter(c => /#xywh=|\.(jpe?g|png|webp)\b/i.test(c.text)).length > parsed.cues.length / 2) continue;
            if (parsed.cues.length) {
              parsed.cues.sort((a, b) => a.start - b.start);
              st.files.push({ url, at, format: parsed.format, cues: parsed.cues });
              st.files.sort((a, b) => b.at - a.at); // most recently requested first
              log(`subtitle file: ${parsed.format}, ${parsed.cues.length} cues, ${url.slice(0, 160)}`);
            }
          } catch (e) {
            log(`could not read subtitle file ${url.slice(0, 160)}: ${e}`);
          }
        }
      }

      function matchFileToDom(domText) {
        // Which captured file is the one the page shows? Compare current lines.
        if (!domText || !st.files.length) return;
        const n = norm(domText);
        if (!n) return;
        const t = video.currentTime;
        for (const f of st.files) {
          for (const dt of [0, -0.5, 0.5, -1.5, 1.5]) {
            const ft = norm(cueTextAt(f.cues, t + dt));
            if (ft && (ft === n || ft.includes(n) || n.includes(ft))) {
              if (st.matchedFile !== f) {
                st.matchedFile = f;
                log("page captions match file " + f.url.slice(0, 160));
              }
              return;
            }
          }
        }
      }

      function textMatchesFile(text) {
        const n = norm(text);
        if (n.length < 2) return false;
        const t = video.currentTime;
        for (const f of st.files) {
          for (const dt of [0, -0.7, 0.7]) {
            const ft = norm(cueTextAt(f.cues, t + dt));
            if (ft && (ft === n || (n.length > 8 && (ft.includes(n) || n.includes(ft))))) return true;
          }
        }
        return false;
      }

      function fileText() {
        const f = st.matchedFile || st.files[0];
        if (!f) return "";
        return cueTextAt(f.cues, video.currentTime + offsetMs / 1000);
      }

      // ----- main loop -----
      let domSince = 0;
      let ticks = 0;
      function tick() {
        if (stopped) return;
        if (!st.track) {
          const tr = pickTrack();
          if (tr) {
            st.track = tr;
            st.mode = "track";
            tr.addEventListener("cuechange", readTrack);
            cleanups.push(() => tr.removeEventListener("cuechange", readTrack));
            log(`using hidden text track "${tr.label || tr.language || "?"}" (${tr.cues.length} cues)`);
            readTrack();
          }
        } else if (st.track.mode === "disabled") {
          emit("", "track");
        }
        if (st.mode === "track") return;

        if (!st.box && ticks++ % 4 === 0) scanKnown(true);
        if (st.box) {
          readBox();
          if (lastText) matchFileToDom(lastText);
        }

        // File mode: when a sync offset is set and we know the file, or when
        // there is no caption box at all after a few seconds of playback.
        const haveBox = !!st.box;
        if (!haveBox && !video.paused) domSince = domSince || Date.now();
        // Vivaldi copy: 1.5 s (upstream 4 s) — the bridge now finds a caption-named box at once when there is one.
        const useFile = st.files.length && ((offsetMs !== 0 && st.matchedFile) || (!haveBox && domSince && Date.now() - domSince > 1500));
        if (useFile) {
          if (st.mode !== "file") log("timing subtitles from file" + (offsetMs ? ` (offset ${offsetMs} ms)` : ""));
          st.mode = "file";
          emit(fileText(), "file");
        } else if (haveBox) {
          st.mode = "dom";
        } else if (st.mode === "file") {
          st.mode = "none";
        }
      }

      // DOM watching: one observer on the document (players often render the
      // caption box outside the video's immediate parent).
      const MO = win.MutationObserver;
      // Vivaldi copy: once the box is certain only its own changes matter, and each element is looked at once
      // per batch, so busy pages (players redrawing their clock) cost little.
      const mo = new MO(records => {
        if (stopped) return;
        let boxChanged = false;
        const seen = new Set();
        for (const r of records) {
          if (st.box && (st.box === r.target || st.box.contains(r.target))) {
            boxChanged = true;
            continue;
          }
          if (st.box && st.boxSure) continue;
          const nodes = r.type === "characterData" ? [r.target] : [r.target, ...r.addedNodes];
          for (const n of nodes) {
            const el = n.nodeType === 3 ? n.parentElement : n.nodeType === 1 ? n : null;
            if (el && !seen.has(el)) {
              seen.add(el);
              considerMutation(el);
            }
          }
        }
        if (boxChanged) {
          if (!video.paused) st.boxSure = true;
          readBox();
        }
      });
      mo.observe(doc.documentElement, { subtree: true, childList: true, characterData: true });
      cleanups.push(() => mo.disconnect());

      const onTime = () => {
        if (st.mode === "file") emit(fileText(), "file");
      };
      video.addEventListener("timeupdate", onTime);
      video.addEventListener("seeked", onTime);
      cleanups.push(() => {
        video.removeEventListener("timeupdate", onTime);
        video.removeEventListener("seeked", onTime);
      });

      timers.push(win.setInterval(tick, 250));
      timers.push(win.setInterval(() => loadFiles(), 3000));
      loadFiles();
      tick();
      log("subtitle bridge started on " + (doc.location && doc.location.host));

      return {
        setOffset(ms) {
          offsetMs = Number(ms) || 0;
          tick();
        },
        stop() {
          if (stopped) return;
          stopped = true;
          for (const id of timers) win.clearInterval(id);
          for (const fn of cleanups) {
            try {
              fn();
            } catch (e) {}
          }
          emit("", "stop");
        },
        state() {
          const cands = [...st.candidates.entries()]
            .sort((a, b) => b[1].changes - a[1].changes)
            .slice(0, 6)
            .map(([el, c]) => ({ path: cssPath(el), changes: c.changes, distinct: c.texts.size, sample: [...c.texts].slice(-3) }));
          let sample = "";
          try {
            sample = st.box ? st.box.outerHTML.slice(0, 1500) : "";
          } catch (e) {}
          const tracks = [];
          try {
            for (let i = 0; i < video.textTracks.length; i++) {
              const t = video.textTracks[i];
              tracks.push({ kind: t.kind, label: t.label, lang: t.language, mode: t.mode, cues: t.cues ? t.cues.length : null });
            }
          } catch (e) {}
          return JSON.stringify({
            page: String(doc.location && doc.location.href),
            mode: st.mode,
            offsetMs,
            box: st.boxPath,
            boxHow: st.boxHow,
            boxHTML: sample,
            candidates: cands,
            tracks,
            files: st.files.map(f => ({ url: f.url, format: f.format, cues: f.cues.length, matched: f === st.matchedFile })),
            fileUrlsSeen: [...st.fileUrls],
            current: lastText,
            history,
          });
        },
      };
    }

    return { create, parseSubtitleFile, cueTextAt };
  })();
  // <<< subtitle-core.js

  class Captions {
    constructor(session, video) {
      this.s = session;
      this.video = video;
      this.on = false;
      this.rule = SITE_CAPTIONS.find((r) => r.host.test(location.hostname)) || null;
      // Resolve the root *before* the video is moved into the PiP window.
      this.root = (this.rule && this.rule.root && (video.closest(this.rule.root) || document.querySelector(this.rule.root))) ||
        document.body;
      this.weEnabledSite = false;
      this.mo = null;
      this.pending = false;
      this.lastKey = '';
      this.track = null;
      this.fileUrls = []; // subtitle files for the bridge to use even though the page doesn't show them (Frame route)
    }

    nativeTracks() {
      return Array.from(this.video.textTracks || []).filter((t) => t.kind === 'subtitles' || t.kind === 'captions');
    }

    siteToggle() {
      if (!this.rule || !this.rule.toggle) return null;
      return this.root.querySelector(this.rule.toggle) || document.querySelector(this.rule.toggle);
    }

    sitePressed() {
      const b = this.siteToggle();
      return !!b && b.getAttribute('aria-pressed') === 'true';
    }

    readLines() {
      if (!this.rule) return [];
      const out = [];
      this.root.querySelectorAll(this.rule.lines).forEach((el) => {
        (el.innerText || el.textContent || '').split('\n').forEach((line) => {
          line = line.trim();
          if (line) out.push(line);
        });
      });
      return out;
    }

    available() {
      return !!this.rule || this.nativeTracks().length > 0 || !!this.bridgeSeen;
    }

    // 'site'  → copy the site's own caption text (YouTube has a CC button we can press; Netflix & co. have no
    //           native tracks at all).
    // 'native'→ show the video's own text tracks (Vimeo, Twitch, kisskh and generic players keep their subtitles
    //           as native tracks, often in "hidden" mode while the site draws them itself).
    // 'bridge'→ PiP Plus's subtitle core: captions the player draws in HTML (JW Player, Playerjs, Kodik…) or
    //           loads from .vtt/.srt/.ass files, when there's no site rule and no usable native track.
    source() {
      const hasTracks = this.nativeTracks().length > 0;
      if (this.rule && (this.rule.toggle || !hasTracks)) return 'site';
      // Native tracks always win: hls.js tracks only get cues once enabled, so "no cues yet" proves nothing.
      if (hasTracks) return 'native';
      if (this.rule) return 'site';
      return S.subsBridge ? 'bridge' : 'none';
    }

    initialState() {
      if (this.rule && (this.sitePressed() || this.readLines().length)) return true;
      if (this.nativeTracks().some((t) => t.mode === 'showing')) return true;
      // The bridge only shows what the page itself is showing, like PiP Plus.
      if (this.source() === 'bridge') return true;
      return S.captionsOnByDefault;
    }

    startBridge() {
      if (this.core || this.s.restored) return;
      this.core = PipPlusSubtitleCore.create(this.video, {
        anchor: this.s.placeholder,
        offsetMs: S.subOffset,
        fileUrls: this.fileUrls,
        onLog: (m) => LOG('subs:', m),
        onText: (text) => {
          if (text && !this.bridgeSeen) { this.bridgeSeen = true; this.s.updateCC(); }
          this.showLines(text ? text.split('\n') : []);
        }
      });
    }

    stopBridge() {
      if (!this.core) return;
      const core = this.core;
      this.core = null; // before stop(): its final "" mustn't re-render
      core.stop();
      this.showLines([]);
    }

    setOffset(ms) {
      if (this.core) this.core.setOffset(ms);
    }

    // Settings changed (gear panel): pick up a switched bridge.
    refresh() {
      if (this.on) this.set(true);
      else if (this.core) this.stopBridge();
    }

    showLines(lines) {
      if (!this.s.capEl) return;
      const d = this.s.doc;
      this.s.capEl.replaceChildren(...lines.map((l) => h(d, 'div', null, h(d, 'span', { text: l }))));
    }

    // Prefer a track that actually has cues, then one backed by a <track> element (its VTT loads once the
    // track is enabled), then anything else; within each group prefer the browser's language.
    // (Vimeo keeps empty "hidden" placeholder tracks next to the real, disabled <track> subtitles.)
    pickTrack(tracks) {
      const lang = (navigator.language || 'en').slice(0, 2).toLowerCase();
      const byLang = (t) => (t.language || '').toLowerCase().startsWith(lang);
      const hasCues = (t) => !!(t.cues && t.cues.length);
      const elementTracks = new Set(Array.from(this.video.querySelectorAll('track')).map((el) => el.track));
      const backed = (t) => elementTracks.has(t);
      // A showing track is the user's/site's choice even before its cues load (hls.js loads them once enabled).
      const showing = tracks.find((t) => t.mode === 'showing' && hasCues(t)) || tracks.find((t) => t.mode === 'showing');
      if (showing) return showing;
      if (this.track && (hasCues(this.track) || backed(this.track))) return this.track;
      for (const ok of [hasCues, backed, () => true]) {
        const group = tracks.filter(ok);
        const pick = group.find(byLang) || group[0];
        if (pick) return pick;
      }
      return tracks[0];
    }

    set(on, { user = false } = {}) {
      this.on = on;
      const source = this.source();
      if (source !== 'bridge') this.stopBridge();
      if (source === 'bridge') {
        if (on) {
          this.startBridge();
          // Silent when switched on automatically: most videos simply have no captions.
          if (user) this.s.win.setTimeout(() => {
            if (this.on && this.core && !this.bridgeSeen) this.s.toast('No captions found yet — waiting for the page to show some');
          }, 5000);
        } else {
          this.stopBridge();
        }
      } else if (source === 'native') {
        const tracks = this.nativeTracks();
        if (!this.savedModes) this.savedModes = new Map(tracks.map((t) => [t, t.mode]));
        if (on) {
          const pick = this.pickTrack(tracks);
          tracks.forEach((t) => { if (t !== pick && t.mode === 'showing') t.mode = 'hidden'; });
          pick.mode = 'showing';
          this.track = pick;
        } else {
          tracks.forEach((t) => { if (t.mode === 'showing') { this.track = t; t.mode = 'hidden'; } });
        }
      } else if (source === 'site') {
        const b = this.siteToggle();
        if (b && b.getAttribute('aria-disabled') !== 'true') {
          const pressed = b.getAttribute('aria-pressed') === 'true';
          if (on && !pressed) { b.click(); this.weEnabledSite = true; }
          else if (!on && pressed && this.weEnabledSite) { b.click(); this.weEnabledSite = false; }
        }
        if (on) {
          this.startMirror();
          this.s.win.setTimeout(() => {
            if (!this.on || this.lastKey) return;
            if (this.siteToggle() && !this.sitePressed()) this.s.toast('No captions available for this video');
            else if (!this.siteToggle()) this.s.toast('No captions showing — turn them on in the site\'s player');
          }, 1500);
        } else {
          this.stopMirror();
        }
      } else if (on) {
        this.on = false;
        this.s.toast('No captions found for this video');
      }
      this.s.updateCC();
    }

    startMirror() {
      if (this.mo) return;
      this.mo = new MutationObserver(() => this.schedule());
      this.mo.observe(this.root, { childList: true, subtree: true, characterData: true });
      this.render();
    }

    stopMirror() {
      if (this.mo) this.mo.disconnect();
      this.mo = null;
      this.lastKey = '';
      this.showLines([]);
    }

    schedule() {
      if (this.pending) return;
      this.pending = true;
      // The PiP window stays visible (and its rAF keeps running) while the source tab is hidden.
      this.s.win.requestAnimationFrame(() => { this.pending = false; this.render(); });
    }

    render() {
      if (!this.on || !this.s.capEl) return;
      const lines = this.readLines();
      const key = lines.join('\n');
      if (key === this.lastKey) return;
      this.lastKey = key;
      this.showLines(lines);
    }

    teardown() {
      this.stopMirror();
      this.stopBridge();
      // Put the site's own caption setting back the way the user had it.
      if (this.weEnabledSite && this.sitePressed()) {
        try { this.siteToggle().click(); } catch (_) { /* ignore */ }
      }
      this.weEnabledSite = false;
      // Native tracks go back to the modes the site had set (sites that draw captions themselves keep them
      // "hidden"; leaving them "showing" would double the captions in the page).
      if (this.savedModes) {
        this.savedModes.forEach((mode, t) => { try { t.mode = mode; } catch (_) { /* ignore */ } });
        this.savedModes = null;
      }
    }
  }

  // Mirror: the captions of a player in a frame, as seen from the top page.
  class RemoteCaptions {
    constructor(session, video) {
      this.s = session;
      this.video = video;
      this.on = false;
      this.found = false;
      this.core = null; // the subtitle bridge runs in the frame
      video.captions = this;
      this.refresh();
    }

    receive(m) {
      if (Array.isArray(m.cap)) {
        const lines = m.cap.filter((l) => typeof l === 'string').slice(0, 12).map((l) => l.slice(0, 500));
        this.s.capEl.replaceChildren(...lines.map((l) => h(this.s.doc, 'div', null, h(this.s.doc, 'span', { text: l }))));
      } else if (m.cc) {
        this.on = m.cc.on === true;
        this.found = m.cc.found === true;
        this.s.updateCC();
      } else if (typeof m.toast === 'string') {
        this.s.toast(m.toast.slice(0, 120));
      }
    }

    available() { return this.found; }
    initialState() { return false; }
    // The frame decides how captions start (they may be on in the player) and says so; here only the user switches.
    set(on, { user = false } = {}) {
      if (!user) return;
      this.on = on;
      this.video.port.postMessage({ cc: on });
      this.s.updateCC();
    }
    setOffset() { this.refresh(); }
    refresh() { this.video.port.postMessage({ subs: { subOffset: S.subOffset, subsBridge: S.subsBridge } }); }
    teardown() { this.video.captions = null; }
  }

  // Mirror: finds the captions in the player's frame and sends their text. The pictures don't include them.
  class FrameCaptions extends Captions {
    constructor(source) {
      const say = (m) => source.port.postMessage(m);
      super({
        capEl: true, // "there is a place to show them"
        placeholder: null,
        restored: false,
        // This tab is usually hidden, where animation frames stop.
        win: { setTimeout: (f, ms) => setTimeout(f, ms), requestAnimationFrame: (f) => queueMicrotask(f) },
        updateCC: () => say({ cc: { on: this.on, found: this.available() } }),
        toast: (toast) => say({ toast })
      }, source.video);
      this.say = say;
      this.onCue = () => this.showCues();
      this.onTrack = () => { if (this.core) this.refresh(); else this.s.updateCC(); };
      if (this.video.textTracks) this.video.textTracks.addEventListener('addtrack', this.onTrack);
    }

    showLines(lines) { this.say({ cap: lines }); }

    // A native track is read, not shown: the page keeps looking the way it does.
    set(on, opts) {
      if (this.source() !== 'native') { super.set(on, opts); return; }
      this.stopBridge();
      this.on = on;
      this.stopTrack();
      if (on) {
        const pick = this.track = this.pickTrack(this.nativeTracks());
        if (!this.savedModes) this.savedModes = new Map();
        if (!this.savedModes.has(pick)) this.savedModes.set(pick, pick.mode);
        if (pick.mode === 'disabled') pick.mode = 'hidden'; // loads its cues
        pick.addEventListener('cuechange', this.onCue);
        this.showCues();
      }
      this.s.updateCC();
    }

    showCues() {
      const lines = Array.from(this.track.activeCues || []).flatMap((c) =>
        (c.getCueAsHTML ? c.getCueAsHTML().textContent : c.text || '').split('\n')).map((l) => l.trim()).filter(Boolean);
      this.showLines(lines);
    }

    stopTrack() {
      if (this.track) this.track.removeEventListener('cuechange', this.onCue);
      this.showLines([]);
    }

    teardown() {
      this.s.restored = true;
      if (this.video.textTracks) this.video.textTracks.removeEventListener('addtrack', this.onTrack);
      if (this.track) this.track.removeEventListener('cuechange', this.onCue);
      super.teardown();
    }
  }

  // —— Player stylesheet (PiP window document, or the fullscreen-window overlay's shadow root) ——
  // Everything hangs off .fp-root: the PiP window's <body>, or a <div> inside the overlay. The root is a size
  // container, so the layout adapts to the window (@container tiers below) — PiP windows can be tiny.
  const PIP_CSS = `
    *{box-sizing:border-box}
    html,body{margin:0;width:100%;height:100%;background:#000;overflow:hidden}
    .fp-root{--accent:#8b7cff;--glass:rgba(16,16,22,.58);--glass-strong:rgba(20,20,28,.92);--glass-line:rgba(255,255,255,.12);
      --ease:cubic-bezier(.2,.8,.2,1);--btn:clamp(24px,8.5vmin,34px);
      --lift:calc(var(--btn) * 1.2 + 46px);--p:0;container-type:size;color:#fff;user-select:none;-webkit-font-smoothing:antialiased;
      font:13px/1.2 system-ui,-apple-system,"Segoe UI",Roboto,Helvetica,Arial,sans-serif}
    .fp-root:not(.show-ui){cursor:none}

    /* video */
    .stage{position:fixed;inset:0;background:#000}
    .stage :is(video,canvas){position:absolute!important;inset:0!important;left:0!important;top:0!important;
      width:100%!important;height:100%!important;max-width:none!important;max-height:none!important;
      margin:0!important;padding:0!important;transform:scale(var(--zoom,1))!important;object-fit:var(--fit,contain)!important;
      display:block!important;visibility:visible!important;opacity:1!important;background:#000}
    .stage::after{content:"";position:absolute;inset:0;background:#000;opacity:0;transition:opacity .3s var(--ease);pointer-events:none}
    .fp-root.paused .stage::after{opacity:.28}
    video::cue{font-size:calc(var(--sub-size,1) * clamp(12px,5.2vh,64px));background:rgba(0,0,0,var(--sub-bg,.65));
      color:var(--sub-color,#fff);font-family:var(--sub-font,system-ui),sans-serif;
      text-shadow:0 1px 2px rgba(0,0,0,.9),0 0 6px rgba(0,0,0,.5)}
    video::-webkit-media-text-track-container{transition:transform .25s var(--ease);transform:translateY(calc(var(--sub-lift,0) * -1vh))}
    .fp-root.show-ui video::-webkit-media-text-track-container{transform:translateY(calc(var(--lift) * -1 + 12px - var(--sub-lift,0) * 1vh))}

    /* controls layer */
    .ui{position:fixed;inset:0;opacity:0;transition:opacity .22s var(--ease);pointer-events:none}
    .fp-root.show-ui .ui{opacity:1}
    .fp-root.show-ui .ui :is(button,input,.seek,.bar){pointer-events:auto}
    .shade-top{position:absolute;top:0;left:0;right:0;height:min(90px,30vh);
      background:linear-gradient(180deg,rgba(0,0,0,.55),transparent)}
    .shade-bottom{position:absolute;bottom:0;left:0;right:0;height:min(160px,55vh);
      background:linear-gradient(0deg,rgba(0,0,0,.75),rgba(0,0,0,.35) 45%,transparent)}
    .fp-root.notitle .title{visibility:hidden}
    .fp-root.compact{--btn:clamp(22px,7vmin,28px)}
    .top{position:absolute;top:8px;left:14px;right:8px;display:flex;align-items:center;gap:6px;
      transform:translateY(-6px);transition:transform .22s var(--ease)}
    .title{flex:1;min-width:0;overflow:hidden;white-space:nowrap;text-overflow:ellipsis;font-weight:600;
      font-size:clamp(11px,3.4vmin,14px);text-shadow:0 1px 3px rgba(0,0,0,.7)}
    .bar{position:absolute;left:10px;right:10px;bottom:10px;padding:4px 8px 6px;border-radius:16px;
      background:var(--glass);-webkit-backdrop-filter:blur(16px) saturate(150%);backdrop-filter:blur(16px) saturate(150%);
      border:1px solid var(--glass-line);box-shadow:0 8px 28px rgba(0,0,0,.35);
      transform:translateY(6px);transition:transform .22s var(--ease)}
    .fp-root.show-ui .top, .fp-root.show-ui .bar{transform:none}
    /* sides grow to their content but never push the centered transport off-center */
    .row{display:grid;grid-template-columns:minmax(max-content,1fr) auto minmax(max-content,1fr);align-items:center;gap:6px}
    .side, .mid{display:flex;align-items:center;min-width:0;gap:2px}
    .mid{gap:6px}
    .side.end{justify-content:flex-end}

    /* buttons */
    button{all:unset;position:relative;cursor:pointer;width:var(--btn);height:var(--btn);flex:none;display:inline-flex;
      align-items:center;justify-content:center;border-radius:50%;color:#fff;
      transition:background .15s,transform .15s var(--ease),opacity .15s}
    button:hover{background:rgba(255,255,255,.14)}
    button:active{transform:scale(.9)}
    button:focus-visible, .seek:focus-visible{outline:2px solid var(--accent);outline-offset:1px}
    button svg{width:calc(var(--btn) * .66);height:calc(var(--btn) * .66);fill:currentColor;filter:drop-shadow(0 1px 2px rgba(0,0,0,.5))}
    .top button:first-of-type{margin-left:auto}
    .top button{background:var(--glass);border:1px solid var(--glass-line);box-sizing:border-box;
      -webkit-backdrop-filter:blur(10px);backdrop-filter:blur(10px)}
    .top button svg{width:52%;height:52%}
    .top button:hover{background:rgba(255,255,255,.24)}
    .top button.close:hover{background:rgba(232,60,80,.85)}
    .top button.open{background:var(--accent)}
    button.play{width:calc(var(--btn) * 1.15);height:calc(var(--btn) * 1.15);background:var(--accent);
      box-shadow:0 2px 10px rgba(0,0,0,.35)}
    button.play:hover{background:var(--accent);filter:brightness(1.12)}
    button.play.pulse{animation:fp-pulse .32s var(--ease)}
    button.skip svg{width:calc(var(--btn) * .56);height:calc(var(--btn) * .56)}
    button.fwd svg{transform:scaleX(-1)}
    button.loopbtn.a{color:var(--accent);opacity:.75}
    button.loopbtn.on{color:var(--accent)}
    button[hidden]{display:none}
    button:disabled{opacity:.35;cursor:default}
    button.cc.on::after{content:"";position:absolute;left:9px;right:9px;bottom:5px;height:2px;border-radius:1px;background:var(--accent)}
    button.unavailable{opacity:.4}
    .chip{width:auto;height:auto;padding:3px 7px;margin:0 4px;border-radius:999px;background:rgba(255,255,255,.14);
      font-size:11px;font-weight:700;font-variant-numeric:tabular-nums}
    .chip:hover, .chip.changed, .chip.open{background:var(--accent)}
    .chip[hidden]{display:none}
    .time{width:auto;height:auto;padding:3px 6px;margin-left:2px;border-radius:6px;font-size:12px;
      font-variant-numeric:tabular-nums;white-space:nowrap}
    .time:hover{background:rgba(255,255,255,.1)}
    .time .dur{opacity:.6;margin-left:.35em;white-space:pre}
    .time.live{font-weight:700;letter-spacing:.04em;font-size:11px}
    .time.live::before{content:"";width:7px;height:7px;border-radius:50%;background:#e5484d;margin-right:6px;
      animation:fp-live 2s infinite}
    .time.live.behind{font-weight:600;letter-spacing:0}
    .time.live.behind::before{background:#8a8a8a;animation:none}

    /* volume: the slider slides out from the mute button */
    .vol-group{display:flex;align-items:center}
    input[type=range].vol{-webkit-appearance:none;appearance:none;width:0;height:16px;margin:0;opacity:0;
      background:transparent;cursor:pointer;transition:width .2s var(--ease),opacity .2s,margin .2s}
    .vol-group:hover .vol, .vol-group:focus-within .vol{width:64px;opacity:1;margin:0 2px 0 6px}
    .vol::-webkit-slider-runnable-track{height:3px;border-radius:2px;
      background:linear-gradient(to right,#fff calc(var(--v,1) * 100%),rgba(255,255,255,.3) 0)}
    .vol::-webkit-slider-thumb{-webkit-appearance:none;width:11px;height:11px;margin-top:-4px;border-radius:50%;
      background:#fff;box-shadow:0 1px 3px rgba(0,0,0,.5)}

    /* seek bar: buffered ranges, played part, knob and a time bubble on hover */
    .seek{position:relative;height:14px;margin:0 6px 1px;display:flex;align-items:center;cursor:pointer;
      touch-action:none;outline:none;border-radius:4px}
    .seek[hidden]{display:none}
    .track{position:relative;width:100%;height:3px;border-radius:3px;background:rgba(255,255,255,.22);
      transition:height .15s var(--ease)}
    .seek:hover .track, .seek.drag .track, .seek:focus-visible .track{height:6px}
    .buf, .played{position:absolute;top:0;bottom:0;left:0;border-radius:inherit}
    .buf{right:0}
    .loop{position:absolute;top:-2px;bottom:-2px;min-width:2px;border-radius:2px;
      background:color-mix(in srgb,var(--accent) 45%,transparent);box-shadow:inset 0 0 0 1px var(--accent)}
    .loop[hidden]{display:none}
    .played{width:calc(var(--p) * 100%);background:var(--accent)}
    .knob{position:absolute;top:50%;left:calc(var(--p) * 100%);width:12px;height:12px;margin:-6px 0 0 -6px;
      border-radius:50%;background:#fff;box-shadow:0 1px 4px rgba(0,0,0,.5);transform:scale(0);
      transition:transform .15s var(--ease)}
    .seek:hover .knob, .seek.drag .knob, .seek:focus-visible .knob{transform:scale(1)}
    .hovertime{position:absolute;bottom:17px;left:0;transform:translateX(-50%);padding:3px 7px;border-radius:6px;
      background:rgba(15,15,18,.92);font-size:11px;font-variant-numeric:tabular-nums;white-space:nowrap;
      opacity:0;transition:opacity .12s;pointer-events:none}
    .seek:hover .hovertime, .seek.drag .hovertime{opacity:1}
    .hovertime:empty{display:none}

    /* the only thing left on screen while the controls are hidden */
    .mini{position:fixed;left:0;bottom:0;height:2px;width:calc(var(--p) * 100%);background:var(--accent);
      opacity:0;transition:opacity .3s;pointer-events:none}
    .fp-root:not(.show-ui):not(.live) .mini{opacity:.85}

    /* states and feedback */
    .spinner{position:fixed;top:50%;left:50%;width:44px;height:44px;margin:-22px 0 0 -22px;border-radius:50%;
      border:3px solid rgba(255,255,255,.18);border-top-color:#fff;opacity:0;pointer-events:none;
      transition:opacity .2s;animation:fp-spin .8s linear infinite}
    .fp-root.buffering .spinner{opacity:1}
    .flash{position:fixed;top:50%;left:50%;width:64px;height:64px;margin:-32px 0 0 -32px;border-radius:50%;
      background:rgba(0,0,0,.45);display:flex;align-items:center;justify-content:center;opacity:0;pointer-events:none}
    .flash svg{width:34px;height:34px;fill:#fff}
    .flash.go{animation:fp-flash .6s var(--ease)}
    .ripple{position:fixed;top:0;bottom:0;width:32%;display:flex;flex-direction:column;align-items:center;
      justify-content:center;gap:4px;opacity:0;pointer-events:none;font-weight:600;font-variant-numeric:tabular-nums;
      text-shadow:0 1px 3px rgba(0,0,0,.7);background:rgba(255,255,255,.07)}
    .ripple.left{left:0;border-radius:0 50% 50% 0 / 0 50% 50% 0}
    .ripple.right{right:0;border-radius:50% 0 0 50% / 50% 0 0 50%}
    .ripple svg{width:28px;height:28px;fill:#fff;filter:drop-shadow(0 1px 2px rgba(0,0,0,.5))}
    .ripple.go{animation:fp-ripple .75s var(--ease)}
    .osd{position:fixed;top:12px;left:50%;display:flex;align-items:center;gap:8px;padding:6px 12px 6px 10px;
      border-radius:999px;background:var(--glass);-webkit-backdrop-filter:blur(14px) saturate(150%);
      backdrop-filter:blur(14px) saturate(150%);border:1px solid var(--glass-line);box-shadow:0 4px 16px rgba(0,0,0,.35);
      white-space:nowrap;font-weight:500;font-variant-numeric:tabular-nums;pointer-events:none;
      opacity:0;transform:translate(-50%,-6px);transition:opacity .18s,transform .18s var(--ease),top .2s var(--ease)}
    .fp-root.show-ui .osd{top:46px}
    .osd.show{opacity:1;transform:translate(-50%,0)}
    .osd svg{width:16px;height:16px;fill:currentColor;flex:none}
    .osd .lvl{width:60px;height:3px;border-radius:2px;background:rgba(255,255,255,.25);overflow:hidden}
    .osd .lvl i{display:block;height:100%;background:var(--accent)}
    .osd .lvl[hidden]{display:none}
    .tip{position:fixed;top:0;left:0;z-index:5;display:flex;align-items:center;gap:6px;padding:4px 8px;border-radius:6px;
      background:rgba(15,15,18,.94);box-shadow:0 2px 10px rgba(0,0,0,.4);font-size:11.5px;white-space:nowrap;
      pointer-events:none;opacity:0;transform:translateY(3px);transition:opacity .12s,transform .12s var(--ease)}
    .tip.show{opacity:1;transform:none}
    .tip kbd{font:600 10px/1 ui-monospace,Consolas,monospace;padding:2px 5px;border-radius:4px;
      background:rgba(255,255,255,.14);border:1px solid rgba(255,255,255,.12)}

    /* captions mirrored from the page */
    .captions{position:fixed;left:4%;right:4%;bottom:5%;display:flex;flex-direction:column;align-items:center;gap:.12em;
      pointer-events:none;text-align:center;line-height:1.3;transition:bottom .25s var(--ease);
      font-size:calc(var(--sub-size,1) * clamp(12px,5.2vh,64px));color:var(--sub-color,#fff);
      font-family:var(--sub-font,system-ui),sans-serif;transform:translateY(calc(var(--sub-lift,0) * -1vh))}
    .fp-root.show-ui .captions{bottom:var(--lift)}
    .captions span{display:inline-block;max-width:100%;background:rgba(0,0,0,var(--sub-bg,.65));padding:.2em .6em;
      border-radius:.35em;white-space:pre-wrap;text-shadow:0 1px 2px rgba(0,0,0,.9),0 0 6px rgba(0,0,0,.5)}

    /* panels: speed and settings (PiP Plus) */
    .panel{position:absolute;z-index:4;color:#fff;background:var(--glass-strong);border:1px solid var(--glass-line);
      border-radius:12px;box-shadow:0 10px 30px rgba(0,0,0,.5);-webkit-backdrop-filter:blur(16px);backdrop-filter:blur(16px);
      padding:10px 12px;font-size:12px;pointer-events:auto}
    .panel[hidden]{display:none}
    .panel button{width:auto;height:auto;border-radius:6px}
    .speed-panel{right:8px;bottom:calc(var(--lift) + 4px);width:min(236px,calc(100% - 16px))}
    .settings-panel{top:calc(var(--btn) + 14px);right:8px;width:min(300px,calc(100% - 16px));
      max-height:calc(100% - var(--btn) - 22px);overflow:auto;overscroll-behavior:contain;scrollbar-width:thin}
    .panel .head{display:flex;justify-content:space-between;font-weight:600;margin-bottom:6px}
    .panel .acc{color:var(--accent);font-variant-numeric:tabular-nums}
    .panel section{padding:6px 0;border-top:1px solid var(--glass-line)}
    .panel section:first-child{border-top:0;padding-top:0}
    .panel h4{margin:2px 0 6px;font-size:10.5px;font-weight:700;letter-spacing:.06em;text-transform:uppercase;opacity:.6}
    .prow{display:flex;align-items:center;gap:8px;min-height:26px}
    .prow > .lbl{flex:1;min-width:0}
    .prow > .val{min-width:42px;text-align:right;opacity:.8;font-variant-numeric:tabular-nums}
    .panel input[type=range]{flex:1.4;min-width:70px;accent-color:var(--accent);margin:0}
    .panel input[type=checkbox]{width:15px;height:15px;margin:0;accent-color:var(--accent);flex:none}
    .seg{display:inline-flex;padding:2px;border-radius:8px;background:rgba(255,255,255,.08)}
    .seg button, .chips button{padding:3px 8px;font-size:11.5px;font-weight:600}
    .seg button:hover, .chips button:hover{background:rgba(255,255,255,.14)}
    .seg button.on, .chips button.on{background:var(--accent);color:#fff}
    .chips{display:flex;flex-wrap:wrap;gap:4px;margin-top:8px}
    .chips button{background:rgba(255,255,255,.08)}
    .swatches{display:flex;gap:6px}
    .swatches button{width:18px;height:18px;border-radius:50%;box-shadow:inset 0 0 0 1px rgba(255,255,255,.35)}
    .swatches button.on{outline:2px solid #fff;outline-offset:2px}
    .snapgrid{display:grid;grid-template-columns:repeat(2,26px);gap:4px}
    .snapgrid button{height:18px;background:rgba(255,255,255,.12)}
    .snapgrid button:hover{background:var(--accent)}
    .panel select{flex:1.4;background:rgba(255,255,255,.08);color:#fff;border:1px solid var(--glass-line);border-radius:6px;
      padding:3px 6px;font:inherit}
    .panel select option{background:#1c1c24}
    .panel .note{display:block;opacity:.6;font-size:10.5px;margin-top:4px;line-height:1.35}
    .panel .foot{display:flex;gap:6px;justify-content:flex-end;padding-top:8px;border-top:1px solid var(--glass-line)}
    .panel .foot button{padding:4px 10px;background:rgba(255,255,255,.1)}

    /* small windows */
    @container (max-width: 440px){
      .loopbtn, .shot{display:none}
      .vol-group:hover .vol, .vol-group:focus-within .vol{width:48px}
    }
    @container (max-width: 340px){
      .title, .chip, .vol, .time .dur{display:none}
      .bar{left:4px;right:4px;bottom:4px;border-radius:12px;padding:2px 4px 3px}
    }
    @container (max-width: 250px){
      .time, .vol-group, .cc, button.skip{display:none}
    }
    @container (max-height: 150px){
      .shade-top{height:44px}
    }
    @container (max-height: 110px){
      .top{display:none}
    }

    @keyframes fp-spin{to{transform:rotate(360deg)}}
    @keyframes fp-flash{0%{opacity:.9;transform:scale(.8)}100%{opacity:0;transform:scale(1.5)}}
    @keyframes fp-ripple{0%{opacity:0}15%{opacity:1}65%{opacity:1}100%{opacity:0}}
    @keyframes fp-pulse{50%{transform:scale(.86)}}
    @keyframes fp-live{0%{box-shadow:0 0 0 0 rgba(229,72,77,.6)}70%,100%{box-shadow:0 0 0 6px rgba(229,72,77,0)}}
    @media (prefers-reduced-motion: reduce){
      .fp-root *, .fp-root *::before, .fp-root *::after{transition:none!important;animation:none!important}
      .fp-root .spinner{animation:fp-spin 1.6s linear infinite!important}
    }
  `;

  // The in-page overlay (shadow root): the fullscreen window, and a player frame inside the PiP window.
  const OVERLAY_CSS = `
    :host{all:initial!important;position:fixed!important;inset:0!important;z-index:${Z_MAX}!important;display:block!important}
    .fp-root{position:fixed;inset:0;background:#000}
    .fp-root .stage{z-index:0}
  `;
  // Extra rules for the fullscreen window: bigger controls.
  const WINDOW_CSS = `
    .fp-root{--lift:132px}
    .fp-root .top, .fp-root .bar, .fp-root .osd, .fp-root .flash, .fp-root .ripple{zoom:1.4}
    .fp-root .bar{left:16px;right:16px;bottom:14px}
    .fp-root .shade-bottom{height:180px}
    .fp-root .shade-top{height:110px}
  `;

  // —— Bridge to the Vivaldi UI helper (pip-window-helper.js in window.html) ——
  // The PiP component is its own internal extension; Vivaldi's UI is another one. Cross-extension messaging
  // (sendMessage(UI id) → onMessageExternal) reaches the helper, which can move tabs/windows between monitors.
  // In extension pages (chrome-extension://) Vivaldi doesn't inject this component; the helper injects this
  // script itself, so it runs as a content script of Vivaldi's UI. Plain messages to the UI's own id would be
  // answered first by Vivaldi's other listeners, so talk to the helper over a dedicated port there.
  const UI_EXT_ID = 'mpognobbkildjkofajifpdfhcoklimli';
  const IN_UI_WORLD = (() => { try { return chrome.runtime.id === UI_EXT_ID; } catch (_) { return false; } })();
  const Helper = {
    present: null,
    ask(msg, timeout = 4000) {
      return new Promise((resolve) => {
        let done = false;
        let port = null;
        const finish = (v) => {
          if (done) return;
          done = true;
          clearTimeout(t);
          try { if (port) port.disconnect(); } catch (_) { /* ignore */ }
          resolve(v);
        };
        const t = setTimeout(() => finish(null), timeout);
        if (IN_UI_WORLD) {
          try {
            port = chrome.runtime.connect({ name: 'fpip' });
            port.onMessage.addListener((reply) => finish(reply || null));
            port.postMessage(msg);
          } catch (_) { finish(null); }
          return;
        }
        try {
          chrome.runtime.sendMessage(UI_EXT_ID, msg, (reply) => {
            void (chrome.runtime && chrome.runtime.lastError);
            finish(reply || null);
          });
        } catch (_) { finish(null); }
      });
    },
    async available() {
      if (this.present === true) return true;
      const r = await this.ask({ fpip: 'ping' }, 800);
      this.present = !!(r && r.ok);
      if (!this.present) LOG('UI helper not found (install pip-window-helper.js for fullscreen on any monitor)');
      return this.present;
    }
  };

  // —— Keep the moved video "in" the page for the page's own scripts ——
  // Players such as JW Player treat their video as background media once their container no longer
  // contains() it, and then stop their time events and caption rendering (goplay.su's subtitles froze, so the
  // subtitle bridge had nothing to copy). Firefox's PiP never moves the video, so it never hits this. A page-world
  // patch makes contains() answer for a moved video (marked data-fpip-moved) as for its placeholder.
  // shortcut: an inline <script>, so a page CSP without 'unsafe-inline' blocks it (players then behave as before).
  let pagePatched = false;
  function patchPageContains() {
    if (pagePatched) return;
    pagePatched = true;
    const s = document.createElement('script');
    s.textContent = `(() => {
      const contains = Node.prototype.contains;
      Node.prototype.contains = function (n) {
        if (contains.call(this, n)) return true;
        if (!n || n.localName !== 'video' || !n.hasAttribute('data-fpip-moved')) return false;
        const ph = document.querySelector('.vivaldi-fpip-placeholder');
        return !!ph && contains.call(this, ph);
      };
    })();`;
    (document.head || document.documentElement).appendChild(s);
    s.remove();
  }

  // —— Route the page's own native PiP calls to the enhanced window ——
  // This script runs in an isolated world, so a site's own PiP button (or its own mediaSession auto-PiP handler)
  // calls the page world's requestPictureInPicture() and gets Chromium's native window. A page-world patch asks
  // us first with a cancelable 'vivaldi-fpip-native' event; preventDefault() means we took it over.
  // shortcut: an inline <script>, so a page CSP without 'unsafe-inline' blocks it (such sites still get native PiP).
  function patchPagePip() {
    const s = document.createElement('script');
    s.textContent = `(() => {
      const claim = (target, kind) => !target.dispatchEvent(new CustomEvent('vivaldi-fpip-native',
        { detail: kind, bubbles: true, composed: true, cancelable: true }));
      const req = HTMLVideoElement.prototype.requestPictureInPicture;
      if (req) HTMLVideoElement.prototype.requestPictureInPicture = function () {
        if (!claim(this, 'request')) return req.call(this);
        return Promise.resolve({ width: 0, height: 0, onresize: null, addEventListener() {}, removeEventListener() {} });
      };
      const exit = Document.prototype.exitPictureInPicture;
      if (exit) Document.prototype.exitPictureInPicture = function () {
        if (!this.pictureInPictureElement && claim(this, 'exit')) return Promise.resolve();
        return exit.call(this);
      };
      const sah = window.MediaSession && MediaSession.prototype.setActionHandler;
      if (sah) MediaSession.prototype.setActionHandler = function (action, handler) {
        if (action === 'enterpictureinpicture' && claim(document, 'auto')) return;
        return sah.call(this, action, handler);
      };
      // Subtitle files the player loads (by content type: their URLs often say nothing), for the Frame route.
      if (${IN_FRAME && embedReloads()}) {
        const SUB_CT = /(vtt|subrip|x-srt|x-ssa|x-ass)/i;
        const subFile = (url, ct) => { if (url && SUB_CT.test(ct || '')) document.dispatchEvent(new CustomEvent('vivaldi-fpip-subfile', { detail: String(url) })); };
        const f = window.fetch;
        if (f) window.fetch = function () {
          const p = f.apply(this, arguments);
          p.then((r) => subFile(r.url, r.headers.get('content-type')), () => {});
          return p;
        };
        const send = XMLHttpRequest.prototype.send;
        XMLHttpRequest.prototype.send = function () {
          this.addEventListener('load', () => { try { subFile(this.responseURL, this.getResponseHeader('content-type')); } catch (_) { /* ignore */ } });
          return send.apply(this, arguments);
        };
      }
    })();`;
    (document.head || document.documentElement).appendChild(s);
    s.remove();
    document.addEventListener('vivaldi-fpip-native', (e) => {
      // In a frame the site's own native PiP call goes through untouched, unless another way was chosen.
      if (!S.preferDocumentPip || !('documentPictureInPicture' in window) || isBlacklisted() || (IN_FRAME && S.embedMode === 'native')) return;
      if (e.detail === 'request') {
        const v = e.composedPath()[0];
        if (!v || v.tagName !== 'VIDEO') return;
        e.preventDefault();
        if ((!session || session.video !== v) && (!Mirror.source || Mirror.source.video !== v)) openPip(v);
      } else if (e.detail === 'exit') {
        if (session) { e.preventDefault(); session.close('toggle'); }
        else if (Mirror.source) { e.preventDefault(); Mirror.close(); }
      } else if (e.detail === 'auto') {
        // Keep our enterpictureinpicture handler; the site's would open native PiP.
        if (S.autoPip) e.preventDefault();
      }
    }, true);
  }

  // —— Player session: the PiP window ('pip') or the fullscreen browser window ('window') ——
  let session = null;
  let opening = false;

  class PlayerSession {
    static async open(video, auto) { // a <video> of this page, or a RemoteVideo
      // Size the window to the video's shape (no black bars), at the size the user last left a PiP window.
      const sc = window.screen;
      const size = fitSize(videoAspect(video) || 16 / 9, scaleCache || DEFAULT_SCALE,
        sc.availWidth * 0.9, sc.availHeight * 0.9);
      const win = await window.documentPictureInPicture.requestWindow({ width: size.w, height: size.h });
      const s = new PlayerSession('pip', win, video, auto);
      session = s;
      s.mount();
      return s;
    }

    // Move the tab into its own fullscreen window on the given screen (via the UI helper) and show the video
    // there with the same controls as the PiP window.
    static async openFullWindow(video, screenRect) {
      const s = new PlayerSession('window', window, video, false);
      session = s;
      s.mount();
      const r = await Helper.ask({ fpip: 'enterFullscreen', screen: screenRect });
      if (!r || !r.ok) {
        LOG('UI helper could not open the fullscreen window:', r && r.error);
        s.close('error');
        Hover.toast('Could not open a fullscreen window');
        return null;
      }
      s.uiState = { origWindowId: r.origWindowId, origIndex: r.origIndex };
      LOG('Fullscreen window opened on screen', JSON.stringify(screenRect));
      return s;
    }

    // A player frame reloaded inside the top page's PiP window (Frame route): the same controls, over the player.
    static openFrame(video) {
      const s = new PlayerSession('frame', window, video, false);
      session = s;
      s.mount();
      return s;
    }

    constructor(mode, win, video, auto) {
      this.mode = mode;
      this.win = win;
      this.doc = win.document;
      this.video = video;
      this.remote = video instanceof RemoteVideo;
      this.uiState = null;
      this.auto = auto;
      this.closeReason = null;
      this.restored = false;
      this.maximized = false;
      this.prevSize = null;
      this.seeking = false;
      this.loop = null;   // { a, b } while an A-B loop runs
      this.loopA = null;  // A set, waiting for B
      this.cleanup = [];
      this.captions = this.remote ? new RemoteCaptions(this, video) : new Captions(this, video);
      // Aspect fitting: resizes we make ourselves must not be "corrected" again.
      this.placing = false;
      this.fitting = false;
      this.selfResizeUntil = 0;
      this.fitToken = 0;
      this.lastContent = null;
      // Repeated seeks add up in the on-screen ripple (+10s, +20s, …).
      this.seekAcc = 0;
      this.seekAccDir = 0;
      this.seekAccAt = 0;
    }

    on(target, type, fn, opts) {
      target.addEventListener(type, fn, opts);
      this.cleanup.push(() => target.removeEventListener(type, fn, opts));
    }

    mount() {
      const { win, doc, video } = this;
      const wasPlaying = !video.paused;

      if (!this.remote) this.leavePlaceholder();
      this.buildUi();
      if (this.remote) {
        this.stage.appendChild(video.attach(doc));
      } else {
        // Move the real video element into the player. The browser's own video controls (controls attribute)
        // would show through ours on hover, so they're off while the video is in the player.
        this.hadControls = video.hasAttribute('controls');
        if (this.hadControls) video.removeAttribute('controls');
        patchPageContains();
        video.setAttribute('data-fpip-moved', '');
        this.stage.appendChild(video);
        if (wasPlaying && video.paused) video.play().catch(() => {});
      }

      this.bindEvents();
      this.updateAll();
      this.captions.set(this.captions.initialState());
      this.showUi();
      if (this.mode === 'pip') {
        this.lastContent = { w: win.innerWidth, h: win.innerHeight };
        LOG(this.remote ? 'Mirror opened' : 'Document PiP opened', this.auto ? '(auto)' : '');
        this.trackPlacement();
      }
    }

    // Left where the video was, so we can put it back exactly.
    leavePlaceholder() {
      const { video } = this;
      const r = video.getBoundingClientRect();
      const cs = getComputedStyle(video);
      const ph = this.placeholder = document.createElement('div');
      ph.className = 'vivaldi-fpip-placeholder';
      ph.style.cssText =
        `width:${r.width || video.offsetWidth}px;height:${r.height || video.offsetHeight}px;` +
        `position:${cs.position === 'absolute' ? 'absolute' : 'relative'};top:${cs.top};left:${cs.left};` +
        'background:#000;display:flex;align-items:center;justify-content:center;' +
        'color:#bbb;font:14px system-ui,sans-serif;';
      ph.textContent = this.mode === 'pip' ? 'This video is playing in picture-in-picture' : '';
      ph.addEventListener('click', () => this.close('back'));
      this.parent = video.parentNode;
      this.next = video.nextSibling;
      if (this.parent) this.parent.insertBefore(ph, video);
    }

    // The player UI: in the PiP document, or in a full-viewport overlay (shadow DOM). A mirror always uses the
    // overlay: this page can read its PiP window, but must not get at another site's picture.
    buildUi() {
      const { doc } = this;
      const style = doc.createElement('style');
      if (this.mode === 'pip') doc.title = document.title || location.hostname;
      if (this.mode === 'pip' && !this.remote) {
        style.textContent = PIP_CSS;
        doc.head.appendChild(style);
        this.root = doc.body;
        this.scope = doc;
      } else {
        this.host = doc.createElement('div');
        this.host.id = 'vivaldi-fpip-fullwindow';
        const shadow = this.host.attachShadow({ mode: 'closed' });
        style.textContent = PIP_CSS + OVERLAY_CSS + (this.mode === 'window' ? WINDOW_CSS : '');
        shadow.appendChild(style);
        this.root = doc.createElement('div');
        shadow.appendChild(this.root);
        this.scope = shadow;
        doc.documentElement.appendChild(this.host);
        // A fixed overlay can't cover the page's scrollbar: hide page scrolling while fullscreen.
        this.prevOverflow = doc.documentElement.style.getPropertyValue('overflow');
        this.prevOverflowPrio = doc.documentElement.style.getPropertyPriority('overflow');
        doc.documentElement.style.setProperty('overflow', 'hidden', 'important');
      }
      this.root.classList.add('fp-root');

      // Buttons carry their tooltip (label + shortcut) in data-tip / data-key; see showTip().
      const btn = (name, label, key, cls, onClick) =>
        h(doc, 'button', {
          class: cls || null, 'aria-label': label, 'data-tip': label, 'data-key': key || null,
          onclick: (e) => { e.stopPropagation(); e.currentTarget.blur(); this.hideTip(); onClick(); }
        }, icon(doc, name));

      this.stage = h(doc, 'div', { class: 'stage' });
      this.capEl = h(doc, 'div', { class: 'captions', 'aria-live': 'polite' });
      this.spinner = h(doc, 'div', { class: 'spinner', 'aria-hidden': 'true' });
      this.flashEl = h(doc, 'div', { class: 'flash', 'aria-hidden': 'true' }, icon(doc, 'play'));
      this.rippleL = h(doc, 'div', { class: 'ripple left', 'aria-hidden': 'true' }, icon(doc, 'rewind'), h(doc, 'span'));
      this.rippleR = h(doc, 'div', { class: 'ripple right', 'aria-hidden': 'true' }, icon(doc, 'forward'), h(doc, 'span'));
      this.mini = h(doc, 'div', { class: 'mini', 'aria-hidden': 'true' });
      this.osdFill = h(doc, 'i');
      this.osdLvl = h(doc, 'span', { class: 'lvl' }, this.osdFill);
      this.osdText = h(doc, 'span');
      this.osdEl = h(doc, 'div', { class: 'osd', role: 'status' }, icon(doc, 'volume'), this.osdText, this.osdLvl);
      this.tipEl = h(doc, 'div', { class: 'tip', 'aria-hidden': 'true' });
      this.titleEl = h(doc, 'div', { class: 'title' });

      this.btnPlay = btn('play', 'Play', 'Space', 'play', () => this.togglePlay());
      this.btnGear = btn('gear', 'Player settings', null, null, () => this.togglePanel(this.settingsPanel));
      this.btnLoop = btn('loop', 'A-B loop', 'L', 'loopbtn', () => this.cycleLoop());
      this.btnShot = btn('camera', 'Snapshot', 'S', 'shot', () => this.snapshot());
      this.btnMute = btn('volume', 'Mute', 'M', null, () => this.toggleMute());
      this.btnCC = btn('cc', 'Captions', 'C', 'cc', () => this.toggleCaptions());
      this.btnFs = btn('fullscreen', 'Fullscreen', 'F', null, () => this.toggleFullscreen());
      this.chip = h(doc, 'button', {
        class: 'chip', 'aria-label': 'Playback speed', 'data-tip': 'Playback speed', 'data-key': '[ ]',
        onclick: (e) => { e.stopPropagation(); e.currentTarget.blur(); this.hideTip(); this.togglePanel(this.speedPanel); }
      });
      this.loopEl = h(doc, 'div', { class: 'loop', hidden: true });
      this.timeEl = h(doc, 'button', { class: 'time', onclick: (e) => { e.stopPropagation(); e.currentTarget.blur(); this.onTimeClick(); } });
      this.volume = h(doc, 'input', { class: 'vol', type: 'range', min: 0, max: 1, step: 0.05, 'aria-label': 'Volume' });
      this.bufEl = h(doc, 'div', { class: 'buf' });
      this.hoverTime = h(doc, 'div', { class: 'hovertime' });
      this.seekEl = h(doc, 'div', { class: 'seek', role: 'slider', tabindex: 0, 'aria-label': 'Seek', 'aria-valuemin': 0, 'aria-valuemax': 100 },
        h(doc, 'div', { class: 'track' }, this.bufEl, this.loopEl, h(doc, 'div', { class: 'played' }), h(doc, 'div', { class: 'knob' })),
        this.hoverTime);

      // Same layout as PiP Plus in Firefox: title and window buttons on top; one floating bar with the timeline
      // over [time | back · play · forward | volume, speed, loop, snapshot, captions, fullscreen].
      this.btnBack = btn('replay', `Back ${S.seekInterval}s`, '←', 'skip', () => this.seek(-S.seekInterval));
      this.btnFwd = btn('replay', `Forward ${S.seekInterval}s`, '→', 'skip fwd', () => this.seek(S.seekInterval));
      if (this.mode === 'frame' || this.remote) this.btnFs.hidden = true; // Chromium has no fullscreen for a PiP window
      const ui = h(doc, 'div', { class: 'ui' },
        h(doc, 'div', { class: 'shade-top' }),
        h(doc, 'div', { class: 'shade-bottom' }),
        h(doc, 'div', { class: 'top' },
          this.titleEl,
          this.btnGear,
          btn('backToTab', 'Back to tab', null, null, () => this.close('back')),
          btn('close', 'Close', null, 'close', () => this.close('close'))),
        h(doc, 'div', { class: 'bar' },
          this.seekEl,
          h(doc, 'div', { class: 'row' },
            h(doc, 'div', { class: 'side' }, this.timeEl),
            h(doc, 'div', { class: 'mid' }, this.btnBack, this.btnPlay, this.btnFwd),
            h(doc, 'div', { class: 'side end' },
              h(doc, 'div', { class: 'vol-group' }, this.volume, this.btnMute),
              this.chip, this.btnLoop, this.btnShot, this.btnCC, this.btnFs))));

      this.speedPanel = this.buildSpeedPanel();
      this.settingsPanel = h(doc, 'div', { class: 'panel settings-panel', hidden: true, role: 'dialog', 'aria-label': 'Player settings' });
      this.renderSettings();

      this.root.append(this.stage, this.spinner, this.capEl, this.flashEl, this.rippleL, this.rippleR,
        ui, this.speedPanel, this.settingsPanel, this.mini, this.osdEl, this.tipEl);
      this.applyLook();
    }

    // Placement memory (UI helper): move this PiP window to where the user last left one, and keep track of the
    // monitor it's on so the helper can remember it when the window closes.
    screenRect() {
      try {
        const s = this.win.screen;
        return { left: s.availLeft, top: s.availTop, width: s.availWidth, height: s.availHeight };
      } catch (_) { return this.lastScreen || null; }
    }

    frame() {
      const { win } = this;
      return { dw: Math.max(0, win.outerWidth - win.innerWidth), dh: Math.max(0, win.outerHeight - win.innerHeight) };
    }

    async trackPlacement() {
      const { win } = this;
      this.lastScreen = this.screenRect();
      this.screenTimer = win.setInterval(() => { this.lastScreen = this.screenRect(); }, 1000);
      this.placing = true;
      let r = null;
      try {
        r = await Helper.ask({
          fpip: 'pipOpened', remember: S.rememberPlacement, aspect: videoAspect(this.video), frame: this.frame()
        }, 3000);
      } finally {
        this.placing = false;
        this.selfResizeUntil = Date.now() + 400;
      }
      if (this.restored) return;
      // Chromium may clamp the size it was given; make sure the window still has the video's shape.
      win.setTimeout(() => { if (this.canFit() && !this.aspectOk()) this.refitAspect(); }, 450);
      if (!r || !r.moved) return;
      // If the remembered monitor is gone, the window ends up on some other screen: put it bottom-right there.
      // The window's screen info updates a little after the move, so give it up to ~2 s to arrive.
      const want = r.screen;
      const same = (a) => a && Math.abs(a.left - want.left) < 2 && Math.abs(a.top - want.top) < 2 &&
        Math.abs(a.width - want.width) < 2;
      let tries = 0;
      const check = () => {
        if (this.restored) return;
        const now = this.screenRect();
        if (same(now)) return;
        if (++tries < 8) { win.setTimeout(check, 250); return; }
        LOG('Remembered monitor not available, resetting PiP position');
        Helper.ask({ fpip: 'pipReset', screen: now });
      };
      win.setTimeout(check, 250);
    }

    bindEvents() {
      const { win, doc, video } = this;
      const isPip = this.mode === 'pip';

      if (isPip) {
        this.on(win, 'pagehide', () => this.restore());
      } else {
        this.on(win, 'pagehide', () => this.close('navigate'));
      }
      this.on(win, 'resize', () => this.onResize());

      ['play', 'pause', 'ended'].forEach((t) => this.on(video, t, () => this.updatePlay()));
      ['timeupdate', 'durationchange', 'loadedmetadata', 'seeked'].forEach((t) => this.on(video, t, () => this.updateTime()));
      ['progress', 'durationchange', 'loadedmetadata'].forEach((t) => this.on(video, t, () => this.updateBuffered()));
      this.on(video, 'volumechange', () => this.updateVolume());
      this.on(video, 'ratechange', () => this.updateRate());
      this.on(video, 'loadedmetadata', () => this.updateTitle());
      // The video's shape can change while it plays (ad → film, quality switch): refit the window.
      this.on(video, 'resize', () => this.onVideoShape());
      this.on(video, 'loadedmetadata', () => this.onVideoShape());
      this.on(video, 'waiting', () => this.setBuffering(true));
      ['playing', 'canplay', 'pause', 'ended', 'emptied', 'seeked'].forEach((t) =>
        this.on(video, t, () => { if (t !== 'seeked' || video.readyState >= 3) this.setBuffering(false); }));
      if (video.textTracks) {
        // A native track showing up later replaces the subtitle bridge.
        this.on(video.textTracks, 'addtrack', () => { if (this.captions.core) this.captions.refresh(); this.updateCC(); });
        this.on(video.textTracks, 'removetrack', () => this.updateCC());
      }
      // A-B loop.
      this.on(video, 'timeupdate', () => {
        const l = this.loop;
        if (l && (video.currentTime >= l.b || video.currentTime < l.a - 1)) video.currentTime = l.a;
      });

      // Clicking anywhere outside an open panel (or its button) closes it.
      this.on(this.root, 'pointerdown', (e) => {
        this.swallowClick = false;
        if (!this.panelOpen()) return;
        const path = e.composedPath();
        if ([this.speedPanel, this.settingsPanel, this.chip, this.btnGear].some((n) => path.includes(n))) return;
        this.closePanels();
        this.swallowClick = true; // the click that follows only closed the panel
      }, true);

      // Seek bar: click or drag anywhere on it; a bubble shows the time under the pointer.
      const seekEnd = (e) => {
        if (!this.seeking) return;
        this.seeking = false;
        this.seekEl.classList.remove('drag');
        try { this.seekEl.releasePointerCapture(e.pointerId); } catch (_) { /* ignore */ }
        this.updateTime();
      };
      this.on(this.seekEl, 'pointerdown', (e) => {
        if (e.button !== 0) return;
        e.preventDefault();
        e.stopPropagation();
        this.hideTip();
        this.seeking = true;
        this.seekEl.classList.add('drag');
        try { this.seekEl.setPointerCapture(e.pointerId); } catch (_) { /* ignore */ }
        this.scrubTo(this.seekFrac(e));
      });
      this.on(this.seekEl, 'pointermove', (e) => {
        const f = this.seekFrac(e);
        this.showHoverTime(f);
        if (this.seeking) this.scrubTo(f);
      });
      this.on(this.seekEl, 'pointerup', seekEnd);
      this.on(this.seekEl, 'pointercancel', seekEnd);
      this.on(this.seekEl, 'click', (e) => e.stopPropagation());

      this.on(this.volume, 'input', () => {
        video.volume = Number(this.volume.value);
        video.muted = video.volume === 0;
      });
      this.on(this.volume, 'change', () => this.volume.blur());

      // Tooltips for the buttons (delegated).
      this.on(this.root, 'mouseover', (e) => {
        const b = e.target && e.target.closest && e.target.closest('[data-tip]');
        if (b && b !== this.tipFor) this.scheduleTip(b);
      });
      this.on(this.root, 'mouseout', (e) => {
        const b = e.target && e.target.closest && e.target.closest('[data-tip]');
        if (b && !b.contains(e.relatedTarget)) this.hideTip();
      });
      this.on(this.root, 'pointerdown', () => this.hideTip(), true);

      // Single click = play/pause, double click = fullscreen/maximize (or skip, on the left/right 30 %).
      this.clickTimer = 0;
      this.on(this.stage, 'click', (e) => {
        if (this.swallowClick) { this.swallowClick = false; return; }
        if (this.clickTimer) {
          win.clearTimeout(this.clickTimer);
          this.clickTimer = 0;
          const x = e.clientX / (this.root.clientWidth || win.innerWidth);
          if (S.dblSeek && (x < 0.3 || x > 0.7)) this.seek((x > 0.7 ? 1 : -1) * S.seekInterval);
          else this.toggleFullscreen();
          return;
        }
        this.clickTimer = win.setTimeout(() => { this.clickTimer = 0; this.togglePlay(); }, 230);
      });

      this.on(doc, 'mousemove', () => this.showUi(), true);
      this.on(doc.documentElement, 'mouseleave', () => {
        win.clearTimeout(this.hideTimer);
        this.hideTip();
        this.hideTimer = win.setTimeout(() => this.hideUi(), 400);
      });
      this.on(doc, 'fullscreenchange', () => this.updateFs());
      // In the page overlay, catch keys before the site's own player shortcuts do.
      this.on(isPip ? doc : win, 'keydown', (e) => this.onKey(e), !isPip);
      // Wheel: seek over the seek bar or with Shift, volume anywhere else (if enabled). Panels scroll normally.
      this.on(isPip && !this.remote ? doc : this.root, 'wheel', (e) => {
        const path = e.composedPath();
        if (path.includes(this.settingsPanel) || path.includes(this.speedPanel)) return;
        const up = (e.deltaY || e.deltaX) < 0;
        if ((path.includes(this.seekEl) || (e.shiftKey && S.wheel)) && !this.seekEl.hidden) {
          e.preventDefault();
          this.seek(up ? 5 : -5);
          return;
        }
        if (!S.wheel) return;
        e.preventDefault();
        this.setVolume(video.volume + (up ? 0.05 : -0.05));
      }, { passive: false });
    }

    onKey(e) {
      if (this.remote && !e.isTrusted) return; // keys made up by the page around the player
      const v = this.video;
      const consume = () => { e.preventDefault(); e.stopPropagation(); };
      if (e.key === 'Escape' && this.panelOpen()) { consume(); this.closePanels(); return; }
      // Keys typed into a panel control (sliders, selects) stay there.
      const t = this.host ? this.scope.activeElement : e.composedPath()[0]; // the path ends at our closed shadow root
      if (t && t.closest && t.closest('.panel') && /^(INPUT|SELECT)$/.test(t.tagName)) return;
      if ((e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey && e.key.startsWith('Arrow')) {
        consume();
        const [h0, v0] = this.currentCorner();
        this.snapCorner(e.key === 'ArrowLeft' ? 'l' : e.key === 'ArrowRight' ? 'r' : h0,
          e.key === 'ArrowUp' ? 't' : e.key === 'ArrowDown' ? 'b' : v0);
        return;
      }
      if (e.ctrlKey || e.altKey || e.metaKey) return;
      if (this.mode === 'window' && e.key === 'Escape') {
        consume();
        this.close('pip');
        return;
      }
      if (e.shiftKey && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) {
        consume();
        this.setOption('subLift', S.subLift + (e.key === 'ArrowUp' ? 2 : -2));
        this.toast(`Subtitle position ${S.subLift}`, { icon: 'cc' });
        return;
      }
      let showUi = true;
      switch (e.key) {
        case '[': this.changeRate(-1); showUi = false; break;
        case ']': this.changeRate(1); showUi = false; break;
        case '\\': this.setRate(1); showUi = false; break;
        case 'l': case 'L': this.cycleLoop(); break;
        case 's': case 'S': this.snapshot(); showUi = false; break;
        case ' ': case 'k': case 'K': this.togglePlay(); showUi = false; break;
        case 'ArrowLeft': this.seek(-S.seekInterval); showUi = false; break;
        case 'ArrowRight': this.seek(S.seekInterval); showUi = false; break;
        case 'ArrowUp': this.setVolume(v.volume + 0.1); showUi = false; break;
        case 'ArrowDown': this.setVolume(v.volume - 0.1); showUi = false; break;
        case 'm': case 'M': this.toggleMute(); showUi = false; break;
        case 'c': case 'C': this.toggleCaptions(); break;
        case 'f': case 'F': this.toggleFullscreen(); break;
        case 'z': case 'Z': this.toggleZoom(); showUi = false; break;
        case '<': this.changeRate(-1); showUi = false; break;
        case '>': this.changeRate(1); showUi = false; break;
        case ',': this.frameStep(-1); break;
        case '.': this.frameStep(1); break;
        case 'Home': this.jumpTo(0); break;
        case 'End': this.jumpTo(1); break;
        default:
          if (/^[0-9]$/.test(e.key) && !e.shiftKey) { this.jumpTo(Number(e.key) / 10); break; }
          return;
      }
      e.preventDefault();
      e.stopPropagation();
      if (showUi) this.showUi();
    }

    // —— Actions ——
    togglePlay() {
      const v = this.video;
      if (v.paused || v.ended) {
        v.play().catch(() => {});
        this.flash('play');
      } else {
        v.pause();
        this.flash('pause');
      }
    }

    // Seekable range [start, end] of the video (live streams have no finite duration).
    range() {
      const v = this.video;
      if (Number.isFinite(v.duration)) return [0, v.duration];
      if (v.seekable && v.seekable.length) return [v.seekable.start(0), v.seekable.end(v.seekable.length - 1)];
      return null;
    }

    seek(delta) {
      const v = this.video;
      const r = this.range();
      let t = v.currentTime + delta;
      if (r) t = clamp(t, r[0], r[1]);
      v.currentTime = Math.max(0, t);
      // Seeks in the same direction within a second add up: +10s, +20s, +30s…
      const now = Date.now();
      const dir = Math.sign(delta);
      this.seekAcc = dir === this.seekAccDir && now - this.seekAccAt < 1000 ? this.seekAcc + delta : delta;
      this.seekAccDir = dir;
      this.seekAccAt = now;
      const el = dir > 0 ? this.rippleR : this.rippleL;
      el.querySelector('span').textContent = `${dir > 0 ? '+' : '−'}${Math.abs(this.seekAcc)}s`;
      this.restartAnim(el, 'go');
    }

    jumpTo(frac) {
      const r = this.range();
      if (!r) return;
      this.video.currentTime = frac >= 1 ? Math.max(r[0], r[1] - 0.5) : r[0] + frac * (r[1] - r[0]);
      this.toast(frac >= 1 ? 'End' : `${Math.round(frac * 100)}%`, { icon: frac >= 0.5 ? 'forward' : 'rewind' });
    }

    // Frame-by-frame while paused (≈ one frame at 30 fps).
    frameStep(dir) {
      const v = this.video;
      if (!v.paused) { this.toast('Pause to step frames', { icon: 'pause' }); return; }
      const r = this.range();
      let t = v.currentTime + dir / 30;
      if (r) t = clamp(t, r[0], r[1]);
      v.currentTime = Math.max(0, t);
      this.toast(dir > 0 ? 'Next frame' : 'Previous frame', { icon: dir > 0 ? 'forward' : 'rewind' });
    }

    setVolume(val) {
      const v = this.video;
      v.volume = clamp(Math.round(val * 100) / 100, 0, 1);
      v.muted = v.volume === 0;
      this.toast(`${Math.round(v.volume * 100)}%`, { icon: volumeIcon(v), level: v.volume });
    }

    toggleMute() {
      const v = this.video;
      if (v.muted || v.volume === 0) {
        v.muted = false;
        if (v.volume === 0) v.volume = 0.5;
      } else {
        v.muted = true;
      }
      this.toast(v.muted ? 'Muted' : `${Math.round(v.volume * 100)}%`, { icon: volumeIcon(v), level: v.muted ? null : v.volume });
    }

    changeRate(dir) {
      const r = this.video.playbackRate;
      const next = dir > 0 ? RATES.find((x) => x > r + 1e-3) : RATES.slice().reverse().find((x) => x < r - 1e-3);
      if (next === undefined) { this.toast(`${fmtRate(r)}× (${dir > 0 ? 'max' : 'min'})`, { icon: 'speed' }); return; }
      this.setRate(next);
    }

    setRate(x) {
      this.video.playbackRate = x;
      const lo = RATES[0], hi = RATES[RATES.length - 1];
      this.toast(`Speed ${fmtRate(x)}×`, { icon: 'speed', level: (x - lo) / (hi - lo) });
    }

    // Zoom to fill: crop away bars that are part of the picture itself (e.g. a 21:9 film in a 16:9 file).
    toggleZoom() {
      this.setOption('fit', S.fit === 'contain' ? 'cover' : 'contain');
      this.toast(S.fit === 'contain' ? 'Zoom: fit' : 'Zoom: fill', { icon: 'zoom' });
    }

    // While the picture is cropped, stretched or zoomed, the user may give the window any shape.
    get zoomFill() {
      return S.fit !== 'contain' || S.zoom !== 100;
    }

    // —— PiP Plus additions: A-B loop, snapshot, window snapping and size presets ——
    cycleLoop() {
      const v = this.video;
      if (!Number.isFinite(v.duration)) { this.toast('A-B loop needs a seekable video', { icon: 'loop' }); return; }
      if (this.loop) {
        this.loop = null;
        this.toast('Loop off', { icon: 'loop' });
      } else if (this.loopA === null) {
        this.loopA = v.currentTime;
        this.toast(`Loop start A = ${fmtTime(v.currentTime)}`, { icon: 'loop' });
      } else {
        let a = this.loopA, b = v.currentTime;
        if (b < a) [a, b] = [b, a];
        if (b - a < 0.5) b = a + 0.5;
        this.loop = { a, b };
        this.loopA = null;
        this.toast(`Looping ${fmtTime(a)} – ${fmtTime(b)}`, { icon: 'loop' });
      }
      this.updateLoop();
    }

    updateLoop() {
      const d = this.video.duration;
      const l = this.loop || (this.loopA !== null ? { a: this.loopA, b: this.loopA } : null);
      this.loopEl.hidden = !(l && Number.isFinite(d) && d > 0);
      if (!this.loopEl.hidden) {
        this.loopEl.style.left = `${(l.a / d) * 100}%`;
        this.loopEl.style.width = `${((l.b - l.a) / d) * 100}%`;
      }
      this.btnLoop.classList.toggle('on', !!this.loop);
      this.btnLoop.classList.toggle('a', !this.loop && this.loopA !== null);
      this.setTip(this.btnLoop, this.loop ? 'Loop off' : this.loopA !== null ? 'Set loop end B' : 'Set loop start A', 'L');
    }

    // Copy the current frame to the clipboard and save it as a PNG (Downloads). Cross-origin and DRM video
    // taint the canvas, so there's nothing to read there.
    async snapshot() {
      const v = this.video;
      if (!(v.videoWidth > 0)) { this.toast('No picture to capture yet', { icon: 'camera' }); return; }
      const c = this.doc.createElement('canvas');
      c.width = v.videoWidth;
      c.height = v.videoHeight;
      let blob = null;
      try {
        c.getContext('2d').drawImage(this.remote ? v.view : v, 0, 0, c.width, c.height);
        blob = await new Promise((res, rej) => { try { c.toBlob(res, 'image/png'); } catch (e) { rej(e); } });
      } catch (e) { LOG('snapshot:', e && e.message); }
      if (!blob) { this.toast('Snapshot unavailable for this video', { icon: 'camera' }); return; }
      const stamp = new Date().toISOString().replace(/[:T]/g, '-').slice(0, 19);
      const name = `PiP ${location.hostname.replace(/[^\w.-]+/g, '_') || 'video'} ${stamp} @${fmtTime(v.currentTime).replace(/:/g, '-')}.png`;
      let copied = false;
      try {
        await this.win.navigator.clipboard.write([new this.win.ClipboardItem({ 'image/png': blob })]);
        copied = true;
      } catch (e) { LOG('snapshot clipboard:', e && e.message); }
      const url = URL.createObjectURL(blob);
      const a = h(this.doc, 'a', { href: url, download: name });
      this.root.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 10000);
      this.toast(copied ? 'Snapshot copied + saved' : 'Snapshot saved', { icon: 'camera' });
    }

    currentCorner() {
      const { win } = this;
      const s = win.screen;
      const cx = win.screenX + win.outerWidth / 2, cy = win.screenY + win.outerHeight / 2;
      return [cx < s.availLeft + s.availWidth / 2 ? 'l' : 'r', cy < s.availTop + s.availHeight / 2 ? 't' : 'b'];
    }

    // Pages can't move a PiP window themselves; the UI helper does it.
    async snapCorner(hc, vc) {
      if (this.mode !== 'pip') return;
      const r = await Helper.ask({ fpip: 'pipMove', h: hc, v: vc, screen: this.screenRect() }, 2000);
      if (!r || !r.ok) this.toast('Snapping needs the UI helper', { icon: 'pip' });
    }

    // Window width as a share of the screen, in the video's shape; the helper keeps it in its corner.
    async sizePreset(frac) {
      if (this.mode !== 'pip') return;
      const { win } = this;
      const ar = videoAspect(this.video) || win.innerWidth / win.innerHeight;
      const sc = win.screen;
      const size = fitSize(ar, Math.sqrt((sc.availWidth * frac) ** 2 / ar), sc.availWidth * 0.9, sc.availHeight * 0.9);
      if (await this.resizeContent(size.w, size.h)) {
        win.setTimeout(() => { this.lastContent = { w: win.innerWidth, h: win.innerHeight }; this.saveScale(); }, 300);
      }
    }

    // —— Panels ——
    panelOpen() {
      return !!(this.speedPanel && (!this.speedPanel.hidden || !this.settingsPanel.hidden));
    }

    togglePanel(panel, force) {
      const show = force ?? panel.hidden;
      this.speedPanel.hidden = this.settingsPanel.hidden = true;
      panel.hidden = !show;
      this.chip.classList.toggle('open', !this.speedPanel.hidden);
      this.btnGear.classList.toggle('open', !this.settingsPanel.hidden);
      this.hideTip();
      if (show) {
        if (panel === this.settingsPanel) this.renderSettings();
        this.updateRate();
        this.showUi();
      } else {
        this.showUi();
      }
    }

    closePanels() {
      if (!this.panelOpen()) return;
      this.togglePanel(this.speedPanel, false);
    }

    buildSpeedPanel() {
      const d = this.doc;
      this.speedVal = h(d, 'span', { class: 'acc' });
      this.speedRange = h(d, 'input', { type: 'range', min: 0.25, max: 3, step: 0.05, 'aria-label': 'Playback speed' });
      this.speedRange.addEventListener('input', () => { this.video.playbackRate = Number(this.speedRange.value); });
      this.speedChips = RATES.map((r) => h(d, 'button', { text: `${fmtRate(r)}×`, onclick: () => this.setRate(r) }));
      return h(d, 'div', { class: 'panel speed-panel', hidden: true, role: 'dialog', 'aria-label': 'Playback speed' },
        h(d, 'div', { class: 'head' }, h(d, 'span', { text: 'Speed' }), this.speedVal),
        h(d, 'div', { class: 'prow' }, this.speedRange),
        h(d, 'div', { class: 'chips' }, this.speedChips),
        h(d, 'span', { class: 'note', text: '[ ] step · \\ resets' }));
    }

    // Store one option, apply it to this player and save it (other tabs follow via chrome.storage.onChanged).
    setOption(key, value) {
      S = normalize({ ...S, [key]: value });
      Store.set(SETTINGS_KEY, S);
      this.applyLook(key);
      if (!this.settingsPanel.hidden) this.renderSettings();
    }

    // Settings → this player (look, buttons, subtitles, fit).
    applyLook(key) {
      const r = this.root;
      r.style.setProperty('--accent', S.accent);
      r.style.setProperty('--fit', S.fit);
      r.style.setProperty('--zoom', String(S.zoom / 100));
      r.style.setProperty('--sub-size', String(S.subSize / 100));
      r.style.setProperty('--sub-bg', String(S.subBg / 100));
      r.style.setProperty('--sub-lift', String(S.subLift));
      r.style.setProperty('--sub-color', S.subColor);
      r.style.setProperty('--sub-font', S.subFont);
      r.classList.toggle('compact', S.compact);
      r.classList.toggle('notitle', !S.showTitle);
      this.chip.hidden = !S.speedBtn;
      this.btnLoop.hidden = !S.loopBtn;
      this.btnShot.hidden = !S.snapshotBtn;
      if (!S.loopBtn && (this.loop || this.loopA !== null)) { this.loop = null; this.loopA = null; this.updateLoop(); }
      this.setTip(this.btnBack, `Back ${S.seekInterval}s`, '←');
      this.setTip(this.btnFwd, `Forward ${S.seekInterval}s`, '→');
      if (key === 'subOffset') this.captions.setOffset(S.subOffset);
      if (key === 'subsBridge') this.captions.refresh();
      if ((key === 'fit' || key === 'zoom') && this.canFit() && !this.aspectOk()) this.refitAspect();
    }

    // The gear panel (port of PiP Plus's settings.sys.mjs). Rebuilt on open and after each change.
    renderSettings() {
      const d = this.doc;
      const p = this.settingsPanel;
      const keepScroll = p.scrollTop;
      const sec = (title, ...rows) => h(d, 'section', null, h(d, 'h4', { text: title }), ...rows);
      // Only checkbox rows are <label>s: a label would forward clicks on its text to the first button inside.
      const row = (label, ...kids) => h(d, 'div', { class: 'prow' }, h(d, 'span', { class: 'lbl', text: label }), ...kids);
      const toggle = (label, key) => {
        const inp = h(d, 'input', { type: 'checkbox' });
        inp.checked = S[key];
        inp.addEventListener('change', () => this.setOption(key, inp.checked));
        return h(d, 'label', { class: 'prow' }, h(d, 'span', { class: 'lbl', text: label }), inp);
      };
      const slider = (label, key, unit = '') => {
        const s = SCHEMA[key];
        const inp = h(d, 'input', { type: 'range', min: s.min, max: s.max, step: s.step });
        inp.value = String(S[key]);
        const val = h(d, 'span', { class: 'val', text: `${S[key]}${unit}` });
        inp.addEventListener('input', () => { val.textContent = `${inp.value}${unit}`; });
        inp.addEventListener('change', () => this.setOption(key, Number(inp.value)));
        return row(label, inp, val);
      };
      const segmented = (label, key, options) => row(label, h(d, 'span', { class: 'seg' }, options.map(([v, text]) =>
        h(d, 'button', { class: S[key] === v ? 'on' : null, text, onclick: (e) => { e.preventDefault(); this.setOption(key, v); } }))));
      const swatches = (label, key, colors) => row(label, h(d, 'span', { class: 'swatches' }, colors.map((c) =>
        h(d, 'button', { class: S[key] === c ? 'on' : null, 'aria-label': c, style: `background:${c}`,
          onclick: (e) => { e.preventDefault(); this.setOption(key, c); } }))));
      const font = h(d, 'select', { 'aria-label': 'Subtitle font' }, FONTS.map(([v, text]) => h(d, 'option', { value: v, text })));
      font.value = S.subFont;
      font.addEventListener('change', () => this.setOption('subFont', font.value));
      const offset = slider('Sync offset (ms)', 'subOffset');
      const pip = this.mode === 'pip';

      p.replaceChildren(
        sec('Subtitles',
          toggle('Page subtitles in PiP', 'subsBridge'),
          slider('Size', 'subSize', '%'),
          slider('Background', 'subBg', '%'),
          slider('Raise', 'subLift'),
          offset,
          h(d, 'span', { class: 'note', text: 'Offset applies when the subtitle file could be read.' }),
          row('Font', font),
          swatches('Color', 'subColor', SUB_COLORS)),
        sec('Video',
          segmented('Fit', 'fit', [['contain', 'Fit'], ['cover', 'Fill'], ['fill', 'Stretch']]),
          slider('Zoom', 'zoom', '%')),
        sec('Controls',
          segmented('Skip', 'seekInterval', SKIPS.map((s) => [s, `${s}s`])),
          toggle('Wheel = volume', 'wheel'),
          h(d, 'span', { class: 'note', text: 'Shift+wheel seeks 5 s.' }),
          toggle('Double-click sides to skip', 'dblSeek'),
          toggle('Compact controls', 'compact'),
          toggle('Show page title', 'showTitle'),
          toggle('Speed button', 'speedBtn'),
          toggle('A-B loop button', 'loopBtn'),
          toggle('Snapshot button', 'snapshotBtn')),
        pip ? sec('Window',
          row('Snap', h(d, 'span', { class: 'snapgrid' }, [['t', 'l'], ['t', 'r'], ['b', 'l'], ['b', 'r']].map(([vc, hc]) =>
            h(d, 'button', { 'aria-label': `Snap ${vc === 't' ? 'top' : 'bottom'} ${hc === 'l' ? 'left' : 'right'}`,
              onclick: (e) => { e.preventDefault(); this.snapCorner(hc, vc); } })))),
          row('Size', h(d, 'span', { class: 'seg' }, SIZE_PRESETS.map(([text, f]) =>
            h(d, 'button', { text, onclick: (e) => { e.preventDefault(); this.sizePreset(f); } })))),
          h(d, 'span', { class: 'note', text: 'Ctrl+Arrows snap to edges. Needs the UI helper.' })) : null,
        sec('Look', swatches('Accent', 'accent', ACCENTS)),
        h(d, 'div', { class: 'foot' },
          h(d, 'button', { text: 'Reset', onclick: () => {
            const keep = {};
            for (const k of ['autoPip', 'exitOnReturn', 'requireAudio', 'autoDelay', 'preferDocumentPip', 'embedMode', 'rememberPlacement',
              'pauseOnClose', 'captionsOnByDefault', 'minDuration', 'minWidth', 'minHeight', 'position', 'opacity',
              'shortcut', 'blacklist']) keep[k] = S[k];
            S = normalize(keep);
            Store.set(SETTINGS_KEY, S);
            this.applyLook('subOffset');
            this.captions.refresh();
            this.renderSettings();
          } })),
        h(d, 'span', { class: 'note', text: 'Keys: ←/→ skip · [ ] speed · \\ 1× · L loop · S snapshot · C subtitles · ' +
          'Z fill · F fullscreen · Shift+↑/↓ raise subtitles. Auto-PiP, blacklist and the hover button: right-click the ' +
          'PiP button on the page.' }));
      p.scrollTop = keepScroll;
    }

    toggleCaptions() {
      this.captions.set(!this.captions.on, { user: true });
      this.toast(this.captions.on ? 'Captions on' : 'Captions off', { icon: 'cc' });
    }

    onTimeClick() {
      const v = this.video;
      if (!Number.isFinite(v.duration)) {
        const r = this.range();
        if (r && this.liveBehind()) { v.currentTime = Math.max(r[0], r[1] - 1); this.toast('Live', { icon: 'forward' }); }
        return;
      }
      uiPrefs.remaining = !uiPrefs.remaining;
      Store.set(UI_KEY, uiPrefs);
      this.updateTime();
    }

    // Chromium refuses fullscreen inside a document PiP window ("Fullscreen is not supported"), even via
    // chrome.windows, and caps the window at roughly half the screen. So, like Firefox/Yandex, "fullscreen" opens
    // the video fullscreen on the monitor the PiP window is on: the UI helper moves the tab into its own
    // fullscreen window there, and the video fills it with these same controls. Pressing it again (or Esc)
    // sends the tab back where it was and the video drops back into PiP.
    // Without the helper: maximize the PiP window as far as the browser allows.
    async toggleFullscreen() {
      const { doc, win } = this;
      if (this.mode === 'window') return this.close('pip');
      if (this.mode === 'frame' || this.remote) return;
      if (doc.fullscreenElement) {
        await doc.exitFullscreen().catch(() => {});
        return this.updateFs();
      }
      if (this.maximized) return this.restoreSize();

      if (await Helper.available()) {
        const sc = win.screen;
        const rect = { left: sc.availLeft, top: sc.availTop, width: sc.availWidth, height: sc.availHeight };
        const v = this.video;
        this.close('fullscreen');
        PlayerSession.openFullWindow(v, rect);
        return;
      }

      this.prevSize = { w: win.outerWidth, h: win.outerHeight };
      try {
        win.resizeTo(win.screen.availWidth, win.screen.availHeight);
        this.maximized = true;
        this.toast('Maximized — install the UI helper for real fullscreen', { icon: 'fullscreen' });
      } catch (e) {
        this.prevSize = null;
        this.toast('Could not resize the PiP window', { icon: 'fullscreen' });
        LOG('resizeTo failed:', e && e.message);
      }
      this.updateFs();
    }

    restoreSize() {
      if (this.prevSize) {
        try { this.win.resizeTo(this.prevSize.w, this.prevSize.h); } catch (_) { /* ignore */ }
      }
      this.prevSize = null;
      this.maximized = false;
      this.updateFs();
    }

    // —— Aspect fitting (PiP window only) ——
    canFit() {
      return this.mode === 'pip' && !this.restored && !this.maximized && !this.zoomFill && !this.doc.fullscreenElement &&
        !!videoAspect(this.video);
    }

    // Does a w×h content area match the video's shape (within 1%, or 2 px for small windows)?
    aspectOk(w = this.win.innerWidth, h = this.win.innerHeight) {
      const ar = videoAspect(this.video);
      if (!ar || !w || !h) return true;
      return Math.abs(w / h - ar) / ar <= 0.01 || Math.abs(w - h * ar) <= 2 || Math.abs(h - w / ar) <= 2;
    }

    // Resize the PiP window's content area. The UI helper does it without a user gesture (and keeps the window
    // in its corner); window.resizeTo is the fallback.
    async resizeContent(w, h) {
      const { win } = this;
      const f = this.frame();
      const width = Math.round(w + f.dw), height = Math.round(h + f.dh);
      this.selfResizeUntil = Date.now() + 1500;
      let ok = false;
      if (Helper.present !== false || await Helper.available()) {
        const r = await Helper.ask({ fpip: 'pipResize', width, height, screen: this.screenRect() }, 2000);
        ok = !!(r && r.ok);
      }
      if (!ok) { try { win.resizeTo(width, height); ok = true; } catch (_) { /* needs a user gesture */ } }
      this.selfResizeUntil = Date.now() + 700;
      return ok;
    }

    // Give the window the video's shape at about the area of `target` (content px). If Chromium clamps the size
    // (it caps PiP windows), shrink into what it allowed — at most twice, so it can never loop.
    async fitAspect(target) {
      if (!this.canFit()) return;
      const { win } = this;
      const token = ++this.fitToken;
      const ar = videoAspect(this.video);
      const sc = win.screen;
      let want = fitSize(ar, Math.sqrt(target.w * target.h), sc.availWidth * 0.9, sc.availHeight * 0.9);
      this.fitting = true;
      try {
        for (let i = 0; i < 3; i++) {
          if (Math.abs(win.innerWidth - want.w) <= 1 && Math.abs(win.innerHeight - want.h) <= 1) break;
          if (!(await this.resizeContent(want.w, want.h))) break;
          await new Promise((r) => win.setTimeout(r, 250));
          if (token !== this.fitToken || !this.canFit()) return;
          const w = win.innerWidth, h = win.innerHeight;
          if (this.aspectOk(w, h)) break;
          want = { w: Math.round(Math.min(w, h * ar)), h: Math.round(Math.min(h, w / ar)) };
        }
      } finally {
        if (token === this.fitToken) this.fitting = false;
      }
      this.lastContent = { w: win.innerWidth, h: win.innerHeight };
      this.saveScale();
    }

    refitAspect() {
      this.fitAspect({ w: this.win.innerWidth, h: this.win.innerHeight });
    }

    onVideoShape() {
      if (this.mode !== 'pip') return;
      this.win.clearTimeout(this.shapeTimer);
      this.shapeTimer = this.win.setTimeout(() => {
        if (this.canFit() && !this.placing && !this.aspectOk()) this.refitAspect();
      }, 200);
    }

    saveScale(w = this.win.innerWidth, h = this.win.innerHeight) {
      const s = validScale({ w, h });
      if (s) { scaleCache = s; Store.set(SIZE_KEY, { s }); }
    }

    // —— UI state ——
    showUi() {
      const { win } = this;
      this.root.classList.add('show-ui');
      win.clearTimeout(this.hideTimer);
      this.hideTimer = win.setTimeout(() => this.hideUi(), CONTROLS_HIDE_MS);
    }

    hideUi() {
      if (this.video.paused || this.seeking || this.panelOpen()) return;
      if (this.scope.querySelector('.top button:hover, .bar:hover')) {
        this.hideTimer = this.win.setTimeout(() => this.hideUi(), CONTROLS_HIDE_MS);
        return;
      }
      this.hideTip();
      this.root.classList.remove('show-ui');
    }

    // On-screen display: a frosted pill at the top with an icon, text and an optional level bar.
    toast(text, { icon: name = 'cc', level = null } = {}) { // without an icon: the caption messages (Captions class)
      if (!this.osdEl) return;
      setIcon(this.osdEl, ICONS[name] ? name : 'pip');
      this.osdText.textContent = text;
      const showLevel = typeof level === 'number' && Number.isFinite(level);
      this.osdLvl.hidden = !showLevel;
      if (showLevel) this.osdFill.style.width = `${Math.round(clamp(level, 0, 1) * 100)}%`;
      this.osdEl.classList.add('show');
      this.win.clearTimeout(this.toastTimer);
      this.toastTimer = this.win.setTimeout(() => this.osdEl.classList.remove('show'), 1300);
    }

    // Play/pause feedback: a big icon that grows and fades in the middle (or a press on the visible button).
    flash(name) {
      if (this.root.classList.contains('show-ui')) {
        this.restartAnim(this.btnPlay, 'pulse');
        return;
      }
      setIcon(this.flashEl, name);
      this.restartAnim(this.flashEl, 'go');
    }

    restartAnim(el, cls) {
      el.classList.remove(cls);
      void el.offsetWidth; // restart the CSS animation
      el.classList.add(cls);
    }

    setBuffering(on) {
      this.win.clearTimeout(this.bufTimer);
      if (on) this.bufTimer = this.win.setTimeout(() => this.root.classList.add('buffering'), 300);
      else this.root.classList.remove('buffering');
    }

    scheduleTip(b) {
      this.hideTip();
      this.tipFor = b;
      this.tipTimer = this.win.setTimeout(() => this.showTip(b), 450);
    }

    showTip(b) {
      if (!b.isConnected || !this.root.classList.contains('show-ui')) return;
      const { doc, win } = this;
      const key = b.getAttribute('data-key');
      this.tipEl.replaceChildren(h(doc, 'span', { text: b.getAttribute('data-tip') }), key ? h(doc, 'kbd', { text: key }) : null);
      const r = b.getBoundingClientRect();
      const t = this.tipEl;
      const tw = t.offsetWidth, th = t.offsetHeight;
      const below = r.top + r.height / 2 < win.innerHeight / 2;
      t.style.left = `${Math.round(clamp(r.left + r.width / 2 - tw / 2, 4, Math.max(4, win.innerWidth - tw - 4)))}px`;
      t.style.top = `${Math.round(below ? r.bottom + 6 : r.top - th - 6)}px`;
      t.classList.add('show');
    }

    hideTip() {
      this.win.clearTimeout(this.tipTimer);
      this.tipFor = null;
      if (this.tipEl) this.tipEl.classList.remove('show');
    }

    seekFrac(e) {
      const r = this.seekEl.getBoundingClientRect();
      return r.width ? clamp((e.clientX - r.left) / r.width, 0, 1) : 0;
    }

    scrubTo(f) {
      const v = this.video;
      if (!Number.isFinite(v.duration)) return;
      v.currentTime = f * v.duration;
      this.setP(f);
      this.renderTime(f * v.duration);
      this.showHoverTime(f);
    }

    showHoverTime(f) {
      const d = this.video.duration;
      if (!Number.isFinite(d)) return;
      this.hoverTime.textContent = fmtTime(f * d);
      const w = this.seekEl.clientWidth;
      const hw = this.hoverTime.offsetWidth;
      this.hoverTime.style.left = `${Math.round(clamp(f * w, hw / 2, Math.max(hw / 2, w - hw / 2)))}px`;
    }

    setP(f) {
      this.root.style.setProperty('--p', String(clamp(f, 0, 1)));
      this.seekEl.setAttribute('aria-valuenow', String(Math.round(f * 100)));
    }

    setTip(el, label, key) {
      el.setAttribute('data-tip', label);
      el.setAttribute('aria-label', label);
      if (key) el.setAttribute('data-key', key); else el.removeAttribute('data-key');
      if (this.tipFor === el && this.tipEl.classList.contains('show')) this.showTip(el);
    }

    updateAll() {
      this.updatePlay();
      this.updateTime();
      this.updateBuffered();
      this.updateVolume();
      this.updateRate();
      this.updateCC();
      this.updateFs();
      this.updateTitle();
    }

    updatePlay() {
      const v = this.video;
      const paused = v.paused || v.ended;
      const name = v.ended ? 'replay' : paused ? 'play' : 'pause';
      const label = v.ended ? 'Replay' : paused ? 'Play' : 'Pause';
      setIcon(this.btnPlay, name);
      this.setTip(this.btnPlay, label, 'Space');
      this.root.classList.toggle('paused', paused);
      if (paused) {
        this.root.classList.add('show-ui');
        this.win.clearTimeout(this.hideTimer);
      } else if (this.root.classList.contains('show-ui')) {
        // Resumed: let the controls fade out as usual rather than popping them up.
        this.win.clearTimeout(this.hideTimer);
        this.hideTimer = this.win.setTimeout(() => this.hideUi(), CONTROLS_HIDE_MS);
      }
    }

    liveBehind() {
      const v = this.video;
      const s = v.seekable;
      return !!(s && s.length && s.end(s.length - 1) - v.currentTime > 10);
    }

    updateTime() {
      const v = this.video;
      const live = !Number.isFinite(v.duration);
      this.root.classList.toggle('live', live);
      this.seekEl.hidden = live;
      if (live) {
        const behind = this.liveBehind();
        this.timeEl.className = `time live${behind ? ' behind' : ''}`;
        this.timeEl.textContent = behind ? 'Go live' : 'LIVE';
        this.setTip(this.timeEl, behind ? 'Jump to live' : 'Live stream', null);
        return;
      }
      if (!this.seeking) {
        this.setP(v.duration ? v.currentTime / v.duration : 0);
        this.renderTime(v.currentTime);
      }
    }

    renderTime(t) {
      const d = this.video.duration;
      this.timeEl.className = 'time';
      this.timeEl.replaceChildren(
        uiPrefs.remaining ? `-${fmtTime(d - t)}` : fmtTime(t),
        h(this.doc, 'span', { class: 'dur', text: `/ ${fmtTime(d)}` }));
      const label = uiPrefs.remaining ? 'Show elapsed time' : 'Show remaining time';
      if (this.timeEl.getAttribute('data-tip') !== label) this.setTip(this.timeEl, label, null);
    }

    updateBuffered() {
      const v = this.video;
      const d = v.duration;
      if (!Number.isFinite(d) || !d || !v.buffered) { this.bufEl.style.background = 'none'; return; }
      const fill = 'rgba(255,255,255,.38)';
      const stops = [];
      for (let i = 0; i < v.buffered.length; i++) {
        const a = ((v.buffered.start(i) / d) * 100).toFixed(2);
        const b = ((v.buffered.end(i) / d) * 100).toFixed(2);
        stops.push(`transparent ${a}%, ${fill} ${a}%, ${fill} ${b}%, transparent ${b}%`);
      }
      this.bufEl.style.background = stops.length ? `linear-gradient(to right, ${stops.join(', ')})` : 'none';
    }

    updateVolume() {
      const v = this.video;
      const silent = v.muted || v.volume === 0;
      setIcon(this.btnMute, volumeIcon(v));
      this.setTip(this.btnMute, silent ? 'Unmute' : 'Mute', 'M');
      this.volume.value = String(silent ? 0 : v.volume);
      this.volume.style.setProperty('--v', String(silent ? 0 : v.volume));
    }

    updateRate() {
      const r = this.video.playbackRate;
      this.chip.classList.toggle('changed', Math.abs(r - 1) > 1e-3);
      this.chip.textContent = `${fmtRate(r)}×`;
      if (!this.speedPanel) return;
      this.speedVal.textContent = `${fmtRate(r)}×`;
      if (this.scope.activeElement !== this.speedRange) this.speedRange.value = String(r);
      this.speedChips.forEach((c, i) => c.classList.toggle('on', Math.abs(RATES[i] - r) < 1e-3));
    }

    updateTitle() {
      let t = '';
      try {
        const md = navigator.mediaSession && navigator.mediaSession.metadata;
        t = (md && md.title) || '';
      } catch (_) { /* ignore */ }
      t = t || this.video.getAttribute('title') || document.title || location.hostname;
      this.titleEl.textContent = t.trim();
    }

    updateCC() {
      if (!this.btnCC) return;
      const avail = this.captions.available();
      this.btnCC.classList.toggle('on', this.captions.on);
      this.btnCC.classList.toggle('unavailable', !avail);
      this.setTip(this.btnCC, avail ? `Captions ${this.captions.on ? 'on' : 'off'}` : 'No captions found', 'C');
    }

    updateFs() {
      const active = this.mode === 'window' || !!this.doc.fullscreenElement || this.maximized;
      setIcon(this.btnFs, active ? 'fullscreenExit' : 'fullscreen');
      this.setTip(this.btnFs, this.mode === 'window' ? 'Back to picture-in-picture'
        : active ? 'Restore size' : 'Fullscreen on this monitor', this.mode === 'window' ? 'F / Esc' : 'F');
    }

    // Manual resize: once it settles, snap the window back to the video's shape, keeping the side the user
    // dragged most. Resizes we make ourselves are skipped, so this never fights itself.
    onResize() {
      if (this.mode !== 'pip') return;
      this.hideTip();
      this.win.clearTimeout(this.sizeTimer);
      this.sizeTimer = this.win.setTimeout(() => this.settleResize(), 350);
    }

    settleResize() {
      const { win, doc } = this;
      if (this.restored || this.maximized || doc.fullscreenElement) return;
      const w = win.innerWidth, h = win.innerHeight;
      if (!w || !h) return;
      const prev = this.lastContent;
      const ours = this.placing || this.fitting || Date.now() < this.selfResizeUntil;
      this.lastContent = { w, h };
      if (ours) return;
      const ar = videoAspect(this.video);
      if (ar && this.canFit() && !this.aspectOk(w, h)) {
        const keepW = !prev || Math.abs(w - prev.w) >= Math.abs(h - prev.h);
        this.fitAspect(keepW ? { w, h: w / ar } : { w: h * ar, h });
        return;
      }
      this.saveScale(w, h);
    }

    // —— Closing ——
    close(reason) {
      if (this.closeReason === null) this.closeReason = reason;
      if (this.mode === 'frame') {
        if (this.restored) return;
        const state = Frame.state(this.video);
        if (reason === 'close') state.playing = false;
        this.restore();
        // The top page closes its PiP window and moves this frame back (it reloads and resumes from `state`).
        if (reason !== 'navigate') Frame.post({ type: 'close', back: reason === 'back', state });
        return;
      }
      if (this.mode === 'window') {
        if (this.restored) return;
        this.restore();
        // Send the tab back to where it came from. Unless it's "back to tab", it returns as a background tab, so
        // Chromium's auto-PiP picks the (still playing) video up again.
        if (this.uiState) {
          const back = reason === 'back';
          if (back) Auto.suppressUntil = Date.now() + 2500; // don't flash PiP up while the tab is being activated
          Helper.ask({ fpip: 'exitFullscreen', ...this.uiState }).then((r) => {
            if (!r || !r.ok) LOG('UI helper could not move the tab back:', r && r.error);
            if (back) setTimeout(() => Helper.ask({ fpip: 'activateTab' }), 300);
          });
        }
        return;
      }
      if (reason === 'back') { try { window.focus(); } catch (_) { /* ignore */ } }
      try { this.win.close(); } catch (_) { /* ignore */ }
      this.restore();
    }

    restore() {
      if (this.restored) return;
      this.restored = true;
      const v = this.video;
      const playing = !v.paused && !v.ended;
      if (this.mode === 'pip') {
        if (this.screenTimer) { try { this.win.clearInterval(this.screenTimer); } catch (_) { /* window gone */ } }
        const cur = this.screenRect();
        const scr = cur && cur.width > 100 ? cur : this.lastScreen;
        Helper.ask({ fpip: 'pipClosed', remember: S.rememberPlacement, screen: scr, content: this.lastContent }, 3000);
      }
      try { [this.tipTimer, this.bufTimer, this.shapeTimer, this.sizeTimer, this.toastTimer].forEach((t) => this.win.clearTimeout(t)); } catch (_) { /* window gone */ }
      this.fitToken++;

      this.captions.teardown();
      this.cleanup.forEach((fn) => { try { fn(); } catch (_) { /* ignore */ } });
      this.cleanup = [];

      if (this.hadControls) v.setAttribute('controls', '');
      if (this.remote) {
        // The player never left its page: only tell it (below) to stop sending.
      } else if (this.placeholder.isConnected) {
        this.placeholder.replaceWith(v);
      } else if (this.parent && this.parent.isConnected) {
        this.parent.insertBefore(v, this.next && this.next.parentNode === this.parent ? this.next : null);
      } else {
        try { v.pause(); } catch (_) { /* ignore */ }
      }
      if (this.placeholder) this.placeholder.remove();
      if (!this.remote) v.removeAttribute('data-fpip-moved');
      if (this.host && this.remote) {
        v.stop();
      } else if (this.host) {
        this.host.remove();
        const de = document.documentElement.style;
        if (this.prevOverflow) de.setProperty('overflow', this.prevOverflow, this.prevOverflowPrio);
        else de.removeProperty('overflow');
      }
      if (playing && v.paused && v.isConnected) v.play().catch(() => {});

      if (session === this) session = null;

      const reason = this.closeReason;
      if (S.pauseOnClose) {
        if (reason === 'close' || reason === 'replace') {
          try { v.pause(); } catch (_) { /* ignore */ }
        } else if (reason === null) {
          // Closed with the window's own X or "back to tab" button: pause only if the tab stayed hidden.
          setTimeout(() => { if (document.hidden) { try { v.pause(); } catch (_) { /* ignore */ } } }, 300);
        }
      }
      LOG(this.mode === 'pip' ? 'Document PiP closed' : 'Fullscreen window closed', reason || '(window)');
    }
  }

  // —— Live mirror of a player in a frame from another site ——
  // Opt-in (embedMode 'mirror'). The player stays where it is. The frame's copy of this script reads its video's
  // pictures and transfers them (ImageBitmaps: nothing is encoded) to the top page's copy, which shows them in the
  // enhanced window and sends the controls back. Both go over a MessagePort only the two copies have: a page that
  // embeds a player may not read its picture. To prove to the frame that the port comes from us, the top page's copy
  // returns a one-time code that travels through the UI helper, out of reach of any page.
  const PICTURE_MAX = 1920;
  const num = (v, def) => (typeof v === 'number' && !Number.isNaN(v) ? v : def);

  // Top page: stands in for the frame's <video> in PlayerSession.
  class RemoteVideo extends EventTarget {
    constructor(port, state) {
      super();
      this.port = port;
      this.sent = 0; // commands sent; states from before the last one are out of date
      this.s = {};
      this.merge(state);
      this.stopped = false;
      port.onmessage = (e) => this.receive(e.data);
      port.addEventListener('close', () => this.lost());
      this.aliveTimer = setTimeout(() => this.lost(), 4000); // the frame gave up waiting for us
    }

    // Everything here comes from another site: take only what a video can report.
    merge(s) {
      if (!s || typeof s !== 'object') return;
      const ranges = (r) => (Array.isArray(r) ? r.filter((x) => Array.isArray(x) && Number.isFinite(x[0]) && Number.isFinite(x[1])) : []);
      this.s = {
        t: num(s.t, 0), d: num(s.d, NaN), paused: s.paused !== false, ended: s.ended === true, muted: s.muted === true,
        vol: clamp(num(s.vol, 1), 0, 1), rate: clamp(num(s.rate, 1), 0.0625, 16), w: num(s.w, 0), h: num(s.h, 0),
        ready: num(s.ready, 0), buffered: ranges(s.buffered), seekable: ranges(s.seekable)
      };
      this.at = performance.now();
    }

    receive(m) {
      if (!m || typeof m !== 'object') return;
      clearTimeout(this.aliveTimer);
      if (m.b instanceof ImageBitmap) {
        this.port.postMessage({ ack: 1 });
        if (this.stopped || !this.ctx) { m.b.close(); return; }
        if (this.view.width !== m.b.width || this.view.height !== m.b.height) { this.view.width = m.b.width; this.view.height = m.b.height; }
        this.ctx.transferFromImageBitmap(m.b);
      } else if (typeof m.ev === 'string' && !this.stopped) {
        if (m.n === this.sent) this.merge(m.s);
        const all = m.ev === 'sync' ? ['timeupdate', 'play', 'volumechange', 'ratechange'] : [m.ev];
        all.forEach((t) => this.dispatchEvent(new Event(t)));
      } else if (this.captions && (m.cap || m.cc || typeof m.toast === 'string')) {
        this.captions.receive(m);
      } else if (m.gone) {
        this.lost();
      } else if (m.close && !this.stopped) {
        this.dispatchEvent(new Event('fpip-toggle'));
      }
    }

    lost() { if (!this.stopped) this.dispatchEvent(new Event('fpip-lost')); }

    attach(doc) {
      this.view = doc.createElement('canvas');
      this.ctx = this.view.getContext('bitmaprenderer', { alpha: false });
      return this.view;
    }

    // Stop the pictures now. The port stays a moment longer: closing the window can still pause the player.
    stop() {
      if (this.stopped) return;
      this.stopped = true;
      clearTimeout(this.aliveTimer);
      this.port.postMessage({ do: 'stop' });
      setTimeout(() => this.port.close(), 1000);
    }

    send(msg) { this.port.postMessage({ ...msg, n: ++this.sent }); }
    set(key, field, value) {
      this.s.t = this.currentTime; // before the speed or the time changes
      this.at = performance.now();
      this.s[field] = value;
      this.send({ set: { [key]: value } });
    }

    get currentTime() {
      const s = this.s;
      const t = s.paused || s.ended || s.ready < 3 ? s.t : s.t + ((performance.now() - this.at) / 1000) * s.rate;
      return Number.isFinite(s.d) ? Math.min(t, s.d) : t;
    }
    set currentTime(v) { this.set('currentTime', 't', v); this.s.ended = false; }
    get volume() { return this.s.vol; }
    set volume(v) { this.set('volume', 'vol', v); }
    get muted() { return this.s.muted; }
    set muted(v) { this.set('muted', 'muted', v); }
    get playbackRate() { return this.s.rate; }
    set playbackRate(v) { this.set('playbackRate', 'rate', v); }
    get duration() { return this.s.d; }
    get paused() { return this.s.paused; }
    get ended() { return this.s.ended; }
    get videoWidth() { return this.s.w; }
    get videoHeight() { return this.s.h; }
    get readyState() { return this.s.ready; }
    get buffered() { return RemoteVideo.ranges(this.s.buffered); }
    get seekable() { return RemoteVideo.ranges(this.s.seekable); }
    static ranges(r) { return { length: r.length, start: (i) => r[i][0], end: (i) => r[i][1] }; }
    getAttribute() { return null; }
    play() { this.set('play', 'paused', false); return Promise.resolve(); }
    pause() { this.set('play', 'paused', true); }
  }

  // Frame: reads the video's pictures and answers the top page's player.
  class MirrorSource {
    constructor(video, port, track) {
      this.video = video;
      this.port = port;
      this.inFlight = 0;
      this.n = 0;
      this.canvas = null;
      this.reader = null;
      port.onmessage = (e) => this.receive(e.data);
      port.addEventListener('close', () => this.stop());
      this.listeners = ['play', 'pause', 'ended', 'timeupdate', 'durationchange', 'loadedmetadata', 'seeked', 'progress', 'volumechange',
        'ratechange', 'resize', 'waiting', 'playing', 'canplay', 'emptied', 'loadeddata', 'encrypted'];
      this.onEvent = (e) => this.event(e.type);
      this.listeners.forEach((t) => video.addEventListener(t, this.onEvent));
      // Removed or navigating: nothing else tells the top page (a port's "close" event doesn't come then).
      this.onLeave = () => { this.port.postMessage({ gone: 1 }); this.stop(); };
      window.addEventListener('pagehide', this.onLeave);
      this.pump(track);
      this.still();
      this.report('sync');
      this.captions = new FrameCaptions(this);
      this.captions.set(this.captions.initialState());
    }

    report(ev) { this.port.postMessage({ ev, n: this.n, s: Mirror.state(this.video) }); }

    // The player threw this <video> away (removing a playing video pauses it).
    lost() {
      if (this.video.isConnected) return false;
      this.onLeave();
      return true;
    }

    event(type) {
      if (type === 'encrypted') { this.stop(); return; } // protected from here on
      if (this.lost()) return;
      // A new source brings a new track (an ad, then the film), and so does playing again after the end. It may be one
      // we can't read.
      if (type === 'loadeddata' || (type === 'playing' && this.track && this.track.readyState === 'ended')) {
        const track = Mirror.grab(this.video);
        if (!track) { this.stop(); return; }
        this.pump(track);
      }
      if ((type === 'seeked' || type === 'loadeddata') && this.video.paused) this.still();
      if (type !== 'loadeddata') this.report(type);
    }

    async pump(track) {
      this.endTrack();
      this.track = track;
      const reader = this.reader = new MediaStreamTrackProcessor({ track, maxBufferSize: 1 }).readable.getReader();
      for (;;) {
        let r;
        try { r = await reader.read(); } catch (_) { return; }
        if (r.done) return;
        // At most two pictures on their way: a slow PC gets fewer of them, not older ones.
        if (reader === this.reader && this.inFlight < 2) this.picture(r.value, r.value.displayWidth, r.value.displayHeight);
        r.value.close();
      }
    }

    // While the video is paused no new pictures come by themselves.
    still() {
      const v = this.video;
      if (v.readyState >= 2 && v.videoWidth) this.picture(v, v.videoWidth, v.videoHeight);
    }

    picture(img, w, h) {
      const k = Math.min(1, PICTURE_MAX / w);
      w = Math.round(w * k); h = Math.round(h * k);
      if (!this.canvas || this.canvas.width !== w || this.canvas.height !== h) {
        this.canvas = new OffscreenCanvas(w, h);
        this.ctx = this.canvas.getContext('2d', { alpha: false });
      }
      this.ctx.drawImage(img, 0, 0, w, h);
      const b = this.canvas.transferToImageBitmap();
      this.inFlight++;
      this.port.postMessage({ b }, [b]);
    }

    receive(m) {
      if (!m || typeof m !== 'object') return;
      if (m.ack) { this.inFlight--; return; }
      if (m.do === 'stop') { this.stop(false); return; }
      if (typeof m.cc === 'boolean') { this.captions.set(m.cc, { user: true }); return; }
      if (m.subs) { // the PiP window's subtitle settings; this site's own stay as they are
        S = normalize({ ...S, ...m.subs });
        this.captions.setOffset(S.subOffset);
        if (this.captions.core ? !S.subsBridge : this.captions.on) this.captions.refresh();
        return;
      }
      if (!m.set || this.lost()) return;
      const v = this.video;
      this.n = m.n;
      const [[key, value]] = Object.entries(m.set);
      if (key === 'play') {
        if (value) v.pause();
        else v.play().catch(() => {}).then(() => { if (Mirror.source === this) this.report('sync'); });
      } else if (['currentTime', 'volume', 'muted', 'playbackRate'].includes(key)) {
        v[key] = value;
      }
      if (Mirror.source === this) this.report('sync');
    }

    endTrack() {
      if (this.reader) this.reader.cancel().catch(() => {});
      if (this.track) this.track.stop();
      this.reader = this.track = null;
    }

    // `hangUp` false: the top page may still have a last word (pause).
    stop(hangUp = true) {
      if (this.stopped) return;
      this.stopped = true;
      this.endTrack();
      this.captions.teardown();
      this.listeners.forEach((t) => this.video.removeEventListener(t, this.onEvent));
      window.removeEventListener('pagehide', this.onLeave);
      if (Mirror.source === this) Mirror.source = null;
      if (hangUp) this.port.close();
    }
  }

  const Mirror = {
    // Frame
    pending: null, // { code, video, track, done }
    source: null,  // the running MirrorSource
    get active() { return !!(this.pending || this.source); },

    state(v) {
      const ranges = (r) => Array.from({ length: r.length }, (_, i) => [r.start(i), r.end(i)]);
      return { t: v.currentTime, d: v.duration, paused: v.paused, ended: v.ended, muted: v.muted, vol: v.volume, rate: v.playbackRate,
        w: v.videoWidth, h: v.videoHeight, ready: v.readyState, buffered: ranges(v.buffered), seekable: ranges(v.seekable) };
    },

    // The video's picture as a track, or null: DRM, or a file from a site that doesn't let this one read it.
    grab(v) {
      if (v.mediaKeys || typeof MediaStreamTrackProcessor === 'undefined') return null;
      try {
        const stream = v.captureStream();
        stream.getAudioTracks().forEach((t) => t.stop()); // the sound stays in the tab
        const track = stream.getVideoTracks()[0] || null;
        // Chromium gives every stream it ever handed out new tracks for each new source. We take a new stream then.
        stream.addEventListener('addtrack', (e) => { if (e.track !== track) e.track.stop(); });
        return track;
      } catch (e) { LOG('Mirror: can\'t read this video:', e && e.message); return null; }
    },

    // Ask the top page's copy for a mirror. False: use native PiP instead.
    async request(video, auto) {
      const track = this.grab(video);
      if (!track) return false;
      const code = await Frame.offer('mirror');
      const ok = !!code && await new Promise((resolve) => {
        this.pending = { code, video, track, done: resolve };
        Frame.waiting = resolve;
        Frame.post({ type: 'open', mode: 'mirror', auto, state: this.state(video) });
        setTimeout(() => resolve(false), 2500);
      });
      this.pending = null;
      if (!ok) track.stop();
      return ok;
    },

    // The top page's answer. The code shows that it comes from our script there and not from the page.
    accept(msg, port) {
      const p = this.pending;
      if (!p || !port || msg.code !== p.code) return;
      this.pending = null;
      this.source = new MirrorSource(p.video, port, p.track);
      p.done(true);
    },

    // Closed from the player's page (button, shortcut).
    close() { if (this.source) this.source.port.postMessage({ close: 1 }); },

    // Top page
    async open(msg, e) {
      const refuse = () => Frame.post({ type: 'opened', ok: false }, e.source);
      const code = await Frame.take('mirror', e);
      if (!code || opening) { refuse(); return; }
      opening = true;
      if (session) session.close('replace');
      const ch = new MessageChannel();
      const video = new RemoteVideo(ch.port1, msg.state);
      try {
        const s = await PlayerSession.open(video, !!msg.auto);
        video.addEventListener('fpip-lost', () => s.close('navigate'));
        video.addEventListener('fpip-toggle', () => s.close('toggle'));
      } catch (err) {
        LOG('Mirror: could not open the PiP window:', err && err.message);
        video.stop();
        refuse();
        return;
      } finally { opening = false; }
      e.source.postMessage({ [FRAME_MSG]: { type: 'mirror', code } }, e.origin, [ch.port2]);
    }
  };

  // —— Small window for a player in a frame from another site (top page) ——
  // Opt-in (embedMode 'window'). The UI helper moves this tab into a small window without Vivaldi's interface, while
  // the player's <iframe> fills the page from the browser's top layer. Nothing moves in the document, so nothing
  // reloads. The window can't be always on top: Chromium has no such option for windows other than PiP.
  const SmallWindow = {
    shown: null, // { iframe, source, attrs, overflow }

    async toggle(iframe, e) {
      const source = e.source;
      const answer = (ok) => Frame.post({ type: 'opened', ok }, source);
      // Moving the tab needs the user's click, as opening a PiP window does.
      const asked = navigator.userActivation.isActive;
      if (!(await Frame.take('window', e))) { answer(false); return; }
      if (this.shown) { answer(true); this.leave(); return; }
      if (!asked) { answer(false); return; }
      try {
        if (document.fullscreenElement) await document.exitFullscreen(); // can't be in both
        this.fill(iframe, source);
      } catch (err) {
        LOG('Small window: could not fill the page:', err && err.message);
        this.restore();
        answer(false);
        return;
      }
      answer(true);
      const s = window.screen;
      const r = await Helper.ask({ fpip: 'openSmall', remember: S.rememberPlacement,
        screen: { left: s.availLeft, top: s.availTop, width: s.availWidth, height: s.availHeight } }, 6000);
      if (r && r.ok) { LOG('Small window opened'); return; }
      LOG('UI helper could not open the small window:', r && r.error);
      this.restore();
      Hover.toast('Could not open the small window');
    },

    async leave() {
      const r = await Helper.ask({ fpip: 'closeSmall' });
      if (!r || !r.ok) this.restore(); // not in a small window any more
    },

    fill(iframe, source) {
      const root = document.documentElement;
      this.shown = { iframe, source, root: root.getAttribute('style'),
        attrs: ['style', 'popover'].map((name) => [name, iframe.getAttribute(name)]) };
      iframe.setAttribute('popover', 'manual');
      iframe.showPopover();
      const css = { position: 'fixed', inset: '0', width: '100vw', height: '100vh', 'max-width': 'none', 'max-height': 'none', 'min-width': '0',
        'min-height': '0', margin: '0', padding: '0', border: '0', transform: 'none', opacity: '1', background: '#000' };
      for (const [k, v] of Object.entries(css)) iframe.style.setProperty(k, v, 'important');
      root.style.setProperty('overflow', 'hidden', 'important');
    },

    restore() {
      const o = this.shown;
      if (!o) return;
      this.shown = null;
      const put = (el, name, value) => {
        el.setAttribute(name, value || ''); // also before removing it: Chromium leaves style="" behind otherwise
        if (value === null) el.removeAttribute(name);
      };
      try { o.iframe.hidePopover(); } catch (_) { /* the page removed it */ }
      o.attrs.forEach(([name, value]) => put(o.iframe, name, value));
      put(document.documentElement, 'style', o.root);
    },

    // The UI helper is taking the tab back.
    init() {
      document.addEventListener('vivaldi-fpip-collapse', (e) => {
        if (!this.shown) return;
        if (e.detail === 'pause' && S.pauseOnClose) Frame.post({ type: 'pause' }, this.shown.source);
        this.restore();
      });
    }
  };

  // —— Opening PiP (document PiP first, native video PiP as fallback) ——
  async function openNativePip(video) {
    try {
      video.removeAttribute('disablepictureinpicture');
      video.disablePictureInPicture = false;
    } catch (_) { /* ignore */ }
    try {
      await video.requestPictureInPicture();
      return true;
    } catch (e) {
      LOG('Native PiP failed:', e && e.name, e && e.message);
      return false;
    }
  }

  async function openPip(video, { auto = false } = {}) {
    if (!video || opening) return false;
    opening = true;
    try {
      if (session) {
        if (session.video === video) { session.close('toggle'); return true; }
        session.close('replace');
      }
      if (Mirror.source) {
        const same = Mirror.source.video === video;
        Mirror.close();
        if (same) return true;
      }
      if (document.pictureInPictureElement === video) {
        await document.exitPictureInPicture().catch(() => {});
        return true;
      }
      Hover.hide();
      // Chromium opens document PiP only from the top-level page. In a frame: native PiP, or (opt-in) ask the top
      // page to move the whole player frame into the enhanced window (see Frame).
      if (IN_FRAME && S.preferDocumentPip && embedReloads()) {
        if (await Frame.request(video, auto)) return true;
      } else if (IN_FRAME && S.preferDocumentPip && S.embedMode === 'mirror') {
        if (await Mirror.request(video, auto)) return true;
      } else if (IN_FRAME && S.preferDocumentPip && S.embedMode === 'window' && !auto) {
        if (await Frame.offer('window') && await Frame.request(video, false, 'window')) return true;
      } else if (!IN_FRAME && S.preferDocumentPip && 'documentPictureInPicture' in window) {
        try {
          await PlayerSession.open(video, auto);
          return true;
        } catch (e) {
          LOG('Document PiP failed, trying native PiP:', e && e.name, e && e.message);
        }
      }
      const ok = await openNativePip(video);
      if (ok && auto) Auto.nativeAuto = true;
      return ok;
    } finally {
      opening = false;
    }
  }

  // —— Players in frames from other sites (arrowtv.net → player.cinezo.live) ——
  // Opt-in (embedMode 'reload' or 'reload-own'). The frame's copy of this script asks the top page's copy to open the document PiP window
  // and move the whole player <iframe> into it. Moving an iframe reloads it, so the frame's new copy asks where
  // playback was ('hello' → 'resume'), seeks there and shows the enhanced controls over the player ('frame' mode).
  // Closing the window moves the iframe back, which reloads it again and resumes the same way.
  const IN_FRAME = (() => { try { return window !== window.top; } catch (_) { return true; } })();
  const FRAME_MSG = 'vivaldi-fpip-frame';
  const Frame = {
    // Top page: the open window, and where to resume a reloaded player.
    pip: null,      // { win, iframe, placeholder, auto, state }
    pending: null,  // { state, inPip, until, iframe }
    // Frame: the answer to an 'open' request.
    waiting: null,

    post(msg, target = window.top) {
      try { target.postMessage({ [FRAME_MSG]: msg }, '*'); } catch (_) { /* ignore */ }
    },

    state(v) {
      // The selected subtitle track: "showing", or "hidden" with cues (players that draw a native track themselves).
      const tr = Array.from(v.textTracks || []).filter((t) => t.kind === 'subtitles' || t.kind === 'captions');
      const cc = tr.find((t) => t.mode === 'showing') || tr.find((t) => t.mode === 'hidden' && t.cues && t.cues.length);
      return { t: v.currentTime, d: v.duration, playing: !v.paused && !v.ended, ar: videoAspect(v),
        muted: v.muted, vol: v.volume, cc: cc ? { label: cc.label, lang: cc.language, mode: cc.mode } : null,
        sub: this.sub && this.sub.on ? this.sub.url : null };
    },

    // Players that draw subtitles themselves (arrowtv's) forget them on reload. Note the subtitle file the page
    // loaded (sniffed in the page world) and, while it plays, whether its current line is on screen.
    sub: null, // { url, cues, on }
    async watchSub(url) {
      let cues;
      try { cues = PipPlusSubtitleCore.parseSubtitleFile(await (await fetch(url)).text()).cues; } catch (_) { return; }
      if (!cues.length) return;
      cues.sort((a, b) => a.start - b.start);
      this.sub = { url, cues, on: false };
      LOG('Frame route: page loaded subtitle file', url.slice(0, 120));
      if (this.subTimer) return;
      const norm = (s) => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');
      this.subTimer = setInterval(() => {
        const s = this.sub, v = largest(getVideos());
        if (!s || !s.cues || !v || v.paused || !document.body) return;
        const lines = [0, -0.5, 0.5].map((dt) => norm(PipPlusSubtitleCore.cueTextAt(s.cues, v.currentTime + dt))).filter(Boolean);
        if (!lines.length) return; // between lines: keep the last verdict
        const page = norm(document.body.textContent || '');
        s.on = lines.some((l) => page.includes(l));
      }, 1000);
    },

    // Re-select the subtitle track the player had before its reload (tracks may arrive late, e.g. from hls.js).
    async restoreTrack(v, cc, mode) {
      const find = () => {
        const tr = Array.from(v.textTracks || []).filter((t) => t.kind === 'subtitles' || t.kind === 'captions');
        return tr.find((t) => t.label === cc.label && t.language === cc.lang) ||
          (cc.lang ? tr.find((t) => t.language === cc.lang) : null);
      };
      let t = null;
      for (let i = 0; i < 20 && !(t = find()); i++) await new Promise((r) => setTimeout(r, 500));
      if (!t) { LOG('Frame route: subtitle track not found again:', cc.label || cc.lang); return; }
      t.mode = mode;
      if (session && session.video === v) { session.captions.set(mode === 'showing'); }
    },

    // Anyone can post messages between frames, so what a frame asks for goes past the UI helper too: this script leaves
    // a one-time code there, and the top page's copy only gets the one left by the very site that asks.
    async offer(mode) {
      const code = Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, '0')).join('');
      const r = await Helper.ask({ fpip: 'offer', mode, code }, 1000);
      return r && r.ok ? code : null;
    },
    async take(mode, e) {
      const r = await Helper.ask({ fpip: 'take', mode, origin: e.origin }, 1000);
      return r && r.ok ? r.code : null;
    },

    // —— frame side ——
    request(video, auto, mode) {
      this.post({ type: 'open', mode, auto, state: this.state(video) });
      return new Promise((resolve) => {
        this.waiting = resolve;
        setTimeout(() => { if (this.waiting === resolve) { this.waiting = null; resolve(false); } }, 1500);
      });
    },

    // A reloaded player: wait for the main video (not a pre-roll ad: its duration must match), then resume.
    async resume({ state, inPip }) {
      const sameFilm = (v) => !Number.isFinite(state.d) || Math.abs(v.duration - state.d) < 3;
      let v = null;
      for (let i = 0; i < 90 && !v; i++) {
        v = largest(getVideos().filter((x) => x.readyState >= 1 && sameFilm(x)));
        if (!v) await new Promise((r) => setTimeout(r, 500));
      }
      if (!v) { LOG('Frame route: the player did not come back with the same video'); return; }
      if (Number.isFinite(state.t) && state.t > 1) v.currentTime = state.t;
      if (Number.isFinite(state.vol)) v.volume = state.vol;
      if (typeof state.muted === 'boolean') v.muted = state.muted;
      if (state.playing) v.play().catch(() => {
        // The reloaded frame has no user activation, so sound may be refused: play muted, unmute on the first input.
        v.muted = true;
        v.play().catch(() => {});
        if (state.muted === false) {
          const unmute = (e) => {
            v.muted = false;
            document.removeEventListener('pointerdown', unmute, true);
            document.removeEventListener('keydown', unmute, true);
            // That first click only brings the sound back (players pause on a click on the video).
            if (e.type === 'pointerdown') {
              const eat = (x) => { x.preventDefault(); x.stopPropagation(); };
              eat(e);
              // Not "once": a cancelled pointerdown suppresses mousedown/mouseup, so those would wait for the next click.
              const types = ['mousedown', 'pointerup', 'mouseup', 'click'];
              types.forEach((t) => document.addEventListener(t, eat, true));
              setTimeout(() => types.forEach((t) => document.removeEventListener(t, eat, true)), 600);
            }
          };
          document.addEventListener('pointerdown', unmute, true);
          document.addEventListener('keydown', unmute, true);
          if (session && session.video === v) session.toast('Click to unmute', { icon: 'muted' });
        }
      });
      else v.pause(); // the player may autoplay after its reload; closed with X means paused
      LOG('Frame route: resumed at', fmtTime(state.t), inPip ? 'in the PiP window' : 'in the page');
      const native = !inPip || S.embedMode === 'reload-own';
      if (inPip && !session) {
        if (!native) PlayerSession.openFrame(v);
        else this.nativeInPip = true;
        const report = () => this.post({ type: 'state', state: this.state(v) });
        const live = () => (native ? v.isConnected : session && session.video === v);
        const timer = setInterval(() => { if (live()) report(); else clearInterval(timer); }, 1000);
      }
      // In our overlay "showing" hands the track to Captions; elsewhere the player gets back the mode it had.
      if (state.cc) this.restoreTrack(v, state.cc, native ? state.cc.mode : 'showing');
      // A subtitle the player drew itself: our overlay shows it from the file (the reloaded player has it off).
      // shortcut: back in the page (or with the site's own player) only the player can re-select it, so it stays off.
      if (state.sub && session && session.video === v) {
        this.sub = { url: state.sub, cues: null, on: true }; // keep reporting it while in PiP
        session.captions.fileUrls.push(state.sub);
        if (!session.captions.on) session.captions.set(true);
        else session.captions.refresh();
      }
    },

    // —— top side ——
    within(src, w) {
      if (src === w) return true;
      try { for (let i = 0; i < w.frames.length; i++) if (this.within(src, w.frames[i])) return true; } catch (_) { /* ignore */ }
      return false;
    },

    iframeFor(src) {
      const known = [this.pip && this.pip.iframe, this.pending && this.pending.iframe].filter(Boolean);
      return known.concat(Array.from(document.querySelectorAll('iframe')))
        .find((f) => f.contentWindow && this.within(src, f.contentWindow)) || null;
    },

    async open(iframe, msg, source) {
      const st = msg.state;
      const sc = window.screen;
      const r = iframe.getBoundingClientRect();
      const ar = st.ar || (r.width && r.height ? r.width / r.height : 16 / 9);
      const size = fitSize(ar, scaleCache || DEFAULT_SCALE, sc.availWidth * 0.9, sc.availHeight * 0.9);
      let win;
      try {
        win = await window.documentPictureInPicture.requestWindow({ width: size.w, height: size.h });
      } catch (e) {
        LOG('Frame route: could not open the PiP window:', e && e.message);
        this.post({ type: 'opened', ok: false }, source);
        return;
      }
      const ph = document.createElement('div');
      ph.className = 'vivaldi-fpip-placeholder';
      ph.style.cssText = `width:${r.width}px;height:${r.height}px;background:#000;display:flex;align-items:center;` +
        'justify-content:center;color:#bbb;font:14px system-ui,sans-serif';
      ph.textContent = 'This video is playing in picture-in-picture';
      iframe.replaceWith(ph);
      const d = win.document;
      d.title = document.title || location.hostname;
      const style = d.createElement('style');
      style.textContent = 'html,body{margin:0;height:100%;background:#000;overflow:hidden}' +
        'iframe{position:fixed;inset:0;width:100%!important;height:100%!important;border:0;max-width:none!important}';
      d.head.appendChild(style);
      // Moving the frame reloads it: let the reloaded player keep playing with sound (applies to that load).
      const allow = iframe.getAttribute('allow') || '';
      if (!/(^|;)\s*autoplay\b/i.test(allow)) iframe.setAttribute('allow', allow ? `${allow}; autoplay` : 'autoplay');
      d.body.appendChild(iframe);
      this.pip = { win, iframe, placeholder: ph, auto: !!msg.auto, state: st };
      this.pending = { state: st, inPip: true, until: Date.now() + 60000, iframe };
      win.addEventListener('pagehide', () => this.restore());
      // Inside the PiP window the player's window.top is the PiP window, so it posts there.
      win.addEventListener('message', (e) => this.onMessage(e));
      this.post({ type: 'opened', ok: true }, source);
      Helper.ask({ fpip: 'pipOpened', remember: S.rememberPlacement, aspect: ar,
        frame: { dw: Math.max(0, win.outerWidth - win.innerWidth), dh: Math.max(0, win.outerHeight - win.innerHeight) } }, 3000);
      LOG('Frame route: player frame moved into the PiP window (it reloads)', msg.auto ? '(auto)' : '');
    },

    close() {
      if (this.pip) { try { this.pip.win.close(); } catch (_) { /* ignore */ } this.restore(); }
    },

    restore() {
      const p = this.pip;
      if (!p) return;
      this.pip = null;
      try {
        const s = p.win.screen;
        Helper.ask({ fpip: 'pipClosed', remember: S.rememberPlacement,
          screen: { left: s.availLeft, top: s.availTop, width: s.availWidth, height: s.availHeight },
          content: { w: p.win.innerWidth, h: p.win.innerHeight } }, 3000);
      } catch (_) { /* window gone */ }
      if (p.placeholder.isConnected) p.placeholder.replaceWith(p.iframe);
      this.pending = { state: p.state, inPip: false, until: Date.now() + 60000, iframe: p.iframe };
      LOG('Frame route: player frame moved back to the page (it reloads)');
    },

    onMessage(e) {
      const msg = e.data && e.data[FRAME_MSG];
      if (!msg || typeof msg !== 'object') return;
      if (IN_FRAME) {
        // Answers come from the top page's script (also while this frame sits in its PiP window, whose own
        // window is then this frame's top).
        let fromTop = e.source === window.top || e.source === window.parent;
        try { fromTop = fromTop || e.source === window.top.opener; } catch (_) { /* ignore */ }
        if (!fromTop) return;
        if (msg.type === 'opened' && this.waiting) { const w = this.waiting; this.waiting = null; w(!!msg.ok); }
        else if (msg.type === 'mirror') Mirror.accept(msg, e.ports[0]);
        else if (msg.type === 'pause') getVideos().filter((v) => !v.paused).forEach((v) => v.pause());
        else if (msg.type === 'resume' && msg.state) this.resume(msg);
        else if (msg.type === 'toggle' && e.source === window.parent) togglePipForPage();
        return;
      }
      // Top page. Only frames of this page talk to it, and nothing here acts on more than playback position.
      const iframe = this.iframeFor(e.source);
      if (!iframe) return;
      if (msg.type === 'open' && msg.state) {
        if (this.pip) { if (this.pip.iframe === iframe) this.close(); return; }
        // The frame's own setting decides (settings can be per site). The top page only checks that it's a
        // video-sized frame; the browser itself requires a user gesture (or auto-PiP) to open the window.
        const r = iframe.getBoundingClientRect();
        if (!('documentPictureInPicture' in window) || r.width < S.minWidth || r.height < S.minHeight) {
          this.post({ type: 'opened', ok: false }, e.source);
          return;
        }
        if (msg.mode === 'mirror') { Mirror.open(msg, e); return; }
        if (msg.mode === 'window') { SmallWindow.toggle(iframe, e); return; }
        this.open(iframe, msg, e.source);
      } else if (msg.type === 'hello') {
        const p = this.pending;
        if (p && p.iframe === iframe && Date.now() < p.until) {
          this.pending = null;
          this.post({ type: 'resume', state: p.state, inPip: p.inPip }, e.source);
        }
      } else if (msg.type === 'state' && msg.state && this.pip && this.pip.iframe === iframe) {
        this.pip.state = msg.state;
      } else if (msg.type === 'close' && this.pip && this.pip.iframe === iframe) {
        if (msg.state) this.pip.state = msg.state;
        this.close();
        if (msg.back) setTimeout(() => Helper.ask({ fpip: 'activateTab' }), 300);
      }
    },

    init() {
      window.addEventListener('message', (e) => this.onMessage(e));
      // A reloaded player frame asks whether it should resume somewhere (cheap: one message per frame load).
      if (IN_FRAME) {
        this.post({ type: 'hello' });
        document.addEventListener('vivaldi-fpip-subfile', (e) => this.watchSub(String(e.detail)));
      } else document.addEventListener('visibilitychange', () => {
        if (!document.hidden && S.exitOnReturn && this.pip && this.pip.auto) this.close();
      });
    }
  };

  function togglePipForPage() {
    if (session) { session.close('toggle'); return; }
    if (Mirror.source) { Mirror.close(); return; }
    if (SmallWindow.shown) { SmallWindow.leave(); return; }
    if (document.pictureInPictureElement) { document.exitPictureInPicture().catch(() => {}); return; }
    const v = findBestVideo();
    if (v) { openPip(v); return; }
    // The page's player may live in a frame (arrowtv.net): pass the shortcut to the largest video-sized one.
    const f = largest(Array.from(document.querySelectorAll('iframe')).filter((x) => {
      const r = x.getBoundingClientRect();
      return r.width >= S.minWidth && r.height >= S.minHeight && isOnScreen(x);
    }));
    if (f && f.contentWindow) Frame.post({ type: 'toggle' }, f.contentWindow);
    else Hover.toast('No video found on this page');
  }

  // —— Auto-PiP when switching tabs ——
  const Auto = {
    registered: false,
    unsupported: false,
    nativeAuto: false,
    suppressUntil: 0,
    suppressed() { return Date.now() < this.suppressUntil; },

    register() {
      if (this.registered || this.unsupported || !S.autoPip || isBlacklisted()) return;
      if (!navigator.mediaSession) { this.unsupported = true; return; }
      try {
        // Chromium calls this when the tab is hidden while media plays (needs the auto-PiP flag),
        // and grants the user activation needed to open a document PiP window.
        navigator.mediaSession.setActionHandler('enterpictureinpicture', () => this.onEnter());
        this.registered = true;
        LOG('Auto-PiP handler registered');
      } catch (e) {
        this.unsupported = true;
        LOG('enterpictureinpicture not supported (enable the auto-PiP flag); using visibilitychange fallback');
      }
    },

    unregister() {
      if (!this.registered) return;
      try { navigator.mediaSession.setActionHandler('enterpictureinpicture', null); } catch (_) { /* ignore */ }
      this.registered = false;
    },

    onEnter() {
      LOG('Auto-PiP: browser asked (enterpictureinpicture)');
      if (!S.autoPip || this.suppressed() || isBlacklisted() || session || Mirror.active || document.pictureInPictureElement) return;
      const v = findAutoVideo();
      if (v) openPip(v, { auto: true });
    },

    // Chromium only offers auto-PiP when the tab stops being the active tab. If the tab got hidden some other way
    // (e.g. it came back from the fullscreen window as a background tab) and there's no user gesture for the
    // fallback, the UI helper flips the tabs once so Chromium sees a real tab switch. At most once per 10 s.
    lastNudge: 0,
    nudgeUseless: false,
    async nudge() {
      if (!this.registered || this.nudgeUseless || Date.now() - this.lastNudge < 10000) return;
      if (!(await Helper.available())) return;
      this.lastNudge = Date.now();
      const r = await Helper.ask({ fpip: 'nudgeAutoPip' });
      LOG('Auto-PiP: asked the UI helper for a tab flip:', r && r.ok ? 'done' : (r && r.error) || 'no answer');
      if (!r || !r.ok) return;
      // If even a real tab switch doesn't get Chromium to offer PiP (e.g. auto-PiP blocked for this site), stop
      // flipping on this page; otherwise every switch away would flash the tab for nothing.
      setTimeout(() => {
        if (!session && !document.pictureInPictureElement) {
          this.nudgeUseless = true;
          LOG('Auto-PiP: tab flip did not help on this page; not flipping again');
        }
      }, 2000);
    },

    onVisibility() {
      if (document.hidden) {
        if (!S.autoPip || isBlacklisted()) return;
        const v = findAutoVideo();
        if (!v) return;
        // Fallback for when the mediaSession route is not available. Usually needs a recent user gesture.
        const delay = Math.max(S.autoDelay, this.registered ? 400 : 0);
        setTimeout(async () => {
          if (document.hidden && !session && !Mirror.active && !opening && !this.suppressed() && !document.pictureInPictureElement && !v.paused) {
            LOG('Auto-PiP: browser did not ask; trying visibilitychange fallback');
            const ok = await openPip(v, { auto: true });
            if (!ok) this.nudge();
          }
        }, delay);
      } else if (S.exitOnReturn) {
        if (session && session.auto) session.close('return');
        else if (this.nativeAuto && document.pictureInPictureElement) document.exitPictureInPicture().catch(() => {});
        this.nativeAuto = false;
      }
    }
  };

  // —— Hover button + settings + page toast (Shadow DOM) ——
  const Hover = {
    host: null,
    root: null,
    box: null,
    btn: null,
    video: null,
    hideTimer: 0,
    hovering: false,

    ensure() {
      if (this.host) return;
      const host = this.host = document.createElement('div');
      host.id = 'vivaldi-fpip-host';
      host.style.setProperty('--accent', S.accent);
      this.root = host.attachShadow({ mode: 'closed' });
      const style = document.createElement('style');
      style.textContent = HOST_CSS;
      this.root.appendChild(style);

      this.btn = h(document, 'button', {
        class: 'btn',
        title: `Picture-in-picture${S.shortcut ? ` (${S.shortcut})` : ''} — right-click for settings`,
        'aria-label': 'Picture-in-picture'
      }, icon(document, 'pip'));
      this.box = h(document, 'div', { class: 'box' }, this.btn);
      this.root.appendChild(this.box);

      this.btn.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        const v = (this.video && this.video.isConnected) ? this.video : findBestVideo();
        if (v) openPip(v);
      });
      this.btn.addEventListener('contextmenu', (e) => {
        e.preventDefault();
        e.stopPropagation();
        Settings.open();
      });
      this.box.addEventListener('mouseenter', () => {
        this.hovering = true;
        clearTimeout(this.hideTimer);
        this.box.style.opacity = '1';
      });
      this.box.addEventListener('mouseleave', () => {
        this.hovering = false;
        this.scheduleHide(600);
      });
      document.documentElement.appendChild(host);
    },

    onMouseMove(e) {
      // Also inside the PiP window with the site's own player (Frame route): the button would cover its controls.
      if (document.fullscreenElement || Frame.nativeInPip) { this.hide(); return; }
      if (isBlacklisted()) return;
      if (e.composedPath && this.host && e.composedPath().includes(this.host)) return;
      const v = findVideoAt(e.clientX, e.clientY);
      if (!v) { if (!this.hovering) this.scheduleHide(400); return; }
      this.show(v);
    },

    show(v) {
      this.ensure();
      this.video = v;
      const r = v.getBoundingClientRect();
      const [yPos, xPos] = S.position.split('-');
      let top;
      let left;
      if (yPos === 'top') top = r.top + BUTTON_MARGIN;
      else if (yPos === 'mid') top = r.top + r.height / 2 - BUTTON_SIZE / 2;
      else top = r.bottom - BUTTON_SIZE - BUTTON_MARGIN;
      if (xPos === 'left') left = r.left + BUTTON_MARGIN;
      else if (xPos === 'center') left = r.left + r.width / 2 - BUTTON_SIZE / 2;
      else left = r.right - BUTTON_SIZE - BUTTON_MARGIN;
      if (!Number.isFinite(top) || !Number.isFinite(left)) return;

      this.box.style.left = `${Math.round(left)}px`;
      this.box.style.top = `${Math.round(top)}px`;
      this.box.style.opacity = this.hovering ? '1' : String(S.opacity);
      this.box.classList.add('visible');
      this.scheduleHide(HOVER_HIDE_MS);
    },

    scheduleHide(ms) {
      clearTimeout(this.hideTimer);
      this.hideTimer = setTimeout(() => { if (!this.hovering) this.hide(); }, ms);
    },

    hide() {
      if (!this.box) return;
      clearTimeout(this.hideTimer);
      this.box.classList.remove('visible');
      this.box.style.opacity = '0';
    },

    toast(message) {
      this.ensure();
      const t = h(document, 'div', { class: 'toast', text: message });
      this.root.appendChild(t);
      setTimeout(() => t.classList.add('show'), 10);
      setTimeout(() => { t.classList.remove('show'); setTimeout(() => t.remove(), 300); }, 2000);
    }
  };

  const Settings = {
    open() {
      Hover.ensure();
      const root = Hover.root;
      const old = root.querySelector('.modal');
      if (old) old.remove();

      const d = document;
      const getters = {};

      const check = (key, label) => {
        const inp = h(d, 'input', { type: 'checkbox' });
        inp.checked = S[key];
        getters[key] = () => inp.checked;
        return h(d, 'label', { class: 'row' }, inp, h(d, 'span', { text: label }));
      };

      const num = (key, label) => {
        const s = SCHEMA[key];
        const inp = h(d, 'input', { type: s.range ? 'range' : 'number', min: s.min, max: s.max, step: s.step });
        inp.value = String(S[key]);
        getters[key] = () => inp.value;
        if (s.range) {
          const out = h(d, 'span', { class: 'val', text: String(S[key]) });
          inp.addEventListener('input', () => { out.textContent = inp.value; });
          return h(d, 'label', { class: 'field slider' }, h(d, 'span', { text: label }), inp, out);
        }
        return h(d, 'label', { class: 'field' }, h(d, 'span', { text: label }), inp);
      };

      const choice = (key, label, options) => {
        const sel = h(d, 'select', { 'aria-label': label }, options.map(([v, text]) => h(d, 'option', { value: v, text })));
        sel.value = S[key];
        getters[key] = () => sel.value;
        return h(d, 'label', { class: 'choice' }, h(d, 'span', { text: label }), sel);
      };

      // Position grid
      let selectedPos = S.position;
      const cells = [];
      const grid = h(d, 'div', { class: 'grid' });
      ['top-left', 'top-center', 'top-right', 'mid-left', null, 'mid-right', 'bot-left', 'bot-center', 'bot-right']
        .forEach((pos) => {
          if (!pos) { grid.appendChild(h(d, 'div', { class: 'spacer' })); return; }
          const c = h(d, 'div', { class: `cell${pos === selectedPos ? ' active' : ''}`, title: pos.replace('-', ' ') });
          c.addEventListener('click', () => {
            cells.forEach((x) => x.classList.remove('active'));
            c.classList.add('active');
            selectedPos = pos;
          });
          cells.push(c);
          grid.appendChild(c);
        });

      // Shortcut recorder
      const shortcut = h(d, 'input', { type: 'text', class: 'shortcut', readonly: true, placeholder: 'Click, then press keys' });
      shortcut.value = S.shortcut;
      let recorded = S.shortcut;
      shortcut.addEventListener('focus', () => { shortcut.classList.add('recording'); shortcut.value = 'Press keys… (Backspace clears)'; });
      shortcut.addEventListener('blur', () => { shortcut.classList.remove('recording'); shortcut.value = recorded; });
      shortcut.addEventListener('keydown', (e) => {
        e.preventDefault();
        e.stopPropagation();
        if (e.key === 'Backspace' || e.key === 'Delete') { recorded = ''; shortcut.blur(); return; }
        if (e.key === 'Escape') { shortcut.blur(); return; }
        const combo = comboFromEvent(e);
        if (!combo) return;
        recorded = combo;
        shortcut.blur();
      });

      const blacklist = h(d, 'textarea', { rows: 4, maxlength: 10000, placeholder: 'tiktok.com\nyoutube.com/shorts' });
      blacklist.value = S.blacklist;

      const storageNote = {
        chrome: 'Settings are shared by all sites.',
        local: 'Settings are saved for this site only (chrome.storage is not available to this script).',
        memory: 'Storage unavailable — settings last until the page is reloaded.'
      }[Store.backend];

      const close = () => modal.remove();
      const save = async () => {
        const raw = { ...S };
        for (const [k, get] of Object.entries(getters)) raw[k] = get();
        raw.position = selectedPos;
        raw.shortcut = recorded;
        raw.blacklist = blacklist.value;
        S = normalize(raw);
        await Store.set(SETTINGS_KEY, S);
        applySettings();
        close();
        Hover.toast('Picture-in-picture settings saved');
      };

      const modal = h(d, 'div', { class: 'modal' },
        h(d, 'div', { class: 'overlay', onclick: close }),
        h(d, 'div', { class: 'dialog', role: 'dialog', 'aria-label': 'Picture-in-picture settings' },
          h(d, 'div', { class: 'head' },
            h(d, 'h3', { text: 'Picture-in-Picture' }),
            h(d, 'button', { class: 'x', title: 'Close', onclick: close }, icon(d, 'close'))),
          h(d, 'div', { class: 'body' },
            h(d, 'div', { class: 'cols' },
              h(d, 'div', { class: 'col' },
                h(d, 'div', { class: 'title', text: 'Switching tabs' }),
                check('autoPip', 'Open PiP automatically when switching tabs'),
                check('exitOnReturn', 'Close it again when returning to the tab'),
                check('requireAudio', 'Only for videos playing with sound'),
                num('autoDelay', 'Fallback delay (ms)'),
                h(d, 'div', { class: 'title', text: 'PiP window' }),
                check('preferDocumentPip', 'Enhanced window (captions & fullscreen controls)'),
                choice('embedMode', 'Players embedded from other sites', EMBED_MODES),
                check('rememberPlacement', 'Open PiP where I last left it (any monitor; needs UI helper)'),
                check('pauseOnClose', 'Pause the video when the PiP window is closed'),
                check('captionsOnByDefault', 'Turn captions on by default'),
                num('seekInterval', 'Seek step (s)'),
                h(d, 'p', { class: 'note', text: 'Look, subtitles, speed, loop, snapshot and window options: the ⚙ button in the PiP window.' })),
              h(d, 'div', { class: 'col' },
                h(d, 'div', { class: 'title', text: 'Only offer PiP for videos' }),
                num('minDuration', 'Longer than (s)'),
                num('minWidth', 'Wider than (px)'),
                num('minHeight', 'Taller than (px)'),
                h(d, 'div', { class: 'title', text: 'Hover button' }),
                grid,
                num('opacity', 'Opacity'),
                h(d, 'label', { class: 'field' }, h(d, 'span', { text: 'Toggle shortcut' }), shortcut))),
            h(d, 'div', { class: 'title', text: 'Never on these sites (one per line, matches domain or path)' }),
            blacklist,
            h(d, 'p', { class: 'note', text: storageNote })),
          h(d, 'div', { class: 'foot' },
            h(d, 'span', { class: 'ver', text: `v${VERSION}` }),
            h(d, 'button', { class: 'cancel', text: 'Cancel', onclick: close }),
            h(d, 'button', { class: 'save', text: 'Save', onclick: save }))));

      modal.addEventListener('keydown', (e) => {
        e.stopPropagation();
        if (e.key === 'Escape') close();
      });
      root.appendChild(modal);
    }
  };

  const HOST_CSS = `
    :host{all:initial!important;position:fixed!important;top:0!important;left:0!important;width:0!important;height:0!important;
      z-index:${Z_MAX}!important;font-family:system-ui,-apple-system,"Segoe UI",Roboto,Helvetica,Arial,sans-serif!important}
    .box{position:fixed;left:-9999px;top:-9999px;opacity:0;pointer-events:none;transition:opacity .18s ease;z-index:${Z_MAX}}
    .box.visible{pointer-events:auto}
    .btn{all:unset;box-sizing:border-box;width:${BUTTON_SIZE}px;height:${BUTTON_SIZE}px;display:flex;align-items:center;justify-content:center;
      border-radius:8px;background:rgba(15,15,15,.85);border:1px solid rgba(255,255,255,.15);color:#fff;cursor:pointer;
      box-shadow:0 4px 12px rgba(0,0,0,.4);transition:background .15s,transform .15s,border-color .15s}
    .btn:hover{background:var(--accent,#8b7cff);border-color:var(--accent,#8b7cff);transform:scale(1.05)}
    .btn svg{width:20px;height:20px;fill:currentColor}
    .toast{position:fixed;bottom:40px;left:50%;transform:translate(-50%,20px);background:#222;color:#fff;padding:10px 20px;border-radius:4px;
      border-left:4px solid var(--accent,#8b7cff);opacity:0;transition:all .3s;pointer-events:none;box-shadow:0 5px 20px rgba(0,0,0,.4);
      font-size:14px;z-index:${Z_MAX}}
    .toast.show{opacity:1;transform:translate(-50%,0)}
    .modal{position:fixed;inset:0;display:flex;align-items:center;justify-content:center;z-index:${Z_MAX};font-size:13px;color:#e0e0e0}
    .overlay{position:absolute;inset:0;background:rgba(0,0,0,.65);backdrop-filter:blur(3px)}
    .dialog{position:relative;width:640px;max-width:calc(100vw - 32px);max-height:calc(100vh - 32px);display:flex;flex-direction:column;
      background:#1a1a1a;border:1px solid #333;border-radius:8px;box-shadow:0 20px 50px rgba(0,0,0,.6);overflow:hidden}
    .head,.foot{display:flex;align-items:center;gap:10px;padding:12px 20px;background:#222}
    .head{justify-content:space-between;border-bottom:1px solid #333}
    .head h3{margin:0;font-size:15px;font-weight:600;color:#fff}
    .x{all:unset;cursor:pointer;color:#888;display:flex}
    .x:hover{color:#fff}
    .x svg{width:20px;height:20px;fill:currentColor}
    .body{padding:16px 20px;overflow-y:auto}
    .cols{display:flex;flex-wrap:wrap;gap:24px}
    .col{flex:1 1 240px;min-width:0}
    .title{font-size:11px;text-transform:uppercase;letter-spacing:1px;color:#888;font-weight:700;border-bottom:1px solid #333;
      padding-bottom:4px;margin:14px 0 10px}
    .col .title:first-child{margin-top:0}
    .row{display:flex;align-items:center;gap:8px;margin-bottom:10px;cursor:pointer}
    .field{display:flex;align-items:center;justify-content:space-between;gap:10px;margin-bottom:10px}
    .field > span:first-child{color:#ccc}
    .choice{display:flex;flex-direction:column;gap:5px;margin-bottom:10px;color:#ccc}
    .slider input{flex:1;min-width:80px}
    .val{width:32px;text-align:right;color:#aaa;font-variant-numeric:tabular-nums}
    input[type=checkbox]{width:15px;height:15px;margin:0;accent-color:var(--accent,#8b7cff);cursor:pointer;flex:none}
    input[type=range]{accent-color:var(--accent,#8b7cff)}
    input[type=number],input[type=text],select,textarea{background:#2a2a2a;border:1px solid #444;color:#fff;padding:6px 8px;border-radius:4px;
      font:inherit;box-sizing:border-box}
    input[type=number]{width:90px}
    input[type=text]{width:150px}
    textarea{width:100%;resize:vertical;font-family:ui-monospace,Consolas,monospace}
    input:focus,select:focus,textarea:focus{outline:none;border-color:var(--accent,#8b7cff)}
    .shortcut{text-align:center;font-weight:600;color:var(--accent,#8b7cff);cursor:pointer}
    .shortcut.recording{background:var(--accent,#8b7cff);color:#fff;border-color:var(--accent,#8b7cff)}
    .grid{display:grid;grid-template-columns:repeat(3,26px);grid-template-rows:repeat(3,18px);gap:5px;background:#2a2a2a;padding:8px;
      border:1px solid #444;border-radius:6px;width:max-content;margin-bottom:12px}
    .cell{background:#444;border-radius:3px;cursor:pointer}
    .cell:hover{background:#666}
    .cell.active{background:var(--accent,#8b7cff)}
    .note{color:#888;font-size:12px;margin:10px 0 0}
    .foot{justify-content:flex-end;border-top:1px solid #333}
    .ver{margin-right:auto;color:#666;font-size:12px}
    .foot button{all:unset;cursor:pointer;padding:7px 18px;border-radius:4px;font-weight:600}
    .cancel{color:#aaa;border:1px solid #444}
    .cancel:hover{color:#fff;border-color:#666}
    .save{background:var(--accent,#8b7cff);color:#fff}
    .save:hover{background:#d63030}
  `;

  function applySettings() {
    if (S.autoPip) {
      if (getVideos().some((v) => !v.paused)) Auto.register();
    } else {
      Auto.unregister();
    }
    if (Hover.btn) Hover.btn.title = `Picture-in-picture${S.shortcut ? ` (${S.shortcut})` : ''} — right-click for settings`;
    if (Hover.host) Hover.host.style.setProperty('--accent', S.accent);
  }

  // Debugging (this script's isolated world only; the page can't see it): __vivaldiFpipState() in DevTools'
  // "Vivaldi Picture-In-Picture" context returns the subtitle bridge's report.
  window.__vivaldiFpipState = () => (session && session.captions.core ? JSON.parse(session.captions.core.state()) : null);

  // —— Init ——
  async function init() {
    S = normalize(await Store.get(SETTINGS_KEY));
    scaleCache = validScale(await Store.get(SIZE_KEY));
    const prefs = await Store.get(UI_KEY);
    uiPrefs = prefs && typeof prefs === 'object' ? { remaining: !!prefs.remaining } : {};
    patchPagePip();
    Frame.init();
    if (!IN_FRAME) SmallWindow.init();

    let lastMove = 0;
    document.addEventListener('mousemove', (e) => {
      const now = Date.now();
      if (now - lastMove < 80) return;
      lastMove = now;
      Hover.onMouseMove(e);
    }, { passive: true, capture: true });

    document.addEventListener('keydown', (e) => {
      if (!S.shortcut) return;
      if (Hover.host && e.composedPath().includes(Hover.host)) return;
      if (comboFromEvent(e) !== S.shortcut) return;
      e.preventDefault();
      e.stopPropagation();
      togglePipForPage();
    }, true);

    // Media events don't bubble, but capture listeners on document still see them.
    document.addEventListener('play', (e) => {
      if (e.target && e.target.tagName === 'VIDEO') Auto.register();
    }, true);
    document.addEventListener('visibilitychange', () => Auto.onVisibility());
    document.addEventListener('fullscreenchange', () => Hover.hide());
    document.addEventListener('scroll', () => Hover.hide(), { passive: true, capture: true });

    // SPA navigation (YouTube): put the video back before the page swaps content.
    document.addEventListener('yt-navigate-start', () => { if (session) session.close('navigate'); });
    window.addEventListener('pagehide', () => { if (session) session.close('navigate'); });

    if (typeof chrome !== 'undefined' && Store.backend === 'chrome') {
      try {
        chrome.storage.onChanged.addListener((changes, areaName) => {
          if (areaName === 'local' && changes[SETTINGS_KEY]) {
            const old = S;
            S = normalize(changes[SETTINGS_KEY].newValue);
            applySettings();
            if (session && !session.restored) {
              // Changed in another tab's player (or this one: then nothing differs and this is a no-op).
              const key = ['subOffset', 'subsBridge'].find((k) => old[k] !== S[k]);
              session.applyLook(key);
              if (!session.settingsPanel.hidden) session.renderSettings();
            }
          }
        });
      } catch (_) { /* ignore */ }
    }

    applySettings();
    LOG(`Firefox-style PiP v${VERSION} loaded (storage: ${Store.backend}, document PiP: ${'documentPictureInPicture' in window})`);
  }

  init().catch((e) => console.error('[FPiP] init failed', e));
})();
