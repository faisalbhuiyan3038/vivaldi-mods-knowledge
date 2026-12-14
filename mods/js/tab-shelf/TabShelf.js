// Tab Shelf: idle tabs close into a searchable archive (Arc-style), and "Snooze ▸" in the tab menu closes
// a tab until later. Both reopen in the tab's old workspace and stack. A toolbar button opens a menu with the
// archive (reopen one or all, remove, clear) and the archiving switch and time.
// Requires VividMenu, loaded first. Optional: ModCommands (toolbar button, Quick Commands entry), VividToast.
(() => {
  'use strict';

  // Defaults for a new profile. The toolbar menu changes them, and its choice is kept in storage.
  const FEATURES = { autoArchive: true, snooze: true };
  const ARCHIVE_AFTER_H = 12;    // unpinned tabs not opened for this long go to the archive
  const SHORTCUT = 'alt+shift+a'; // opens the archive (Ctrl+Shift+A is Vivaldi's tab popout)
  const MAX_ITEMS = 500;         // oldest archived tabs drop off first; snoozed tabs are never dropped
  const MAX_H = 720;             // longest archive time the menu accepts (30 days)
  const CONFIRM_OVER = 10;       // "Reopen all" asks first when it would open more tabs than this
  const KEY = 'tabShelf';
  const HOUR = 36e5, MIN = 6e4;

  // A tab still loading has only a pendingUrl.
  const urlOf = t => t.url || t.pendingUrl || '';
  // Tabs idle past the limit. Pinned, active, playing, web-panel and internal pages never qualify.
  function pickStale(tabs, now, lastActive, hours = ARCHIVE_AFTER_H) {
    return tabs.filter(t => !t.pinned && !t.active && !t.audible && !t.ext.panelId && /^https?:/.test(urlOf(t))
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
  // Settings as stored, with defaults filled in and bad values dropped. `since`: no tab's idle clock starts
  // earlier than this, so turning archiving on or shortening the time closes nothing at once.
  function conf(stored) {
    const s = stored || {};
    const h = Math.round(Number(s.hours));
    return { autoArchive: typeof s.autoArchive === 'boolean' ? s.autoArchive : FEATURES.autoArchive,
      hours: h >= 1 && h <= MAX_H ? h : ARCHIVE_AFTER_H, since: Number(s.since) || 0 };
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
    console.assert(conf({ hours: '0' }).hours === ARCHIVE_AFTER_H && conf({ hours: 3.4, autoArchive: false }).hours === 3 && !conf({ autoArchive: false }).autoArchive, '[TabShelf] conf');
  }

  const VM = window.VividMenu;
  if (!VM) return console.warn('[TabShelf] needs VividMenu loaded first');

  // ---- store: {items: [{url, title, favIconUrl, workspaceId, stackId, stackTitle, closedAt, wakeAt?, wakeOn?}],
  //             lastActive: {ext_id: ms}, settings: {autoArchive, hours, since}}
  const load = async () => ({ items: [], lastActive: {}, ...((await chrome.storage.local.get(KEY))[KEY] || {}) });
  let queue = Promise.resolve();
  // Serialise read-modify-write within this window. shortcut: two windows sweeping in the same second can
  // still race; sweeps are minutes apart, move to a lock in storage if that ever loses an entry.
  const update = fn => (queue = queue.then(async () => { const s = await load(); const r = await fn(s); await chrome.storage.local.set({ [KEY]: s }); return r; }));
  const keyOf = i => i.closedAt + i.url;
  const isSnoozed = i => !!i.wakeAt || i.wakeOn != null;

  const withExt = tabs => tabs.map(t => ({ ...t, ext: VM.ext(t) }));
  const entryFor = async (tab, extra) => {
    const stack = tab.ext.group && (await VM.stacks()).find(s => s.id === tab.ext.group);
    return { url: urlOf(tab), title: tab.title, favIconUrl: tab.favIconUrl, workspaceId: tab.ext.workspaceId || 0, stackId: tab.ext.group || null, stackTitle: stack?.title || tab.ext.fixedGroupTitle || null, closedAt: Date.now(), ...extra };
  };
  const shelve = async (tabs, extra = {}) => {
    const entries = [];
    for (const t of tabs) entries.push(await entryFor(t, extra));
    await update(s => {
      s.items.unshift(...entries);
      const archived = s.items.filter(i => !isSnoozed(i));
      const drop = new Set(archived.slice(MAX_ITEMS));
      s.items = s.items.filter(i => !drop.has(i));
    });
    await chrome.tabs.remove(tabs.map(t => t.id));
  };
  const forget = entries => { const keys = new Set(entries.map(keyOf)); return update(s => { s.items = s.items.filter(i => !keys.has(keyOf(i))); }); };

  // Reopen entries in their workspace and stack. Entries from the same lost stack are regrouped by title.
  // Returns how many were reopened: entries another window already reopened are skipped, not opened twice.
  async function restore(entries, { focus = true } = {}) {
    const want = new Set(entries.map(keyOf));
    const claimed = await update(s => {
      const hit = s.items.filter(i => want.has(keyOf(i)));
      s.items = s.items.filter(i => !want.has(keyOf(i)));
      return hit;
    });
    if (!claimed.length) return 0;
    const live = await VM.stacks();
    const spaces = new Set((await VM.workspaces()).map(w => w.id));
    const groups = new Map(); // stackId (or a per-tab key for loose tabs) -> {ids, title, ws}
    const opened = [];
    let first = null;
    try {
      for (const e of claimed) {
        const id = (await chrome.tabs.create({ url: e.url, active: false, windowId: VM.windowId })).id;
        opened.push(e);
        const ws = spaces.has(e.workspaceId || 0) ? e.workspaceId || 0 : null; // workspace deleted since: stay here
        first ??= { id, ws };
        // Joining a live stack also moves the tab to that stack's workspace.
        if (e.stackId && live.some(s => s.id === e.stackId)) { await VM.moveToStack([id], { stackId: e.stackId }); continue; }
        const key = e.stackId || 'tab' + id;
        const g = groups.get(key) || { ids: [], title: e.stackTitle, ws };
        g.ids.push(id);
        groups.set(key, g);
      }
    } catch (err) {
      // Put back what didn't open, so a failure never loses entries.
      const left = claimed.filter(e => !opened.includes(e));
      if (left.length) await update(s => { s.items.unshift(...left); });
      throw err;
    }
    // Rebuild lost stacks before moving them: creating a stack pulls its tabs into the active workspace.
    for (const g of groups.values()) {
      if (g.ids.length > 1) await VM.moveToStack(g.ids, { title: g.title });
      if (g.ws != null && g.ws !== VM.activeWorkspace()) await VM.moveToWorkspace(g.ids, g.ws);
    }
    if (focus && first) {
      if (first.ws != null && first.ws !== VM.activeWorkspace()) await VM.switchWorkspace(first.ws);
      await chrome.tabs.update(first.id, { active: true });
    }
    return claimed.length;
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
    // Tabs in use (shown or playing) are never idle: their clock runs from when you leave them.
    tabs.filter(t => t.active || t.audible).forEach(t => touch(t.ext.ext_id));
    const c = conf(s.settings);
    if (!c.autoArchive) return;
    const clocks = { ...known, ...lastActive };
    for (const k of Object.keys(clocks)) clocks[k] = Math.max(clocks[k], c.since);
    const stale = pickStale(tabs, Date.now(), clocks, c.hours);
    if (!stale.length) return;
    await shelve(stale);
    // Forget clocks of tabs that are gone.
    const open = new Set((await chrome.tabs.query({})).map(t => VM.ext(t).ext_id));
    await update(st => { for (const k of Object.keys(st.lastActive)) if (!open.has(k)) delete st.lastActive[k]; });
    VM.toast(`Archived ${stale.length} idle tab${stale.length > 1 ? 's' : ''} · ${SHORTCUT.replace(/\b\w/g, ch => ch.toUpperCase())} to reopen`);
  }

  // Turning archiving on, or shortening the time, starts every clock from now (see conf).
  const setConf = patch => update(s => {
    const was = conf(s.settings), next = { ...was, ...patch };
    if ((next.autoArchive && !was.autoArchive) || next.hours < was.hours) next.since = Date.now();
    s.settings = next;
  });

  // ---- snooze -------------------------------------------------------------------------------
  const fmt = ms => new Date(ms).toLocaleString([], { weekday: 'short', hour: '2-digit', minute: '2-digit' });
  const host = u => { try { return new URL(u).hostname.replace(/^www\./, ''); } catch { return ''; } };
  const ago = ms => { const h = (Date.now() - ms) / HOUR; return h < 1 ? `${Math.max(1, Math.round(h * 60))} min ago` : h < 24 ? `${Math.round(h)} h ago` : `${Math.round(h / 24)} d ago`; };
  const wakeHint = (i, names) => i.wakeAt ? `wakes ${fmt(i.wakeAt)}` : `wakes in ${names.get(i.wakeOn) || 'a deleted workspace'}`;

  async function wakeDue() {
    // One window wakes timed snoozes, so they don't open twice.
    const wins = (await chrome.windows.getAll({ windowTypes: ['normal'] })).map(w => w.id).sort((a, b) => a - b);
    if (wins[0] !== VM.windowId) return;
    const due = (await load()).items.filter(i => i.wakeAt && i.wakeAt <= Date.now());
    const n = due.length && await restore(due, { focus: false });
    if (n) VM.toast(`${n} snoozed tab${n > 1 ? 's are' : ' is'} back`);
  }
  async function wakeOnWorkspace(ws) {
    const due = (await load()).items.filter(i => i.wakeOn != null && i.wakeOn === ws);
    if (due.length) await restore(due, { focus: false });
  }

  if (FEATURES.snooze) VM.add('tab', async ctx => {
    const ids = ctx.tabIds || [];
    const tabs = withExt((await chrome.tabs.query({ windowId: VM.windowId })).filter(t => ids.includes(t.id) && /^https?:/.test(urlOf(t))));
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

  // ---- archive picker (keyboard) ----------------------------------------------------------------
  async function openShelf() {
    const { items } = await load();
    if (!items.length) return VM.toast('Nothing archived or snoozed');
    const snoozed = items.filter(isSnoozed);
    const archived = items.filter(i => !isSnoozed(i));
    const today = archived.filter(i => Date.now() - i.closedAt < 24 * HOUR);
    const names = new Map((await VM.workspaces()).map(w => [w.id, w.name]));
    const rows = [];
    if (snoozed.length) rows.push({ label: 'Snoozed', header: true }, ...snoozed.map(i => ({ label: i.title || i.url, hint: wakeHint(i, names), value: [i] })));
    if (archived.length) rows.push({ label: 'Archived', header: true });
    if (today.length > 1) rows.push({ label: `Reopen all from the last 24 h (${today.length})`, value: today });
    rows.push(...archived.map(i => ({ label: i.title || i.url, hint: `${host(i.url)} · ${ago(i.closedAt)}`, value: [i] })));
    const pick = await VM.pick({ placeholder: 'Reopen an archived or snoozed tab', items: rows });
    if (pick && !await restore(pick)) VM.toast('Already reopened');
  }
  VM.shortcut(SHORTCUT, openShelf);

  // ---- toolbar menu -----------------------------------------------------------------------------
  const BUTTON = '.ToolbarButton-Button[data-name="COMMAND_mod_tabShelf"]';
  const style = document.createElement('style');
  style.id = 'tab-shelf';
  style.textContent = `
    .ts-menu { position: fixed; inset: auto; box-sizing: border-box; width: 340px; max-height: min(70vh, 560px); margin: 0; padding: 6px 0 4px; overflow: hidden;
      color: var(--colorFg, CanvasText); background-color: var(--colorBg, Canvas); border: 1px solid var(--colorBorder, rgba(128,128,128,.3));
      border-radius: var(--radius, 8px); box-shadow: 0 4px 16px rgba(0,0,0,.3); font-size: 13px; outline: 0; }
    .ts-menu:popover-open { display: flex; flex-direction: column; }
    .ts-set { display: flex; align-items: center; gap: 8px; padding: 3px 10px; min-height: 26px; }
    .ts-set > span { flex: 1; }
    .ts-set.off { opacity: .5; }
    .ts-menu input.ts-hours { width: 56px; height: 22px; box-sizing: border-box; padding: 0 4px; margin: 0; font: inherit; text-align: right;
      color: inherit; background: var(--colorBgIntense, transparent); border: 1px solid var(--colorBorder, rgba(128,128,128,.4)); border-radius: var(--radiusHalf, 4px); }
    .ts-menu input.ts-search { margin: 6px 10px 4px; height: 26px; box-sizing: border-box; padding: 0 8px; font: inherit;
      color: inherit; background: var(--colorBgIntense, transparent); border: 1px solid var(--colorBorder, rgba(128,128,128,.4)); border-radius: var(--radiusHalf, 4px); }
    .ts-list { flex: 1; min-height: 0; overflow-y: auto; scrollbar-width: thin; }
    .ts-sec { display: flex; align-items: center; gap: 4px; padding: 8px 10px 2px; font-size: 11px; font-weight: 600; text-transform: uppercase; color: var(--colorFgFaded, inherit); }
    .ts-sec > span { flex: 1; }
    .ts-sec > button, .ts-row > button { background: none; border: 0; color: inherit; font: inherit; cursor: pointer; border-radius: var(--radiusHalf, 4px); }
    .ts-sec > button { padding: 2px 6px; font-size: 12px; font-weight: normal; text-transform: none; }
    .ts-sec > button.armed { color: var(--colorHighlightFg, #fff); background: var(--colorHighlightBg, #3874d8); }
    .ts-row { display: flex; align-items: center; }
    .ts-row > .ts-open { flex: 1; min-width: 0; display: flex; align-items: center; gap: 8px; padding: 4px 4px 4px 10px; text-align: left; }
    .ts-row img, .ts-row .ts-noicon { width: 16px; height: 16px; flex: none; }
    .ts-title { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .ts-hint { flex: none; max-width: 40%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 12px; color: var(--colorFgFaded, inherit); }
    .ts-row > .ts-del { display: grid; place-items: center; width: 24px; height: 24px; margin-right: 6px; flex: none; opacity: 0; }
    .ts-row:hover > .ts-del, .ts-row > .ts-del:focus-visible { opacity: .7; }
    .ts-del svg { width: 10px; height: 10px; }
    .ts-row:hover, .ts-sec > button:hover:not(.armed), .ts-row > .ts-del:hover { background-color: var(--colorBgDark, rgba(128,128,128,.12)); }
    .ts-empty { padding: 10px; color: var(--colorFgFaded, inherit); }
    .ts-menu input[type="checkbox"].ts-switch { appearance: none; flex: none; width: 28px; height: 16px; min-width: 28px; min-height: 16px; margin: 0;
      border: 0; border-radius: 8px; box-shadow: none; cursor: pointer; position: relative;
      background: var(--colorFgFadedMost, rgba(128,128,128,.45)); background-image: none; transition: background-color .12s; }
    .ts-menu input[type="checkbox"].ts-switch::before { content: none; display: none; }
    .ts-menu input[type="checkbox"].ts-switch::after { content: ""; position: absolute; top: 2px; left: 2px; width: 12px; height: 12px; border-radius: 50%;
      background: #fff; box-shadow: 0 1px 2px rgba(0,0,0,.3); transition: transform .12s ease-out; }
    .ts-menu input[type="checkbox"].ts-switch:checked { background-color: var(--colorHighlightBg, #3874d8); }
    .ts-menu input[type="checkbox"].ts-switch:checked::after { transform: translateX(12px); }
    .ts-menu :is(button, input):focus-visible { outline: 2px solid var(--colorHighlightBg, #3874d8); outline-offset: -2px; }
    @media (prefers-reduced-motion: reduce) { .ts-menu .ts-switch, .ts-menu .ts-switch::after { transition: none !important; } }
  `;
  document.head.append(style);

  const X_ICON = '<svg viewBox="0 0 10 10" stroke="currentColor" stroke-width="1.4"><path d="M1.5 1.5l7 7M8.5 1.5l-7 7"/></svg>';
  const el = (tag, props = {}, ...kids) => { const n = Object.assign(document.createElement(tag), props); n.append(...kids); return n; };
  const act = fn => async e => {
    e?.stopPropagation();
    try { await fn(e); } catch (err) { console.error('[TabShelf]', err); VM.toast('Tab Shelf: ' + err.message); }
  };

  const menu = el('div', { className: 'ts-menu', popover: 'auto', tabIndex: -1 });
  menu.setAttribute('role', 'dialog');
  menu.setAttribute('aria-label', 'Tab Shelf');
  const onSwitch = el('input', { type: 'checkbox', className: 'ts-switch', role: 'switch' });
  onSwitch.setAttribute('aria-label', 'Archive idle tabs');
  const hoursIn = el('input', { type: 'number', className: 'ts-hours', min: 1, max: MAX_H, step: 1,
    title: `1 to ${MAX_H} hours. A shorter time counts from now, so no tab closes the moment you change it.` });
  hoursIn.setAttribute('aria-label', 'Hours before an unopened tab is archived');
  const hoursRow = el('label', { className: 'ts-set' }, el('span', { textContent: 'Archive tabs not opened for' }), hoursIn, 'h');
  const search = el('input', { type: 'search', className: 'ts-search', placeholder: 'Search archived and snoozed tabs', spellcheck: false });
  const list = el('div', { className: 'ts-list' });
  menu.append(el('label', { className: 'ts-set' }, el('span', { textContent: 'Archive idle tabs' }), onSwitch), hoursRow, search, list);
  (document.getElementById('browser') || document.body).append(menu); // theme colors live on #browser

  onSwitch.onchange = act(() => setConf({ autoArchive: onSwitch.checked }));
  hoursIn.onchange = act(async () => {
    const h = Math.round(Number(hoursIn.value));
    if (hoursIn.value === '' || !Number.isFinite(h)) return render(); // put the saved value back
    hoursIn.value = Math.min(MAX_H, Math.max(1, h));
    await setConf({ hours: +hoursIn.value });
  });
  hoursIn.onkeydown = e => { if (e.key === 'Enter') hoursIn.blur(); };
  search.oninput = () => render().catch(err => console.error('[TabShelf]', err));

  // Reopen: a click goes to the tab (the menu closes); Ctrl+click or middle click reopens it in the background.
  const reopen = (entries, go) => act(async () => {
    if (go) menu.hidePopover();
    const n = await restore(entries, { focus: go });
    if (!n) VM.toast('Already reopened');
    else if (!go) VM.toast(`Reopened ${n} tab${n > 1 ? 's' : ''} in the background`);
  })();
  // A button that does nothing on its first click but ask, and acts on a second click within 4 s.
  const confirmButton = (label, ask, needsAsk, fn) => {
    const b = el('button', { textContent: label });
    let timer = 0;
    b.onclick = act(async () => {
      if (needsAsk && !timer) {
        b.textContent = ask; b.classList.add('armed');
        timer = setTimeout(() => { timer = 0; b.textContent = label; b.classList.remove('armed'); }, 4000);
        return;
      }
      clearTimeout(timer);
      await fn();
    });
    return b;
  };
  const row = (i, hint) => {
    const icon = i.favIconUrl ? el('img', { src: i.favIconUrl, alt: '', onerror() { this.style.visibility = 'hidden'; } }) : el('span', { className: 'ts-noicon' });
    const open = el('button', { className: 'ts-open', title: `${i.title || ''}\n${i.url}\nClick: reopen and go to it · Ctrl+click: reopen in the background` },
      icon, el('span', { className: 'ts-title', textContent: i.title || i.url }), el('span', { className: 'ts-hint', textContent: hint }));
    open.onclick = e => { e.stopPropagation(); reopen([i], !(e.ctrlKey || e.metaKey || e.shiftKey)); };
    open.onauxclick = e => { if (e.button === 1) { e.stopPropagation(); reopen([i], false); } };
    const del = el('button', { className: 'ts-del', innerHTML: X_ICON, title: isSnoozed(i) ? 'Cancel the snooze and forget this tab' : 'Remove from the archive' });
    del.setAttribute('aria-label', `${del.title}: ${i.title || i.url}`);
    del.onclick = act(() => forget([i]));
    return el('div', { className: 'ts-row' }, open, del);
  };

  async function render() {
    const s = await load();
    const c = conf(s.settings);
    onSwitch.checked = c.autoArchive;
    hoursIn.disabled = !c.autoArchive;
    hoursRow.classList.toggle('off', !c.autoArchive);
    if (document.activeElement !== hoursIn || hoursIn.value === '') hoursIn.value = c.hours;

    const q = search.value.trim().toLowerCase();
    const match = i => !q || `${i.title || ''} ${i.url}`.toLowerCase().includes(q);
    const names = new Map((await VM.workspaces()).map(w => [w.id, w.name]));
    const snoozed = s.items.filter(isSnoozed).sort((a, b) => (a.wakeAt || Infinity) - (b.wakeAt || Infinity));
    const archived = s.items.filter(i => !isSnoozed(i));
    const shownS = snoozed.filter(match), shownA = archived.filter(match);
    const kids = [];
    if (shownS.length) kids.push(el('div', { className: 'ts-sec' }, el('span', { textContent: `Snoozed · ${snoozed.length}` })),
      ...shownS.map(i => row(i, wakeHint(i, names))));
    if (shownA.length) {
      const n = shownA.length, what = q ? `${n} matching` : `all ${n}`;
      kids.push(el('div', { className: 'ts-sec' }, el('span', { textContent: `Archived · ${archived.length}` }),
        confirmButton(q ? `Reopen ${n}` : 'Reopen all', `Open ${n} tabs?`, n > CONFIRM_OVER, () => reopen(shownA, true)),
        confirmButton(q ? `Remove ${n}` : 'Clear', `Remove ${what}?`, true, () => forget(shownA))),
      ...shownA.map(i => row(i, `${ago(i.closedAt)} · ${host(i.url)}`)));
    }
    if (!kids.length) kids.push(el('div', { className: 'ts-empty', textContent: q ? 'No matching tabs'
      : c.autoArchive ? `Nothing here yet. Tabs you don't open for ${c.hours} h land here.` : 'Nothing archived or snoozed.' }));

    // Rebuilt on every change: keep the scroll position and keyboard focus.
    const scroll = list.scrollTop;
    const focusables = () => [...list.querySelectorAll('button')];
    const had = list.contains(document.activeElement) ? focusables().indexOf(document.activeElement) : -1;
    list.replaceChildren(...kids);
    list.scrollTop = scroll;
    if (had >= 0) (focusables()[Math.min(had, focusables().length - 1)] || search).focus({ preventScroll: true });
  }

  const isOpen = () => menu.matches(':popover-open');
  const refresh = () => { if (isOpen()) render().catch(err => console.error('[TabShelf]', err)); };
  // Under (or above) the toolbar button; near the top middle when opened from Quick Commands without one.
  function place() {
    const b = document.querySelector(BUTTON)?.getBoundingClientRect();
    const r = b?.width ? b : { left: 0, right: (innerWidth + menu.offsetWidth) / 2, top: 0, bottom: 60 };
    const left = Math.max(8, Math.min(r.right - menu.offsetWidth, innerWidth - menu.offsetWidth - 8));
    const up = r.top > innerHeight / 2;
    Object.assign(menu.style, { left: left + 'px', top: up ? 'auto' : r.bottom + 4 + 'px', bottom: up ? innerHeight - r.top + 4 + 'px' : 'auto' });
  }
  // Pressing the button while open first dismisses the popover, then clicks: don't reopen on that click.
  let pressedOpen = false;
  addEventListener('pointerdown', e => { pressedOpen = isOpen() && !!e.target.closest?.(BUTTON); }, true);
  async function toggleMenu() {
    if (isOpen()) return menu.hidePopover();
    if (pressedOpen) { pressedOpen = false; return; }
    search.value = '';
    await render();
    list.scrollTop = 0;
    menu.showPopover();
    place();
    search.focus();
  }
  // Clicks on the web page don't reach this document, but the window loses focus. Focus moving elsewhere in the UI closes it too.
  addEventListener('blur', () => { if (isOpen()) menu.hidePopover(); });
  document.addEventListener('focusin', e => { if (isOpen() && !menu.contains(e.target)) menu.hidePopover(); });
  addEventListener('resize', () => { if (isOpen()) place(); });
  // Every change goes through storage (this window or another), so the open menu follows it. Idle clocks don't count.
  chrome.storage.onChanged.addListener((changes, area) => {
    const ch = area === 'local' && changes[KEY];
    const seen = v => JSON.stringify([v?.items, v?.settings]);
    if (ch && seen(ch.newValue) !== seen(ch.oldValue)) refresh();
  });

  (window.ModCommandsQueue ||= []).push({
    id: 'tabShelf', label: 'Tab Shelf', toolbar: true,
    run: () => toggleMenu().catch(err => console.error('[TabShelf]', err)),
    icon: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 28 28" fill="none" stroke="currentColor" stroke-width="1.5">'
      + '<rect x="6.75" y="7.75" width="14.5" height="4.5" rx="1"/><path d="M8.25 12.25v6.5a1.5 1.5 0 0 0 1.5 1.5h8.5a1.5 1.5 0 0 0 1.5-1.5v-6.5M12 15.75h4"/></svg>',
  });

  // ---- wiring -----------------------------------------------------------------------------------
  let lastWs = VM.activeWorkspace();
  // Idle clocks mark when a tab was last in use: switching to it and leaving it both count. The tab shown at
  // startup gets no onActivated, so it starts its clock here.
  let currentExt = null;
  const setCurrent = t => { touch(currentExt); currentExt = VM.ext(t).ext_id; touch(currentExt); };
  chrome.tabs.query({ windowId: VM.windowId, active: true }, ([t]) => { if (t && currentExt == null) setCurrent(t); });
  chrome.tabs.onActivated.addListener(({ tabId, windowId }) => {
    if (windowId !== VM.windowId) return;
    chrome.tabs.get(tabId, t => { if (!chrome.runtime.lastError) setCurrent(t); });
    setTimeout(() => { const ws = VM.activeWorkspace(); if (ws !== lastWs) { lastWs = ws; if (FEATURES.snooze) wakeOnWorkspace(ws); } }, 100);
  });
  // Always swept: the menu's switch decides whether anything is archived.
  setInterval(sweep, 10 * MIN); setTimeout(sweep, MIN);
  if (FEATURES.snooze) { setInterval(wakeDue, MIN); setTimeout(wakeDue, 5000); }

  window.TabShelf = { pickStale, wakeTime, conf, sweep, wakeDue, restore, openShelf, toggleMenu, load, KEY }; // for the test
})();
