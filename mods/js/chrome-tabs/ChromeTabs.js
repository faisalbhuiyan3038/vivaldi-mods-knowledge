// Chrome Tabs: Chrome-style tab bar behaviour for Vivaldi 8.3. Tabs keep their width while you close them with
// the mouse, and tab stacks are saved like Chrome's tab groups: closing one keeps it as a chip on the bookmarks
// bar to reopen, "Delete group" forgets it. Requires VividMenu, loaded first. Pair with ChromeTabs.css.
(() => {
  'use strict';

  const KEY = 'chromeTabs';
  const COLORS = ['grey', 'blue', 'red', 'yellow', 'green', 'pink', 'purple', 'cyan', 'orange']; // Vivaldi's .color1….color9

  // Saved groups after a change. groups: {key: {key, title, color, tabs, tabIds, open, savedAt, closedAt?}},
  // live: open stacks [{key, title, color, tabs, tabIds}], openIds: ids of every open tab, deleted: {key: ms}.
  // A stack that is gone while its tabs are still open was ungrouped, so it is dropped; gone with its tabs is closed.
  function reconcile(groups, live, openIds, deleted, now) {
    const out = {};
    const liveKeys = new Set(live.map(l => l.key));
    for (const [k, g] of Object.entries(groups)) {
      if (deleted[k]) continue;
      if (g.open && !liveKeys.has(k)) {
        if (g.tabIds?.some(id => openIds.has(id))) continue;
        out[k] = { ...g, open: false, tabIds: [], closedAt: now };
      } else out[k] = g;
    }
    for (const l of live) if (!deleted[l.key]) out[l.key] = { savedAt: now, ...out[l.key], ...l, open: true };
    return out;
  }
  {
    const tab = { url: 'https://a.test/' };
    const g = (key, o) => ({ key, title: key, color: 'blue', tabs: [tab], tabIds: [1], open: true, savedAt: 1, ...o });
    const r = reconcile({ closed: g('closed', { tabIds: [1] }), ungrouped: g('ungrouped', { tabIds: [2] }), stays: g('stays', { tabIds: [3] }), del: g('del') },
      [{ key: 'stays', title: 'Renamed', color: 'red', tabs: [tab], tabIds: [3] }, { key: 'new', title: 'N', color: 'grey', tabs: [tab], tabIds: [4] }],
      new Set([2, 3, 4]), { del: 1 }, 9);
    console.assert(r.closed?.open === false && r.closed.closedAt === 9, '[ChromeTabs] closed stack is kept', r);
    console.assert(!r.ungrouped && !r.del, '[ChromeTabs] ungrouped and deleted stacks are dropped', r);
    console.assert(r.stays.title === 'Renamed' && r.stays.savedAt === 1 && r.new.savedAt === 9, '[ChromeTabs] live stacks update', r);
  }

  const VM = window.VividMenu;
  if (!VM) return console.warn('[ChromeTabs] needs VividMenu loaded first');
  const browser = () => document.getElementById('browser');

  // ---- 1. tabs keep their width while closing --------------------------------------------------------
  // Chrome leaves the remaining tabs as they are while the pointer stays on the strip, so the next close button
  // lands under it. Vivaldi re-lays out at once; pin each tab's --PositionX/--Width until the pointer leaves.
  const freezeCss = document.head.appendChild(Object.assign(document.createElement('style'), { id: 'ct-freeze' }));
  let frozen = null; // data-id -> {x, w}
  const strip = () => document.querySelector('#tabs-container .tab-strip');
  const wrappers = () => [...(strip()?.querySelectorAll('.tab-position > .tab-wrapper') || [])];
  const unfreeze = () => { frozen = null; freezeCss.textContent = ''; };
  function applyFreeze() {
    if (!frozen) return;
    const now = wrappers().map(w => w.dataset.id);
    if (now.some(id => !frozen.has(id))) return unfreeze(); // something new arrived: let Vivaldi lay out
    const gone = [...frozen.keys()].filter(id => !now.includes(id)).map(id => frozen.get(id));
    freezeCss.textContent = now.map(id => {
      const f = frozen.get(id);
      const x = f.x - gone.filter(g => g.x < f.x).reduce((a, g) => a + g.w, 0);
      return `.tab-position:has(> .tab-wrapper[data-id="${CSS.escape(id)}"]){--PositionX:${x}px!important;--Width:${f.w}px!important}`;
    }).join('\n');
  }
  document.addEventListener('mousedown', e => {
    if (!browser()?.classList.contains('tabs-top') || !e.target.closest?.('#tabs-container .tab-wrapper')) return unfreeze();
    if (!(e.button === 0 && e.target.closest('.close')) && e.button !== 1) return unfreeze();
    frozen = new Map(wrappers().map(w => {
      const p = w.parentElement.style;
      return [w.dataset.id, { x: parseFloat(p.getPropertyValue('--PositionX')) || 0, w: parseFloat(p.getPropertyValue('--Width')) || 0 }];
    }));
  }, true);
  // mouseout, not mouseover elsewhere: the page sends nothing to this document. A pointer leaving the strip
  // crosses the toolbar on the way to the page; any other click also releases the freeze.
  document.addEventListener('mouseout', e => {
    if (frozen && e.target.closest?.('#tabs-container') && !e.relatedTarget?.closest?.('#tabs-container')) unfreeze();
  }, true);
  new MutationObserver(() => { if (frozen) applyFreeze(); }).observe(document.body, { childList: true, subtree: true });

  // ---- 2. saved tab groups ------------------------------------------------------------------------------
  const load = async () => ({ groups: {}, deleted: {}, ...((await chrome.storage.local.get(KEY))[KEY] || {}) });
  let queue = Promise.resolve();
  // shortcut: serialises writes within one window only; another window's menu action can interleave, which at
  // worst re-saves a just-deleted group for one sync. Move to a storage lock if that shows up.
  const update = fn => (queue = queue.then(async () => { const s = await load(); await fn(s); await chrome.storage.local.set({ [KEY]: s }); }));

  async function liveGroups() {
    const [tabs, groups] = await Promise.all([chrome.tabs.query({}), chrome.tabGroups.query({})]);
    const meta = new Map(groups.map(g => [g.id, g]));
    const by = new Map();
    for (const t of tabs) {
      const key = VM.ext(t).group;
      if (!key || t.groupId < 0 || VM.ext(t).panelId) continue;
      const g = meta.get(t.groupId);
      const l = by.get(key) || { key, title: g?.title || '', color: g?.color || 'grey', tabs: [], tabIds: [] };
      l.tabs.push({ url: t.url || t.pendingUrl, title: t.title, favIconUrl: t.favIconUrl });
      l.tabIds.push(t.id);
      by.set(key, l);
    }
    return { live: [...by.values()], openIds: new Set(tabs.map(t => t.id)) };
  }

  // One window keeps the store in step with the stacks of every window.
  const isOwner = async () => (await chrome.windows.getAll({ windowTypes: ['normal'] })).map(w => w.id).sort((a, b) => a - b)[0] === VM.windowId;
  async function sync() {
    if (!(await isOwner())) return;
    const { live, openIds } = await liveGroups();
    await update(s => {
      const now = Date.now();
      s.groups = reconcile(s.groups, live, openIds, s.deleted, now);
      for (const k of Object.keys(s.deleted)) if (now - s.deleted[k] > 6e4 && !live.some(l => l.key === k)) delete s.deleted[k];
    });
  }
  let timer = 0;
  const soon = () => { clearTimeout(timer); timer = setTimeout(() => sync().catch(e => console.warn('[ChromeTabs]', e)), 600); };

  async function reopen(g) {
    await update(s => { delete s.groups[g.key]; }); // the reopened stack is saved again under its new key
    const ids = [];
    const end = (await chrome.tabs.query({ windowId: VM.windowId })).length; // explicit index: Vivaldi would put each next to the active tab
    for (const [i, t] of g.tabs.entries()) ids.push((await chrome.tabs.create({ url: t.url, active: false, windowId: VM.windowId, index: end + i })).id);
    const gid = await chrome.tabs.group({ tabIds: ids });
    await chrome.tabGroups.update(gid, { title: g.title, color: COLORS.includes(g.color) ? g.color : 'grey' });
    await chrome.tabs.update(ids[0], { active: true });
  }
  async function focus(g) {
    const tabs = (await chrome.tabs.query({})).filter(t => VM.ext(t).group === g.key);
    if (!tabs.length) return;
    const ws = VM.ext(tabs[0]).workspaceId || 0;
    if (tabs[0].windowId === VM.windowId && ws !== VM.activeWorkspace()) await VM.switchWorkspace(ws);
    await chrome.tabs.update(tabs[0].id, { active: true });
    await chrome.windows.update(tabs[0].windowId, { focused: true });
  }
  async function remove(g) {
    await update(s => { s.deleted[g.key] = Date.now(); delete s.groups[g.key]; });
    const ids = (await chrome.tabs.query({})).filter(t => VM.ext(t).group === g.key).map(t => t.id);
    if (ids.length) await chrome.tabs.remove(ids);
  }

  const groupItems = key => [
    { label: 'Close group', run: async () => chrome.tabs.remove((await chrome.tabs.query({})).filter(t => VM.ext(t).group === key).map(t => t.id)) }, // stays saved through sync()
    { label: 'Delete group', run: () => remove({ key }) },
  ];
  VM.add('stack', ctx => (ctx.stackId ? groupItems(ctx.stackId) : []));
  // An expanded accordion stack has no header to right-click, so its tabs carry the items too.
  VM.add('tab', async ctx => {
    const key = VM.ext(await chrome.tabs.get(ctx.tabId)).group;
    return key ? groupItems(key) : [];
  });

  // ---- 3. chips on the bookmarks bar -------------------------------------------------------------------
  let saved = [];
  const chipsHost = () => {
    const bar = document.querySelector('.bookmark-bar');
    if (!bar) return null;
    let host = bar.querySelector(':scope > .ct-saved');
    if (!host) { host = Object.assign(document.createElement('div'), { className: 'ct-saved' }); host.setAttribute('role', 'group'); host.setAttribute('aria-label', 'Saved tab groups'); bar.prepend(host); }
    return host;
  };
  function render() {
    const host = chipsHost();
    if (!host) return;
    host.replaceChildren(...saved.map(g => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = `ct-chip color${COLORS.indexOf(g.color) + 1 || 1}${g.open ? '' : ' closed'}`;
      b.textContent = g.title || `${g.tabs.length} tab${g.tabs.length > 1 ? 's' : ''}`;
      b.title = `${g.title || 'Unnamed group'} · ${g.tabs.length} tab${g.tabs.length > 1 ? 's' : ''}${g.open ? '' : ' · closed'}`;
      b.dataset.key = g.key;
      b.addEventListener('click', () => (g.open ? focus(g) : reopen(g)).catch(e => VM.toast('Group failed: ' + e.message)));
      b.addEventListener('contextmenu', async e => {
        e.preventDefault();
        e.stopPropagation();
        const act = await VM.pick({ placeholder: g.title || 'Tab group', items: [
          { label: g.open ? 'Go to group' : 'Open group', value: 'open' },
          { label: 'Delete group', hint: g.open ? 'closes its tabs' : '', value: 'delete' },
        ] });
        if (act === 'open') await (g.open ? focus(g) : reopen(g));
        if (act === 'delete') await remove(g);
      });
      return b;
    }));
  }
  const refresh = async () => { saved = Object.values((await load()).groups); render(); };
  chrome.storage.onChanged.addListener((c, area) => { if (area === 'local' && c[KEY]) refresh(); });
  // Vivaldi re-renders the bookmarks bar and drops foreign nodes; put the chips back.
  new MutationObserver(() => { const bar = document.querySelector('.bookmark-bar'); if (bar && !bar.querySelector(':scope > .ct-saved')) render(); })
    .observe(document.body, { childList: true, subtree: true });

  chrome.tabs.onCreated.addListener(soon);
  chrome.tabs.onRemoved.addListener(soon);
  chrome.tabs.onUpdated.addListener((id, info) => { if (info.groupId !== undefined || info.url || info.title || info.status === 'complete') soon(); });
  chrome.tabs.onMoved.addListener(soon);
  chrome.tabGroups.onUpdated.addListener(soon);
  chrome.tabGroups.onRemoved.addListener(soon);
  setTimeout(soon, 3000); // after session restore settles
  refresh();

  window.ChromeTabs = { reconcile, sync, load, reopen, remove, focus, KEY }; // for the test
})();
