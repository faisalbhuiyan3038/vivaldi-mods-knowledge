// Workspace Tools: the workspace's name in the window title (taskbar, Alt+Tab), one shortcut to flip between
// your last two workspaces, and workspaces you haven't opened for a while go to sleep (tabs hibernated).
// Requires VividMenu, loaded first.
(async () => {
  'use strict';

  // Options: Settings → Appearance → Mod Config, panel "Workspace Tools" (with ModConfig); without it, the defaults below.
  const modSettings = async p => { await new Promise(r => setTimeout(r)); // ModConfig may load after this mod
    return window.ModConfig ? window.ModConfig.settings(p) : Object.fromEntries(p.fields.map(f => [f.key, f.defaultValue])); };
  const opts = await modSettings({ key: 'workspaceTools', label: 'Workspace Tools', hint: 'Restart Vivaldi after changing these.', fields: [
    { key: 'titleName', label: 'Name in window title', type: 'boolean', defaultValue: true, help: 'The workspace name shows in the taskbar and Alt+Tab.' },
    { key: 'lastToggle', label: 'Last-workspace shortcut', type: 'boolean', defaultValue: true, help: 'Flip between your last two workspaces.' },
    { key: 'toggleKey', label: 'Shortcut', type: 'text', defaultValue: 'alt+`', placeholder: 'alt+`', help: 'Modifiers and a key joined with +.' },
    { key: 'sleepIdle', label: 'Sleep idle workspaces', type: 'boolean', defaultValue: true, help: 'Hibernate the tabs of workspaces you haven\'t opened for a while.' },
    { key: 'sleepAfterHours', label: 'Sleep after', type: 'number', min: 1, step: 1, defaultValue: 4, unit: 'h', help: 'Hours a workspace stays unopened before its tabs sleep.' },
  ] });
  const FEATURES = opts;
  const TOGGLE_KEY = opts.toggleKey.trim() || 'alt+`';
  const SLEEP_AFTER_H = Math.max(1, opts.sleepAfterHours); // hibernate the tabs of workspaces not opened for this long
  const KEY = 'workspaceTools.lastSeen';
  const HOUR = 36e5, MIN = 6e4;

  // Workspaces (ids) idle past the limit. The active one never is; ones with no record yet aren't either.
  function idleWorkspaces(lastSeen, now, active, hours = SLEEP_AFTER_H) {
    return Object.keys(lastSeen).map(Number).filter(id => id !== active && now - lastSeen[id] > hours * HOUR);
  }
  console.assert(JSON.stringify(idleWorkspaces({ 0: 0, 1: 0, 2: 9.5 * HOUR }, 10 * HOUR, 1)) === '[0]', '[WorkspaceTools] idleWorkspaces');

  const VM = window.VividMenu;
  if (!VM) return console.warn('[WorkspaceTools] needs VividMenu loaded first');

  let names = new Map();
  const refreshNames = async () => { names = new Map((await VM.workspaces()).map(w => [w.id, w.name])); };

  // ---- window title ----------------------------------------------------------------------------
  // Vivaldi rewrites document.title on every page change. Keep its text as the "real" title (so its own
  // comparisons stay stable) and show "Workspace · title" to the OS.
  let applyTitle = () => {};
  if (FEATURES.titleName) {
    const native = Object.getOwnPropertyDescriptor(Document.prototype, 'title');
    let raw = native.get.call(document);
    const prefix = () => { const ws = VM.activeWorkspace(); return ws ? `${names.get(ws) || 'Workspace'} · ` : ''; };
    applyTitle = () => native.set.call(document, prefix() + raw);
    Object.defineProperty(document, 'title', {
      configurable: true,
      get: () => raw,
      set: v => { raw = String(v); applyTitle(); },
    });
  }

  // ---- history, last-workspace toggle, idle clocks -----------------------------------------------
  const history = [VM.activeWorkspace()];
  const lastSeen = {};
  const seen = ws => {
    lastSeen[ws] = Date.now();
    chrome.storage.local.get(KEY, r => chrome.storage.local.set({ [KEY]: { ...(r[KEY] || {}), ...lastSeen } }));
  };
  const onWorkspaceMaybeChanged = async () => {
    const ws = VM.activeWorkspace();
    if (ws !== history[0]) {
      history.unshift(ws);
      history.length = Math.min(history.length, 10);
      if (!names.has(ws)) await refreshNames();
    }
    seen(ws);
    applyTitle();
  };
  chrome.tabs.onActivated.addListener(({ windowId }) => { if (windowId === VM.windowId) setTimeout(onWorkspaceMaybeChanged, 100); });
  refreshNames().then(onWorkspaceMaybeChanged);

  if (FEATURES.lastToggle) VM.shortcut(TOGGLE_KEY, async () => {
    const live = new Set((await VM.workspaces()).map(w => w.id));
    const target = history.slice(1).find(ws => ws !== history[0] && live.has(ws));
    if (target === undefined) return VM.toast('No other workspace opened yet');
    await VM.switchWorkspace(target);
  });

  // ---- sleep idle workspaces -----------------------------------------------------------------------
  async function sleepIdle(now = Date.now()) {
    const stored = (await chrome.storage.local.get(KEY))[KEY] || {};
    const tabs = await chrome.tabs.query({ windowId: VM.windowId });
    const wsOf = t => VM.ext(t).workspaceId || 0;
    // Workspaces with no record start their clock now, so nothing sleeps right after install.
    const fresh = [...new Set(tabs.map(wsOf))].filter(ws => stored[ws] == null);
    if (fresh.length) { fresh.forEach(ws => { stored[ws] = now; }); await chrome.storage.local.set({ [KEY]: stored }); }
    const idle = new Set(idleWorkspaces(stored, now, VM.activeWorkspace()));
    const sleepy = tabs.filter(t => idle.has(wsOf(t)) && !t.active && !t.audible && !t.pinned && !t.discarded && !VM.ext(t).panelId);
    for (const t of sleepy) { try { await chrome.tabs.discard(t.id); } catch {} }
    return sleepy.map(t => t.id);
  }
  if (FEATURES.sleepIdle) { setInterval(sleepIdle, 10 * MIN); setTimeout(sleepIdle, 2 * MIN); }

  window.WorkspaceTools = { idleWorkspaces, sleepIdle, history, KEY }; // for the test
})();
