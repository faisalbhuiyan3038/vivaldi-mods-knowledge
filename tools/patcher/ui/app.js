(function () {
  'use strict';

  const token = new URLSearchParams(location.hash.slice(1)).get('t') || '';
  history.replaceState(null, '', location.pathname); // keep the token out of the address bar
  sessionStorage.setItem('vm-token', token || sessionStorage.getItem('vm-token') || '');
  const TOKEN = token || sessionStorage.getItem('vm-token');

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

  const S = {
    state: null, mods: [], byId: {}, manual: [], themes: [],
    key: null, pending: null, baseline: null,
    scope: '', // '' = the shared mods (profiles without their own), else a profile folder
    tab: 'mods', query: '', onlyOn: false,
  };

  // ------------------------------------------------------------ API
  async function api(path, body) {
    const res = await fetch(path, {
      method: body ? 'POST' : 'GET',
      headers: { 'X-Token': TOKEN, ...(body ? { 'Content-Type': 'application/json' } : {}) },
      body: body ? JSON.stringify(body) : undefined,
    });
    let data = {};
    try { data = await res.json(); } catch (e) { /* empty */ }
    if (!res.ok) throw new Error(data.error || `Request failed (${res.status})`);
    return data;
  }

  // ------------------------------------------------------------ dependency logic
  const install = () => S.state && S.state.installs.find(i => i.key === S.key);

  function closure(ids) {
    const out = new Set();
    const stack = [...ids];
    while (stack.length) {
      const id = stack.pop();
      if (out.has(id) || !S.byId[id]) continue;
      out.add(id);
      stack.push(...S.byId[id].requires);
    }
    return out;
  }

  function neededBy(id, picked) {
    // Picked mods that (directly or not) need this one.
    return [...picked].filter(p => p !== id && closure([p]).has(id));
  }

  function topLevel(ids) {
    // Drop libraries that are only there because something else needs them.
    const set = new Set(ids.filter(id => S.byId[id]));
    return [...set].filter(id => !(S.byId[id].library && neededBy(id, set).length));
  }

  // Max tab width: false = Vivaldi's own 180 px, else px. Older saved settings stored true (= fill, 5200).
  const TAB_FILL = 5200, TAB_MIN = 100, TAB_MAX = 9999;
  function tabWidth(v) {
    if (v === true) return TAB_FILL;
    const n = Math.round(Number(v));
    return n > 0 ? Math.min(TAB_MAX, Math.max(TAB_MIN, n)) : false;
  }

  // The installer's download leaves pictures out to stay small. Any /file/ picture that isn't on disk
  // loads from GitHub instead (CORS-enabled, so the thumbnail shrinking below can still read it).
  document.addEventListener('error', e => {
    const img = e.target;
    if (!(img instanceof HTMLImageElement) || img.dataset.remote || !S.state || !S.state.assetBase) return;
    const src = img.getAttribute('src') || '';
    if (!src.startsWith('/file/')) return;
    img.dataset.remote = '1';
    img.crossOrigin = 'anonymous';
    img.src = S.state.assetBase + src.slice('/file/'.length);
  }, true);

  // Card thumbnails. Screenshots are 1280 px wide; a 280 px card would make the browser shrink them 4-5x
  // in one step, which skips pixels and breaks thin text and lines into jagged dots. So each card gets a
  // copy shrunk in halving steps (every step averages neighbouring pixels) to about its own size.
  const sharp = new Map(); // src -> object URL of the shrunk copy
  function thumb(src, alt) {
    const img = el('img', { class: 'thumb', src: sharp.get(src) || src, alt, loading: 'lazy', decoding: 'async', 'data-orig': src });
    if (!sharp.has(src)) img.addEventListener('load', () => shrink(img, src), { once: true });
    return img;
  }
  async function shrink(img, src) {
    const box = img.getBoundingClientRect();
    if (!box.width || sharp.has(src)) return;
    const dpr = window.devicePixelRatio || 1;
    const scale = Math.max(box.width * dpr / img.naturalWidth, box.height * dpr / img.naturalHeight) * 1.5; // room for a wider card
    if (scale >= 0.6) return; // the browser handles a gentle shrink well
    let from = img, w = img.naturalWidth, h = img.naturalHeight;
    const tw = Math.round(w * scale), th = Math.round(h * scale);
    const step = (nw, nh) => {
      const c = Object.assign(document.createElement('canvas'), { width: nw, height: nh });
      const g = c.getContext('2d');
      g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'high';
      g.drawImage(from, 0, 0, nw, nh);
      from = c; w = nw; h = nh;
    };
    while (w / 2 >= tw) step(Math.round(w / 2), Math.round(h / 2));
    step(tw, th);
    const blob = await new Promise(r => from.toBlob(r, 'image/png'));
    if (!blob) return;
    const url = URL.createObjectURL(blob);
    sharp.set(src, url);
    // Match on the original address: a picture loaded from GitHub has another src by now.
    document.querySelectorAll('img.thumb').forEach(i => { if (i.dataset.orig === src && !i.src.startsWith('blob:')) i.src = url; });
  }

  // Picks come in sets: `all` (every profile without mods of its own) and `own[profile folder]`.
  // `mods` / `variants` (and the baseline's `effective`) read the set of the profile shown (S.scope).
  const setFor = (o, scope) => (scope && o.own[scope]) || o.all;
  function scoped(o, modsKey) {
    Object.defineProperty(o, modsKey, { get: () => setFor(o, S.scope).mods });
    Object.defineProperty(o, 'variants', { get: () => setFor(o, S.scope).variants });
    return o;
  }
  const profileOf = path => ((install() || {}).profiles || []).find(p => p.path === path);
  const profileName = path => (profileOf(path) || {}).name || path;

  function startSelection(inst) {
    const sel = inst.selection || {};
    let mods = sel.mods;
    let note = null;
    if (mods == null) {
      mods = topLevel(inst.current.mods || []);
      if (mods.length) note = 'found';
    }
    const own = {};
    for (const p of inst.profiles || []) {
      const cur = p.current || {};
      if (p.selection) {
        own[p.path] = { mods: new Set(p.selection.mods.filter(id => S.byId[id])), variants: { ...(cur.variants || {}), ...p.selection.variants }, name: p.name };
      } else if (p.current) {
        own[p.path] = { mods: new Set(topLevel(cur.mods)), variants: { ...(cur.variants || {}) }, name: p.name };
      }
    }
    return scoped({
      all: { mods: new Set(mods.filter(id => S.byId[id])), variants: { ...(inst.current.variants || {}), ...(sel.variants || {}) } },
      own,
      stretchTabs: tabWidth(sel.stretchTabs),
      profileWait: sel.profileWait || inst.profileWait.default,
      note,
    }, 'mods');
  }

  function baselineFor(inst) {
    const sel = inst.selection || {};
    const live = inst.patched ? new Set(inst.current.mods) : new Set();
    const own = {};
    for (const p of inst.profiles || []) {
      if (p.current) own[p.path] = { mods: new Set(p.current.mods), variants: { ...p.current.variants } };
    }
    // What Vivaldi runs now comes from its bundles, not from what was saved here.
    return scoped({
      all: { mods: live, variants: { ...(sel.variants || {}), ...(inst.current.variants || {}) } },
      own,
      stretchTabs: inst.patched ? tabWidth(sel.stretchTabs) : false,
      profileWait: inst.profileWait.applied,
    }, 'effective');
  }

  // Changing a switch while a profile that shares the common mods is shown gives it its own copy first.
  function ensureOwn(empty = false) {
    if (!S.scope || S.pending.own[S.scope]) return;
    const all = S.pending.all;
    S.pending.own[S.scope] = { mods: new Set(empty ? [] : all.mods), variants: { ...all.variants }, name: profileName(S.scope) };
  }

  function sameSet(a, b) {
    return a.size === b.size && [...a].every(x => b.has(x));
  }

  function variantOf(mod, variants) {
    return mod.variants.length ? (variants[mod.id] || mod.defaultVariant) : null;
  }

  function changes() {
    const inst = install();
    if (!inst || inst.error || !S.pending) return { add: [], remove: [], changed: [], updates: [], any: false };
    // Compare every set that differs anywhere: the shared one, and each profile with mods of its own
    // now or before. Each entry is [scope, mod id].
    const scopes = new Set(['', ...Object.keys(S.pending.own), ...Object.keys(S.baseline.own)]);
    const add = [], remove = [], changed = [];
    let anyOn = false;
    for (const scope of scopes) {
      const p = setFor(S.pending, scope), b = setFor(S.baseline, scope);
      const now = closure(p.mods), before = b.mods;
      if (now.size) anyOn = true;
      for (const id of now) if (!before.has(id)) add.push([scope, id]);
      for (const id of before) if (!now.has(id) && S.byId[id]) remove.push([scope, id]);
      for (const id of now) {
        if (before.has(id) && S.byId[id].variants.length &&
          variantOf(S.byId[id], p.variants) !== variantOf(S.byId[id], b.variants)) changed.push([scope, id]);
      }
    }
    const stretch = S.pending.stretchTabs !== S.baseline.stretchTabs;
    const wait = S.pending.profileWait !== S.baseline.profileWait;
    const reapply = inst.needsReapply && anyOn;
    // Mods whose files changed in the downloaded copy since the last Apply: Apply installs the new files.
    const updates = anyOn ? (inst.updates || []).filter(id => S.byId[id]) : [];
    return { add, remove, changed, stretch, wait, reapply, updates,
      any: !!(add.length || remove.length || changed.length || stretch || wait || reapply || updates.length) };
  }

  // ------------------------------------------------------------ actions
  function toggle(id, on) {
    const mod = S.byId[id];
    ensureOwn();
    if (on) {
      const clash = (mod.conflicts || []).filter(c => closure(S.pending.mods).has(c));
      if (clash.length) {
        const names = clash.map(c => S.byId[c] ? S.byId[c].name : c).join(' and ');
        if (!confirm(`${mod.name} and ${names} change the same parts of Vivaldi, so only one can be on.\n\nTurn off ${names} and turn on ${mod.name}?`)) {
          render();
          return;
        }
        clash.forEach(c => S.pending.mods.delete(c));
      }
      S.pending.mods.add(id);
    } else {
      S.pending.mods.delete(id);
    }
    render();
  }

  // Every mod off in the set shown (Discard brings them back). On a profile that uses the shared mods, this gives
  // it its own empty set; the shared mods stay as they are.
  function allOff() {
    if (!S.pending) return;
    if (S.scope && !S.pending.own[S.scope]) ensureOwn(true);
    else S.pending.mods.clear();
    render();
  }

  async function apply() {
    const inst = install();
    if (!inst) return;
    const ch = changes();
    const needsAdmin = !inst.writable;
    showBusy(needsAdmin ? 'Applying… Your computer will ask for permission, because Vivaldi is installed for all users.' : 'Applying…');
    try {
      const own = Object.entries(S.pending.own);
      const res = await api('/api/apply', {
        location: inst.location,
        mods: [...S.pending.all.mods],
        variants: S.pending.all.variants,
        stretchTabs: S.pending.stretchTabs,
        profileWait: S.pending.profileWait,
        profiles: Object.fromEntries(own.map(([path, s]) => [path, { mods: [...s.mods], variants: s.variants, name: s.name }])),
      });
      const nothing = !closure(S.pending.all.mods).size && !S.pending.stretchTabs && !own.some(([, s]) => s.mods.size);
      await reload();
      showResult(nothing ? 'All mods removed' : 'Done!', restartText(res.running, nothing), res.log);
    } catch (e) {
      showResult('That didn\'t work', [el('p', { text: e.message })], '', true);
    } finally {
      hideBusy();
    }
  }

  async function removeAll() {
    const inst = install();
    if (!inst) return;
    if (!confirm('Remove every mod from this Vivaldi and put it back to normal?\n\nYour themes and settings are not touched.')) return;
    showBusy(inst.writable ? 'Removing mods…' : 'Removing mods… Your computer will ask for permission.');
    try {
      const res = await api('/api/remove', { location: inst.location });
      await reload();
      showResult('Vivaldi is back to normal', restartText(res.running, true), res.log);
    } catch (e) {
      showResult('That didn\'t work', [el('p', { text: e.message })], '', true);
    } finally {
      hideBusy();
    }
  }

  function restartText(running, removed) {
    const what = removed ? 'Vivaldi goes back to normal' : 'your mods show up';
    return [
      el('p', {}, running
        ? el('span', {}, el('b', { text: 'Restart Vivaldi' }), ` (close every Vivaldi window, then open it again) and ${what}.`)
        : `Open Vivaldi and ${what}.`),
      removed ? null : el('p', { class: 'muted', text: 'After a Vivaldi update, mods switch off. Come back here and press Apply again (the page will remind you).' }),
    ];
  }

  // ------------------------------------------------------------ rendering
  function render() {
    renderInstallPicker();
    renderBanners();
    renderCounts();
    const view = $('#view');
    view.replaceChildren();
    const inst = install();
    $('#toolbar').hidden = S.tab === 'themes' || S.tab === 'more';
    $('#all-off').hidden = !S.pending || !closure(S.pending.mods).size;
    if (S.tab === 'themes') view.append(themesView());
    else if (S.tab === 'more') view.append(moreView());
    else if (!inst || inst.error) view.append(noInstallView(inst));
    else view.append(modsView());
    renderBar();
  }

  function renderInstallPicker() {
    const sel = $('#install');
    const installs = (S.state && S.state.installs) || [];
    sel.replaceChildren(...installs.map(i => el('option', { value: i.key, selected: i.key === S.key },
      `${i.label}${i.newest ? ' ' + i.newest : ''} — ${i.location}`)));
    sel.disabled = installs.length < 2;
    $('#install-box').classList.toggle('empty', !installs.length);
    const pill = $('#pill');
    const inst = install();
    pill.className = 'pill';
    if (!inst) { pill.textContent = ''; return; }
    if (inst.error) { pill.textContent = 'Problem'; pill.classList.add('bad'); return; }
    if (inst.needsReapply) { pill.textContent = 'Mods switched off by an update'; pill.classList.add('warn'); }
    else if (inst.patched) {
      // Count what people picked, not the helper libraries that came along.
      const n = inst.current.mods.filter(id => !(S.byId[id] && S.byId[id].library)).length;
      pill.textContent = n === 1 ? '1 mod on' : `${n} mods on`;
      pill.classList.add('ok');
    }
    else { pill.textContent = 'No mods yet'; }
    renderProfilePicker(inst);
  }

  function renderProfilePicker(inst) {
    const box = $('#profile-box');
    const profiles = (inst && !inst.error && S.pending && inst.profiles) || [];
    const anyOwn = Object.keys((S.pending && S.pending.own) || {}).length > 0;
    box.hidden = profiles.length < 2 && !anyOwn;
    if (box.hidden) return;
    const opts = [el('option', { value: '', selected: !S.scope }, anyOwn ? 'Every other profile (shared mods)' : 'All profiles')];
    for (const p of profiles) {
      const own = !!S.pending.own[p.path];
      opts.push(el('option', { value: p.path, selected: S.scope === p.path, title: p.path },
        `${p.name} — ${own ? 'its own mods' : 'shared mods'}`));
    }
    $('#profile').replaceChildren(...opts);
  }

  function banner(kind, ...content) {
    return el('div', { class: `banner ${kind}` }, ...content);
  }

  function renderBanners() {
    const box = $('#banners');
    box.replaceChildren();
    const st = S.state;
    if (!st) return;
    const inst = install();
    for (const u of st.unsupported || []) box.append(banner('warn', el('b', { text: 'Found a Vivaldi that can\'t be modded. ' }), u.unsupported));
    if (!inst || inst.error) return;
    if (inst.needsReapply) {
      box.append(banner('warn',
        el('div', {}, el('b', { text: `Vivaldi updated to ${inst.newest}, which switched your mods off.` }),
          ' Press Re-apply to turn them back on.'),
        el('button', { class: 'primary', onclick: apply, text: 'Re-apply' })));
    }
    const updated = changes().updates;
    if (!inst.needsReapply && updated.length) {
      box.append(banner('info',
        el('div', {}, el('b', { text: updated.length === 1 ? 'A mod you use was updated: ' : `${updated.length} mods you use were updated: ` }),
          updated.map(id => S.byId[id].name).join(', ') + '. Press Apply to install the new version, then restart Vivaldi.'),
        el('button', { class: 'primary', onclick: apply, text: 'Apply' })));
    }
    if (inst.current.unknown.length) {
      box.append(banner('info',
        el('div', {}, el('b', { text: 'This Vivaldi also has files that aren\'t part of this collection: ' }),
          inst.current.unknown.join(', ') + '. ',
          'Applying here replaces them. To keep them, copy them into ',
          el('code', { text: inst.stageDir }), ' (CSS files in its css folder, JS files in its js folder) before you apply.')));
    }
    if (S.scope && S.pending) {
      const name = profileName(S.scope);
      if (S.pending.own[S.scope]) {
        box.append(banner('info',
          el('div', {}, el('b', { text: `${name} has mods of its own. ` }),
            'What you switch here changes only this profile.'),
          el('button', { class: 'ghost', text: 'Use the shared mods again',
            onclick: () => { delete S.pending.own[S.scope]; render(); } })));
      } else {
        box.append(banner('info', el('div', {}, el('b', { text: `${name} uses the shared mods. ` }),
          'Give it mods of its own; the other profiles keep theirs. (Flipping a switch here starts from the shared mods.)'),
          el('div', { class: 'banner-actions' },
            el('button', { class: 'ghost', text: 'Start with no mods', onclick: () => { ensureOwn(true); render(); } }),
            el('button', { class: 'ghost', text: 'Start from the shared mods', onclick: () => { ensureOwn(); render(); } }))));
      }
    }
    if (S.pending && S.pending.note === 'found') {
      box.append(banner('info', el('div', {}, el('b', { text: 'Your current mods are switched on below. ' }),
        'We read them from Vivaldi, so you can carry on from where you are.')));
    }
    if (inst.running) {
      box.append(banner('subtle', 'Vivaldi is open right now. That\'s fine: apply your changes, then restart Vivaldi.'));
    }
  }

  function renderCounts() {
    const on = S.pending ? closure(S.pending.mods) : new Set();
    for (const kind of ['mods', 'css']) {
      const n = [...on].filter(id => S.byId[id] && !S.byId[id].library && (kind === 'css' ? S.byId[id].kind === 'css' : S.byId[id].kind === 'js')).length;
      const c = document.querySelector(`[data-count="${kind}"]`);
      c.textContent = n ? n : '';
    }
    for (const b of document.querySelectorAll('[role="tab"]')) b.setAttribute('aria-selected', b.dataset.tab === S.tab);
  }

  function renderBar() {
    const ch = changes();
    const bar = $('#bar');
    bar.hidden = !ch.any;
    document.body.classList.toggle('has-bar', ch.any);
    if (!ch.any) return;
    const where = scope => scope ? ` (${profileName(scope)})` : (Object.keys(S.pending.own).length ? ' (other profiles)' : '');
    const names = pairs => pairs.map(([scope, id]) => S.byId[id].name + where(scope));
    const parts = [];
    if (ch.add.length) parts.push(`${ch.add.length} to add`);
    if (ch.remove.length) parts.push(`${ch.remove.length} to remove`);
    if (ch.changed.length) parts.push(`${ch.changed.length} changed`);
    if (ch.stretch) parts.push('tab width changed');
    if (ch.wait) parts.push('profile wait changed');
    if (ch.updates.length) parts.push(`${ch.updates.length} updated`);
    // After a Vivaldi update with nothing else changed, say so plainly; there is nothing to undo.
    const start = startSelection(install());
    const untouched = !ch.remove.length && !ch.changed.length && !ch.stretch && !ch.wait &&
      sameSet(S.pending.all.mods, start.all.mods) &&
      sameSet(new Set(Object.keys(S.pending.own)), new Set(Object.keys(start.own))) &&
      Object.keys(start.own).every(p => sameSet(S.pending.own[p].mods, start.own[p].mods));
    const onlyReapply = untouched && ch.reapply;
    // Only updated mods, nothing picked differently: say so plainly too.
    const onlyUpdates = untouched && !ch.reapply && ch.updates.length && !ch.add.length;
    if (onlyReapply) {
      const n = [...closure(S.pending.all.mods)].filter(id => !S.byId[id].library).length;
      parts.splice(0, parts.length, n === 1 ? 'Re-apply your mod' : n ? `Re-apply your ${n} mods` : 'Re-apply your mods');
    } else if (onlyUpdates) {
      parts.splice(0, parts.length, ch.updates.length === 1 ? 'Install 1 updated mod' : `Install ${ch.updates.length} updated mods`);
    }
    $('#discard').hidden = !!(onlyReapply || onlyUpdates);
    const t = $('#bar-text');
    t.textContent = parts.join(' · ');
    t.title = [...(ch.add.length ? ['Add: ' + names(ch.add).join(', ')] : []),
      ...(ch.remove.length ? ['Remove: ' + names(ch.remove).join(', ')] : []),
      ...(ch.updates.length ? ['Updated: ' + ch.updates.map(id => S.byId[id].name).join(', ')] : [])].join('\n');
  }

  function matches(mod, q) {
    if (!q) return true;
    const hay = `${mod.name} ${mod.id} ${mod.description}`.toLowerCase();
    return q.toLowerCase().split(/\s+/).every(w => hay.includes(w));
  }

  function modsView() {
    const frag = document.createDocumentFragment();
    const on = closure(S.pending.mods);
    const q = S.query.trim();
    let list;
    if (q) {
      list = S.mods.filter(m => matches(m, q));
      frag.append(el('p', { class: 'muted section-note', text: list.length ? `${list.length} found` : 'Nothing matches that search.' }));
    } else if (S.tab === 'css') {
      list = S.mods.filter(m => m.kind === 'css');
      frag.append(el('p', { class: 'muted section-note', text: 'Small visual changes. They\'re plain stylesheets, the safest kind of mod.' }));
    } else {
      list = S.mods.filter(m => m.kind === 'js' && !m.library);
    }
    if (S.onlyOn) list = list.filter(m => on.has(m.id));

    const grid = el('div', { class: 'grid' });
    list.forEach(m => grid.append(card(m, on)));
    frag.append(grid);

    if (!q && S.tab === 'mods') {
      const libs = S.mods.filter(m => m.library && (!S.onlyOn || on.has(m.id)));
      if (libs.length) {
        const det = el('details', { class: 'libs' },
          el('summary', {}, el('span', { text: 'Helper libraries' }),
            el('span', { class: 'muted', text: ' · added and removed for you when a mod needs them' })));
        const g = el('div', { class: 'grid compact' });
        libs.forEach(m => g.append(card(m, on)));
        det.append(g);
        frag.append(det);
      }
    }
    if (!list.length && S.onlyOn) frag.append(el('p', { class: 'empty', text: 'Nothing is switched on here yet.' }));
    return frag;
  }

  function hue(id) {
    let h = 0;
    for (const c of id) h = (h * 31 + c.charCodeAt(0)) % 360;
    return h;
  }

  function placeholder(mod) {
    const initials = mod.name.split(/[\s-]+/).filter(Boolean).slice(0, 2).map(w => w[0]).join('').toUpperCase();
    const h = hue(mod.id);
    return el('div', { class: 'thumb ph', style: `--h:${h}` }, el('span', { text: initials }));
  }

  function card(mod, on) {
    const picked = S.pending.mods.has(mod.id);
    const auto = !picked && on.has(mod.id);
    const needers = auto ? neededBy(mod.id, S.pending.mods) : [];
    const live = S.baseline.effective.has(mod.id);
    const willAdd = on.has(mod.id) && !live;
    const willRemove = !on.has(mod.id) && live;

    const toggleInput = el('input', {
      type: 'checkbox', role: 'switch', checked: on.has(mod.id), disabled: auto,
      'aria-label': `${mod.name} ${on.has(mod.id) ? 'on' : 'off'}`,
      onchange: e => toggle(mod.id, e.target.checked),
    });
    const sw = el('label', { class: 'switch', title: auto ? `Needed by ${needers.map(n => S.byId[n].name).join(', ')}` : '' },
      toggleInput, el('span', { class: 'track' }));

    const badges = el('div', { class: 'badges' });
    if (willAdd) badges.append(el('span', { class: 'badge add', text: 'Will be added' }));
    if (willRemove) badges.append(el('span', { class: 'badge remove', text: 'Will be removed' }));
    if (!willAdd && !willRemove && live) badges.append(el('span', { class: 'badge live', text: 'Installed' }));
    if (auto) badges.append(el('span', { class: 'badge', text: `Needed by ${needers.map(n => S.byId[n].name).join(', ')}` }));
    if (picked && mod.requires.length) {
      badges.append(el('span', { class: 'badge', text: `Also adds ${mod.requires.map(r => S.byId[r] ? S.byId[r].name : r).join(', ')}` }));
    }
    if (mod.conflicts.length) {
      badges.append(el('span', { class: 'badge warn', text: `Not with ${mod.conflicts.map(r => S.byId[r] ? S.byId[r].name : r).join(', ')}` }));
    }
    if (mod.global && S.scope) {
      badges.append(el('span', { class: 'badge warn', title: 'It replaces one of Vivaldi\'s own files, which every profile shares.', text: 'Affects every profile' }));
    }

    let variantPicker = null;
    if (mod.variants.length) {
      const current = variantOf(mod, S.pending.variants);
      variantPicker = el('label', { class: 'variant', onclick: e => e.stopPropagation() },
        el('span', { text: 'Style' }),
        el('select', {
          onchange: e => { ensureOwn(); S.pending.variants[mod.id] = e.target.value; render(); },
        }, ...mod.variants.map(v => el('option', { value: v.file, selected: v.file === current }, v.label))));
    }

    const open = () => openDrawer(mod.id);
    return el('article', { class: `card${on.has(mod.id) ? ' on' : ''}${mod.library ? ' lib' : ''}` },
      el('button', { class: 'thumb-btn', onclick: open, 'aria-label': `About ${mod.name}` },
        mod.screenshot ? thumb('/file/' + mod.screenshot, '') : placeholder(mod)),
      el('div', { class: 'card-body' },
        el('div', { class: 'card-head' },
          el('h3', {}, el('button', { class: 'title-btn', onclick: open, text: mod.name })),
          sw),
        el('p', { class: 'desc', text: mod.description }),
        variantPicker,
        badges,
        el('div', { class: 'card-foot' },
          el('button', { class: 'link', onclick: open, text: 'Read more' }),
          mod.tested ? el('span', { class: 'muted tested', title: mod.tested, text: testedShort(mod.tested) }) : null)));
  }

  function testedShort(t) {
    const m = /Vivaldi\s+([\d.]+)/.exec(t);
    return m ? `Tested on ${m[1].split('.').slice(0, 2).join('.')}` : '';
  }

  function noInstallView(inst) {
    const st = S.state;
    const examples = {
      windows: 'Usually C:\\Users\\<you>\\AppData\\Local\\Vivaldi\\Application. For a standalone Vivaldi, the folder you unpacked it into.',
      mac: 'Usually /Applications/Vivaldi.app',
      linux: 'Usually /opt/vivaldi',
    }[st ? st.platform : 'windows'];
    return el('div', { class: 'empty-state' },
      el('h2', { text: inst && inst.error ? 'There\'s a problem with this Vivaldi' : 'We couldn\'t find Vivaldi' }),
      el('p', { text: inst && inst.error ? inst.error : 'If Vivaldi is installed somewhere unusual, or you use the standalone version, show us where it is.' }),
      el('p', { class: 'muted', text: examples }),
      el('button', { class: 'primary', onclick: openAdd, text: 'Add a Vivaldi folder' }),
      el('p', { class: 'muted' }, 'Themes work without this: see the ', el('a', { href: '#', onclick: e => { e.preventDefault(); S.tab = 'themes'; render(); }, text: 'Themes' }), ' tab.'));
  }

  function themesView() {
    const frag = document.createDocumentFragment();
    frag.append(el('div', { class: 'howto' },
      el('h2', { text: 'Themes: nothing to apply, they\'re regular Vivaldi themes' }),
      el('ol', {},
        el('li', {}, 'Press ', el('b', { text: 'Download' }), ' under a theme.'),
        el('li', {}, 'In Vivaldi, open ', el('b', { text: 'Settings → Themes' }), ' and press ', el('b', { text: 'Import' }), ' (below the list of themes).'),
        el('li', {}, 'Pick the file you downloaded and press ', el('b', { text: 'Install' }), '.')),
      el('p', { class: 'muted', text: 'If Vivaldi switches between light and dark themes on a schedule, set the new theme for the mode you\'re in, or turn the schedule off.' })));
    const grid = el('div', { class: 'grid themes' });
    for (const t of S.themes) {
      grid.append(el('article', { class: 'card theme' },
        t.preview ? thumb('/file/' + t.preview, `${t.name} theme`) : placeholder({ id: t.id, name: t.name }),
        el('div', { class: 'card-body' },
          el('div', { class: 'card-head' },
            el('h3', { text: t.name }),
            el('span', { class: 'badge', text: t.dark ? 'Dark' : 'Light' })),
          el('a', { class: 'primary btn', href: `/theme/${t.id}.zip`, download: `${t.id}.zip`, text: 'Download' }))));
    }
    frag.append(grid);
    return frag;
  }

  function moreView() {
    const inst = install();
    const frag = document.createDocumentFragment();
    if (inst && !inst.error && S.pending) {
      const width = S.pending.stretchTabs;
      const sw = el('label', { class: 'switch' },
        el('input', { type: 'checkbox', role: 'switch', checked: !!width, 'aria-label': 'Change the maximum tab width',
          onchange: e => { S.pending.stretchTabs = e.target.checked ? (S.lastTabWidth || TAB_FILL) : false; render(); } }),
        el('span', { class: 'track' }));
      const setWidth = v => { const w = tabWidth(v); if (w) { S.pending.stretchTabs = S.lastTabWidth = w; } render(); };
      const widthRow = width ? el('div', { class: 'tab-width' },
        el('label', {}, 'Maximum tab width ',
          el('input', { type: 'number', min: TAB_MIN, max: TAB_MAX, step: 10, value: width, 'aria-label': 'Maximum tab width in pixels',
            onchange: e => setWidth(e.target.value), onkeydown: e => { if (e.key === 'Enter') setWidth(e.target.value); } }),
          ' px'),
        el('button', { class: 'ghost', text: 'Fill the bar', disabled: width === TAB_FILL, onclick: () => setWidth(TAB_FILL) }),
        el('span', { class: 'muted', text: width >= 1000 ? 'Tabs fill the whole tab bar.' : `Tabs stop growing at ${width} px.` })) : null;
      frag.append(el('section', { class: 'panel' },
        el('h2', { text: 'Options' }),
        el('div', { class: 'option' },
          el('div', {}, el('b', { text: 'Tab width' }), el('p', { class: 'muted', text: `Vivaldi stops tabs growing at 180 px. Raise the limit, or make tabs fill the whole tab bar (${TAB_FILL} px).${(inst.profiles || []).length > 1 ? ' This applies to every profile.' : ''}` })),
          sw),
        widthRow,
        profileWaitOption(inst)));
      frag.append(el('section', { class: 'panel' },
        el('h2', { text: 'Your own files' }),
        el('p', {}, 'Got a mod from somewhere else? Put its .css file in the ', el('code', { text: 'css' }), ' folder and its .js file in the ',
          el('code', { text: 'js' }), ' folder inside ', el('code', { text: inst.stageDir }), ', then press Apply. They load after the mods from this page.'),
        inst.custom.length
          ? el('ul', {}, ...inst.custom.map(c => el('li', {}, el('code', { text: c }))))
          : el('p', { class: 'muted', text: 'None yet.' })));
    }
    frag.append(el('section', { class: 'panel' },
      el('h2', { text: 'For tinkerers' }),
      el('p', { class: 'muted', text: 'These change Vivaldi in ways this page can\'t do for you. Each one explains how.' }),
      el('div', { class: 'grid compact' }, ...S.manual.map(m => el('article', { class: 'card' },
        el('div', { class: 'card-body' },
          el('h3', {}, el('button', { class: 'title-btn', onclick: () => openDrawer(null, m), text: m.name })),
          el('p', { class: 'desc', text: m.description }),
          el('button', { class: 'link', onclick: () => openDrawer(null, m), text: 'How to install' })))))));
    if (S.state) {
      frag.append(el('section', { class: 'panel' },
        el('h2', { text: 'Where things are' }),
        el('p', {}, 'Settings and your picks are saved in ', el('code', { text: S.state.dataDir }), '.'),
        inst && !inst.error ? el('p', {}, 'This Vivaldi: ', el('code', { text: inst.location }),
          inst.versions.length > 1 ? ` (versions: ${inst.versions.map(v => v.version + (v.patched ? ' ✓' : '')).join(', ')})` : '') : null));
    }
    return frag;
  }

  // How long a Vivaldi window waits to learn its profile before it loads the shared mods.
  // Only matters with more than one profile. Shown in seconds, kept in ms.
  function profileWaitOption(inst) {
    if ((inst.profiles || []).length < 2) return null;
    const { default: def, min, max } = inst.profileWait;
    const set = v => {
      const s = Number(String(v).replace(',', '.'));
      if (s > 0) S.pending.profileWait = Math.min(max, Math.max(min, Math.round(s * 1000)));
      render();
    };
    const ms = S.pending.profileWait;
    return el('div', { style: 'margin-top: 18px' },
      el('div', { class: 'option' },
        el('div', {},
          el('b', { text: 'Profile wait' }),
          el('p', { class: 'muted', text: 'When profiles have mods of their own, each Vivaldi window first asks which profile it is. ' +
            'If Vivaldi doesn\'t answer in time, the window loads the shared mods. Raise this if a slow computer ends up with the wrong mods.' }))),
      el('div', { class: 'tab-width' },
        el('label', {}, 'Wait up to ',
          el('input', { type: 'number', min: min / 1000, max: max / 1000, step: 0.5, value: ms / 1000, 'aria-label': 'Profile wait in seconds',
            onchange: e => set(e.target.value), onkeydown: e => { if (e.key === 'Enter') set(e.target.value); } }),
          ' seconds'),
        el('button', { class: 'ghost', text: 'Default', disabled: ms === def, onclick: () => { S.pending.profileWait = def; render(); } })));
  }

  // ------------------------------------------------------------ drawer
  async function openDrawer(id, manual) {
    const mod = id ? S.byId[id] : manual;
    const dlg = $('#drawer');
    $('#drawer-title').textContent = mod.name;
    const actions = $('#drawer-actions');
    actions.replaceChildren();
    const extra = $('#drawer-extra');
    extra.replaceChildren();
    if (id && install() && !install().error) {
      const on = closure(S.pending.mods);
      const auto = !S.pending.mods.has(id) && on.has(id);
      actions.append(el('label', { class: 'switch big', title: auto ? 'Needed by another mod you picked' : '' },
        el('input', { type: 'checkbox', role: 'switch', checked: on.has(id), disabled: auto,
          'aria-label': `${mod.name} on or off`,
          onchange: e => { toggle(id, e.target.checked); openDrawer(id); } }),
        el('span', { class: 'track' })));
      const opt = mod.optional.filter(o => S.byId[o] && !on.has(o));
      if (opt.length && on.has(id)) {
        extra.append(el('div', { class: 'banner info' },
          el('div', {}, el('b', { text: 'Works even better with: ' }), opt.map(o => S.byId[o].name).join(', ')),
          el('button', { class: 'ghost', text: 'Add', onclick: () => { ensureOwn(); opt.forEach(o => S.pending.mods.add(o)); render(); openDrawer(id); } })));
      }
      if (mod.needs) extra.append(el('p', { class: 'muted needs' }, el('b', { text: 'Needs: ' }), mod.needs));
      extra.append(el('p', { class: 'muted needs' },
        'The ', el('b', { text: 'Install' }), ' steps below are for doing it by hand. You can skip them: the switch above does all of it, helpers included.'));
    }
    const body = $('#drawer-body');
    body.innerHTML = '<p class="muted">Loading…</p>';
    if (!dlg.open) dlg.showModal();
    try {
      const data = await api('/api/readme?path=' + encodeURIComponent(mod.readme));
      const base = mod.readme.replace(/README\.md$/, '');
      // The title is already in the header; drop the README's own H1.
      const md = data.markdown.replace(/^\s*# .*\n/, '');
      body.innerHTML = window.renderMarkdown(md, { base, repoUrl: S.state.repoUrl, modIds: new Set(Object.keys(S.byId)) });
      body.scrollTop = 0;
    } catch (e) {
      body.textContent = e.message;
    }
  }

  $('#drawer-body').addEventListener('click', e => {
    const a = e.target.closest('a[data-mod]');
    if (a) { e.preventDefault(); openDrawer(a.dataset.mod); }
  });
  for (const dlg of document.querySelectorAll('dialog')) {
    dlg.addEventListener('click', e => {
      if (e.target === dlg || e.target.closest('[data-close]')) dlg.close();
    });
  }

  // ------------------------------------------------------------ add folder
  function openAdd() {
    const ex = {
      windows: 'Examples: C:\\Users\\you\\AppData\\Local\\Vivaldi\\Application · D:\\VivaldiPortable · …\\vivaldi.exe',
      mac: 'Examples: /Applications/Vivaldi.app · ~/Applications/Vivaldi Snapshot.app',
      linux: 'Examples: /opt/vivaldi · /opt/vivaldi-snapshot',
    }[S.state ? S.state.platform : 'windows'];
    $('#add-examples').textContent = ex;
    $('#add-error').hidden = true;
    $('#add-path').value = '';
    $('#add-dialog').showModal();
    $('#add-path').focus();
  }

  $('#add-form').addEventListener('submit', async e => {
    if (e.submitter && e.submitter.value === 'cancel') return;
    e.preventDefault();
    const err = $('#add-error');
    try {
      const res = await api('/api/installs', { path: $('#add-path').value });
      $('#add-dialog').close();
      await reload();
      const added = S.state.installs.find(i => i.location === res.location);
      if (added) selectInstall(added.key);
    } catch (ex) {
      err.textContent = ex.message;
      err.hidden = false;
    }
  });

  // ------------------------------------------------------------ busy / result
  function showBusy(text) { $('#busy-text').textContent = text; $('#busy').hidden = false; }
  function hideBusy() { $('#busy').hidden = true; }
  function showResult(title, body, log, isError) {
    $('#result-title').textContent = title;
    $('#result').classList.toggle('error', !!isError);
    $('#result-body').replaceChildren(...[].concat(body).filter(Boolean));
    $('#result-log').textContent = (log || '').trim();
    $('#result-log-box').hidden = !log;
    $('#result').showModal();
  }

  // ------------------------------------------------------------ load
  function selectInstall(key) {
    if (key !== S.key) S.scope = '';
    S.key = key;
    localStorage.setItem('vm-install', key);
    const inst = install();
    if (S.scope && !(inst && (inst.profiles || []).some(p => p.path === S.scope))) S.scope = '';
    if (inst && !inst.error) {
      S.pending = startSelection(inst);
      S.baseline = baselineFor(inst);
    } else {
      S.pending = null;
      S.baseline = null;
    }
    render();
  }

  async function reload() {
    S.state = await api('/api/state');
    const keep = S.key && S.state.installs.some(i => i.key === S.key) ? S.key
      : (S.state.installs.find(i => i.key === localStorage.getItem('vm-install')) || S.state.installs[0] || {}).key;
    selectInstall(keep || null);
  }

  async function init() {
    if (!TOKEN) {
      $('#view').replaceChildren(el('div', { class: 'empty-state' },
        el('h2', { text: 'Open this page from the terminal window' }),
        el('p', { text: 'This address is missing its key. Use the address printed in the terminal, or run the install command again.' })));
      return;
    }
    try {
      const [mods, themes] = await Promise.all([api('/api/mods'), api('/api/themes')]);
      S.mods = mods.mods;
      S.manual = mods.manual;
      S.byId = Object.fromEntries(S.mods.map(m => [m.id, m]));
      S.themes = themes;
      const order = { js: 0, css: 1 };
      S.mods.sort((a, b) => (order[a.kind] - order[b.kind]) || a.name.localeCompare(b.name));
      await reload();
      $('#repo-link').href = S.state.repoUrl;
      $('#ref').textContent = S.state.ref ? `version ${S.state.ref}` : '';
    } catch (e) {
      $('#view').replaceChildren(el('div', { class: 'empty-state' },
        el('h2', { text: 'The page lost its connection' }),
        el('p', { text: 'The terminal window that runs this page was probably closed. Run the install command again.' }),
        el('p', { class: 'muted', text: e.message })));
    }
  }

  // ------------------------------------------------------------ wiring
  $('#install').addEventListener('change', e => selectInstall(e.target.value));
  $('#profile').addEventListener('change', e => { S.scope = e.target.value; render(); });
  $('#add-install').addEventListener('click', openAdd);
  $('#apply').addEventListener('click', apply);
  $('#discard').addEventListener('click', () => selectInstall(S.key));
  $('#remove-all').addEventListener('click', removeAll);
  $('#search').addEventListener('input', e => { S.query = e.target.value; render(); });
  $('#only-on').addEventListener('change', e => { S.onlyOn = e.target.checked; render(); });
  $('#all-off').addEventListener('click', allOff);
  for (const b of document.querySelectorAll('[role="tab"]')) {
    b.addEventListener('click', () => { S.tab = b.dataset.tab; S.query = ''; $('#search').value = ''; render(); window.scrollTo(0, 0); });
  }
  $('#quit').addEventListener('click', async () => {
    if (changes().any && !confirm('You have changes you haven\'t applied. Close anyway?')) return;
    try { await api('/api/quit', {}); } catch (e) { /* already gone */ }
    document.body.replaceChildren(el('div', { class: 'empty-state closed' },
      el('h2', { text: 'All done. You can close this tab.' }),
      el('p', { class: 'muted', text: 'To change your mods later, run the same command again (or use the Vivaldi Mods shortcut).' })));
  });
  window.addEventListener('beforeunload', e => { if (changes().any) { e.preventDefault(); e.returnValue = ''; } });

  // Keep the local server alive while the page is open; tell it when the page goes away.
  const ping = () => api('/api/ping', {}).catch(() => {});
  ping();
  setInterval(ping, 15000);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) ping(); });
  window.addEventListener('pagehide', () => navigator.sendBeacon('/api/bye?t=' + encodeURIComponent(TOKEN), ''));

  init();
})();
