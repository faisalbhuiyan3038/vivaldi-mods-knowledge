// PiP window helper for Vivaldi's UI (window.html)  v1.2.0
//
// Companion to the Firefox-style picture-in-picture mod (picture-in-picture.js in
// resources\vivaldi\components\picture-in-picture\). Web pages can't move windows between monitors or make a
// PiP window fullscreen, but Vivaldi's UI can. The PiP mod asks this helper (cross-extension message) to:
//   enterFullscreen → move the video's tab into its own window on the monitor the PiP window is on and make
//                     that window fullscreen (your browsing window on the other monitor is left alone);
//   exitFullscreen  → move the tab back to its original window and position;
//   pipOpened/pipClosed → remember where you leave PiP windows (monitor, corner, size — for all sites) and open
//                     new ones there, like Firefox;
//   openSmall/closeSmall → move a tab with an embedded player into a small window that shows only the player, and back;
//   offer/take → prove to the page that a request (live mirror, small window) comes from this mod in the player's frame.
// It also injects the PiP mod into extensions' own pages (chrome-extension://), which Vivaldi skips.
//
// Install: copy this file into resources\vivaldi\custom-js\ (or wherever your other window.html mods live)
// and add  <script src="custom-js/pip-window-helper.js"></script>  before </body> in window.html.

