// The page: draws what /api/state, /api/mods and /api/themes say, and sends the choices back.
// What a switch brings along or changes is worked out in rules.js.
(function () {
  'use strict';

  const { Rules, tabWidth, matches, setFor, TAB_FILL, TAB_MIN, TAB_MAX } = window.ModRules;

  const token = new URLSearchParams(location.hash.slice(1)).get('t') || '';
  history.replaceState(null, '', location.pathname); // keep the token out of the address bar
  if (token) sessionStorage.setItem('vm-token', token);
  const TOKEN = token || sessionStorage.getItem('vm-token') || '';

  // ------------------------------------------------------------ small tools
  const $ = sel => document.querySelector(sel);
  const el = (tag, attrs = {}, ...kids) => {
    const n = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs)) {
      if (v == null || v === false) continue;
      if (k === 'class') n.className = v;
      else if (k === 'text') n.textContent = v;
      else if (k.startsWith('on')) n.addEventListener(k.slice(2), v);
      else n.setAttribute(k, v === true ? '' : v);
    }
    for (const kid of kids.flat()) if (kid != null && kid !== false) n.append(kid.nodeType ? kid : String(kid));
    return n;
  };
  const button = (text, onclick, cls = 'btn', attrs = {}) => el('button', { type: 'button', class: cls, onclick, ...attrs }, text);
  // Only touch what differs, so nothing loses focus, scroll position or a running animation.
  const setText = (n, t) => { if (n.textContent !== t) n.textContent = t; };
  const setAttr = (n, k, v) => { if (v == null || v === false) n.removeAttribute(k); else if (n.getAttribute(k) !== String(v)) n.setAttribute(k, v); };
  const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;
  const list = a => a.length < 2 ? a.join('') : `${a.slice(0, -1).join(', ')} and ${a[a.length - 1]}`;

  /** Make `box` hold one row per item, reusing the rows it already has. */
  function sync(box, items, create, update) {
    const rows = box._rows || (box._rows = new Map());
    const keep = new Set(items.map(i => i.key));
    for (const [key, row] of rows) if (!keep.has(key)) { row.remove(); rows.delete(key); }
    let last = null;
    for (const item of items) {
      let row = rows.get(item.key);
      if (!row) rows.set(item.key, row = create(item));
      update(row, item);
      const next = last ? last.nextSibling : box._start ? box._start.nextSibling : box.firstChild;
      if (next !== row) box.insertBefore(row, next);
      last = row;
    }
  }

  const ICONS = {
    all: 'M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z', on: 'M5 12.5l4.5 4.5L19 7.5',
    'Tabs': 'M3 8h6l1-3h6l1 3h4v11H3z', 'Workspaces': 'M3 8h18v12H3zM8 8V5h8v3',
    'Look': 'M12 3a9 9 0 1 0 0 18c2 0 2-1.5 1.5-2.5s0-2.5 1.5-2.5h3a3 3 0 0 0 3-3c0-5-4-10-9-10zM8 11h.01M12 8h.01M16 10h.01',
    'Pages and media': 'M6 3h8l5 5v13H6zM14 3v5h5', 'Bars and panels': 'M3 7h18v10H3zM7 12h6',
    'Tools': 'M14 4a5 5 0 0 0-4.5 7L4 16.5V20h3.5L13 14.5A5 5 0 0 0 20 10l-3 1.5L14.5 9 16 6a5 5 0 0 0-2-2z',
    'Helpers': 'M9 3v5M15 3v5M7 8h10v4a5 5 0 0 1-10 0zM12 17v4',
    themes: 'M14 4l6 6-9 9H5v-6zM12 6l6 6', options: 'M4 7h9M17 7h3M4 17h3M11 17h9M13 5h4v4h-4zM7 15h4v4H7z', hand: 'M8 5l-5 7 5 7M16 5l5 7-5 7',
    x: 'M6 6l12 12M18 6 6 18', alert: 'M12 6v8M12 18h.01',
  };
  const COLORS = { all: 'var(--ink)', on: 'var(--link)', 'Tabs': 'var(--c-tabs)', 'Workspaces': 'var(--c-work)', 'Look': 'var(--c-look)', 'Pages and media': 'var(--c-page)',
    'Bars and panels': 'var(--c-bars)', 'Tools': 'var(--c-tool)', themes: 'var(--c-look)' };
  function icon(name, size = 20) {
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    path.setAttribute('d', ICONS[name] || ICONS.Tools);
    for (const [k, v] of Object.entries({ viewBox: '0 0 24 24', width: size, height: size, 'aria-hidden': 'true' })) svg.setAttribute(k, v);
    svg.style.color = COLORS[name] || 'currentColor';
    svg.append(path);
    return svg;
  }

  // ------------------------------------------------------------ state
  const S = {
    state: null, rules: null, manual: [], themes: [], categories: [],
    key: null, pending: null, baseline: null,
    scope: '',            // '' = the shared mods, else a profile's path
    tab: 'Tabs', query: '', sel: '',   // sel: 'mod:<id>', 'theme:<id>', 'option:<id>' or 'hand:<id>'
    view: 'item',         // item, review, result or add
    note: '', result: null, busy: false, dismissed: new Set(), closed: false,
  };
  const install = () => S.state && S.state.installs.find(i => i.key === S.key);
  const ready = () => { const i = install(); return !!(i && !i.error && S.pending); };
  const nameOf = id => S.rules.byId[id].name;
  const names = ids => list(ids.map(nameOf));
  const changes = () => ready() ? S.rules.changes(install(), S.pending, S.baseline) : { any: false, count: 0, picked: 0, updates: [], mods: 0, reapply: false };
  const profileOf = path => ((install() || {}).profiles || []).find(p => p.path === path);
  const profileName = path => (profileOf(path) || {}).name || path;
  const shortVersion = v => (v || '').split('.').slice(0, 2).join('.');

  // ------------------------------------------------------------ API
  async function api(path, body) {
    let res;
    try {
      res = await fetch(path, {
        method: body ? 'POST' : 'GET',
        headers: { 'X-Token': TOKEN, ...(body ? { 'Content-Type': 'application/json' } : {}) },
        body: body ? JSON.stringify(body) : undefined,
      });
    } catch (e) {
      throw Object.assign(new Error(e.message), { offline: true });
    }
    let data = {};
    try { data = await res.json(); } catch (e) { /* empty */ }
    if (!res.ok) throw new Error(data.error || `Request failed (${res.status})`);
    return data;
  }

  function fullPage(title, ...text) {
    S.closed = true;
    document.body.replaceChildren(el('div', { class: 'full' }, el('h1', { text: title }), ...text.map(t => el('p', { class: 'muted', text: t }))));
  }
  const lost = () => fullPage('The page lost its connection', 'The terminal window that runs this page was probably closed. Run the install command again. Changes you had applied are safe.');

  // ------------------------------------------------------------ changing things
  /** Change the choices: fn gets the pending selection and may return a note for the footer. */
  function edit(fn) {
    if (S.busy) return;
    if (!ready()) { show('add'); return; }
    S.note = fn(S.pending) || '';
    if (S.view === 'result') S.view = 'item';
    render();
  }
  function toggle(id, on) {
    edit(p => {
      const r = S.rules.toggle(p, S.scope, id, on, profileName(S.scope));
      if (r.neededBy.length) return `${nameOf(id)} stays on because ${names(r.neededBy)} ${r.neededBy.length > 1 ? 'need' : 'needs'} it.`;
      if (r.off.length) return `${names(r.off)} switched off, because ${r.off.length > 1 ? 'they change' : 'it changes'} the same parts of Vivaldi as ${nameOf(id)}.`;
      return '';
    });
  }

  function show(view) {
    S.view = view;
    $('#body').dataset.show = view === 'item' ? 'list' : 'detail';
    render();
  }
  function select(key) {
    S.sel = key;
    if (S.view !== 'item') S.view = 'item';
    $('#body').dataset.show = 'detail';
    render();
  }

  function ask(title, text, yes) {
    const dlg = $('#ask');
    setText($('#ask-title'), title);
    setText($('#ask-text'), text);
    setText($('#ask-yes'), yes);
    return new Promise(done => {
      const finish = ok => { dlg.removeEventListener('close', no); $('#ask-yes').onclick = null; if (dlg.open) dlg.close(); done(ok); };
      const no = () => finish(false);
      dlg.addEventListener('close', no);
      $('#ask-yes').onclick = () => finish(true);
      dlg.showModal();
    });
  }

  async function run(path, body, done) {
    if (S.busy) return;
    S.busy = true;
    S.note = '';
    render();
    try {
      const res = await api(path, body);
      await reload();
      S.result = { ok: true, log: (res.log || '').trim(), running: res.running, ...done };
    } catch (e) {
      if (e.offline) { lost(); return; }
      S.result = { ok: false, title: 'That didn’t work', text: e.message, log: '', again: () => run(path, body, done) };
    }
    S.busy = false;
    show('result');
    $('#detail').focus({ preventScroll: true });
  }

  function apply() {
    const inst = install(), ch = changes();
    if (!ready() || !ch.any || S.busy) return;
    const p = S.pending, own = Object.entries(p.own);
    const nothing = !ch.mods && !p.stretchTabs;
    run('/api/apply', {
      location: inst.location, mods: [...p.all.mods], variants: p.all.variants, stretchTabs: p.stretchTabs, profileWait: p.profileWait,
      profiles: Object.fromEntries(own.map(([path, s]) => [path, { mods: [...s.mods], variants: s.variants, name: s.name }])),
    }, nothing ? { title: 'All mods are off', removed: true } : { title: ch.mods ? 'Your mods are in' : 'Your changes are in' });
  }

  async function removeAll() {
    const inst = install();
    if (!ready() || S.busy) return;
    if (!await ask('Remove every mod from this Vivaldi?', 'It goes back to normal, for every profile. Your themes and settings are not touched.', 'Remove all mods')) return;
    run('/api/remove', { location: inst.location }, { title: 'Vivaldi is back to normal', removed: true });
  }

  // ------------------------------------------------------------ what the list shows
  const OPTIONS = [
    { id: 'width', name: 'Tab width', sub: 'How wide a tab may grow', when: ready },
    { id: 'wait', name: 'Profile wait', sub: 'For slow computers with several profiles', when: () => ready() && install().profiles.length > 1 },
    { id: 'files', name: 'Your own files', sub: 'Mods from somewhere else', when: ready },
    { id: 'update', name: 'After a Vivaldi update', sub: 'Turn your mods back on', when: () => true },
    { id: 'where', name: 'Where things are', sub: 'Folders and versions on this computer', when: () => true },
    { id: 'remove', name: 'Remove all mods', sub: 'Put this Vivaldi back to normal', when: ready },
  ];
  const modItem = m => ({ key: `mod:${m.id}`, type: 'mod', mod: m, name: m.name, sub: m.description });
  const themeItem = t => ({ key: `theme:${t.id}`, type: 'theme', theme: t, name: t.name, sub: t.dark ? 'Dark theme' : 'Light theme' });
  const optionItem = o => ({ key: `option:${o.id}`, type: 'option', option: o, name: o.name, sub: o.sub });
  const handItem = m => ({ key: `hand:${m.id}`, type: 'hand', mod: m, name: m.name, sub: m.description });
  const stateOf = id => S.rules.stateOf(install(), S.pending, S.baseline, S.scope, id);
  const options = () => OPTIONS.filter(o => o.when());

  function itemsFor(tab) {
    const mods = S.rules.mods;
    if (tab === 'themes') return S.themes.map(themeItem);
    if (tab === 'options') return options().map(optionItem);
    if (tab === 'hand') return S.manual.map(handItem);
    if (tab === 'all') return mods.filter(m => !m.library).map(modItem);
    if (tab === 'on') {
      if (!ready()) return [];
      const d = S.rules.diff(install(), S.pending, S.baseline, S.scope);
      return mods.filter(m => d.now.has(m.id) || d.before.has(m.id)).sort((a, b) => a.library - b.library).map(modItem);
    }
    return mods.filter(m => m.category === tab).map(modItem);
  }
  function items() {
    const q = S.query.trim();
    if (!q) return itemsFor(S.tab);
    return [
      ...S.rules.mods.filter(m => matches(`${m.name} ${m.id} ${m.description} ${m.category}`, q)).map(modItem),
      ...S.themes.filter(t => matches(`${t.name} ${t.dark ? 'dark' : 'light'} theme`, q)).map(themeItem),
      ...options().filter(o => matches(`${o.name} ${o.sub}`, q)).map(optionItem),
      ...S.manual.filter(m => matches(`${m.name} ${m.description}`, q)).map(handItem),
    ];
  }

  /** The short status next to a mod's name, and its colour. */
  function tagOf(id) {
    if (!ready()) return { text: '', tone: '', sub: '' };
    const st = stateOf(id), sub = st.auto ? `Needed by ${names(st.needers)}` : '';
    if (st.st === 'new') return { text: 'Will be added', tone: 'add', sub };
    if (st.st === 'gone') return { text: 'Will be removed', tone: 'rem' };
    if (st.styleChanged) return { text: 'Style changed', tone: 'acc' };
    if (st.on && (install().updates || []).includes(id)) return { text: 'Updated', tone: 'acc', sub };
    if (st.st === 'asleep') return { text: '', tone: '', sub: 'Switched off by the update' };
    return { text: '', tone: '', sub };
  }

  // ------------------------------------------------------------ drawing: header, notice, categories
  function menu(id, fill) {
    const btn = $(`#${id}-menu .picker`), pop = $(`#${id}-list`);
    const close = focus => { pop.hidden = true; btn.setAttribute('aria-expanded', 'false'); if (focus) btn.focus(); };
    btn.addEventListener('click', () => {
      if (!pop.hidden) return close();
      closeMenus();
      pop.replaceChildren(...fill(close));
      pop.hidden = false;
      btn.setAttribute('aria-expanded', 'true');
      const first = pop.querySelector('button');
      if (first) first.focus({ focusVisible: false });
    });
    return close;
  }
  function option({ name, sub, info, current, onclick }, ...extra) {
    return el('div', { class: 'opt' }, el('button', { type: 'button', 'aria-pressed': String(!!current), onclick },
      el('span', { class: 'mark' }, current ? icon('on', 18) : null),
      el('span', {}, el('b', { text: name }), sub ? el('small', { text: sub }) : null), el('small', { text: info || '' })), ...extra);
  }
  const installInfo = i => {
    if (i.error) return 'Problem';
    if (i.needsReapply) return 'Mods switched off by an update';
    const n = new Set([i.current, ...i.profiles.map(p => p.current)].flatMap(c => (c && c.mods) || []).filter(id => S.rules.byId[id] && !S.rules.isHelper(id))).size;
    return n ? `${plural(n, 'mod')} on` : 'No mods yet';
  };
  const installName = i => `${i.label || 'Vivaldi'}${i.newest ? ' ' + shortVersion(i.newest) : ''}`;

  const menus = [
    menu('install', close => [
      ...S.state.installs.map(i => option({ name: installName(i), sub: i.location, info: installInfo(i), current: i.key === S.key,
        onclick: () => { close(true); if (i.key !== S.key && !S.busy) switchInstall(i.key); } },
      i.removable ? el('button', { type: 'button', class: 'x', 'aria-label': `Forget ${i.location}`, title: 'Forget this folder', onclick: () => { close(true); forget(i); } }, icon('x', 16)) : null)),
      ...(S.state.unsupported || []).map(u => el('p', { class: 'muted small' }, el('b', { text: 'Can’t be modded: ' }), `${u.location}. ${u.unsupported}`)),
      button('Add a Vivaldi folder', () => { close(); show('add'); }, 'btn quiet'),
    ]),
    menu('profile', close => {
      const own = S.pending.own, row = (path, name) => option({ name, info: !path || !own[path] ? 'Shared mods' : 'Its own mods', current: S.scope === path,
        onclick: () => { S.scope = path; S.note = ''; close(true); render(); } });
      return [el('p', { class: 'muted small', text: 'Choose mods for everyone, or give a profile its own.' }),
        row('', Object.keys(own).length ? 'Every other profile' : 'All profiles'), ...profilesShown().map(p => row(p.path, p.name))];
    }),
  ];
  const closeMenus = focus => menus.forEach(c => c(focus));
  document.addEventListener('pointerdown', e => { if (!e.target.closest('.menu')) closeMenus(); });
  document.addEventListener('keydown', e => {
    if (e.key !== 'Escape') return;
    const open = document.querySelector('.picker[aria-expanded="true"]');
    if (open) { closeMenus(); open.focus(); }
  });
  const profilesShown = () => ready() ? install().profiles : [];

  function renderTop() {
    const i = install();
    setText($('#install-name'), i ? installName(i) : 'No Vivaldi found');
    setText($('#install-info'), i ? installInfo(i) : 'Add a folder');
    const own = ready() ? S.pending.own : {};
    $('#profile-menu').hidden = !(profilesShown().length > 1 || Object.keys(own).length);
    setText($('#profile-name'), S.scope ? profileName(S.scope) : Object.keys(own).length ? 'Every other profile' : 'All profiles');
    setText($('#profile-info'), S.scope && own[S.scope] ? 'Its own mods' : 'Shared mods');
  }

  /** One bar at most: the thing that matters most right now. */
  function noticeFor() {
    const i = install(), ch = changes();
    if (ready()) {
      if (ch.reapply) {
        return { id: 'reapply', head: `Vivaldi updated to ${shortVersion(i.newest)}, which switched your mods off.`,
          text: `Your ${ch.mods === 1 ? 'mod is' : `${ch.mods} mods are`} remembered.`, act: 'Re-apply', go: apply };
      }
      if (i.current.unknown.length) {
        return { id: 'unknown', head: `This Vivaldi also has ${plural(i.current.unknown.length, 'file')} that ${i.current.unknown.length === 1 ? 'isn’t' : 'aren’t'} from this collection.`,
          text: `Applying here replaces ${list(i.current.unknown)}.`, act: 'How to keep them', go: () => select('option:files') };
      }
      if (ch.updates.length) {
        return { id: 'updates', head: ch.updates.length === 1 ? `${nameOf(ch.updates[0])} has a new version.` : `${ch.updates.length} of your mods have new versions.`,
          text: ch.updates.length === 1 ? 'Apply to install it.' : `Apply to install them: ${names(ch.updates)}.`, act: 'Apply', go: apply };
      }
      if (S.pending.found && !S.dismissed.has('found')) {
        return { id: 'found', head: 'Your current mods are switched on here.', text: 'They were read from Vivaldi, so you can carry on from where you are.', act: 'OK', go: () => { S.dismissed.add('found'); render(); } };
      }
    }
    const bad = (S.state.unsupported || [])[0];
    if (bad && !S.dismissed.has('unsupported')) {
      return { id: 'unsupported', head: 'Found a Vivaldi that can’t be modded.', text: bad.unsupported, act: 'OK', go: () => { S.dismissed.add('unsupported'); render(); } };
    }
    return null;
  }
  function renderNotice() {
    const box = $('#notice'), n = noticeFor(), sig = n ? `${n.id}|${n.head}|${n.text}` : '';
    if (box.dataset.sig !== sig) {
      box.dataset.sig = sig;
      box.replaceChildren(...(n ? [el('div', { class: 'notice' }, el('p', {}, el('b', { text: n.head }), ' ', n.text), button(n.act, n.go))] : []));
    }
    const b = box.querySelector('button');
    if (b) b.disabled = S.busy;
  }

  function renderNav() {
    const on = ready() ? [...S.rules.diff(install(), S.pending, S.baseline, S.scope).now].filter(id => !S.rules.isHelper(id)).length : 0;
    const tab = (id, name, n) => ({ key: id, name, n: String(n) });
    const all = [tab('all', 'All mods', S.rules.mods.filter(m => !m.library).length), tab('on', 'Switched on', on), { key: 'line1' },
      ...S.categories.map(c => tab(c, c, S.rules.mods.filter(m => m.category === c).length)), { key: 'line2' },
      tab('themes', 'Themes', S.themes.length), tab('options', 'Options', ''), ...(S.manual.length ? [tab('hand', 'Install by hand', S.manual.length)] : [])];
    sync($('#nav'), all, t => t.name
      ? el('button', { type: 'button', onclick: () => openTab(t.key) }, icon(t.key), el('span', { text: t.name }), el('span'))
      : el('hr'),
    (row, t) => {
      if (!t.name) return;
      setText(row.lastChild, t.n);
      setAttr(row, 'aria-current', String(!S.query.trim() && S.tab === t.key));
    });
  }
  function openTab(id) {
    S.tab = id;
    S.query = '';
    $('#search').value = '';
    try { localStorage.setItem('vm-tab', id); } catch (e) { /* private window */ }
    const first = itemsFor(id)[0];
    if (first && S.view !== 'review') { S.sel = first.key; S.view = 'item'; }
    $('#body').dataset.show = 'list';
    $('#items').scrollTop = 0;
    render();
  }

  // ------------------------------------------------------------ drawing: the list
  function createItem(it) {
    const row = el('div', { class: 'item' });
    if (it.type === 'mod') {
      const box = el('input', { type: 'checkbox', 'aria-label': it.name, onchange: () => { toggle(it.mod.id, box.checked); render(); } });
      row._box = box;
      row._check = el('label', { class: 'check' }, box, icon('on', 16));
      row.append(row._check);
    }
    const swatch = it.type === 'theme' && el('span', { class: 'swatch' }, el('i'));
    if (swatch) { swatch.style.background = it.theme.bg || ''; swatch.firstChild.style.background = it.theme.highlight || ''; }
    row._tag = el('span', { class: 'tag' });
    row._sub = el('small');
    row._pick = el('button', { type: 'button', class: 'pick', onclick: () => select(it.key) },
      swatch || icon(it.type === 'mod' ? it.mod.category : it.type === 'option' ? 'options' : 'hand'),
      el('span', { class: 'text' }, el('span', { class: 'line' }, el('b', { text: it.name, title: it.name }), row._tag), row._sub));
    row.append(row._pick);
    return row;
  }
  function updateItem(row, it) {
    const current = S.view === 'item' && S.sel === it.key;
    setAttr(row._pick, 'aria-pressed', String(current));
    let tag = { text: '', tone: '', sub: '' };
    if (it.type === 'mod') {
      tag = tagOf(it.mod.id);
      const st = ready() ? stateOf(it.mod.id) : { on: false, auto: false };
      row._check.hidden = !ready();
      row._box.checked = st.on;
      row._check.classList.toggle('auto', st.auto);
    } else if (it.type === 'option' && ready()) {
      const ch = changes();
      if ((it.option.id === 'width' && ch.stretch) || (it.option.id === 'wait' && ch.wait)) tag = { text: 'Changed', tone: 'acc' };
    }
    setText(row._tag, tag.text);
    setAttr(row._tag, 'data-tone', tag.tone);
    setText(row._sub, tag.sub || it.sub);
  }

  function renderList() {
    const box = $('#items'), all = items(), q = S.query.trim();
    box._start = $('#glide');
    sync(box, all, createItem, updateItem);
    const label = { all: 'All mods', on: 'Switched on', themes: 'Themes', options: 'Options', hand: 'Install by hand' }[S.tab] || S.tab;
    setText($('#list-title'), q ? (all.length === 1 ? '1 match' : `${all.length} matches`) : label);
    $('#empty').hidden = all.length > 0;
    setText($('#empty'), q ? 'Nothing matches. Try another word.' : S.tab === 'on' ? 'Nothing is switched on yet. Pick a category to look around.' : 'Nothing here.');
    const note = q ? '' : { Helpers: 'Shared parts. They come and go with the mods that need them.', hand: 'These change Vivaldi in ways this page can’t do for you. Each one explains how.' }[S.tab] || '';
    $('#list-note').hidden = !note;
    setText($('#list-note'), note);
    $('#all-off').hidden = q || !['on', 'all'].includes(S.tab) || !ready() || !setFor(S.pending, S.scope).mods.size;

    const at = all.findIndex(i => S.view === 'item' && i.key === S.sel), glide = $('#glide');
    glide.style.opacity = at < 0 ? 0 : 1;
    if (at >= 0) glide.style.transform = `translateY(${box._rows.get(all[at].key).offsetTop}px)`;

    const scope = $('#scope-note'), own = ready() && S.scope && S.pending.own[S.scope], sig = ready() && S.scope ? `${S.scope}|${!!own}` : '';
    scope.hidden = !sig;
    if (scope.dataset.sig !== sig) {
      scope.dataset.sig = sig;
      const name = profileName(S.scope);
      scope.replaceChildren(...(!sig ? [] : own
        ? [el('p', { text: `${name} has mods of its own. What you switch here changes only this profile.` }),
          el('div', {}, button('Use the shared mods again', () => edit(p => S.rules.useShared(p, S.scope)), 'link'))]
        : [el('p', { text: `${name} uses the shared mods. Switching one here gives it a copy of its own.` }),
          el('div', {}, button('Start from a copy', () => edit(p => S.rules.ensureOwn(p, S.scope, name)), 'link'),
            button('Start empty', () => edit(p => S.rules.ensureOwn(p, S.scope, name, true)), 'link'))]));
    }
  }

  // ------------------------------------------------------------ drawing: the right side
  // A pane is built once. Its `live` functions then keep it current, so typing or tabbing in it survives a change.
  let live = [];
  const lively = fn => { live.push(fn); fn(); };
  const lead = t => el('p', { class: 'lead', text: t });

  function renderPane() {
    const key = S.view === 'item' ? `${S.key}|${S.sel}|${ready()}` : S.view === 'result' ? `result|${S.result.n || (S.result.n = Date.now())}` : `${S.view}|${S.key}`;
    const pane = $('#pane');
    if (pane.dataset.key !== key) {
      pane.dataset.key = key;
      live = [];
      const [type, id] = [S.sel.slice(0, S.sel.indexOf(':')), S.sel.slice(S.sel.indexOf(':') + 1)];
      const build = { review: reviewPane, result: resultPane, add: addPane }[S.view] || { mod: modPane, theme: themePane, option: optionPane, hand: handPane }[type] || (() => [el('p', { class: 'muted', text: 'Pick something from the list.' })]);
      pane.replaceChildren(el('div', { class: 'enter' }, ...build(id).filter(Boolean)));
      $('#detail').scrollTop = 0;
    } else live.forEach(fn => fn());
  }

  function switchFor(id) {
    const box = el('input', { type: 'checkbox', role: 'switch', 'aria-label': nameOf(id), onchange: () => { toggle(id, box.checked); render(); } });
    lively(() => { box.checked = ready() && stateOf(id).on; });
    return el('label', { class: 'switch' }, box);
  }

  // Screenshots are 1280 px wide. Shrinking one a lot in a single step skips pixels and breaks thin text,
  // so a much smaller copy is made in halving steps (every step averages neighbouring pixels).
  async function soften(img) {
    const width = img.getBoundingClientRect().width * (window.devicePixelRatio || 1);
    if (!width || width / img.naturalWidth >= 0.5 || img.src.startsWith('blob:')) return;
    let from = img, w = img.naturalWidth, h = img.naturalHeight;
    const step = (nw, nh) => {
      const c = Object.assign(document.createElement('canvas'), { width: nw, height: nh });
      const g = c.getContext('2d');
      g.imageSmoothingQuality = 'high';
      g.drawImage(from, 0, 0, nw, nh);
      from = c; w = nw; h = nh;
    };
    const scale = width * 1.4 / w, tw = Math.round(w * scale), th = Math.round(h * scale);
    while (w / 2 >= tw) step(Math.round(w / 2), Math.round(h / 2));
    if (w > tw) step(tw, th);
    const blob = await new Promise(r => from.toBlob(r, 'image/png'));
    if (blob) { img.src = URL.createObjectURL(blob); img.addEventListener('load', () => URL.revokeObjectURL(img.src), { once: true }); }
  }
  function picture(src, alt) {
    const img = el('img', { class: 'pic', src: `/file/${src}`, alt, decoding: 'async' });
    img.addEventListener('load', () => soften(img).catch(() => {}), { once: true });
    return img;
  }
  // The installer's download leaves pictures out to stay small. Any /file/ picture that isn't on disk
  // loads from GitHub instead (CORS-enabled, so soften() can still read it).
  document.addEventListener('error', e => {
    const img = e.target;
    if (!(img instanceof HTMLImageElement) || img.dataset.remote || !S.state || !S.state.assetBase) return;
    const src = img.getAttribute('src') || '';
    if (!src.startsWith('/file/')) return;
    img.dataset.remote = '1';
    img.crossOrigin = 'anonymous';
    img.src = S.state.assetBase + src.slice('/file/'.length);
  }, true);

  function comparison(mod) {
    const before = el('img', { src: `/file/${mod.compare.before}`, alt: `Vivaldi without ${mod.name}` });
    const after = el('img', { src: `/file/${mod.compare.after}`, alt: `Vivaldi with ${mod.name}` });
    const slider = el('input', { type: 'range', min: 0, max: 100, value: 50, 'aria-label': `Slide to compare Vivaldi without and with ${mod.name}` });
    const box = el('figure', { class: 'compare glides', style: 'margin: 0' },
      el('div', { class: 'frame' }, before, el('div', { class: 'after' }, after), el('span', { class: 'edge' })), slider,
      el('div', { class: 'ends', 'aria-hidden': 'true' }, el('span', { text: 'Without' }), el('span', { text: `With ${mod.name}` })));
    const at = v => box.style.setProperty('--at', `${v}%`);
    at(100);
    before.addEventListener('load', () => {
      box.classList.toggle('tall', before.naturalWidth / before.naturalHeight < 2);
      setTimeout(() => at(slider.value), 150); // sweep in once, from "without" to the middle
    });
    slider.addEventListener('input', () => { box.classList.remove('glides'); at(slider.value); });
    return box;
  }

  const readmes = new Map();
  /** A mod's README. `whole` shows all of it; otherwise the by-hand and maintainer sections are folded. */
  function readme(mod, whole) {
    const box = el('div', {}, el('p', { class: 'muted', text: 'Loading…' }));
    const draw = md => {
      const html = text => {
        const d = el('div', { class: 'md' });
        // renderMarkdown escapes the README's own HTML.
        d.innerHTML = window.renderMarkdown(text, { base: mod.readme.replace(/README\.md$/, ''), repoUrl: S.state.repoUrl, modIds: new Set(Object.keys(S.rules.byId)) });
        return d;
      };
      const { main, rest } = window.splitReadme(md);
      box.replaceChildren(html(main));
      if (rest.trim() && whole) box.append(html(rest));
      else if (rest.trim()) {
        box.append(el('details', { class: 'fold' }, el('summary', { text: 'Show the full README' }),
          el('p', { class: 'muted', text: 'Any install steps here are for doing it by hand. The switch above does all of it, helpers included.' }), html(rest)));
      }
    };
    if (readmes.has(mod.readme)) draw(readmes.get(mod.readme));
    else {
      api(`/api/readme?path=${encodeURIComponent(mod.readme)}`).then(d => { readmes.set(mod.readme, d.markdown); draw(d.markdown); })
        .catch(e => box.replaceChildren(el('p', { class: 'error', text: `Couldn’t load the README. ${e.message}` })));
    }
    return box;
  }
  $('#pane').addEventListener('click', e => {
    const a = e.target.closest('a[data-mod]');
    if (a) { e.preventDefault(); select(`mod:${a.dataset.mod}`); }
  });

  function modPane(id) {
    const mod = S.rules.byId[id];
    if (!mod) return [el('p', { class: 'muted', text: 'This mod isn’t in the collection any more.' })];
    const fact = (name, ...value) => [el('dt', { text: name }), el('dd', {}, ...value)];
    const link = other => button(nameOf(other), () => select(`mod:${other}`), 'link');
    const tag = el('p', { class: 'tag' });
    lively(() => { const t = tagOf(id); setText(tag, [t.text, t.sub].filter(Boolean).join('. ')); setAttr(tag, 'data-tone', t.tone); tag.hidden = !tag.textContent; });

    const facts = el('dl', { class: 'facts' });
    if (mod.variants.length && ready()) {
      const pick = el('select', { 'aria-label': 'Style', onchange: () => edit(p => S.rules.setVariant(p, S.scope, id, pick.value, profileName(S.scope))) },
        ...mod.variants.map(v => el('option', { value: v.file, text: v.label })));
      lively(() => { pick.value = S.rules.variantOf(id, setFor(S.pending, S.scope).variants); });
      facts.append(...fact('Style', pick));
    }
    const known = ids => S.rules.known(ids);
    if (known(mod.requires).length) facts.append(...fact('Needs', ...known(mod.requires).map(link), el('span', { class: 'muted', text: 'added for you' })));
    if (known(mod.conflicts).length) facts.append(...fact('Not with', ...known(mod.conflicts).map(link)));
    if (known(mod.optional).length && ready()) {
      const [dt, dd] = fact('Better with');
      const extra = el('span');
      dd.append(extra, ' ', button('Add', () => edit(p => {
        const on = S.rules.closure(setFor(p, S.scope).mods);
        known(mod.optional).filter(o => !on.has(o)).forEach(o => S.rules.toggle(p, S.scope, o, true, profileName(S.scope)));
      }), 'link'));
      lively(() => {
        const on = S.rules.closure(setFor(S.pending, S.scope).mods), missing = known(mod.optional).filter(o => !on.has(o));
        dt.hidden = dd.hidden = !on.has(id) || !missing.length;
        setText(extra, names(missing));
      });
      facts.append(dt, dd);
    }
    if (mod.global) facts.append(...fact('Applies to', 'Every profile. It replaces one of Vivaldi’s own files.'));
    facts.append(...fact('Checked on', mod.tested || 'Not recorded yet'), ...fact('Type', mod.library ? 'Helper library' : mod.kind === 'css' ? 'CSS, the safest kind of mod' : 'JavaScript mod'));
    if (mod.author) facts.append(...fact('By', mod.authorUrl ? el('a', { href: mod.authorUrl, target: '_blank', rel: 'noopener', text: mod.author }) : mod.author));

    return [el('div', { class: 'head' }, el('h2', { text: mod.name }), ready() ? switchFor(id) : null), tag, lead(mod.description),
      mod.compare ? comparison(mod) : mod.screenshot ? picture(mod.screenshot, `Vivaldi with ${mod.name}`) : null, facts, readme(mod)];
  }

  const handPane = id => { const mod = S.manual.find(m => m.id === id); return mod ? [el('h2', { text: mod.name }), lead(mod.description), readme(mod, true)] : []; };

  function themePane(id) {
    const t = S.themes.find(x => x.id === id);
    if (!t) return [];
    return [el('div', { class: 'head' }, el('div', {}, el('h2', { text: t.name }), el('p', { class: 'muted', text: t.dark ? 'Dark theme' : 'Light theme' })),
      el('a', { class: 'btn go', href: `/theme/${t.id}.zip`, download: `${t.id}.zip`, text: 'Download' })),
    el('p', { text: '\u00a0' }), t.preview ? picture(t.preview, `Vivaldi wearing ${t.name}`) : null,
    el('h3', { text: 'Put it on' }),
    el('div', { class: 'md' }, el('ol', {}, el('li', { text: 'Press Download.' }), el('li', { text: 'In Vivaldi, open Settings, then Themes, and press Import, below the list of themes.' }), el('li', { text: 'Pick the file you downloaded and press Install.' })),
      el('p', { text: 'There’s nothing to apply here: it’s a regular Vivaldi theme.' }),
      el('p', { class: 'muted', text: 'If Vivaldi switches between light and dark themes on a schedule, set the new theme for the mode you’re in, or turn the schedule off.' }))];
  }

  function optionPane(id) {
    const inst = install(), o = OPTIONS.find(x => x.id === id), head = el('h2', { text: o ? o.name : '' });
    if (!o || !o.when()) return [el('p', { class: 'muted', text: 'Pick something from the list.' })];
    const mono = t => el('span', { class: 'path', text: t });
    if (id === 'width') {
      const MAX = 640, fills = v => v >= 1000;
      const range = el('input', { type: 'range', min: TAB_MIN, max: MAX, step: 10, 'aria-label': 'Maximum tab width', oninput: () => set(Number(range.value) >= MAX ? TAB_FILL : Number(range.value) === 180 ? false : range.value) });
      const number = el('input', { class: 'field', type: 'number', min: TAB_MIN, max: TAB_MAX, step: 10, 'aria-label': 'Maximum tab width in pixels', onchange: () => set(number.value) });
      const set = v => edit(p => { p.stretchTabs = tabWidth(v); });
      const demo = el('div', { class: 'demo', 'aria-hidden': 'true' }, el('i'), el('i'), el('i')), says = el('p', { class: 'muted', style: 'margin-top: 12px' });
      lively(() => {
        const w = S.pending.stretchTabs || 180;
        range.value = Math.min(w, MAX);
        if (document.activeElement !== number || Number(number.value) !== w) number.value = w;
        for (const i of demo.children) i.style.width = fills(w) ? '33.4%' : `${Math.max(6, w / 19)}%`;
        setText(says, fills(w) ? 'Tabs fill the whole tab bar.' : S.pending.stretchTabs ? `Tabs stop growing at ${w} px.` : 'This is Vivaldi’s own width.');
      });
      return [head, lead(`Vivaldi stops tabs growing at 180 px. Raise the limit, or let tabs fill the whole bar.${inst.profiles.length > 1 ? ' This applies to every profile.' : ''}`), demo,
        el('div', { style: 'max-width: 640px' }, range), el('div', { class: 'row' }, number, 'px', button('Fill the bar', () => set(TAB_FILL)), button('Vivaldi’s own', () => set(false), 'btn quiet')), says];
    }
    if (id === 'wait') {
      const { default: def, min, max } = inst.profileWait;
      const field = el('input', { class: 'field', type: 'number', min: min / 1000, max: max / 1000, step: 0.5, 'aria-label': 'Profile wait in seconds', onchange: () => {
        const s = Number(String(field.value).replace(',', '.'));
        edit(p => { if (s > 0) p.profileWait = Math.min(max, Math.max(min, Math.round(s * 1000))); });
        field.value = S.pending.profileWait / 1000;
      } });
      lively(() => { if (document.activeElement !== field) field.value = S.pending.profileWait / 1000; });
      return [head, lead('When profiles have mods of their own, each window first asks Vivaldi which profile it is. If no answer comes in time, it loads the shared mods. Raise this if a slow computer ends up with the wrong ones.'),
        el('div', { class: 'row' }, 'Wait up to', field, 'seconds', button('Default', () => { edit(p => { p.profileWait = def; }); field.value = def / 1000; }, 'btn quiet'))];
    }
    if (id === 'files') {
      const unknown = inst.current.unknown;
      return [head, lead('Got a mod from somewhere else? Put its .css file in the css folder and its .js file in the js folder, then apply. They load after the mods from this page.'),
        el('p', {}, mono(inst.stageDir)),
        el('h3', { text: 'In there now' }), inst.custom.length ? el('div', { class: 'md' }, el('ul', {}, ...inst.custom.map(c => el('li', {}, mono(c))))) : el('p', { class: 'muted', text: 'None yet.' }),
        unknown.length ? el('div', { class: 'warn' }, el('p', { text: `Vivaldi already runs ${list(unknown)}, which ${unknown.length === 1 ? 'isn’t' : 'aren’t'} from this collection. Applying replaces ${unknown.length === 1 ? 'it' : 'them'}. To keep ${unknown.length === 1 ? 'it' : 'them'}, copy ${unknown.length === 1 ? 'the file' : 'the files'} into the folder above first.` })) : null];
    }
    if (id === 'update') {
      const raw = S.state.repoUrl.replace('https://github.com/', 'https://raw.githubusercontent.com/') + '/main/install.';
      const win = S.state.platform === 'windows', cmd = win ? `irm ${raw}ps1 | iex` : `curl -fsSL ${raw}sh | sh`;
      const copy = button('Copy', async () => {
        try { await navigator.clipboard.writeText(cmd); setText(copy, 'Copied'); } catch (e) { setText(copy, 'Select and copy it'); }
        setTimeout(() => setText(copy, 'Copy'), 1800);
      }, 'btn quiet');
      return [head, lead(`Vivaldi’s updates switch mods off. Open Vivaldi Mods from your ${win ? 'Start menu or Desktop' : 'apps'}, or paste this line into ${win ? 'PowerShell' : 'Terminal'} again. Your choices are remembered, so you only need to press Re-apply.`),
        el('div', { class: 'command' }, el('code', { text: cmd }), copy)];
    }
    if (id === 'where') {
      return [head, el('dl', { class: 'facts' }, el('dt', { text: 'Your choices' }), el('dd', {}, mono(S.state.dataDir)),
        ...(inst ? [el('dt', { text: 'This Vivaldi' }), el('dd', {}, mono(inst.location))] : []),
        ...(inst && inst.versions ? [el('dt', { text: inst.versions.length > 1 ? 'Versions' : 'Version' }), el('dd', {}, ...inst.versions.map(v => el('div', { text: v.version + (v.patched ? ', with mods' : '') })))] : []))];
    }
    return [head, lead('This puts this Vivaldi back to normal right away, for every profile. Your themes and settings are not touched.'), button('Remove all mods…', removeAll, 'btn danger')];
  }

  function reviewPane() {
    const title = (text, sub) => el('div', {}, el('h2', { text }), sub);
    const now = el('p', { class: 'muted' }), next = el('p', { class: 'muted' }), rows = el('div'), none = el('p', { class: 'muted', text: 'No mods on either side. Tick one in the list and it appears here.' });
    const helpNow = el('p', { class: 'muted small' }), helpNext = el('p', { class: 'muted small' }), also = el('div'), tail = el('div');
    const cell = (cls, id) => el('div', { class: `cell ${cls}` }, icon(S.rules.byId[id].category, 18), el('b', { text: nameOf(id), title: nameOf(id) }));
    const px = w => !w ? '180 px' : w >= 1000 ? 'fill the bar' : `${w} px`;
    const style = (id, file) => (S.rules.byId[id].variants.find(v => v.file === file) || {}).label || file;
    const helpers = ids => ids.length ? `With ${names(ids)} as ${ids.length > 1 ? 'helpers' : 'a helper'}` : '';
    lively(() => {
      if (!ready()) return;
      const inst = install(), r = S.rules.review(inst, S.pending, S.baseline, S.scope), ch = changes();
      const here = r.rows.filter(x => x.st !== 'new').length, after = r.rows.filter(x => x.st !== 'gone').length;
      setText(now, inst.needsReapply ? 'No mods, since the update' : plural(here, 'mod'));
      setText(next, plural(after, 'mod'));
      none.hidden = r.rows.length > 0;
      sync(rows, r.rows.map(x => ({ key: x.id, ...x })), x => {
        const act = el('span');
        const row = el('div', { class: 'two flow' }, cell('now', x.id), el('div', { class: 'wire', 'aria-hidden': 'true' }, el('i')), cell('next', x.id));
        row.lastChild.append(act);
        row._act = act;
        return row;
      }, (row, x) => {
        if (row.dataset.st === x.st) return;
        const held = row.contains(document.activeElement);
        row.dataset.st = x.st;
        row._act.replaceChildren(x.st === 'gone' ? button('Keep', () => toggle(x.id, true), 'btn quiet', { 'aria-label': `Keep ${nameOf(x.id)}` })
          : el('button', { type: 'button', class: 'x', 'aria-label': `Turn off ${nameOf(x.id)}`, onclick: () => toggle(x.id, false) }, icon('x', 16)));
        if (held) row._act.firstChild.focus();
      });
      setText(helpNow, helpers(r.helpersNow));
      setText(helpNext, helpers(r.helpersNext));
      const line = (key, name, value, from) => ({ key: `${key}|${from || ''}|${value}`, name, value, from });
      const extra = [
        ...r.styles.map(s => line(`s${s.id}`, `${nameOf(s.id)} style`, style(s.id, s.to), style(s.id, s.from))),
        ...(r.width ? [line('w', 'Tab width', px(r.width.to), px(r.width.from))] : []),
        ...(r.wait ? [line('p', 'Profile wait', `${r.wait.to / 1000} s`, `${r.wait.from / 1000} s`)] : []),
        ...ch.updates.map(id => line(`u${id}`, nameOf(id), 'the new version')),
        ...r.others.map(o => line(`o${o.scope}`, o.scope ? `Profile ${profileName(o.scope)}` : 'Every other profile',
          list([o.add.length && `adds ${names(o.add)}`, o.remove.length && `removes ${names(o.remove)}`, o.styles.length && `changes the style of ${names(o.styles)}`].filter(Boolean)))),
      ];
      also.hidden = !extra.length;
      if (!also.firstChild) { also.append(el('h3', { text: 'Also changing' })); also._start = also.firstChild; }
      sync(also, extra, x => el('p', { class: 'also' }, el('b', { text: x.name }), el('span', {}, x.from ? el('span', { class: 'muted', text: `${x.from} → ` }) : null, x.value)), () => {});
      const sig = `${inst.current.unknown}|${inst.writable}`;
      if (tail.dataset.sig !== sig) {
        tail.dataset.sig = sig;
        const u = inst.current.unknown;
        tail.replaceChildren(...[u.length ? el('div', { class: 'warn' }, el('p', { text: `Applying replaces ${list(u)}, which ${u.length === 1 ? 'isn’t' : 'aren’t'} from this collection.` }), button('How to keep them', () => select('option:files'), 'link')) : null,
          inst.writable ? null : el('p', { class: 'muted', style: 'margin-top: 18px', text: 'Your computer will ask for permission, because this Vivaldi is installed for all users.' })].filter(Boolean));
      }
    });
    return [el('div', { class: 'two', style: 'align-items: end; margin-bottom: 14px' }, title('Now', now), el('span'), title('After a restart', next)), none, rows,
      el('div', { class: 'two', style: 'margin-top: 8px' }, helpNow, el('span'), helpNext), also, tail];
  }

  function resultPane() {
    const r = S.result;
    const restart = r.running ? 'Restart Vivaldi to see the difference: close every Vivaldi window, then open it again.' : 'Open Vivaldi to see the difference.';
    return [el('div', { class: `result${r.ok ? '' : ' failed'}` }, el('span', { class: 'badge' }, icon(r.ok ? 'on' : 'alert', 26)), el('h2', { class: 'big', text: r.title }),
      lead(r.ok ? restart : `${r.text}\n\nYour choices are still here.`),
      r.ok && !r.removed ? el('p', { class: 'muted', style: 'margin-bottom: 20px', text: 'After a Vivaldi update your mods switch off. Come back here and press Re-apply. This page will remind you.' }) : null,
      el('div', { class: 'actions' }, r.ok ? null : button('Try again', r.again, 'btn go'), button(r.ok ? 'Got it' : 'Back to the mods', () => show('item'), r.ok ? 'btn go' : 'btn')),
      r.log ? el('details', {}, el('summary', { text: 'Show details' }), el('pre', { text: r.log })) : null)];
  }

  function addPane() {
    const inst = install(), st = S.state;
    const usual = {
      windows: 'Usually C:\\Users\\you\\AppData\\Local\\Vivaldi\\Application. For a standalone Vivaldi, the folder you unpacked it into, such as D:\\VivaldiPortable.',
      mac: 'Usually /Applications/Vivaldi.app, or ~/Applications/Vivaldi Snapshot.app for a Snapshot.',
      linux: 'Usually /opt/vivaldi, or /opt/vivaldi-snapshot for a Snapshot.',
    }[st.platform];
    const broken = inst && inst.error, title = broken ? 'There’s a problem with this Vivaldi' : inst ? 'Add a Vivaldi folder' : 'We couldn’t find Vivaldi';
    const text = broken ? `${inst.error}\n\nPick another Vivaldi at the top, or add the folder again.` : inst ? 'Use this for a standalone Vivaldi, or one installed somewhere unusual.'
      : 'If it’s installed somewhere unusual, or you use the standalone version, show us where it is. You can read about the mods and download themes without it.';
    const field = el('input', { class: 'field', id: 'add-path', type: 'text', placeholder: 'Paste a folder path', spellcheck: 'false', autocomplete: 'off', required: true });
    const err = el('p', { class: 'error', role: 'alert' });
    const form = el('form', { class: 'form', onsubmit: async e => {
      e.preventDefault();
      setText(err, '');
      try {
        const res = await api('/api/installs', { path: field.value });
        await reload();
        const added = S.state.installs.find(i => i.location === res.location);
        if (added) switchInstall(added.key); else show('item');
      } catch (ex) { if (ex.offline) lost(); else setText(err, ex.message); }
    } }, el('label', { for: 'add-path', text: 'Vivaldi folder, or the program itself' }), field, err, el('p', { class: 'muted small', text: usual }),
    el('div', { class: 'actions' }, el('button', { class: 'btn go', text: 'Add folder' }), inst && !broken ? button('Cancel', () => show('item'), 'btn quiet') : null));
    const intro = lead(text);
    intro.style.whiteSpace = 'pre-line';
    return [el('h2', { class: 'big', text: title }), intro, form];
  }

  // ------------------------------------------------------------ drawing: footer
  function renderFoot() {
    const inst = install(), ch = changes(), just = ch.reapply && !ch.picked;
    $('#foot').dataset.busy = S.busy;
    setText($('#foot-text'), S.busy ? (inst.writable ? 'Applying…' : 'Applying. Your computer will ask for permission, because this Vivaldi is installed for all users.')
      : S.note || (!ready() ? 'Add a Vivaldi folder to switch mods on.' : just ? 'Your mods are waiting to go back in.'
        : ch.count ? `${plural(ch.count, 'change')} waiting. ${inst.running ? 'Vivaldi is open, which is fine: restart it afterwards.' : 'Nothing changes until you apply.'}` : 'Vivaldi matches your choices.'));
    const review = $('#review');
    review.hidden = !ready() || S.busy || (!ch.any && S.view !== 'review');
    setAttr(review, 'aria-pressed', String(S.view === 'review'));
    setText(review, S.view === 'review' ? 'Close review' : 'Review');
    $('#undo').hidden = S.busy || !ch.picked;
    const go = $('#apply');
    go.disabled = S.busy || !ch.any;
    setText(go, S.busy ? 'Applying…' : just ? `Re-apply ${plural(ch.mods, 'mod')}` : ch.reapply ? `Re-apply with ${plural(ch.picked, 'change')}` : ch.any ? `Apply ${plural(ch.count, 'change')}` : 'Nothing to apply');
  }

  function render() {
    if (S.closed) return;
    if (!ready() && S.view === 'review') S.view = 'item';
    renderTop();
    renderNotice();
    renderNav();
    renderList();
    renderPane();
    renderFoot();
  }

  // ------------------------------------------------------------ loading
  /** Start over from what's saved and what Vivaldi runs. Also how Undo works. */
  function resetChoices() {
    const i = install(), ok = i && !i.error;
    S.pending = ok ? S.rules.start(i) : null;
    S.baseline = ok ? S.rules.baseline(i) : null;
    S.note = '';
    if (S.scope && !(ok && i.profiles.some(p => p.path === S.scope))) S.scope = '';
  }
  async function switchInstall(key) {
    if (key !== S.key && changes().picked && !await ask('Leave these changes?', 'You have changes waiting for this Vivaldi. They are lost if you switch now.', 'Switch anyway')) return;
    if (key !== S.key) S.scope = '';
    S.key = key;
    try { localStorage.setItem('vm-install', key); } catch (e) { /* private window */ }
    resetChoices();
    show(install() && install().error ? 'add' : 'item');
  }
  async function forget(i) {
    try { await api('/api/forget', { location: i.location }); await reload(); } catch (e) { if (e.offline) return lost(); S.note = e.message; }
    show(ready() ? 'item' : 'add');
  }
  async function reload() {
    const before = S.key;
    S.state = await api('/api/state');
    const has = key => S.state.installs.some(i => i.key === key);
    let saved = null;
    try { saved = localStorage.getItem('vm-install'); } catch (e) { /* private window */ }
    const usable = S.state.installs.find(i => !i.error) || S.state.installs[0] || {};
    S.key = has(before) ? before : has(saved) ? saved : usable.key || null;
    resetChoices();
  }

  async function init() {
    if (!TOKEN) return fullPage('Open this page from the terminal window', 'This address is missing its key. Use the address printed in the terminal, or run the install command again.');
    try {
      const [mods, themes] = await Promise.all([api('/api/mods'), api('/api/themes')]);
      S.rules = new Rules(mods.mods.sort((a, b) => a.name.localeCompare(b.name)));
      S.categories = mods.categories.filter(c => mods.mods.some(m => m.category === c));
      S.manual = mods.manual;
      S.themes = themes;
      await reload();
    } catch (e) {
      return e.offline ? lost() : fullPage('The page couldn’t load', e.message, 'Run the install command again.');
    }
    $('#repo-link').href = S.state.repoUrl;
    setText($('#ref'), S.state.ref ? `Version ${S.state.ref}` : '');
    let tab = '';
    try { tab = localStorage.getItem('vm-tab') || ''; } catch (e) { /* private window */ }
    S.tab = itemsFor(tab).length ? tab : S.categories[0];
    S.sel = (itemsFor(S.tab)[0] || {}).key || '';
    if (!ready()) S.view = 'add';
    $('#body').dataset.show = ready() ? 'list' : 'detail';
    render();

    // Keep the server alive while the page is open, and notice when it's gone.
    let missed = 0;
    const ping = () => { if (!S.closed) api('/api/ping', {}).then(() => { missed = 0; }, e => { if (e.offline && ++missed >= 2 && !S.closed) lost(); }); };
    ping();
    setInterval(ping, 15000);
    document.addEventListener('visibilitychange', () => { if (!document.hidden) ping(); });
    window.addEventListener('pagehide', () => navigator.sendBeacon(`/api/bye?t=${encodeURIComponent(TOKEN)}`, ''));
    window.addEventListener('beforeunload', e => { if (!S.closed && changes().picked) { e.preventDefault(); e.returnValue = ''; } });
  }

  $('#search').addEventListener('input', e => { S.query = e.target.value; $('#body').dataset.show = 'list'; $('#items').scrollTop = 0; render(); });
  $('#all-off').addEventListener('click', () => edit(p => S.rules.allOff(p, S.scope, profileName(S.scope))));
  $('#review').addEventListener('click', () => show(S.view === 'review' ? 'item' : 'review'));
  $('#undo').addEventListener('click', () => { resetChoices(); S.note = 'Put back the way it was.'; render(); });
  $('#apply').addEventListener('click', apply);
  $('#back').addEventListener('click', () => { if (S.view !== 'item') show('item'); else { $('#body').dataset.show = 'list'; render(); } });
  $('#ask-no').addEventListener('click', () => $('#ask').close());
  $('#ask').addEventListener('click', e => { if (e.target === $('#ask')) $('#ask').close(); });
  $('#quit').addEventListener('click', async () => {
    if (changes().picked && !await ask('Close without applying?', 'You have changes waiting. They are lost if you close now.', 'Close anyway')) return;
    S.closed = true;
    try { await api('/api/quit', {}); } catch (e) { /* already gone */ }
    fullPage('All done. You can close this tab.', 'To change your mods later, open Vivaldi Mods again or run the same command.');
  });

  init();
})();
