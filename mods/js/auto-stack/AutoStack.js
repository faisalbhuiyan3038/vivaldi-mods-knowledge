// Auto Stack: a toolbar button, or "Auto Stack Tabs" in Quick Commands, proposes stacks for the loose tabs of
// the current workspace and shows them in a preview, where tabs can be moved between stacks or left loose and
// stacks renamed or dropped. Nothing moves until Apply. With an AI provider set up in Mod Config, tabs are
// grouped by topic; otherwise tabs from the same site are stacked. Tabs can join existing stacks, whose own tabs
// are never moved. Pinned and already-stacked tabs stay put.
// Requires ModCommands (mods/js/mod-commands). Optional: ModConfig (AI provider), VividToast (result toast).
(() => {
  'use strict';

  // AI: the provider set up in Mod Config (Settings → Appearance → Mod Config → AI Config). Its Module Assignment
  // can give "Auto Stack" its own provider; otherwise the default one is used. No provider, or one without a key
  // (a local endpoint such as Ollama needs none): tabs are stacked by site.
  // `AI` overrides Mod Config when endpoint and model are set (the test uses it).
  const AI = { endpoint: '', apiKey: '', model: '' };
  const AI_TIMEOUT = 60000; // ms
  async function aiConfig() {
    if (AI.endpoint && AI.model) return AI;
    try {
      const dir = await (await navigator.storage.getDirectory()).getDirectoryHandle('.askonpage');
      const ai = JSON.parse(await (await (await dir.getFileHandle('config.json')).getFile()).text())?.ai;
      const list = Array.isArray(ai?.providers) ? ai.providers : [];
      const p = list.find(x => x.id === (ai.moduleProviderIds?.autoStack || ai.defaultProviderId)) || list[0];
      const endpoint = String(p?.apiEndpoint || '').trim(), model = String(p?.model || '').trim();
      const apiKey = String(p?.apiKey || '').trim();
      const local = /^https?:\/\/(localhost|127\.0\.0\.1|\[::1\])[:/]/.test(endpoint);
      // ModConfig starts with a placeholder key in brackets: that's no key.
      if (!endpoint || !model || (!local && (!apiKey || /^\[.*\]$/.test(apiKey)))) return null;
      return { endpoint, apiKey, model };
    } catch { return null; } // no Mod Config, or nothing saved yet
  }
  const MAX_AI_TABS = 80; // keeps the prompt small; the rest are left alone

  const WINDOW_ID = window.vivaldiWindowId;
  const host = url => {
    try { const u = new URL(url); return /^https?:$/.test(u.protocol) ? u.hostname.replace(/^www\./, '') : ''; } catch { return ''; }
  };
  const ext = t => { try { return JSON.parse(t.vivExtData || '{}'); } catch { return {}; } };
  const toast = msg => window.VModToast?.show(msg, { module: 'AutoStack' });

  // [{name, tabs}] -> moves: join a stack of the same name, or a new stack (2+ tabs: Vivaldi has no one-tab stacks).
  function plan(groups, stacks) {
    const moves = [];
    for (const g of groups) {
      const tabIds = g.tabs.map(t => t.id);
      const s = stacks.find(s => s.title.toLowerCase() === g.name.toLowerCase());
      if (s) moves.push({ tabIds, groupId: s.groupId });
      else if (tabIds.length > 1) moves.push({ tabIds, title: g.name });
    }
    return moves;
  }

  const bySite = tabs => {
    const m = new Map();
    for (const t of tabs) { const h = host(t.url || t.pendingUrl); if (h) m.set(h, [...(m.get(h) || []), t]); }
    return [...m].map(([name, tabs]) => ({ name, tabs }));
  };

  // Self-check: cheap, runs once at load.
  {
    const t = (id, url) => ({ id, url });
    const g = bySite([t(1, 'https://www.a.com/x'), t(2, 'https://a.com/y'), t(3, 'https://b.com'), t(4, 'vivaldi://settings'), t(5, 'https://c.com')]);
    const moves = plan(g, [{ groupId: 9, title: 'B.com' }]);
    console.assert(JSON.stringify(moves) === JSON.stringify([{ tabIds: [1, 2], title: 'a.com' }, { tabIds: [3], groupId: 9 }]), '[AutoStack] plan', moves);
  }

  // AI grouping, prompt adapted from Tidy Tabs (mods/archived/tidy-tabs). Returns [{name, tabs}].
  async function byTopic(tabs, stacks, ai, signal) {
    tabs = tabs.slice(0, MAX_AI_TABS);
    const lines = tabs.map((t, i) => `${i}: ${host(t.url || t.pendingUrl)} | ${(t.title || 'Untitled').slice(0, 80)}`).join('\n');
    const prompt = `Group these browser tabs into stacks by what the user is doing with them (a task or topic, read from the titles), not by website.
Name each stack in 1-3 words, specific, in the language of the tab titles. Prefer 2-${Math.max(2, Math.ceil(Math.sqrt(tabs.length)))} stacks.
${stacks.length ? `Existing stacks (reuse a name exactly to add tabs to it): ${stacks.map(s => JSON.stringify(s.title)).join(', ')}` : ''}
Leave out tabs that fit no group, rather than guessing. Each tab in at most one group.
Tabs ("id: site | title"):
${lines}
Reply with JSON only: {"groups":[{"name":"Stack name","tab_ids":[0,1]}]}`;
    const res = await fetch(ai.endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...(ai.apiKey && { Authorization: `Bearer ${ai.apiKey}` }) },
      body: JSON.stringify({ model: ai.model, temperature: 0.2, response_format: { type: 'json_object' }, messages: [{ role: 'user', content: prompt }] }),
      signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(AI_TIMEOUT)]) : AbortSignal.timeout(AI_TIMEOUT),
    });
    if (!res.ok) throw new Error(`HTTP ${res.status} ${(await res.text().catch(() => '')).slice(0, 200)}`);
    const data = await res.json();
    if (data?.error) throw new Error(data.error.message || JSON.stringify(data.error));
    const raw = data?.choices?.[0]?.message?.content || '';
    const json = JSON.parse(raw.slice(raw.indexOf('{'), raw.lastIndexOf('}') + 1));
    const used = new Set(); // model output is untrusted: valid ids only, each tab once
    return (json.groups || [])
      .filter(g => typeof g?.name === 'string' && Array.isArray(g.tab_ids))
      .map(g => ({
        name: g.name.trim().slice(0, 40),
        tabs: g.tab_ids.filter(i => Number.isInteger(i) && tabs[i] && !used.has(i) && used.add(i)).map(i => tabs[i]),
      }))
      .filter(g => g.name && g.tabs.length);
  }

  // ---- proposal and apply ---------------------------------------------------------------------
  // What would be stacked, without moving anything: {how, error, groups, stacks, loose}.
  async function propose(signal) {
    const all = (await chrome.tabs.query({ windowId: WINDOW_ID })).filter(t => t.id > 0 && !ext(t).panelId); // web panels are tabs too
    const active = all.find(t => t.active);
    const ws = ext(active || {}).workspaceId || 0;
    const here = all.filter(t => (ext(t).workspaceId || 0) === ws);
    // tabs.query has the real groupId (tabs.get can still say -1 right after grouping).
    const titles = new Map((await chrome.tabGroups.query({ windowId: WINDOW_ID })).map(g => [g.id, g.title || '']));
    const stacks = [...new Set(here.map(t => t.groupId).filter(id => id > -1))].map(groupId => ({ groupId, title: titles.get(groupId) || '' })).filter(s => s.title);
    const loose = here.filter(t => !t.pinned && t.groupId === -1 && host(t.url || t.pendingUrl)); // web pages only
    let groups, how = 'by site', error = '';
    const ai = loose.length && await aiConfig();
    if (ai) {
      try { groups = await byTopic(loose, stacks, ai, signal); how = 'by topic'; }
      catch (e) { if (signal?.aborted) throw e; console.warn('[AutoStack] AI grouping failed, stacking by site:', e); error = e.message; }
    }
    return { how, error, groups: groups || bySite(loose), stacks, loose };
  }

  // A proposal as preview buckets: groups named like an existing stack join it, other groups of 2+ tabs are new
  // stacks, the rest stay loose. Bucket: {key, name, groupId?, tabs}.
  function toBuckets({ groups, stacks, loose }) {
    const buckets = [], placed = new Set();
    for (const g of groups) {
      const s = stacks.find(s => s.title.toLowerCase() === g.name.toLowerCase());
      if (s) {
        let b = buckets.find(b => b.groupId === s.groupId);
        if (!b) buckets.push(b = { key: 'g' + s.groupId, name: s.title, groupId: s.groupId, tabs: [] });
        b.tabs.push(...g.tabs);
      } else if (g.tabs.length > 1) buckets.push({ key: 'n' + buckets.length, name: g.name, tabs: [...g.tabs] });
      else continue;
      g.tabs.forEach(t => placed.add(t.id));
    }
    return { buckets, rest: loose.filter(t => !placed.has(t.id)) };
  }

  // Buckets -> moves. A renamed new stack that matches an existing one joins it (plan).
  const movesFor = (buckets, stacks) => [
    ...buckets.filter(b => b.groupId && b.tabs.length).map(b => ({ tabIds: b.tabs.map(t => t.id), groupId: b.groupId })),
    ...plan(buckets.filter(b => !b.groupId).map(b => ({ name: b.name.trim() || 'Stack', tabs: b.tabs })), stacks),
  ];

  // Tabs closed, pinned or stacked since the preview opened are skipped, and so is a stack that's gone.
  async function apply(moves) {
    const ok = new Set((await chrome.tabs.query({ windowId: WINDOW_ID })).filter(t => t.groupId === -1 && !t.pinned).map(t => t.id));
    const live = new Set((await chrome.tabGroups.query({ windowId: WINDOW_ID })).map(g => g.id));
    let tabs = 0, stacks = 0;
    for (const m of moves) {
      const tabIds = m.tabIds.filter(id => ok.has(id));
      if (m.groupId) { if (!live.has(m.groupId) || !tabIds.length) continue; await chrome.tabs.group({ tabIds, groupId: m.groupId }); }
      else if (tabIds.length > 1) await chrome.tabGroups.update(await chrome.tabs.group({ tabIds }), { title: m.title });
      else continue;
      tabs += tabIds.length; stacks++;
    }
    return { tabs, stacks };
  }

  // ---- preview panel ----------------------------------------------------------------------------
  const BUTTON = '.ToolbarButton-Button[data-name="COMMAND_mod_autoStack"]';
  const style = document.createElement('style');
  style.id = 'auto-stack';
  style.textContent = `
    .as-panel { position: fixed; inset: auto; box-sizing: border-box; width: 400px; max-height: min(70vh, 620px); margin: 0; padding: 0; overflow: hidden;
      color: var(--colorFg, CanvasText); background-color: var(--colorBg, Canvas); border: 1px solid var(--colorBorder, rgba(128,128,128,.3));
      border-radius: var(--radius, 8px); box-shadow: 0 4px 16px rgba(0,0,0,.3); font-size: 13px; outline: 0; }
    .as-panel:popover-open { display: flex; flex-direction: column; }
    .as-head { padding: 10px 12px 6px; }
    .as-head b { font-weight: 600; }
    .as-sub { font-size: 12px; color: var(--colorFgFaded, inherit); margin-top: 2px; }
    .as-wait { padding: 4px 12px 12px; color: var(--colorFgFaded, inherit); }
    .as-list { flex: 1; min-height: 0; overflow-y: auto; scrollbar-width: thin; padding: 0 6px 6px; }
    .as-group { margin-top: 6px; padding: 2px 0 4px; border: 1px solid transparent; border-radius: var(--radiusHalf, 6px); background: var(--colorBgDark, rgba(128,128,128,.08)); }
    .as-group.over { border-color: var(--colorHighlightBg, #3874d8); }
    .as-ghead { display: flex; align-items: center; gap: 6px; padding: 2px 6px 2px 8px; min-height: 28px; }
    .as-ghead > input { flex: 1; min-width: 0; height: 24px; box-sizing: border-box; padding: 0 6px; margin: 0; font: inherit; font-weight: 600;
      color: inherit; background: transparent; border: 1px solid transparent; border-radius: var(--radiusHalf, 4px); }
    .as-ghead > input:hover, .as-ghead > input:focus { background: var(--colorBgIntense, transparent); border-color: var(--colorBorder, rgba(128,128,128,.4)); }
    .as-ghead > .as-name { flex: 1; min-width: 0; padding-left: 7px; font-weight: 600; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .as-tag, .as-count { flex: none; font-size: 11px; color: var(--colorFgFaded, inherit); }
    .as-tag { padding: 1px 6px; border: 1px solid var(--colorBorder, rgba(128,128,128,.4)); border-radius: 9px; }
    .as-tag.warn { color: inherit; border-color: var(--colorHighlightBg, #3874d8); }
    .as-panel button { background: none; border: 0; color: inherit; font: inherit; cursor: pointer; border-radius: var(--radiusHalf, 4px); }
    .as-del { display: grid; place-items: center; width: 22px; height: 22px; flex: none; opacity: .7; }
    .as-del svg { width: 10px; height: 10px; }
    .as-row { display: flex; align-items: center; gap: 8px; padding: 3px 6px 3px 10px; border-radius: var(--radiusHalf, 4px); cursor: grab; }
    .as-row:hover, .as-del:hover, .as-foot > button:not(.as-apply):hover { background-color: var(--colorBgDark, rgba(128,128,128,.12)); }
    .as-row.dragging { opacity: .4; }
    .as-row img, .as-row .as-noicon { width: 16px; height: 16px; flex: none; }
    .as-title { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .as-panel select { flex: none; max-width: 96px; height: 22px; padding: 0 2px; margin: 0; font: inherit; font-size: 12px; color: inherit;
      background: var(--colorBgIntense, transparent); border: 1px solid var(--colorBorder, rgba(128,128,128,.4)); border-radius: var(--radiusHalf, 4px); cursor: pointer; }
    .as-row:not(:hover):not(:focus-within) select { opacity: 0; }
    .as-empty { padding: 4px 10px 6px; font-size: 12px; color: var(--colorFgFaded, inherit); }
    .as-new { margin-top: 6px; padding: 8px; text-align: center; font-size: 12px; color: var(--colorFgFaded, inherit);
      border: 1px dashed var(--colorBorder, rgba(128,128,128,.5)); border-radius: var(--radiusHalf, 6px); }
    .as-new.over { border-color: var(--colorHighlightBg, #3874d8); color: inherit; }
    .as-foot { display: flex; justify-content: flex-end; gap: 6px; padding: 8px 10px; border-top: 1px solid var(--colorBorder, rgba(128,128,128,.25)); }
    .as-foot > button { padding: 4px 12px; }
    .as-foot > .as-apply { color: var(--colorHighlightFg, #fff); background: var(--colorHighlightBg, #3874d8); }
    .as-foot > .as-apply:disabled { opacity: .5; cursor: default; }
    .as-panel :is(button, input, select):focus-visible { outline: 2px solid var(--colorHighlightBg, #3874d8); outline-offset: -2px; }
  `;
  document.head.append(style);

  const X_ICON = '<svg viewBox="0 0 10 10" stroke="currentColor" stroke-width="1.4"><path d="M1.5 1.5l7 7M8.5 1.5l-7 7"/></svg>';
  const el = (tag, props = {}, ...kids) => { const n = Object.assign(document.createElement(tag), props); n.append(...kids); return n; };
  const panel = el('div', { className: 'as-panel', popover: 'auto', tabIndex: -1 });
  panel.setAttribute('role', 'dialog');
  panel.setAttribute('aria-label', 'Auto Stack');
  (document.getElementById('browser') || document.body).append(panel); // theme colors live on #browser
  const isOpen = () => panel.matches(':popover-open');

  function place() {
    const b = document.querySelector(BUTTON)?.getBoundingClientRect();
    const r = b?.width ? b : { left: 0, right: (innerWidth + panel.offsetWidth) / 2, top: 0, bottom: 60 };
    const left = Math.max(8, Math.min(r.right - panel.offsetWidth, innerWidth - panel.offsetWidth - 8));
    const up = r.top > innerHeight / 2;
    Object.assign(panel.style, { left: left + 'px', top: up ? 'auto' : r.bottom + 4 + 'px', bottom: up ? innerHeight - r.top + 4 + 'px' : 'auto' });
  }

  // One preview at a time: {ctl, resolve}. Ending it (Apply, Discard, Esc, a click outside) aborts a pending AI request.
  let session = null;
  const end = result => {
    const s = session;
    if (!s) return;
    session = null;
    s.ctl.abort();
    s.resolve(result);
    if (isOpen()) panel.hidePopover();
  };
  panel.addEventListener('toggle', e => { if (e.newState === 'closed') end(null); });
  const show = (...kids) => {
    panel.replaceChildren(...kids);
    if (!isOpen()) panel.showPopover();
    place();
  };
  const head = (sub) => el('div', { className: 'as-head' }, el('b', { textContent: 'Auto Stack' }), el('div', { className: 'as-sub', textContent: sub }));
  const discardBtn = () => el('button', { textContent: 'Discard', onclick: () => end(null) });

  // The editable preview. Resolves the session with the moves to make when Apply is pressed.
  function editor({ how, error, groups, stacks, loose }) {
    const { buckets, rest } = toBuckets({ groups, stacks, loose });
    const none = { key: 'none', name: 'Not stacked', tabs: rest };
    let seq = buckets.length;
    const all = () => [...buckets, none];
    const list = el('div', { className: 'as-list' });
    const sub = el('div', { className: 'as-sub' });
    const applyBtn = el('button', { className: 'as-apply', onclick: () => end(movesFor(buckets, stacks)) });

    const summary = () => {
      const moves = movesFor(buckets, stacks), n = moves.reduce((s, m) => s + m.tabIds.length, 0);
      sub.textContent = `${how}${error ? ` (AI failed: ${error})` : ''} · ${n ? `${n} tab${n > 1 ? 's' : ''} into ${moves.length} stack${moves.length > 1 ? 's' : ''}` : 'nothing to stack yet'}`;
      applyBtn.textContent = n ? `Apply (${n})` : 'Apply';
      applyBtn.disabled = !n;
    };

    const move = (tabId, key) => {
      const from = all().find(b => b.tabs.some(t => t.id === tabId));
      let to = all().find(b => b.key === key);
      if (!to && key === 'new') buckets.push(to = { key: 'n' + ++seq, name: 'New stack', tabs: [] });
      if (!to && key[0] === 'g') {
        const s = stacks.find(s => 'g' + s.groupId === key);
        if (s) buckets.push(to = { key, name: s.title, groupId: s.groupId, tabs: [] });
      }
      if (!from || !to || from === to) return;
      const tab = from.tabs.find(t => t.id === tabId);
      from.tabs = from.tabs.filter(t => t !== tab);
      to.tabs.push(tab);
      if (from.groupId && !from.tabs.length) buckets.splice(buckets.indexOf(from), 1); // nothing joins it any more
      render();
    };

    const dropTarget = (node, key) => {
      node.addEventListener('dragover', e => { if (e.dataTransfer.types.includes('text/x-as-tab')) { e.preventDefault(); node.classList.add('over'); } });
      node.addEventListener('dragleave', e => { if (!node.contains(e.relatedTarget)) node.classList.remove('over'); });
      node.addEventListener('drop', e => { e.preventDefault(); node.classList.remove('over'); move(+e.dataTransfer.getData('text/x-as-tab'), key); });
    };

    const row = (tab, bucket) => {
      const title = tab.title || host(tab.url || tab.pendingUrl);
      const select = el('select', { title: 'Move to' });
      select.setAttribute('aria-label', `Move ${title} to`);
      const opts = [...buckets.map(b => [b.key, b.name.trim() || 'Stack']),
        ...stacks.filter(s => !buckets.some(b => b.groupId === s.groupId)).map(s => ['g' + s.groupId, s.title]),
        ['new', 'New stack'], ['none', 'Not stacked']];
      select.append(el('option', { value: '', textContent: 'Move to…', selected: true, hidden: true }));
      for (const [value, label] of opts) select.append(el('option', { value, textContent: value === bucket.key ? `✓ ${label}` : label, disabled: value === bucket.key }));
      select.onchange = () => move(tab.id, select.value);
      // favIconUrl is often still empty for tabs that are loading; Vivaldi's favicon cache has them (or a globe).
      const icon = el('img', { src: 'chrome://favicon/size/16@2x/' + (tab.url || tab.pendingUrl), alt: '' });
      icon.onerror = () => icon.replaceWith(el('span', { className: 'as-noicon' }));
      const r = el('div', { className: 'as-row', draggable: true, title: `${title}\n${host(tab.url || tab.pendingUrl)}` },
        icon, el('span', { className: 'as-title', textContent: title }), select);
      r.dataset.id = tab.id;
      r.addEventListener('dragstart', e => { e.dataTransfer.setData('text/x-as-tab', String(tab.id)); e.dataTransfer.effectAllowed = 'move'; r.classList.add('dragging'); });
      r.addEventListener('dragend', () => r.classList.remove('dragging'));
      return r;
    };

    const section = b => {
      const ghead = el('div', { className: 'as-ghead' });
      if (b === none) ghead.append(el('span', { className: 'as-name', textContent: none.name }));
      else if (b.groupId) ghead.append(el('span', { className: 'as-name', textContent: b.name }), el('span', { className: 'as-tag', textContent: 'existing stack' }));
      else {
        const name = el('input', { value: b.name, spellcheck: false, placeholder: 'Stack name' });
        name.setAttribute('aria-label', 'Stack name');
        name.oninput = () => { b.name = name.value; summary(); };
        name.onchange = () => render(); // the Move to lists show the new name
        name.onkeydown = e => { if (e.key === 'Enter') name.blur(); };
        const del = el('button', { className: 'as-del', title: 'Don\'t make this stack', innerHTML: X_ICON });
        del.setAttribute('aria-label', `Remove stack ${b.name}`);
        del.onclick = () => { none.tabs.push(...b.tabs); buckets.splice(buckets.indexOf(b), 1); render(); };
        ghead.append(name);
        if (b.tabs.length === 1 && !stacks.some(s => s.title.toLowerCase() === b.name.trim().toLowerCase())) ghead.append(el('span', { className: 'as-tag warn', textContent: 'needs 2 tabs' }));
        ghead.append(del);
      }
      ghead.insertBefore(el('span', { className: 'as-count', textContent: String(b.tabs.length) }), ghead.querySelector('.as-tag, .as-del'));
      const node = el('div', { className: 'as-group' }, ghead, ...b.tabs.map(t => row(t, b)));
      node.dataset.key = b.key;
      if (!b.tabs.length) node.append(el('div', { className: 'as-empty', textContent: b === none ? 'Drop tabs here to leave them loose' : 'Drop tabs here' }));
      dropTarget(node, b.key);
      return node;
    };

    function render() {
      const top = list.scrollTop;
      const add = el('div', { className: 'as-new', textContent: 'Drop a tab here for a new stack' });
      dropTarget(add, 'new');
      list.replaceChildren(...buckets.map(section), section(none), add);
      list.scrollTop = top;
      summary();
    }

    render();
    show(el('div', { className: 'as-head' }, el('b', { textContent: 'Auto Stack' }), sub), list,
      el('div', { className: 'as-foot' }, discardBtn(), applyBtn));
    applyBtn.focus();
  }

  // Pressing the button while the preview is open first dismisses it, then clicks: don't reopen on that click.
  let pressedOpen = false;
  addEventListener('pointerdown', e => { pressedOpen = isOpen() && !!e.target.closest?.(BUTTON); }, true);

  async function run() {
    if (session) return end(null);
    if (pressedOpen) { pressedOpen = false; return; }
    const ctl = new AbortController();
    const result = new Promise(resolve => { session = { ctl, resolve }; });
    show(head(''), el('div', { className: 'as-wait', textContent: 'Grouping tabs…' }), el('div', { className: 'as-foot' }, discardBtn()));
    panel.querySelector('.as-foot > button').textContent = 'Cancel';
    try {
      let model;
      try { model = await propose(ctl.signal); } catch (e) { if (ctl.signal.aborted) return; throw e; }
      if (ctl.signal.aborted) return; // closed while grouping
      if (!model.loose.length) { end(null); return toast('No loose tabs to stack'); }
      editor(model);
      const moves = await result;
      if (!moves) return;
      const r = await apply(moves);
      toast(r.tabs ? `Stacked ${r.tabs} tab${r.tabs > 1 ? 's' : ''} into ${r.stacks} stack${r.stacks > 1 ? 's' : ''}` : 'Nothing to stack');
    } catch (e) {
      end(null);
      console.error('[AutoStack]', e);
      toast('Auto Stack failed: ' + e.message);
    }
  }

  (window.ModCommandsQueue ||= []).push({
    id: 'autoStack', label: 'Auto Stack Tabs', run, toolbar: true,
    icon: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 28 28" fill="none" stroke="currentColor" stroke-width="1.5">'
      + '<rect x="7.75" y="12.75" width="12.5" height="7.5" rx="1.5"/><path d="M9.75 10.25h8.5M11.75 7.75h4.5"/></svg>',
  });

  // What this mod needs from Vivaldi, for Mod Doctor (mods/js/mod-doctor) to check after an update.
  (window.ModDoctorQueue ||= []).push({ mod: 'AutoStack', apis: ['chrome.tabs.group', 'chrome.tabGroups.update', 'chrome.tabGroups.query'] });

  window.AutoStack = { run, propose, apply, plan, bySite, AI }; // for the test
})();
