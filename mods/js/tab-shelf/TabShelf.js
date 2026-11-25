// Tab Shelf: idle tabs close into a searchable archive (Arc-style), and "Snooze ▸" in the tab menu closes
// a tab until later. Both reopen in the tab's old workspace and stack. Requires VividMenu, loaded first.
(() => {
  'use strict';

  const FEATURES = { autoArchive: true, snooze: true };
  const ARCHIVE_AFTER_H = 12;    // unpinned tabs not opened for this long go to the archive
  const SHORTCUT = 'alt+shift+a'; // opens the archive (Ctrl+Shift+A is Vivaldi's tab popout)
  const MAX_ITEMS = 500;         // oldest archived tabs drop off first; snoozed tabs are never dropped
  const KEY = 'tabShelf';
  const HOUR = 36e5, MIN = 6e4;

  // Tabs idle past the limit. Pinned, active, playing, web-panel and internal pages never qualify.
  function pickStale(tabs, now, lastActive, hours = ARCHIVE_AFTER_H) {
    return tabs.filter(t => !t.pinned && !t.active && !t.audible && !t.ext.panelId && /^https?:/.test(t.url || '')
      && lastActive[t.ext.ext_id] != null && now - lastActive[t.ext.ext_id] > hours * HOUR);
  }
  // When a snooze ends. `now` is a Date; returns ms.
  function wakeTime(choice, now) {
    const d = new Date(now);
    if (choice === 'later') return +now + 3 * HOUR;
    d.setHours(9, 0, 0, 0);
    if (choice === 'tomorrow') d.setDate(d.getDate() + 1);
    if (choice === 'nextweek') d.setDate(d.getDate() + ((8 - d.getDay()) % 7 || 7)); // next Monday
    return +d;
  }
  {
    const tab = (id, o = {}) => ({ url: `https://${id}.test/`, pinned: false, active: false, audible: false, ext: { ext_id: id }, ...o });
    const now = 100 * HOUR, last = { a: 0, b: 99 * HOUR, p: 0, s: 0, i: 0 }; // 'n' has no clock yet
    const stale = pickStale([tab('a'), tab('b'), tab('p', { pinned: true }), tab('s', { audible: true }), tab('i', { url: 'vivaldi://x' }), tab('n')], now, last);
    console.assert(stale.map(x => x.ext.ext_id).join() === 'a', '[TabShelf] pickStale', stale);
    const wed = new Date(2026, 10, 25, 15, 30); // a Wednesday
    console.assert(wakeTime('tomorrow', wed) === +new Date(2026, 10, 26, 9), '[TabShelf] tomorrow');
    console.assert(wakeTime('nextweek', wed) === +new Date(2026, 10, 30, 9), '[TabShelf] next week');
    console.assert(wakeTime('nextweek', new Date(2026, 10, 30, 8)) === +new Date(2026, 11, 7, 9), '[TabShelf] next week from a Monday');
    console.assert(wakeTime('later', wed) === +wed + 3 * HOUR, '[TabShelf] later');
  }

  const VM = window.VividMenu;
  if (!VM) return console.warn('[TabShelf] needs VividMenu loaded first');

  // ---- store: {items: [{url, title, favIconUrl, workspaceId, stackId, stackTitle, closedAt, wakeAt?, wakeOn?}], lastActive: {ext_id: ms}}
  const load = async () => ({ items: [], lastActive: {}, ...((await chrome.storage.local.get(KEY))[KEY] || {}) });
  let queue = Promise.resolve();
  // Serialise read-modify-write within this window. shortcut: two windows sweeping in the same second can
  // still race; sweeps are minutes apart, move to a lock in storage if that ever loses an entry.
  const update = fn => (queue = queue.then(async () => { const s = await load(); const r = await fn(s); await chrome.storage.local.set({ [KEY]: s }); return r; }));

  const withExt = tabs => tabs.map(t => ({ ...t, ext: VM.ext(t) }));
  const entryFor = async (tab, extra) => {
    const stack = tab.ext.group && (await VM.stacks()).find(s => s.id === tab.ext.group);
    return { url: tab.url, title: tab.title, favIconUrl: tab.favIconUrl, workspaceId: tab.ext.workspaceId || 0, stackId: tab.ext.group || null, stackTitle: stack?.title || tab.ext.fixedGroupTitle || null, closedAt: Date.now(), ...extra };
  };
  const shelve = async (tabs, extra = {}) => {
    const entries = [];
    for (const t of tabs) entries.push(await entryFor(t, extra));
    await update(s => {
      s.items.unshift(...entries);
      const archived = s.items.filter(i => !i.wakeAt && !i.wakeOn);
      const drop = new Set(archived.slice(MAX_ITEMS));
      s.items = s.items.filter(i => !drop.has(i));
    });
    await chrome.tabs.remove(tabs.map(t => t.id));
  };

  // Reopen entries in their workspace and stack. Entries from the same lost stack are regrouped by title.
  async function restore(entries, { focus = true } = {}) {
    const keys = new Set(entries.map(e => e.closedAt + e.url));
    await update(s => { s.items = s.items.filter(i => !keys.has(i.closedAt + i.url)); });
    const live = await VM.stacks();
    const groups = new Map(); // stackId (or a per-tab key for loose tabs) -> {ids, title, ws}
    let first = null;
    for (const e of entries) {
      const id = (await chrome.tabs.create({ url: e.url, active: false, windowId: VM.windowId })).id;
      first ??= { id, ws: e.workspaceId };
      // Joining a live stack also moves the tab to that stack's workspace.
      if (e.stackId && live.some(s => s.id === e.stackId)) { await VM.moveToStack([id], { stackId: e.stackId }); continue; }
      const key = e.stackId || 'tab' + id;
      const g = groups.get(key) || { ids: [], title: e.stackTitle, ws: e.workspaceId };
      g.ids.push(id);
      groups.set(key, g);
    }
    // Rebuild lost stacks before moving them: creating a stack pulls its tabs into the active workspace.
    for (const g of groups.values()) {
      if (g.ids.length > 1) await VM.moveToStack(g.ids, { title: g.title });
      if (g.ws) await VM.moveToWorkspace(g.ids, g.ws);
    }
    if (focus && first) {
      if ((first.ws || 0) !== VM.activeWorkspace()) await VM.switchWorkspace(first.ws);
      await chrome.tabs.update(first.id, { active: true });
    }
  }

  // ---- auto-archive -------------------------------------------------------------------------
  const lastActive = {};
  let saveTimer = 0;
  const touch = ext_id => {
    if (!ext_id) return;
    lastActive[ext_id] = Date.now();
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => update(s => { Object.assign(s.lastActive, lastActive); }), 2000);
  };

  async function sweep() {
    const tabs = withExt(await chrome.tabs.query({ windowId: VM.windowId }));
    const s = await load();
    const known = { ...s.lastActive, ...lastActive };
    // Tabs seen for the first time start their clock now, so installing the mod archives nothing at once.
    const fresh = tabs.filter(t => t.ext.ext_id && known[t.ext.ext_id] == null);
    if (fresh.length) { fresh.forEach(t => { lastActive[t.ext.ext_id] = Date.now(); }); await update(st => { Object.assign(st.lastActive, lastActive); }); }
    const stale = pickStale(tabs, Date.now(), { ...known, ...lastActive });
    if (!stale.length) return;
    await shelve(stale);
    // Forget clocks of tabs that are gone.
    const open = new Set((await chrome.tabs.query({})).map(t => VM.ext(t).ext_id));
    await update(st => { for (const k of Object.keys(st.lastActive)) if (!open.has(k)) delete st.lastActive[k]; });
    VM.toast(`Archived ${stale.length} idle tab${stale.length > 1 ? 's' : ''} · ${SHORTCUT.replace(/\b\w/g, c => c.toUpperCase())} to reopen`);
  }

  // ---- snooze -------------------------------------------------------------------------------
  const fmt = ms => new Date(ms).toLocaleString([], { weekday: 'short', hour: '2-digit', minute: '2-digit' });

  async function wakeDue() {
    // One window wakes timed snoozes, so they don't open twice.
    const wins = (await chrome.windows.getAll({ windowTypes: ['normal'] })).map(w => w.id).sort((a, b) => a - b);
    if (wins[0] !== VM.windowId) return;
    const due = (await load()).items.filter(i => i.wakeAt && i.wakeAt <= Date.now());
    if (due.length) { await restore(due, { focus: false }); VM.toast(`${due.length} snoozed tab${due.length > 1 ? 's are' : ' is'} back`); }
  }
  async function wakeOnWorkspace(ws) {
    const due = (await load()).items.filter(i => i.wakeOn != null && i.wakeOn === ws);
    if (due.length) await restore(due, { focus: false });
  }

  if (FEATURES.snooze) VM.add('tab', async ctx => {
    const ids = ctx.tabIds || [];
    const tabs = withExt((await chrome.tabs.query({ windowId: VM.windowId })).filter(t => ids.includes(t.id) && /^https?:/.test(t.url || '')));
    if (!tabs.length) return [];
    const snooze = extra => async () => { await shelve(tabs, extra); VM.toast(`Snoozed ${tabs.length > 1 ? tabs.length + ' tabs' : '“' + tabs[0].title + '”'} until ${extra.wakeAt ? fmt(extra.wakeAt) : 'you open that workspace'}`); };
    const now = new Date();
    const here = VM.activeWorkspace();
    const spaces = (await VM.workspaces()).filter(w => w.id !== here);
    return [{
      label: 'Snooze',
      items: [
        { label: `Later today (${fmt(wakeTime('later', now))})`, run: snooze({ wakeAt: wakeTime('later', now) }) },
        { label: `Tomorrow (${fmt(wakeTime('tomorrow', now))})`, run: snooze({ wakeAt: wakeTime('tomorrow', now) }) },
        { label: `Next week (${fmt(wakeTime('nextweek', now))})`, run: snooze({ wakeAt: wakeTime('nextweek', now) }) },
        ...(spaces.length ? [{ label: 'Next time I open', items: spaces.map(w => ({ label: w.name, run: snooze({ wakeOn: w.id }) })) }] : []),
      ],
    }];
  });

  // ---- archive picker ---------------------------------------------------------------------------
  async function openShelf() {
    const { items } = await load();
    if (!items.length) return VM.toast('Nothing archived or snoozed');
    const host = u => { try { return new URL(u).hostname.replace(/^www\./, ''); } catch { return ''; } };
    const ago = ms => { const h = (Date.now() - ms) / HOUR; return h < 1 ? `${Math.max(1, Math.round(h * 60))} min ago` : h < 24 ? `${Math.round(h)} h ago` : `${Math.round(h / 24)} d ago`; };
    const snoozed = items.filter(i => i.wakeAt || i.wakeOn != null);
    const archived = items.filter(i => !i.wakeAt && i.wakeOn == null);
    const today = archived.filter(i => Date.now() - i.closedAt < 24 * HOUR);
    const names = new Map((await VM.workspaces()).map(w => [w.id, w.name]));
    const rows = [];
    if (snoozed.length) rows.push({ label: 'Snoozed', header: true }, ...snoozed.map(i => ({ label: i.title || i.url, hint: i.wakeAt ? `wakes ${fmt(i.wakeAt)}` : `wakes in ${names.get(i.wakeOn) || 'workspace'}`, value: [i] })));
    if (archived.length) rows.push({ label: 'Archived', header: true });
    if (today.length > 1) rows.push({ label: `Reopen all from the last 24 h (${today.length})`, value: today });
    rows.push(...archived.map(i => ({ label: i.title || i.url, hint: `${host(i.url)} · ${ago(i.closedAt)}`, value: [i] })));
    const pick = await VM.pick({ placeholder: 'Reopen an archived or snoozed tab', items: rows });
    if (pick) await restore(pick);
  }
  VM.shortcut(SHORTCUT, openShelf);

  // ---- wiring -----------------------------------------------------------------------------------
  let lastWs = VM.activeWorkspace();
  chrome.tabs.onActivated.addListener(({ tabId, windowId }) => {
    if (windowId !== VM.windowId) return;
    chrome.tabs.get(tabId, t => { if (!chrome.runtime.lastError) touch(VM.ext(t).ext_id); });
    setTimeout(() => { const ws = VM.activeWorkspace(); if (ws !== lastWs) { lastWs = ws; if (FEATURES.snooze) wakeOnWorkspace(ws); } }, 100);
  });
  if (FEATURES.autoArchive) { setInterval(sweep, 10 * MIN); setTimeout(sweep, MIN); }
  if (FEATURES.snooze) { setInterval(wakeDue, MIN); setTimeout(wakeDue, 5000); }

  window.TabShelf = { pickStale, wakeTime, sweep, wakeDue, restore, openShelf, load, KEY }; // for the test
})();