(() => {
  'use strict';
  if (window.__vivaldiPipHelper) return;
  window.__vivaldiPipHelper = true;

  const VERSION = 3;
  const PIP_COMPONENT_ID = 'jffbochibkahlbbmanpmndnhmeliecah'; // Vivaldi's internal picture-in-picture component
  const LOG = (...a) => console.debug('[FPiP helper]', ...a);
  // The site a message comes from, as the browser reports it. "null" (a sandboxed frame) says nothing.
  const originOf = (sender) => {
    try { const o = sender.origin || new URL(sender.url).origin; return o === 'null' ? null : o; } catch (_) { return null; }
  };

  // Every Vivaldi window runs its own copy of window.html (and of this helper). Only the window that currently
  // holds the sender's tab answers, so each request is handled exactly once.
  const myWindowId = chrome.windows.getCurrent().then((w) => w.id);

  // —— PiP placement memory (shared by all windows and all sites: chrome.storage.local of Vivaldi's UI;
  //    window.html's localStorage is null in Vivaldi) ——
  // Chromium always opens a document PiP window bottom-right on the primary monitor and forgets where you put it.
  // We remember the last place (monitor + nearest corner + size) and move every new PiP window there.
  const PLACEMENT_KEY = 'fpip.placement';
  const createdAt = new Map(); // windowId -> time created (to identify a freshly opened PiP window)
  const bounds = new Map();    // windowId -> last known bounds
  const pipByTab = new Map();  // opener tabId -> PiP windowId
  const offers = new Map();    // tabId -> { code, origin, until } (a player in a frame asks to be mirrored)
  const applied = new Map();   // PiP windowId -> the saved placement we restored it from (to avoid drift)
  const rememberBounds = (w) => bounds.set(w.id, { left: w.left, top: w.top, width: w.width, height: w.height });
  chrome.windows.onCreated.addListener((w) => { createdAt.set(w.id, Date.now()); rememberBounds(w); });
  // Keep a closed window's last bounds briefly: the PiP mod's "pipClosed" message can arrive after the removal.
  chrome.windows.onRemoved.addListener((id) => { createdAt.delete(id); setTimeout(() => bounds.delete(id), 30000); });
  chrome.windows.onBoundsChanged.addListener(rememberBounds);

  const loadPlacement = async () => {
    try { return (await chrome.storage.local.get(PLACEMENT_KEY))[PLACEMENT_KEY] || null; } catch (_) { return null; }
  };
  const savePlacement = async (p) => {
    try { await chrome.storage.local.set({ [PLACEMENT_KEY]: p }); } catch (e) { LOG('could not save placement:', e && e.message); }
  };
  // Content size of aspect `ar` at scale `s` (√ of the area), shrunk to fit maxW×maxH.
  const fitAspectSize = (ar, s, maxW, maxH) => {
    const w = s * Math.sqrt(ar), h = s / Math.sqrt(ar);
    const k = Math.min(1, maxW / w, maxH / h);
    return { w: Math.round(w * k), h: Math.round(h * k) };
  };
  const validRect = (r) => !!r && [r.left, r.top, r.width, r.height].every(Number.isFinite) && r.width > 100 && r.height > 100;

  // The PiP window is a one-tab about:blank window that appeared just now and isn't the opener's window.
  async function findNewPipWindow(openerWindowId) {
    const all = await chrome.windows.getAll({ populate: true });
    const cands = all.filter((w) => w.id !== openerWindowId && w.tabs && w.tabs.length === 1 &&
      w.tabs[0].url === 'about:blank' && w.state !== 'fullscreen');
    const recent = cands.filter((w) => Date.now() - (createdAt.get(w.id) || 0) < 10000);
    const pick = (recent.length ? recent : cands).sort((a, b) => b.id - a.id)[0];
    if (pick) rememberBounds(pick);
    return pick || null;
  }

  // Where should a PiP window of size w×h go, given the saved placement? Same monitor, same nearest corner.
  function targetBounds(p, w, h) {
    const s = p.screen;
    const b = p.bounds;
    const width = Math.round(Math.min(p.keepSize ? b.width : w, s.width));
    const height = Math.round(Math.min(p.keepSize ? b.height : h, s.height));
    const dl = b.left - s.left, dr = s.left + s.width - (b.left + b.width);
    const dt = b.top - s.top, db = s.top + s.height - (b.top + b.height);
    let left = dl <= dr ? s.left + dl : s.left + s.width - dr - width;
    let top = dt <= db ? s.top + dt : s.top + s.height - db - height;
    left = Math.round(Math.min(Math.max(left, s.left), s.left + s.width - width));
    top = Math.round(Math.min(Math.max(top, s.top), s.top + s.height - height));
    return { left, top, width, height };
  }

  // —— Fullscreen window: Vivaldi side effects ——
  // "Always use Auto-hide in Fullscreen" is decided by whether the *active* window is fullscreen, so while our
  // fullscreen window is focused every other window (and the PiP) switches to auto-hide too, and focusing one of
  // them flips it back mid-transition, which can crash Vivaldi. Plain fullscreen hides the UI anyway, so turn the
  // setting off while a fullscreen window of ours is open. The marker in storage lets any window's helper (or the
  // next start, after a crash) put it back.
  const AUTOHIDE_PREF = 'vivaldi.auto_hide.in_fullscreen';
  const AUTOHIDE_KEY = 'fpip.autoHideSuspended'; // { windowIds: [our fullscreen windows] }
  const prefValue = async (path) => { const p = await vivaldi.prefs.get(path); return p && typeof p === 'object' && 'value' in p ? p.value : p; };
  const heldAutoHide = async () => (await chrome.storage.local.get(AUTOHIDE_KEY))[AUTOHIDE_KEY] || null;

  async function suspendAutoHide(windowId) {
    try {
      const held = await heldAutoHide();
      if (held) return chrome.storage.local.set({ [AUTOHIDE_KEY]: { windowIds: [...new Set([...held.windowIds, windowId])] } });
      if ((await prefValue(AUTOHIDE_PREF)) !== true) return;
      await chrome.storage.local.set({ [AUTOHIDE_KEY]: { windowIds: [windowId] } });
      await vivaldi.prefs.set({ path: AUTOHIDE_PREF, value: false });
    } catch (e) { LOG('could not suspend auto-hide in fullscreen:', e && e.message); }
  }

  // `closingId` is leaving fullscreen; null = only drop windows that no longer exist (startup).
  async function restoreAutoHide(closingId = null) {
    try {
      const held = await heldAutoHide();
      if (!held) return;
      const open = new Set((await chrome.windows.getAll()).map((w) => w.id));
      const left = held.windowIds.filter((id) => id !== closingId && open.has(id));
      if (left.length) {
        if (left.length !== held.windowIds.length) await chrome.storage.local.set({ [AUTOHIDE_KEY]: { windowIds: left } });
        return;
      }
      await chrome.storage.local.remove(AUTOHIDE_KEY);
      // Only undo our own change: if the setting isn't off any more, the user changed it meanwhile.
      if ((await prefValue(AUTOHIDE_PREF)) === false) await vivaldi.prefs.set({ path: AUTOHIDE_PREF, value: true });
      LOG('auto-hide in fullscreen restored');
    } catch (e) { LOG('could not restore auto-hide in fullscreen:', e && e.message); }
  }
  chrome.windows.onRemoved.addListener((id) => { restoreAutoHide(id); });
  restoreAutoHide();

  // Moving a tab to another window drops its workspace and stack (Vivaldi keeps them in the tab's vivExtData), so
  // it would come back from fullscreen in the Default workspace, unstacked. The helper that sent it away (in the
  // original window, which stays open) remembers both and restores them when the tab is attached here again.
  const ext = (t) => { try { return JSON.parse(t.vivExtData || '{}'); } catch (_) { return {}; } };
  const homes = new Map();  // tabId -> { workspaceId, group, title, mates } (tabs sent to fullscreen from here)
  const homing = new Map(); // tabId -> promise of goHome (activateTab waits for it)

  async function homeOf(tabId) {
    const t = await chrome.tabs.get(tabId);
    const e = ext(t);
    const mates = e.group ? (await chrome.tabs.query({ windowId: t.windowId })).filter((x) => x.id !== tabId && ext(x).group === e.group) : [];
    return { workspaceId: e.workspaceId || 0, group: e.group || null, title: e.fixedGroupTitle || '', mates: mates.map((x) => x.id) };
  }

  // tabsPrivate.move reports failure in its result. 8.3 refuses moves into a workspace with no tabs (the video
  // may have been its only one): give it a placeholder tab for the move, as Vivaldi does.
  async function tabsMove(opts, windowId) {
    const run = async () => {
      const r = await vivaldi.tabsPrivate.move(opts);
      if (r && r.success === false) throw new Error(r.message || 'tab move failed');
      return r;
    };
    try { return await run(); } catch (e) {
      const ws = opts.workspaceId;
      if (!ws || ws === 'window' || !/invalid workspaceId/.test(e.message)) throw e;
      const ph = await chrome.tabs.create({ windowId, workspaceId: ws, active: false, url: 'about:blank' });
      try { return await run(); } finally { await chrome.tabs.remove(ph.id).catch(() => {}); }
    }
  }

  async function goHome(tabId, home) {
    const t = await chrome.tabs.get(tabId);
    const ws = home.workspaceId || 'window';
    const here = await chrome.tabs.query({ windowId: t.windowId });
    const stack = home.group && here.filter((x) => x.id !== tabId && ext(x).group === home.group);
    if (stack && stack.length) {
      // Its stack is still there: back into it (that also puts it in the stack's workspace).
      await tabsMove({ tabIds: [tabId], target: stack[stack.length - 1].id, tweaks: ['do-not-reparent', 'into'], workspaceId: ws }, t.windowId);
    } else if (home.group) {
      // It was a two-tab stack, which dissolved when it left: stack it again with the tab(s) that are left.
      // New stacks land in the active workspace, so stack first, then move the stack.
      const mates = here.filter((x) => home.mates.includes(x.id) && !ext(x).group).map((x) => x.id);
      if (mates.length) {
        const r = await tabsMove({ tabIds: [...mates, tabId], target: mates[0], tweaks: ['do-not-reparent', 'create-new-group'] }, t.windowId);
        if (r && r.group && home.title) await vivaldi.tabsPrivate.setGroupProperties({ groupExtId: r.group, groupTitle: home.title });
        if (home.workspaceId) await tabsMove({ tabIds: [...mates, tabId], target: 'last', tweaks: ['do-not-reparent'], workspaceId: ws }, t.windowId);
      } else if (home.workspaceId) {
        await tabsMove({ tabIds: [tabId], target: 'last', tweaks: ['do-not-reparent'], workspaceId: ws }, t.windowId);
        await chrome.tabs.move(tabId, { index: t.index });
      }
    } else if (home.workspaceId) {
      await tabsMove({ tabIds: [tabId], target: 'last', tweaks: ['do-not-reparent'], workspaceId: ws }, t.windowId);
      await chrome.tabs.move(tabId, { index: t.index }); // the workspace move put it last
    }
  }

  chrome.tabs.onAttached.addListener(async (tabId, info) => {
    const home = homes.get(tabId);
    if (!home || info.newWindowId !== (await myWindowId)) return;
    homes.delete(tabId);
    const p = goHome(tabId, home).catch((e) => LOG('could not put tab', tabId, 'back in its workspace:', e && e.message));
    homing.set(tabId, p);
    await p;
    homing.delete(tabId);
    if (home.activate) await showTab(tabId).catch((e) => LOG('could not show tab', tabId, e && e.message));
    if (home.spare) { // the start page that kept this window open; gone if the user went somewhere with it
      const t = await chrome.tabs.get(home.spare.id).catch(() => null);
      if (t && (t.pendingUrl || t.url) === home.spare.url) await chrome.tabs.remove(t.id);
    }
  });
  chrome.tabs.onRemoved.addListener((tabId) => homes.delete(tabId)); // closed in the fullscreen window

  // Activating a tab doesn't switch Vivaldi to its workspace. VividMenu (optional) knows how; without it the tab
  // is activated in its workspace and shows when you switch there.
  async function showWorkspaceOf(tabId) {
    const VM = window.VividMenu;
    if (!VM || typeof VM.switchWorkspace !== 'function') return;
    const ws = ext(await chrome.tabs.get(tabId)).workspaceId || 0;
    if (VM.activeWorkspace() !== ws) await VM.switchWorkspace(ws);
  }

  async function showTab(tabId) {
    await showWorkspaceOf(tabId);
    const t = await chrome.tabs.update(tabId, { active: true });
    await chrome.windows.update(t.windowId, { focused: true });
  }

  // —— Small window ——
  // For players embedded from another site: the tab moves into a window of its own, and the copy of this helper in
  // that window hides Vivaldi's interface there and adds a slim bar.
  const SMALL_KEY = 'fpip.small';                // { [windowId]: { tabId, origWindowId, origIndex, remember, fit } }
  const SMALL_PLACE_KEY = 'fpip.smallPlacement'; // bounds of the last one
  const SMALL_BAR = 28;
  const SMALL_SIZE = { width: 664, height: 400 }; // with the bar: 16:9, just above Vivaldi's smallest window
  const stored = async (key) => (await chrome.storage.local.get(key))[key] || null;
  let small = null; // this window's entry
  let bar = null;
  let showSite = null;

  async function openSmall(tab, msg) {
    const home = await homeOf(tab.id);
    let spare = null;
    if ((await chrome.tabs.query({ windowId: tab.windowId })).length === 1) {
      const t = await chrome.tabs.create({ windowId: tab.windowId, active: false }); // or the window would close
      await new Promise((r) => setTimeout(r, 300)); // until it has its address
      const now = await chrome.tabs.get(t.id);
      spare = { id: t.id, url: now.pendingUrl || now.url };
    }
    homes.set(tab.id, { ...home, activate: true, spare });
    const win = await chrome.windows.create({ tabId: tab.id, focused: true });
    await chrome.windows.update(win.id, { state: 'normal' });
    let fit = validRect(msg.screen) ? msg.screen : true;
    const last = msg.remember && await stored(SMALL_PLACE_KEY);
    // Chromium refuses bounds outside every screen (a monitor that's gone): then as if it were the first time.
    if (validRect(last)) await chrome.windows.update(win.id, last).then(() => { fit = null; }, () => {});
    await chrome.storage.local.set({ [SMALL_KEY]: { ...await stored(SMALL_KEY),
      [win.id]: { tabId: tab.id, origWindowId: tab.windowId, origIndex: tab.index, remember: !!msg.remember, fit } } });
    LOG('tab', tab.id, 'in small window', win.id);
    return { ok: true, windowId: win.id };
  }

  // The page gets its own look back.
  const collapse = (tabId, detail) => chrome.scripting.executeScript({ target: { tabId }, args: [detail],
    func: (d) => { document.dispatchEvent(new CustomEvent('vivaldi-fpip-collapse', { detail: d })); } })
    .catch((e) => LOG('could not tell the page:', e && e.message));

  async function leaveSmall(pause) {
    const id = await myWindowId;
    if (!small) return;
    const { tabId, origWindowId, origIndex, remember } = small;
    if (remember) {
      const { left, top, width, height, state } = await chrome.windows.get(id);
      if (state === 'normal') await chrome.storage.local.set({ [SMALL_PLACE_KEY]: { left, top, width, height } });
    }
    await collapse(tabId, pause ? 'pause' : 'keep');
    if (await chrome.windows.get(origWindowId).catch(() => null)) {
      // This window and this copy of the helper close with it; the original window's helper does the rest (onAttached).
      await chrome.tabs.move(tabId, { windowId: origWindowId, index: origIndex });
    } else {
      await forgetSmall(id);
      await chrome.windows.update(id, { state: 'maximized' });
    }
  }

  async function forgetSmall(id) {
    const all = await stored(SMALL_KEY);
    if (!all || !all[id]) return;
    delete all[id];
    await chrome.storage.local.set({ [SMALL_KEY]: all });
  }

  // Make this window look like what the entry says.
  async function dressSmall() {
    const id = await myWindowId;
    const entry = ((await stored(SMALL_KEY)) || {})[id] || null;
    if (!!entry === !!small) return;
    small = entry;
    if (!entry) { bar.forEach((el) => el.remove()); bar = null; return; }
    const make = (tag, props, ...kids) => { const el = Object.assign(document.createElement(tag), props); el.append(...kids); return el; };
    const button = (name, text, pause) => {
      const b = make('button', { textContent: text });
      b.dataset.do = name;
      b.addEventListener('click', () => leaveSmall(pause).catch((e) => LOG('could not go back:', e && e.message)));
      return b;
    };
    // The address bar is hidden, so the site comes first, and stays right when the page changes.
    const site = make('b'), title = make('span');
    showSite = (t) => { try { site.textContent = new URL(t.url).host; } catch (_) { site.textContent = ''; } title.textContent = t.title || ''; };
    showSite(await chrome.tabs.get(entry.tabId));
    const css = make('style', { textContent: `
      #header,.mainbar,#panels-container,#tabs-container,#tabs-tabbar-container,.bookmark-bar,#footer{display:none!important}
      #browser{padding-top:${SMALL_BAR}px!important;box-sizing:border-box!important}
      #main,.inner,#webview-container,#webpage-stack,.webpageview,.webpageview webview{margin:0!important;padding:0!important;
        border:0!important;border-radius:0!important}
      #fpip-bar{position:fixed;inset:0 0 auto;height:${SMALL_BAR}px;z-index:100;display:flex;align-items:center;background:#16161c;color:#ddd;
        font:12px system-ui,"Segoe UI",sans-serif;-webkit-app-region:drag;user-select:none}
      #fpip-bar span{flex:1;min-width:0;padding:0 10px;overflow:hidden;white-space:nowrap;text-overflow:ellipsis}
      #browser.fullscreen{padding-top:0!important}
      body:has(#browser.fullscreen) #fpip-bar{display:none}
      #fpip-bar b{flex:none;max-width:50%;padding-left:10px;overflow:hidden;white-space:nowrap;text-overflow:ellipsis;direction:rtl} /* cut at the front: the end tells whose site it is */
      #fpip-bar button{all:unset;box-sizing:border-box;height:100%;padding:0 12px;display:flex;align-items:center;cursor:default;
        -webkit-app-region:no-drag}
      #fpip-bar button:hover,#fpip-bar button:focus-visible{background:rgba(255,255,255,.14)}
      #fpip-bar button[data-do=close]:hover{background:#c42b1c;color:#fff}` });
    bar = [css, make('div', { id: 'fpip-bar' }, site, title, button('back', 'Back to tab', false), button('close', 'Close', true))];
    document.head.append(css);
    document.body.append(bar[1]);
    if (entry.fit) {
      const frame = (n) => Math.min(40, Math.max(0, n));
      const width = SMALL_SIZE.width + frame(outerWidth - innerWidth), height = SMALL_SIZE.height + frame(outerHeight - innerHeight);
      const s = entry.fit;
      await chrome.windows.update(id, { width, height, ...(validRect(s)
        ? { left: Math.round(s.left + s.width - width - 16), top: Math.round(s.top + s.height - height - 16) } : {}) });
    }
  }
  const dress = () => dressSmall().catch((e) => LOG('small window:', e && e.message));
  chrome.storage.onChanged.addListener((changes, area) => { if (area === 'local' && changes[SMALL_KEY]) dress(); });
  chrome.windows.onRemoved.addListener((id) => { forgetSmall(id); });
  chrome.tabs.onUpdated.addListener((id, _, t) => { if (small && bar && id === small.tabId) showSite(t); });
  (async () => { // entries left by a crash
    const open = new Set((await chrome.windows.getAll()).map((w) => String(w.id)));
    for (const id of Object.keys((await stored(SMALL_KEY)) || {})) if (!open.has(id)) await forgetSmall(id);
  })().then(dress);
  // Players like to open ads in new tabs. There is no tab bar here to get back from one, so it goes to the main window.
  chrome.tabs.onCreated.addListener(async (t) => {
    if (!small || t.id === small.tabId || t.windowId !== (await myWindowId)) return;
    const { tabId, origWindowId } = small;
    try {
      await chrome.windows.get(origWindowId);
      await chrome.tabs.move(t.id, { windowId: origWindowId, index: -1 });
      await chrome.tabs.update(tabId, { active: true });
    } catch (_) { // no main window any more: this becomes one
      await collapse(tabId, 'keep');
      await forgetSmall(await myWindowId);
    }
  });

  // —— Extension pages ——
  // Vivaldi injects the PiP component only into web pages, never into chrome-extension:// pages, so videos played
  // by extensions (in their own tab) get no PiP button and no auto-PiP. Vivaldi's UI may script those pages, so we
  // inject the same script ourselves. It then runs in the UI's content-script world: its chrome.runtime is the UI's,
  // so its requests arrive here over a runtime port instead of onMessageExternal. To stay as light as Vivaldi (which
  // only injects once a page creates a <video>), a tiny probe goes in first and asks for the full script when it
  // sees a video.
  const PIP_SCRIPT = 'components/picture-in-picture/picture-in-picture.js';
  const EXT_URL = /^chrome-extension:\/\/([a-p]{32})\//;
  const isForeignExtUrl = (url) => {
    const m = EXT_URL.exec(url || '');
    return !!m && m[1] !== chrome.runtime.id && m[1] !== PIP_COMPONENT_ID;
  };

  function videoProbe(skipIds) {
    // Injected into all frames: only other extensions' pages (web frames already get Vivaldi's own copy).
    if (location.protocol !== 'chrome-extension:' || skipIds.includes(location.host)) return;
    if (window.__vivaldiFpipProbe) return;
    window.__vivaldiFpipProbe = true;
    let asked = false;
    const ask = () => {
      if (asked) return;
      asked = true;
      cleanup();
      try { chrome.runtime.sendMessage({ fpip: 'injectPip' }, () => void chrome.runtime.lastError); } catch (_) { /* ignore */ }
    };
    const onMedia = (e) => { if (e.target && e.target.tagName === 'VIDEO') ask(); };
    const mo = new MutationObserver(() => { if (document.querySelector('video')) ask(); });
    const cleanup = () => {
      mo.disconnect();
      document.removeEventListener('play', onMedia, true);
      document.removeEventListener('loadedmetadata', onMedia, true);
    };
    // Media events don't bubble, but capture listeners on document still see them.
    document.addEventListener('play', onMedia, true);
    document.addEventListener('loadedmetadata', onMedia, true);
    mo.observe(document.documentElement || document, { childList: true, subtree: true });
    if (document.querySelector('video')) ask();
  }

  // Probe the frames of an extension tab. Vivaldi's tabs are webviews: chrome.webNavigation reports no frames or
  // load events for them, so go by tabs.onUpdated and let the probe skip frames that aren't extension pages.
  async function probeTab(tabId) {
    try {
      await chrome.scripting.executeScript({
        target: { tabId, allFrames: true }, func: videoProbe, args: [[chrome.runtime.id, PIP_COMPONENT_ID]]
      });
    } catch (e) { LOG('could not probe tab', tabId, e && e.message); }
  }

  // Only the helper of the window holding the tab probes it.
  chrome.tabs.onUpdated.addListener(async (tabId, change, tab) => {
    if (change.status !== 'complete' || !isForeignExtUrl(tab.url)) return;
    if (tab.windowId === (await myWindowId)) probeTab(tabId);
  });
  // Extension tabs already open when this window (re)loads; a tab moved here keeps its probe (guarded anyway).
  myWindowId.then(async (id) => {
    const tabs = await chrome.tabs.query({ windowId: id, url: 'chrome-extension://*/*' });
    for (const t of tabs) if (isForeignExtUrl(t.url) && t.status === 'complete') probeTab(t.id);
  }).catch(() => {});

  // Requests from our scripts inside other extensions' pages (never Vivaldi's own pages). The probe sends a plain
  // message (no reply needed); the PiP mod uses a "fpip" port, because Vivaldi's own onMessage listeners would
  // answer a plain message before us.
  const fromExtPage = (sender) => sender && sender.id === chrome.runtime.id && sender.tab && isForeignExtUrl(sender.url);
  chrome.runtime.onMessage.addListener((msg, sender) => {
    if (msg && msg.fpip === 'injectPip' && fromExtPage(sender)) route(msg, sender, () => {});
    return false;
  });
  chrome.runtime.onConnect.addListener((port) => {
    if (port.name !== 'fpip' || !fromExtPage(port.sender)) return;
    port.onMessage.addListener((msg) => {
      if (!msg || !msg.fpip) return;
      route(msg, port.sender, (reply) => { try { port.postMessage(reply); } catch (_) { /* caller gave up */ } });
    });
  });

  chrome.runtime.onMessageExternal.addListener((msg, sender, reply) => {
    if (sender.id !== PIP_COMPONENT_ID || !msg || !msg.fpip || !sender.tab) return false;
    return route(msg, sender, reply);
  });

  function route(msg, sender, reply) {
    myWindowId.then((id) => {
      if (sender.tab.windowId !== id) return;
      if (msg.fpip === 'exitFullscreen' || msg.fpip === 'closeSmall') {
        // Moving the tab out closes this (temporary) window and this copy of the helper with it, so answer first.
        reply({ ok: msg.fpip === 'exitFullscreen' || !!small });
        handle(msg, sender.tab).catch((e) => LOG(msg.fpip, 'failed:', e && e.message));
        return;
      }
      handle(msg, sender.tab, sender)
        .then(reply, (e) => reply({ ok: false, error: String((e && e.message) || e) }));
    });
    return true; // async reply
  }

  async function handle(msg, tab, sender) {
    switch (msg.fpip) {
      case 'ping':
        return { ok: true, version: VERSION };

      // The probe in an extension page saw a video: inject the PiP mod into that frame.
      case 'injectPip': {
        if (sender.id !== chrome.runtime.id) return { ok: false };
        await chrome.scripting.executeScript({ target: { tabId: tab.id, frameIds: [sender.frameId || 0] }, files: [PIP_SCRIPT] });
        LOG('PiP mod injected into', sender.url);
        return { ok: true };
      }

      case 'enterFullscreen': {
        const s = msg.screen || {};
        const valid = [s.left, s.top, s.width, s.height].every(Number.isFinite) && s.width > 100 && s.height > 100;
        const bounds = valid
          ? { left: Math.round(s.left + 40), top: Math.round(s.top + 40),
              width: Math.round(Math.min(960, s.width - 80)), height: Math.round(Math.min(600, s.height - 80)) }
          : {};
        const origin = { origWindowId: tab.windowId, origIndex: tab.index };
        homes.set(tab.id, await homeOf(tab.id));
        const win = await chrome.windows.create({ tabId: tab.id, focused: true, ...bounds });
        await suspendAutoHide(win.id);
        await chrome.windows.update(win.id, { state: 'fullscreen' });
        LOG('tab', tab.id, 'fullscreen in window', win.id, 'on', JSON.stringify(s));
        return { ok: true, windowId: win.id, ...origin };
      }

      case 'exitFullscreen': {
        let target = msg.origWindowId;
        try { await chrome.windows.get(target); } catch (_) { target = null; }
        await restoreAutoHide(tab.windowId);
        if (target === null) {
          // The original window is gone: keep the tab in this window, just leave fullscreen.
          await chrome.windows.update(tab.windowId, { state: 'maximized' });
          return { ok: true, stayed: true };
        }
        // The original window's helper puts it back in its workspace and stack when it arrives (see onAttached).
        await chrome.tabs.move(tab.id, { windowId: target, index: Number.isInteger(msg.origIndex) ? msg.origIndex : -1 });
        LOG('tab', tab.id, 'back in window', target, 'at', msg.origIndex);
        return { ok: true };
      }

      // Live mirror: a player's frame leaves a one-time code, and the top page's script fetches it to prove to the
      // frame who it is. Pages can't talk to this helper, and only the site that left the code can be asked for.
      case 'offer': {
        const origin = originOf(sender);
        if (!origin || !sender.frameId || typeof msg.code !== 'string' || msg.code.length !== 32) return { ok: false };
        offers.set(tab.id, { code: msg.code, mode: msg.mode, origin, until: Date.now() + 10000 });
        return { ok: true };
      }
      case 'take': {
        const o = offers.get(tab.id);
        if (!o || sender.frameId || o.origin !== msg.origin || o.mode !== msg.mode || Date.now() > o.until) return { ok: false };
        offers.delete(tab.id);
        return { ok: true, code: o.code };
      }

      // Small window for an embedded player, and back.
      case 'openSmall':
        if (sender.frameId) return { ok: false };
        if (small) { await leaveSmall(false); return { ok: true }; }
        return openSmall(tab, msg);
      case 'closeSmall':
        await leaveSmall(false);
        return { ok: true };

      // A PiP window just opened for this tab: move it to where the user last left one.
      case 'pipOpened': {
        const pip = await findNewPipWindow(tab.windowId);
        if (!pip) return { ok: false, error: 'PiP window not found' };
        pipByTab.set(tab.id, pip.id);
        const p = await loadPlacement();
        if (!msg.remember || !p || !validRect(p.screen) || !p.bounds) return { ok: true, moved: false };
        // Chromium ignores the position when moving and resizing a PiP window in one call (it clamps the size to
        // the current monitor and stays put), so: move to the monitor, resize there, then re-place at the corner
        // using the size Chromium actually allowed (resizing re-centres the window).
        // Size: the remembered scale (√ of the content area) in the video's own shape, so there are no black bars.
        // Older placements without a scale use their saved bounds.
        const f = msg.frame && Number.isFinite(msg.frame.dw) && Number.isFinite(msg.frame.dh) ? msg.frame : null;
        const ar = Number(msg.aspect);
        let t;
        if (p.keepSize && f && ar > 0.1 && ar < 10) {
          const scale = Number.isFinite(p.scale) ? p.scale
            : Math.sqrt(Math.max(1, p.bounds.width - f.dw) * Math.max(1, p.bounds.height - f.dh));
          const c = fitAspectSize(ar, scale, p.screen.width * 0.9 - f.dw, p.screen.height * 0.9 - f.dh);
          t = targetBounds({ ...p, keepSize: false }, c.w + f.dw, c.h + f.dh);
        } else {
          t = targetBounds(p, pip.width, pip.height);
        }
        await chrome.windows.update(pip.id, { left: t.left, top: t.top });
        const sized = await chrome.windows.update(pip.id, { width: t.width, height: t.height });
        const final = targetBounds({ ...p, keepSize: false }, sized.width, sized.height);
        const placed = await chrome.windows.update(pip.id, { left: final.left, top: final.top });
        rememberBounds(placed);
        applied.set(pip.id, { placement: p, bounds: { left: placed.left, top: placed.top, width: placed.width, height: placed.height } });
        LOG('PiP', pip.id, 'placed at', JSON.stringify(applied.get(pip.id).bounds));
        return { ok: true, moved: true, screen: p.screen };
      }

      // Resize the PiP window (to fit the video's shape). Web pages can't resize a PiP window without a user gesture;
      // Chromium also re-centres a resized PiP window, so put it back in the corner it was nearest to.
      case 'pipResize': {
        const id = pipByTab.get(tab.id);
        if (!id) return { ok: false, error: 'no PiP window for this tab' };
        const width = Math.round(msg.width), height = Math.round(msg.height);
        if (!(width > 100 && height > 60)) return { ok: false, error: 'bad size' };
        const before = bounds.get(id) || (await chrome.windows.get(id));
        const sized = await chrome.windows.update(id, { width, height });
        let placed = sized;
        if (validRect(msg.screen)) {
          const t = targetBounds({ screen: msg.screen, bounds: before, keepSize: false }, sized.width, sized.height);
          placed = await chrome.windows.update(id, { left: t.left, top: t.top });
        }
        rememberBounds(placed);
        return { ok: true, width: placed.width, height: placed.height };
      }

      // The placement's monitor is gone (the window landed on another screen): use that screen's bottom-right.
      case 'pipReset': {
        const id = pipByTab.get(tab.id);
        const s = msg.screen;
        if (!id || !validRect(s)) return { ok: false };
        const b = bounds.get(id) || (await chrome.windows.get(id));
        await chrome.windows.update(id, { left: Math.round(s.left + s.width - b.width - 16), top: Math.round(s.top + s.height - b.height - 16) });
        return { ok: true };
      }

      // Snap the PiP window to a corner of its screen (gear panel / Ctrl+Arrows).
      case 'pipMove': {
        const id = pipByTab.get(tab.id);
        const s = msg.screen;
        if (!id || !validRect(s) || !['l', 'r'].includes(msg.h) || !['t', 'b'].includes(msg.v)) return { ok: false };
        const b = bounds.get(id) || (await chrome.windows.get(id));
        const left = msg.h === 'l' ? s.left + 16 : s.left + s.width - b.width - 16;
        const top = msg.v === 't' ? s.top + 16 : s.top + s.height - b.height - 16;
        rememberBounds(await chrome.windows.update(id, { left: Math.round(left), top: Math.round(top) }));
        return { ok: true };
      }

      // The PiP window is closing: remember its monitor, position and size for next time.
      case 'pipClosed': {
        const id = pipByTab.get(tab.id);
        pipByTab.delete(tab.id);
        const b = id && bounds.get(id);
        const restoredFrom = id && applied.get(id);
        applied.delete(id);
        if (!msg.remember || !b || !validRect(msg.screen)) return { ok: true, saved: false };
        // Not moved/resized since we placed it (beyond DPI rounding): keep the saved placement as it is.
        if (restoredFrom) {
          const a = restoredFrom.bounds;
          const near = Math.abs(a.left - b.left) <= 12 && Math.abs(a.top - b.top) <= 12 &&
            Math.abs(a.width - b.width) <= 12 && Math.abs(a.height - b.height) <= 12;
          if (near) return { ok: true, saved: false, unchanged: true };
        }
        const c = msg.content;
        const scale = c && Number.isFinite(c.w) && Number.isFinite(c.h) && c.w > 50 && c.h > 50 ? Math.round(Math.sqrt(c.w * c.h)) : undefined;
        await savePlacement({ screen: msg.screen, bounds: b, keepSize: true, scale, at: Date.now() });
        LOG('remembered PiP placement', JSON.stringify(b), 'on', JSON.stringify(msg.screen));
        return { ok: true, saved: true };
      }

      // The video's tab got hidden without Chromium offering auto-PiP (e.g. it came back from the fullscreen window
      // as a background tab, or something other than a tab switch hid it) and the page has no user gesture to open
      // PiP itself. Chromium only offers auto-PiP when a tab stops being the active one, so flip: activate the video
      // tab for a moment, then give the active spot back to the tab the user is on.
      case 'nudgeAutoPip': {
        const t = await chrome.tabs.get(tab.id);
        if (t.active) return { ok: false, error: 'tab is active (window hidden or minimized?)' };
        const [current] = await chrome.tabs.query({ windowId: t.windowId, active: true });
        if (!current) return { ok: false, error: 'no active tab' };
        await chrome.tabs.update(t.id, { active: true });
        await new Promise((r) => setTimeout(r, 60));
        await chrome.tabs.update(current.id, { active: true });
        LOG('nudged auto-PiP for tab', t.id);
        return { ok: true };
      }

      // Sent after exitFullscreen for "back to tab"; answered by the helper of the window the tab is now in.
      case 'activateTab':
        await homing.get(tab.id);
        await showTab(tab.id);
        return { ok: true };

      default:
        return { ok: false, error: 'unknown request ' + msg.fpip };
    }
  }

  LOG(`v${VERSION} ready`);
})();
