// VividMenu: shared helpers for mods that add items to Vivaldi's native context menus and work with
// stacks and workspaces (Vivaldi 8.3+). Load before the mods that use it.
//
// How it reaches Vivaldi: the React UI runs in an invisible main.html, not in window.html where mods run.
// chrome.extension.getViews() hands us main.html's window, where we wrap vivaldi.contextMenu.show (every
// context menu is built in JS and passed to it) and borrow Vivaldi's own PageActions and workspace store
// through webpack's runtime. Modules are found by a string in their source, not by minified ids.
(() => {
  'use strict';
  if (window.VividMenu) return;

  const WINDOW_ID = window.vivaldiWindowId;
  const MAIN = chrome.extension.getViews().find(v => v.location.pathname.endsWith('/main.html'));
  if (!MAIN) return console.warn('[VividMenu] main.html not found, menus disabled');

  // One hub per browser, shared by every window's copy of this file.
  const hub = MAIN.__vividMenuHub || (MAIN.__vividMenuHub = (() => {
    const h = { builders: new Map(), nextId: 1e6, found: new Map(), req: null };
    MAIN.webpackChunkgapp_browser_react?.push([[Symbol('vivid-menu')], {}, r => { h.req = r; }]);
    const cm = MAIN.vivaldi.contextMenu, show = cm.show;
    cm.show = function (params, cb) {
      const build = h.builders.get(params.windowId);
      if (!build) return show.call(cm, params, cb);
      let sent = false;
      const send = () => { if (!sent) { sent = true; show.call(cm, params, cb); } };
      setTimeout(send, 300); // a slow builder must never hold Vivaldi's menu back
      Promise.resolve().then(() => build(params))
        .then(extra => { if (!sent && extra?.length) params.children.push(...extra); }, e => console.warn('[VividMenu]', e))
        .finally(send);
    };
    return h;
  })());

  // Vivaldi's own module exports, found by a string in the module source and the export's shape.
  const internal = (src, pred) => {
    if (hub.found.has(src)) return hub.found.get(src);
    let hit = null;
    const req = hub.req;
    if (req) for (const id of Object.keys(req.m)) {
      if (!req.m[id].toString().includes(src)) continue;
      const ex = req(id);
      for (const k of Object.keys(ex)) { try { if (ex[k] && pred(ex[k])) { hit = ex[k]; break; } } catch {} }
      if (hit) break;
    }
    if (!hit) console.warn('[VividMenu] Vivaldi internal not found:', src);
    hub.found.set(src, hit);
    return hit;
  };
  const PageActions = () => internal('PageActions.moveToWorkspace', v => typeof v.setActiveWorkspace === 'function' && typeof v.createTabStack === 'function');
  const WorkspaceStore = () => internal('getActiveWorkspaceId', v => typeof v.getWorkspaces === 'function' && typeof v.getActiveWorkspaceId === 'function');
  const SelectionStore = () => internal('isSelecting', v => typeof v.isSelecting === 'function' && typeof v.getSelection === 'function');
  const plain = v => (v && typeof v.toJS === 'function' ? v.toJS() : v);

  // ---- tabs, stacks, workspaces -------------------------------------------------------------
  const ext = tab => { try { return JSON.parse(tab.vivExtData || '{}'); } catch { return {}; } };
  const tabsHere = () => chrome.tabs.query({ windowId: WINDOW_ID });
  const isNormal = t => t.id > 0 && !ext(t).panelId; // web panels are tabs too

  const workspaces = async () => {
    let list = plain(WorkspaceStore()?.getWorkspaces?.()) || [];
    if (!list.length) { const p = await vivaldi.prefs.get('vivaldi.workspaces.list'); list = (Array.isArray(p) ? p : p?.value) || []; }
    return [{ id: 0, name: 'Default' }, ...list.map(w => ({ id: w.id, name: [w.emoji, w.name].filter(Boolean).join(' ') || 'Workspace' }))];
  };
  const activeWorkspace = () => WorkspaceStore()?.getActiveWorkspaceId?.(WINDOW_ID) || 0;
  const switchWorkspace = id => PageActions().setActiveWorkspace(WINDOW_ID, id || undefined);

  // Every stack in this window, in every workspace: [{id, title, workspaceId, tabIds}]
  const stacks = async () => {
    const by = new Map();
    for (const t of await tabsHere()) {
      const e = ext(t);
      if (!e.group || !isNormal(t)) continue;
      const s = by.get(e.group) || { id: e.group, title: e.fixedGroupTitle || '', workspaceId: e.workspaceId || 0, tabIds: [], firstTitle: t.title };
      s.tabIds.push(t.id);
      by.set(e.group, s);
    }
    return [...by.values()].map(s => ({ id: s.id, title: s.title || s.firstTitle || 'Stack', workspaceId: s.workspaceId, tabIds: s.tabIds }));
  };

  // Tabs a menu acts on: the Ctrl/Shift-click selection if the clicked tab is part of it, otherwise that tab.
  // Vivaldi keeps the active stack in the selection too, so only trust it while a selection is being made.
  const selectionWith = tabId => {
    try {
      const S = SelectionStore();
      if (!S?.isSelecting(WINDOW_ID)) return [tabId];
      const ids = S.getSelection(WINDOW_ID).map(p => p?.id ?? p).toArray();
      if (ids.length > 1 && ids.includes(tabId)) return ids;
    } catch {}
    return [tabId];
  };

  // tabsPrivate.move reports failure in its result instead of throwing; surface it.
  const move = async opts => {
    const r = await vivaldi.tabsPrivate.move(opts);
    if (r?.success === false) throw new Error(`tab move failed: ${r.message}`);
    return r;
  };
  // 8.3 rejects moves into an empty workspace ("invalid workspaceId (A)"; Vivaldi's own "Move to workspace"
  // fails silently there too). Give it a placeholder tab for the move, as Vivaldi does when opening one.
  const intoWorkspace = async (opts, ws) => {
    try { return await move(opts); } catch (e) {
      if (!ws || ws === 'window' || !/invalid workspaceId/.test(e.message)) throw e;
      const ph = await chrome.tabs.create({ windowId: WINDOW_ID, workspaceId: ws, active: false, url: 'about:blank' });
      try { return await move(opts); } finally { await chrome.tabs.remove(ph.id); }
    }
  };
  // Into an existing stack (any workspace), or a new one titled `title`. Pinned tabs can't be stacked.
  async function moveToStack(tabIds, { stackId, title } = {}) {
    const all = await tabsHere();
    const ids = tabIds.filter(id => all.some(t => t.id === id && !t.pinned));
    if (!ids.length) return null;
    if (stackId) {
      const s = (await stacks()).find(x => x.id === stackId);
      if (!s) return null;
      const anchor = s.tabIds.filter(id => !ids.includes(id)).at(-1);
      if (!anchor) return stackId;
      await move({ tabIds: ids, target: anchor, tweaks: ['do-not-reparent', 'into'], workspaceId: s.workspaceId || 'window' });
      return stackId;
    }
    const r = await move({ tabIds: ids, target: ids[0], tweaks: ['do-not-reparent', 'create-new-group'] });
    if (r?.group && title) await vivaldi.tabsPrivate.setGroupProperties({ groupExtId: r.group, groupTitle: title });
    return r?.group || null;
  }
  const unstack = tabIds => move({ tabIds, target: 'last', tweaks: ['ungroup', 'untile'] });
  const moveToWorkspace = (tabIds, id) => intoWorkspace({ tabIds, target: 'last', tweaks: ['do-not-reparent'], workspaceId: id || 'window' }, id);

  // ---- native context menus -----------------------------------------------------------------
  const adders = []; // {kind, build}
  const actions = new Map(); // native item id -> run
  let last = null; // what the last right-click hit

  document.addEventListener('contextmenu', e => {
    const t = e.target;
    let c = null;
    const tw = t.closest?.('.tab-wrapper[data-id^="tab-"]');
    if (tw) {
      const raw = tw.dataset.id.slice(4);
      c = /^\d+$/.test(raw) ? { kind: 'tab', tabId: +raw } : { kind: 'stack', stackId: raw };
    } else {
      const bf = t.closest?.('.bookmarkbarItem.folder[data-id]');
      if (bf) c = { kind: 'bookmark-folder', bookmarkId: bf.dataset.id };
    }
    last = c && { ...c, at: Date.now() };
  }, true);

  const toNative = item => {
    if (item.separator) return { separator: {} };
    const id = hub.nextId++;
    if (item.run) actions.set(id, item.run);
    const node = { item: { id, name: item.label, type: item.items ? 'folder' : 'command', enabled: item.enabled !== false && !item.header, persistent: false } };
    if (item.items) node.children = item.items.map(toNative);
    return node;
  };

  hub.builders.set(WINDOW_ID, async () => {
    const c = last;
    last = null;
    if (!c || Date.now() - c.at > 1500) return [];
    const ctx = { ...c };
    if (c.kind === 'tab') ctx.tabIds = selectionWith(c.tabId);
    if (c.kind === 'stack') ctx.tabIds = (await stacks()).find(s => s.id === c.stackId)?.tabIds || [];
    const items = [];
    for (const a of adders) if (a.kind === c.kind) items.push(...((await a.build(ctx)) || []));
    if (!items.length) return [];
    actions.clear();
    return [{ separator: {} }, ...items.map(toNative)];
  });
  window.addEventListener('unload', () => { if (hub.builders.get(WINDOW_ID)) hub.builders.delete(WINDOW_ID); });

  vivaldi.menubarMenu.onAction.addListener(a => {
    const run = actions.get(a?.id);
    if (!run) return;
    actions.clear();
    Promise.resolve().then(run).catch(e => { console.error('[VividMenu]', e); toast('Action failed: ' + e.message); });
  });

  // ---- picker ---------------------------------------------------------------------------------
  // pick({placeholder, items:[{label, hint, value, header}], freeText: text => item|null, text}) -> value | null
  function pick({ placeholder = '', items = [], freeText = null, text = '' } = {}) {
    document.querySelector('.vm-pick')?.dispatchEvent(new Event('vm-close'));
    return new Promise(resolve => {
      const root = document.createElement('div');
      root.className = 'vm-pick';
      root.setAttribute('role', 'dialog');
      root.innerHTML = '<input class="vm-pick-input" type="text" spellcheck="false" autocomplete="off"><div class="vm-pick-list" role="listbox"></div>';
      const input = root.firstChild, list = root.lastChild;
      input.placeholder = placeholder;
      input.value = text;
      input.setAttribute('aria-label', placeholder || 'Filter');
      let shown = [], at = 0, done = false;

      const finish = value => {
        if (done) return;
        done = true;
        root.remove();
        document.removeEventListener('mousedown', outside, true);
        document.querySelector('.webpageview.active webview')?.focus();
        resolve(value);
      };
      const outside = e => { if (!root.contains(e.target)) finish(null); };
      const render = () => {
        const q = input.value.trim().toLowerCase();
        shown = items.filter(i => i.header || !q || `${i.label} ${i.hint || ''}`.toLowerCase().includes(q));
        shown = shown.filter((i, n) => !i.header || shown.slice(n + 1).some(j => !j.header) && !shown[n + 1]?.header);
        const extra = q && freeText?.(input.value.trim());
        if (extra) shown.push(extra);
        const picks = shown.filter(i => !i.header);
        at = Math.min(at, Math.max(0, picks.length - 1));
        list.replaceChildren(...shown.map(i => {
          const row = document.createElement('div');
          if (i.header) { row.className = 'vm-pick-header'; row.textContent = i.label; return row; }
          const n = picks.indexOf(i);
          row.className = 'vm-pick-row' + (n === at ? ' active' : '');
          row.setAttribute('role', 'option');
          row.setAttribute('aria-selected', n === at);
          row.append(Object.assign(document.createElement('span'), { className: 'vm-pick-label', textContent: i.label }));
          if (i.hint) row.append(Object.assign(document.createElement('span'), { className: 'vm-pick-hint', textContent: i.hint }));
          row.addEventListener('mousedown', e => { e.preventDefault(); finish(i.value); });
          return row;
        }));
        list.querySelector('.active')?.scrollIntoView({ block: 'nearest' });
      };
      input.addEventListener('input', () => { at = 0; render(); });
      input.addEventListener('keydown', e => {
        const picks = shown.filter(i => !i.header);
        if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { at = (at + (e.key === 'ArrowDown' ? 1 : -1) + picks.length) % Math.max(1, picks.length); render(); }
        else if (e.key === 'Enter') { if (picks[at]) finish(picks[at].value); }
        else if (e.key === 'Escape') finish(null);
        else return;
        e.preventDefault();
        e.stopPropagation();
      });
      root.addEventListener('vm-close', () => finish(null));
      (document.getElementById('browser') || document.body).append(root);
      document.addEventListener('mousedown', outside, true);
      render();
      input.focus();
      input.select();
    });
  }

  // ---- shortcuts and toasts -------------------------------------------------------------------
  const norm = combo => combo.toLowerCase().split('+').sort().join('+');
  function shortcut(combo, fn) {
    const want = norm(combo);
    // Focus in Vivaldi's UI: a DOM event. Focus in a page: Vivaldi forwards it here instead.
    document.addEventListener('keydown', e => {
      const got = [e.ctrlKey && 'ctrl', e.shiftKey && 'shift', e.altKey && 'alt', e.metaKey && 'meta', e.key].filter(Boolean).join('+');
      if (norm(got) !== want) return;
      e.preventDefault();
      e.stopPropagation();
      fn();
    }, true);
    vivaldi.tabsPrivate.onKeyboardShortcut.addListener((windowId, got) => { if (windowId === WINDOW_ID && norm(got) === want) fn(); });
  }
  const toast = msg => window.VModToast?.show(msg, { module: 'VividMenu' });

  window.VividMenu = {
    add: (kind, build) => adders.push({ kind, build }),
    pick, shortcut, toast,
    ext, workspaces, activeWorkspace, switchWorkspace, stacks, moveToStack, unstack, moveToWorkspace,
    windowId: WINDOW_ID,
    _internal: internal, // Vivaldi's own modules, for mods that need one not wrapped above
    _actions: actions, // tests run items by id; native clicks can't be scripted
  };
})();
