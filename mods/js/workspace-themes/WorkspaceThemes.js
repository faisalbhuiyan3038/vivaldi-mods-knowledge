// Workspace Themes: each workspace can have its own theme, like Edge's workspace themes. Right-click a tab
// → Workspace theme and pick one; several workspaces can share a theme. Switching workspace switches the
// theme. Workspaces without their own theme show your normal theme, schedule included.
// Needs VividMenu (mods/js/vivid-menu) for the active workspace and the tab menu.
(() => {
  'use strict';
  const VM = window.VividMenu;
  if (!VM) return console.warn('[WorkspaceThemes] needs VividMenu loaded first');
  window.WorkspaceThemes?.stop?.(); // loaded again (tests): one copy at a time

  // Kept in chrome.storage.local, shared by every window: {map: {workspaceId: themeId}, base: {current, schedule} | null}.
  // `base` is your own theme setup, kept while a workspace theme is showing so it can come back.
  const KEY = 'workspaceThemes';
  const load = async () => ({ map: {}, base: null, ...(await chrome.storage.local.get(KEY))[KEY] });
  const save = s => chrome.storage.local.set({ [KEY]: s });

  const pref = async path => { const r = await vivaldi.prefs.get(path); return r && !Array.isArray(r) && 'value' in r ? r.value : r; };
  const set = (path, value) => vivaldi.prefs.set({ path, value });
  const themes = async () => [...((await pref('vivaldi.themes.user')) || []), ...((await pref('vivaldi.themes.system')) || [])];

  // A theme schedule (follow the OS, or by time) overrides themes.current, so it is paused while a
  // workspace theme shows and put back afterwards.
  async function apply() {
    const s = await load();
    const ws = VM.activeWorkspace();
    const all = await themes();
    const want = all.some(t => t.id === s.map[ws]) ? s.map[ws] : null; // a deleted theme counts as none
    if (want) {
      if (!s.base) { s.base = { current: await pref('vivaldi.themes.current'), schedule: await pref('vivaldi.theme.schedule.enabled') }; await save(s); }
      if ((await pref('vivaldi.theme.schedule.enabled')) !== 'off') await set('vivaldi.theme.schedule.enabled', 'off');
      if ((await pref('vivaldi.themes.current')) !== want) await set('vivaldi.themes.current', want);
    } else if (s.base) {
      await set('vivaldi.themes.current', s.base.current);
      await set('vivaldi.theme.schedule.enabled', s.base.schedule);
      s.base = null;
      await save(s);
    }
  }
  let queue = Promise.resolve();
  const run = () => (queue = queue.then(apply).catch(e => console.warn('[WorkspaceThemes]', e)));

  async function setTheme(ws, themeId) {
    const s = await load();
    if (themeId) s.map[ws] = themeId; else delete s.map[ws];
    await save(s);
    await run();
  }

  VM.add('tab', async () => {
    const ws = VM.activeWorkspace(), mine = (await load()).map[ws];
    const name = (await VM.workspaces()).find(w => w.id === ws)?.name || 'Workspace';
    const mark = on => (on ? '✓ ' : '  ');
    return [{
      label: 'Workspace theme',
      items: [
        { label: `Theme for “${name}”`, header: true },
        { label: mark(!mine) + 'Your normal theme', run: () => setTheme(ws, null) },
        { separator: true },
        ...(await themes()).map(t => ({ label: mark(t.id === mine) + (t.name || t.id), run: () => setTheme(ws, t.id) })),
      ],
    }];
  });

  // Switching to an empty workspace changes no tab, so the workspace id is also checked on a light poll.
  let last = VM.activeWorkspace();
  const check = () => { const now = VM.activeWorkspace(); if (now !== last) { last = now; run(); } };
  const onActivated = ({ windowId }) => { if (windowId === VM.windowId) setTimeout(check, 30); };
  // Themes are browser-wide but workspaces are per window: the window you focus decides.
  const onFocus = id => { if (id === VM.windowId) run(); };
  chrome.tabs.onActivated.addListener(onActivated);
  chrome.windows.onFocusChanged.addListener(onFocus);
  const poll = setInterval(check, 400);
  run();

  const stop = () => { clearInterval(poll); chrome.tabs.onActivated.removeListener(onActivated); chrome.windows.onFocusChanged.removeListener(onFocus); };
  (window.ModDoctorQueue ||= []).push({ mod: 'WorkspaceThemes', globals: ['VividMenu'] });
  window.WorkspaceThemes = { setTheme, load, stop }; // for the test
})();
