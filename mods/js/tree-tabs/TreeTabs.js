// Tree Tabs: in a vertical tab bar, tabs opened from another tab are indented under it, Tree Style Tab
// fashion, and a parent can be collapsed to hide its children.
// A tab counts as a child only while it sits inside its parent's run of tabs. Drag it elsewhere and it
// goes back to the left edge, so the tree always matches what you see.
(() => {
  'use strict';

  const INDENT_PX = 14;   // indent per level
  const MAX_DEPTH = 6;    // deeper levels stay at this indent
  const STORE = 'treeTabs';

  const parentOf = new Map(); // tabId -> parent tabId (this session)
  const extOf = new Map();    // tabId -> ext_id (stable across restarts)
  let collapsed = new Set();  // ext_ids of collapsed parents
  let saved = { parents: {} }; // ext_id -> parent ext_id, from storage

  const meta = tab => { try { return JSON.parse(tab?.vivExtData || '{}'); } catch { return {}; } };
  const vertical = () => { const c = document.getElementById('tabs-container'); return c && (c.classList.contains('left') || c.classList.contains('right')); };
  const idOf = pos => Number(pos.querySelector('.tab-wrapper')?.dataset.id?.slice(4));
  const positions = () => [...document.querySelectorAll('#tabs-container .tab-strip > span > .tab-position')];

  // ---- persistence: by ext_id, since tab ids change on restart ----
  let saveTimer = 0;
  const save = () => {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => {
      const parents = {};
      for (const [child, parent] of parentOf) {
        const c = extOf.get(child), p = extOf.get(parent);
        if (c && p) parents[c] = p;
      }
      chrome.storage.local.set({ [STORE]: { parents, collapsed: [...collapsed] } });
    }, 300);
  };

  const learn = tab => {
    const m = meta(tab);
    if (m.ext_id) extOf.set(tab.id, m.ext_id);
    // Tabs in a stack or pinned tabs aren't part of a tree.
    if (m.group || tab.pinned) parentOf.delete(tab.id);
  };

  chrome.tabs.onCreated.addListener(tab => {
    learn(tab);
    // In Vivaldi the onCreated tab has no openerTabId; chrome.tabs.get does.
    chrome.tabs.get(tab.id, full => {
      if (chrome.runtime.lastError || !full) return;
      if (full.openerTabId != null && full.openerTabId !== full.id && !full.pinned && !meta(full).group) { parentOf.set(full.id, full.openerTabId); save(); }
      schedule();
    });
  });
  chrome.tabs.onUpdated.addListener((id, change, tab) => {
    if ('vivExtData' in change || 'pinned' in change) { learn(tab); save(); schedule(); }
  });
  chrome.tabs.onRemoved.addListener(id => {
    // Children of a closed tab move up to its parent, so the rest of the tree keeps its shape.
    const up = parentOf.get(id);
    for (const [child, parent] of parentOf) if (parent === id) up == null ? parentOf.delete(child) : parentOf.set(child, up);
    parentOf.delete(id);
    extOf.delete(id);
    save();
    schedule();
  });
  chrome.tabs.onMoved.addListener(() => schedule());
  chrome.tabs.onActivated.addListener(({ tabId }) => { revealTab(tabId); schedule(); });

  // ---- layout ----
  // Walk the tabs in the order they're shown, keeping the path of ancestors of the previous tab.
  const computeTree = order => {
    const depth = new Map(), kids = new Map() /* id -> number of descendants */, parentShown = new Map();
    let path = [];
    for (const id of order) {
      const p = parentOf.get(id);
      const at = p == null ? -1 : path.indexOf(p);
      if (at >= 0) {
        path = path.slice(0, at + 1);
        depth.set(id, depth.get(p) + 1);
        parentShown.set(id, p);
        for (let a = p; a != null; a = parentShown.get(a)) kids.set(a, (kids.get(a) || 0) + 1); // all descendants
      } else {
        path = [];
        depth.set(id, 0);
      }
      path.push(id);
    }
    return { depth, kids, parentShown };
  };

  const isCollapsed = id => collapsed.has(extOf.get(id));
  const revealTab = id => {
    let changed = false;
    for (let p = parentOf.get(id); p != null; p = parentOf.get(p)) {
      if (isCollapsed(p)) { collapsed.delete(extOf.get(p)); changed = true; }
    }
    if (changed) save();
  };

  const twisty = (pos, id, n) => {
    const header = pos.querySelector('.tab-header');
    if (!header) return;
    let btn = header.querySelector('.tree-twisty');
    if (!n) { delete header.dataset.treeCount; return void btn?.remove(); }
    if (!btn) {
      btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'tree-twisty';
      // Don't let the press select or drag the tab.
      btn.addEventListener('pointerdown', e => { e.stopPropagation(); e.preventDefault(); }, true);
      btn.addEventListener('mousedown', e => { e.stopPropagation(); e.preventDefault(); }, true);
      btn.addEventListener('click', e => {
        e.stopPropagation(); e.preventDefault();
        const ext = extOf.get(Number(btn.dataset.tab));
        if (!ext) return;
        collapsed.has(ext) ? collapsed.delete(ext) : collapsed.add(ext);
        save(); render();
      }, true);
      header.prepend(btn);
    }
    btn.dataset.tab = id;
    const shut = isCollapsed(id);
    btn.setAttribute('aria-expanded', String(!shut));
    btn.title = shut ? `Show ${n} tab${n === 1 ? '' : 's'}` : `Hide ${n} tab${n === 1 ? '' : 's'}`;
    btn.dataset.count = shut ? n : '';
    if (shut) header.dataset.treeCount = n; else delete header.dataset.treeCount;
  };

  let rendering = false;
  const render = () => {
    if (!vertical()) return clear();
    rendering = true;
    const list = positions();
    const order = list.map(idOf);
    const { depth, kids, parentShown } = computeTree(order);
    // Hidden: anything under a collapsed ancestor (as shown).
    const hidden = new Set();
    for (const id of order) {
      for (let p = parentShown.get(id); p != null; p = parentShown.get(p)) if (isCollapsed(p)) { hidden.add(id); break; }
    }
    let lift = 0; // the height of hidden tabs above, which the tabs below move up by
    list.forEach((pos, i) => {
      const id = order[i], d = Math.min(depth.get(id) || 0, MAX_DEPTH);
      const y = parseFloat(pos.style.getPropertyValue('--PositionY')) || 0;
      if (d) pos.style.setProperty('--tree-depth', d); else pos.style.removeProperty('--tree-depth');
      pos.classList.toggle('tree-hidden', hidden.has(id));
      if (lift) pos.style.setProperty('--tree-y', `${y - lift}px`); else pos.style.removeProperty('--tree-y');
      if (hidden.has(id)) lift += parseFloat(pos.style.getPropertyValue('--Height')) || pos.offsetHeight;
      twisty(pos, id, kids.get(id) || 0);
    });
    queueMicrotask(() => (rendering = false));
  };

  const clear = () => {
    for (const pos of positions()) {
      pos.style.removeProperty('--tree-depth');
      pos.style.removeProperty('--tree-y');
      pos.classList.remove('tree-hidden');
      pos.querySelector('.tree-twisty')?.remove();
      delete pos.querySelector('.tab-header')?.dataset.treeCount;
    }
  };

  let queued = false;
  const schedule = () => {
    if (queued) return;
    queued = true;
    requestAnimationFrame(() => { queued = false; render(); });
  };
  // Vivaldi re-renders tabs (and rewrites --PositionY) all the time; follow it.
  new MutationObserver(records => {
    if (rendering) return;
    const bar = document.getElementById('tabs-container');
    if (records.some(r => r.target === document.body || r.target.contains?.(bar) || bar?.contains(r.target))) schedule();
  })
    .observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['style', 'class'] });

  const style = document.createElement('style');
  style.id = 'tree-tabs-style';
  style.textContent = `
    #tabs-container:is(.left, .right) .tab-position:is([style*="--tree-depth"], [style*="--tree-y"]) {
      transform: translateX(calc(var(--PositionX) + var(--tree-depth, 0) * ${INDENT_PX}px)) translateY(var(--tree-y, var(--PositionY))) !important;
      width: calc(var(--Width) - var(--tree-depth, 0) * ${INDENT_PX}px) !important;
    }
    #tabs-container:is(.left, .right) .tab-position.tree-hidden { visibility: hidden; pointer-events: none; }
    /* The arrow sits over the favicon and shows on hover, so icons keep their exact indent. */
    .tree-twisty {
      position: absolute; left: 6px; top: 50%; translate: 0 -50%; z-index: 1; display: grid; place-items: center;
      width: 16px; height: 16px; margin: 0; padding: 0; border: 0; border-radius: 4px;
      background: var(--colorTabBg, var(--colorBg, Canvas)); color: inherit; cursor: default; opacity: 0; transition: opacity .1s ease;
    }
    .tab-position:hover .tree-twisty, .tree-twisty:focus-visible { opacity: 1; }
    .tab-position:hover .tab-header:has(.tree-twisty) .favicon { opacity: 0; }
    .tree-twisty::before {
      content: ""; width: 0; height: 0; border-style: solid; border-width: 4px 0 4px 6px;
      border-color: transparent transparent transparent currentColor; transition: rotate .12s ease;
    }
    .tree-twisty[aria-expanded="true"]::before { rotate: 90deg; }
    /* A collapsed parent keeps a small count of hidden tabs on its icon. */
    .tab-header:has(.tree-twisty[aria-expanded="false"]) .favicon { position: relative; }
    .tab-header:has(.tree-twisty[aria-expanded="false"])::after {
      content: attr(data-tree-count); position: absolute; left: 13px; top: 50%; translate: 0 1px; min-width: 9px; padding: 0 3px;
      border-radius: 6px; font-size: 9px; line-height: 12px; text-align: center; pointer-events: none;
      background: var(--colorHighlightBg, Highlight); color: var(--colorHighlightFg, HighlightText);
    }
    #tabs-container:not(.left):not(.right) .tree-twisty { display: none; }
    @media (prefers-reduced-motion: reduce) { .tree-twisty::before { transition: none; } }`;
  document.head.append(style);

  // ---- start: rebuild this session's tree from the saved one ----
  (async () => {
    const got = (await chrome.storage.local.get(STORE))[STORE] || {};
    saved = { parents: got.parents || {} };
    collapsed = new Set(got.collapsed || []);
    const tabs = await chrome.tabs.query({});
    tabs.forEach(learn);
    const byExt = new Map(tabs.map(t => [meta(t).ext_id, t.id]));
    for (const [childExt, parentExt] of Object.entries(saved.parents)) {
      const c = byExt.get(childExt), p = byExt.get(parentExt);
      if (c != null && p != null && !parentOf.has(c)) parentOf.set(c, p);
    }
    // Forget collapsed state of tabs that are gone.
    collapsed = new Set([...collapsed].filter(e => byExt.has(e)));
    save();
    schedule();
  })();

  (window.ModDoctorQueue ||= []).push({ mod: 'TreeTabs', selectors: ['#tabs-container .tab-strip'],
    test: () => !vertical() || positions().some(p => p.style.getPropertyValue('--PositionY')) || 'Tabs no longer use --PositionY for their position' });
  window.TreeTabs = { parentOf, render, tree: () => computeTree(positions().map(idOf)) };
})();
