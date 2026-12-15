// Undo Toast: closing a tab, a tab stack or a window shows a toast with an Undo button and a countdown.
// Undo brings back exactly what was closed through chrome.sessions, the same store as Ctrl+Shift+T.
// Needs the VModToast library (mods/js/vivid-toast). With VividMenu (mods/js/vivid-menu) loaded, an undone
// stack comes back as a stack.
(() => {
  'use strict';

  const TIMEOUT_MS = 6000; // how long the toast (and the chance to undo) stays
  const BURST_MS = 350;    // closes this close together count as one (closing a stack, "close tabs to the right")

  const myWindow = () => window.vivaldiWindowId;
  const recentlyClosed = n => new Promise(res => chrome.sessions.getRecentlyClosed({ maxResults: n }, s => res(s || [])));
  const restore = id => new Promise(res => chrome.sessions.restore(id, res));
  const meta = tab => { try { return JSON.parse(tab?.vivExtData || '{}'); } catch { return {}; } };

  // Titles and stack names, remembered while tabs are open, so the toast can say what was closed.
  // When a stack is closed and shrinks to one tab, Vivaldi unstacks that last tab just before closing it,
  // so a stack that was cleared a moment ago still counts.
  const known = new Map(); // tabId -> { title, stack, group, unstackedAt }
  const remember = tab => {
    const m = meta(tab), prev = known.get(tab.id), title = tab.title || tab.url || 'Tab';
    if (m.group) known.set(tab.id, { title, group: m.group, stack: m.fixedGroupTitle || null, unstackedAt: 0 });
    else if (prev?.group) known.set(tab.id, { ...prev, title, unstackedAt: prev.unstackedAt || performance.now() }); // just left its stack
    else known.set(tab.id, { title, group: null, stack: null, unstackedAt: 0 });
  };
  const atClose = info => (info && info.unstackedAt && performance.now() - info.unstackedAt > 1000 ? { ...info, group: null, stack: null } : info);
  chrome.tabs.query({}, tabs => tabs.forEach(remember));
  chrome.tabs.onCreated.addListener(remember);
  chrome.tabs.onUpdated.addListener((_, change, tab) => { if (change.title || change.url || 'vivExtData' in change) remember(tab); });

  const style = document.createElement('style');
  style.textContent = `
    .undo-toast-bar { position: absolute; left: 0; bottom: 0; height: 2px; width: 100%; transform-origin: left;
      background: var(--colorHighlightBg, Highlight); animation: undo-toast-count ${TIMEOUT_MS}ms linear forwards; }
    .vmod-toast:hover .undo-toast-bar { animation-play-state: paused; }
    @keyframes undo-toast-count { to { transform: scaleX(0); } }
    @media (forced-colors: active) { .undo-toast-bar { background: Highlight; } }
    @media (prefers-reduced-motion: reduce) { .undo-toast-bar { display: none; } }`;
  document.head.append(style);

  const toast = (message, onUndo) => {
    if (!window.VModToast) return void console.warn('[UndoToast] needs the VModToast library (mods/js/vivid-toast)');
    const el = window.VModToast.show(message, {
      id: 'undo-toast', title: 'Closed', type: 'info', timeout: TIMEOUT_MS,
      button: { text: 'Undo', action: onUndo },
    });
    if (el && !el.querySelector('.undo-toast-bar')) {
      el.style.position ||= 'relative';
      el.style.overflow = 'hidden';
      el.append(Object.assign(document.createElement('div'), { className: 'undo-toast-bar' }));
    } else if (el) { // the same toast reused for a newer close: restart the countdown
      const bar = el.querySelector('.undo-toast-bar');
      bar.style.animation = 'none'; void bar.offsetWidth; bar.style.animation = '';
    }
  };

  // What this mod needs, for Mod Doctor (mods/js/mod-doctor) to check after an update.
  (window.ModDoctorQueue ||= []).push({ mod: 'UndoToast', globals: ['VModToast'],
    apis: ['chrome.sessions.restore', 'chrome.sessions.getRecentlyClosed', 'vivaldiWindowId'] });

  // ---- Tabs: gather a burst of closes in this window into one toast ----
  let burst = null; // { ids: [], timer }
  chrome.tabs.onRemoved.addListener((tabId, info) => {
    const closed = atClose(known.get(tabId));
    known.delete(tabId);
    if (window.VModInternalTabs?.has(tabId)) return; // a tab a mod opened for itself (Vivid Peek), not the user's
    if (info.isWindowClosing || info.windowId !== myWindow()) return;
    if (!burst) burst = { tabs: [] };
    burst.tabs.push(closed || { title: 'Tab' });
    clearTimeout(burst.timer);
    burst.timer = setTimeout(() => flush(burst), BURST_MS);
  });

  const flush = b => {
    if (burst === b) burst = null;
    const n = b.tabs.length;
    const groups = new Set(b.tabs.map(t => t.group).filter(Boolean));
    const stack = groups.size === 1 && b.tabs.every(t => t.group) ? b.tabs[0].stack || 'Tab stack' : null;
    const message = n === 1 ? `“${b.tabs[0].title}”` : stack ? `Stack “${stack}” (${n} tabs)` : `${n} tabs`;
    toast(message, async () => {
      // This burst is the newest n tab entries. Reopen them left to right, so each lands back at its index.
      const entries = (await recentlyClosed(n + 5)).filter(e => e.tab).slice(0, n).sort((a, b) => a.tab.index - b.tab.index);
      const ids = [];
      for (const e of entries) ids.push((await restore(e.tab.sessionId))?.tab?.id);
      // chrome.sessions brings tabs back without their stack, so rebuild it (needs VividMenu).
      if (stack && window.VividMenu?.moveToStack && ids.filter(Boolean).length > 1) {
        await window.VividMenu.moveToStack(ids.filter(Boolean), { title: stack });
      }
    });
  };

  // ---- Windows: the toast appears in the window you're left in ----
  chrome.windows.onRemoved.addListener(async closedId => {
    if (closedId === myWindow()) return;
    const focused = await new Promise(res => chrome.windows.getLastFocused({}, w => res(w?.id)));
    if (focused !== myWindow()) return; // only one window shows it
    const [entry] = await recentlyClosed(1);
    if (!entry?.window) return;
    const n = entry.window.tabs?.length || 0;
    toast(`Window (${n} tab${n === 1 ? '' : 's'})`, () => restore(entry.window.sessionId));
  });
})();
