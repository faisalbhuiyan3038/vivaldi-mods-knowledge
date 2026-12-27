// Containers: tabs that are signed in separately, side by side in one window, like Firefox's Multi-Account Containers.
//
// One window leads (a Web Lock picks it, and another takes over when it closes): it keeps every container's
// cookies, reads Set-Cookie from the responses and turns the cookies into header rules. Vivaldi's UI isn't allowed
// to set such rules, so the small extension in helper/ applies them. Every window draws its own UI and asks the
// leader to change things. Requires VividMenu and containers-core.js; ModCommands and VividToast are optional.
(() => {
  'use strict';
  const VM = window.VividMenu, C = window.ContainersCore;
  if (!VM || !C) return console.warn('[Containers] VividMenu and containers-core.js must load first');
  if (chrome.extension.inIncognitoContext || window.Containers) return;

  const HELPER = 'illeoamodbhddblibclnnolelbpllgai';
  const KEY = 'containers', JARS = 'containersJars';
  const COLORS = { blue: '#37adff', turquoise: '#00c79a', green: '#51cd00', yellow: '#ffcb00', orange: '#ff9f00', red: '#ff613d', pink: '#ff4bda', purple: '#af51f5' };
  const ICONS = ['👤', '💼', '💰', '🛒', '🎓', '🎮', '💬', '🎁', '✈️', '🍔', '🐾', '🌳', '⭐', '🔒', '🏠', '🧪'];
  const START = [['Personal', '👤', 'blue'], ['Work', '💼', 'orange'], ['Banking', '💰', 'green'], ['Shopping', '🛒', 'pink']];

  const isWeb = u => /^https?:/.test(u || '');
  const hostOf = u => { try { return new URL(u).hostname; } catch { return ''; } };
  const urlOf = t => t.pendingUrl || t.url || '';
  const extId = t => VM.ext(t).ext_id;
  const label = c => `${c.icon} ${c.name}`;
  const wait = ms => new Promise(r => setTimeout(r, ms));
  const helper = async (call, data) => {
    const r = await chrome.runtime.sendMessage(HELPER, { call, ...data });
    if (!r?.ok) throw new Error(r?.error || 'Containers Helper did not answer');
    return r.value;
  };

  // ==== engine: runs only in the leading window ================================================================
  let engine = null;
  async function lead() {
    const saved = (await chrome.storage.local.get(KEY))[KEY];
    const S = { list: START.map(([name, icon, color], i) => ({ id: 'c' + (i + 1), name, icon, color, gen: 1 })), sites: {}, byExt: {}, hidden: {}, closed: [], ...saved };
    const jars = {};          // container id -> cookies
    const tabs = new Map();   // tab id -> container id
    const known = new Set();  // tabs that have been placed, in a container or not
    const fresh = new Map();  // tab id -> when it opened: new tabs, whose first page may have been stopped
    const exempt = {};        // tab id -> hosts the person chose to keep in that tab
    const hosts = new Map();  // container tab id -> hosts of its page and frames
    let ready = false;        // the helper answers and holds our rules

    const byId = id => S.list.find(c => c.id === id);
    const tabsOf = id => [...tabs].filter(([, c]) => c === id).map(([t]) => t);
    const prefix = c => `__vct_${c.id}.${c.gen}__`;
    const jar = id => (jars[id] ??= []);

    // ---- saving. The jar is encrypted with the system's key; names, colours and sites are plain.
    const crypt = (fn, text) => new Promise((ok, bad) => vivaldi.utilities[fn](text, r => (chrome.runtime.lastError ? bad(new Error(chrome.runtime.lastError.message)) : ok(r))));
    try {
      const enc = (await chrome.storage.local.get(JARS))[JARS];
      if (enc) Object.assign(jars, JSON.parse(await crypt('osDecrypt', enc)));
    } catch (e) { console.error('[Containers] saved cookies could not be read', e); }
    const save = () => chrome.storage.local.set({ [KEY]: { ...S, list: S.list.filter(c => !c.temp || tabsOf(c.id).length) } });
    let jarTimer = 0;
    const saveJars = () => { jarTimer ||= setTimeout(async () => { jarTimer = 0; try { await chrome.storage.local.set({ [JARS]: await crypt('osCrypt', JSON.stringify(jars)) }); } catch (e) { console.error('[Containers] saving cookies', e); } }, 300); };
    const snap = () => ({ list: S.list, sites: S.sites, hidden: S.hidden, tabs: ready ? Object.fromEntries(tabs) : {}, ready });
    const announce = () => post({ snap: snap() });

    // ---- rules. One update at a time; asking again while one waits joins it.
    let applied = new Map(), nextId = 1, reset = true, guarded = null, running = Promise.resolve(), queued = null;
    const build = () => {
      const open = S.list.filter(c => tabsOf(c.id).length);
      const pages = [...new Set([...hosts.values()].flatMap(s => [...s]))];
      return [...open.flatMap(c => C.rulesFor({ tabIds: tabsOf(c.id), cookies: jar(c.id), prefix: prefix(c) })),
        ...C.blockRules({ sites: S.sites, tabsOf, exempt, limited: S.list.filter(c => c.limited).map(c => c.id), known: [...known], hosts: open.length ? pages : [], closed: S.closed })];
    };
    const apply = async () => {
      const want = new Set(build().map(r => JSON.stringify(r))), add = [], remove = [];
      // shortcut: Vivaldi allows 5000 rules; past that the oldest cookies' sites get none. Enough for hundreds of sites.
      if (want.size > 4900) [...want].filter(r => r.includes('"requestDomains"') && !r.includes('"block"')).slice(0, want.size - 4900).forEach(r => want.delete(r));
      if (reset) applied = new Map();
      for (const [r, id] of applied) if (!want.has(r)) { remove.push(id); applied.delete(r); }
      for (const r of want) if (!applied.has(r)) { applied.set(r, nextId); add.push({ id: nextId++, ...JSON.parse(r) }); }
      const guard = [...new Set([...hosts].flatMap(([t, h]) => (tabs.has(t) ? [[...h][0]] : [])))].sort(), sameGuard = guard.join() === guarded;
      if (!reset && !add.length && !remove.length && sameGuard) return;
      try { await helper('rules', { reset, remove, add, ...(sameGuard ? {} : { guard }) }); reset = false; guarded = guard.join(); if (!ready) { ready = true; announce(); } }
      catch (e) { reset = true; if (ready) { ready = false; announce(); } throw e; }
    };
    const sync = () => (queued ??= (running = running.catch(() => {}).then(() => { queued = null; return apply(); })));
    const quiet = p => p.catch(e => console.warn('[Containers]', e.message));

    // ---- telling open pages about their cookies
    const HOOKED = s => window[Symbol.for('vivaldi.containers')]?.update(s) ?? null;
    async function tell(tabId, only) {
      const c = byId(tabs.get(tabId));
      if (!c) return;
      const frames = await chrome.webNavigation.getAllFrames({ tabId }).catch(() => null) || [];
      const top = C.siteOf(hostOf(frames.find(f => f.frameId === 0)?.url));
      return Promise.all(frames.filter(f => isWeb(f.url) && (only === undefined || f.frameId === only)).map(f => chrome.scripting.executeScript({
        target: { tabId, frameIds: [f.frameId] }, world: 'MAIN', injectImmediately: true, func: HOOKED,
        args: [{ p: prefix(c), c: C.headerFor(jar(c.id), f.url, { js: true, ctx: C.siteOf(hostOf(f.url)) === top ? 'same' : 'cross' }) }],
      }).then(r => r[0]?.result, () => null)));
    }
    const dirty = new Set();
    const changed = id => {
      saveJars();
      dirty.add(id);
      return sync().then(() => { for (const d of dirty) for (const t of tabsOf(d)) tell(t); dirty.clear(); });
    };

    // ---- cookies from responses
    const holds = new Map(), bodies = new Map();
    const onBody = d => { if (d.method === 'POST' && d.requestBody?.formData && tabs.has(d.tabId)) bodies.set(d.tabId, d.requestBody.formData); else bodies.delete(d.tabId); };
    const onHeaders = d => {
      const id = tabs.get(d.tabId);
      if (!id) return;
      const lines = d.responseHeaders.filter(h => h.name.toLowerCase() === 'set-cookie').flatMap(h => (h.value || '').split('\n'));
      if (!lines.length) return;
      for (const l of lines) { const c = C.parse(l, d.url); if (c) jars[id] = C.put(jar(id), c); }
      const done = changed(id);
      const to = d.responseHeaders.find(h => h.name.toLowerCase() === 'location')?.value;
      if (d.type === 'main_frame' && to && d.statusCode >= 300 && d.statusCode < 400) follow(d, to, done);
      else quiet(done);
    };
    // The rules stopped this redirect (see rulesFor): follow it now that the cookie is in place.
    async function follow(d, to, done) {
      const url = new URL(to, d.url);
      if (!url.hash) url.hash = new URL(d.url).hash;
      const recent = (holds.get(d.tabId) || []).filter(t => Date.now() - t < 10000);
      holds.set(d.tabId, [...recent, Date.now()]);
      if (recent.length >= 40) return toastAll('This page keeps redirecting, so Containers stopped it');
      try { await done; } catch { return; }
      const form = (d.statusCode === 307 || d.statusCode === 308) && d.method === 'POST' && bodies.get(d.tabId);
      if (!form) return go(d.tabId, url.href);
      // 307 and 308 repeat the form instead of turning it into a plain visit.
      await wait(150);
      await chrome.scripting.executeScript({ target: { tabId: d.tabId }, args: [url.href, form], func: (action, fields) => {
        const f = document.createElement('form'); f.method = 'post'; f.action = action;
        for (const [name, values] of Object.entries(fields)) for (const value of values) f.append(Object.assign(document.createElement('input'), { type: 'hidden', name, value }));
        document.documentElement.append(f); HTMLFormElement.prototype.submit.call(f);
      } }).catch(() => go(d.tabId, url.href));
    }
    const WATCH = [
      [chrome.webRequest.onBeforeRequest, onBody, ['main_frame'], ['requestBody']],
      [chrome.webRequest.onHeadersReceived, onHeaders, undefined, ['responseHeaders', 'extraHeaders']],
    ];
    // Reading full headers slows every request a little, so only while a container tab is open.
    const watch = () => { for (const [ev, fn, types, extra] of WATCH) { if (tabs.size && !ev.hasListener(fn)) ev.addListener(fn, { urls: ['<all_urls>'], ...(types ? { types } : {}) }, extra); else if (!tabs.size && ev.hasListener(fn)) ev.removeListener(fn); } };

    // ---- placing tabs
    const go = (tabId, url) => chrome.tabs.update(tabId, { url }).catch(() => {});
    async function place(tabId, id) {
      const was = tabs.get(tabId), t = await chrome.tabs.get(tabId).catch(() => null);
      if (!t) return false;
      if (id && byId(id)) tabs.set(tabId, id); else { tabs.delete(tabId); hosts.delete(tabId); }
      known.add(tabId);
      const x = extId(t);
      if (x) { if (tabs.has(tabId)) S.byExt[x] = id; else delete S.byExt[x]; }
      watch();
      try { await sync(); } catch (e) {
        // No rules, no container tab: never let it run on the browser's own cookies.
        if (id) { tabs.delete(tabId); if (x) delete S.byExt[x]; watch(); }
        throw e;
      }
      if (was !== tabs.get(tabId)) { save(); announce(); if (was) quiet(reap(was)); }
      return true;
    }
    const move = async (tabId, id, url) => { if (await place(tabId, id)) await go(tabId, url); };
    // Temporary containers go when their last tab does.
    async function reap(id) {
      if (byId(id)?.temp && !tabsOf(id).length) await api.remove(id);
    }

    const onCreated = async t => {
      if (known.has(t.id) || VM.ext(t).panelId) { known.add(t.id); return quiet(sync()); }
      fresh.set(t.id, Date.now());
      const now = await chrome.tabs.get(t.id).catch(() => t);
      const back = S.byExt[extId(now)], u = urlOf(now);
      // Vivaldi names the active tab as opener, whoever opened this one: give onTarget, which knows, a moment.
      if (!byId(back) && tabs.size) await wait(60);
      if (known.has(t.id)) return; // placed meanwhile
      const from = targets.has(t.id) ? targets.get(t.id) : tabs.get(now.openerTabId);
      const id = byId(back) ? back : from && (isWeb(u) || !u || u === 'about:blank') ? from : null;
      if (id || tabs.size || S.closed.length) await quiet(place(t.id, id)); else known.add(t.id);
    };
    const targets = new Map(); // tab id -> container of the tab whose page opened it
    const onTarget = d => { if (!tabs.size) return; const id = tabs.get(d.sourceTabId) || null; targets.set(d.tabId, id); quiet(place(d.tabId, id)); };
    // The rules stopped a page (blockRules): put it where it belongs.
    const onError = async d => {
      if (d.frameId !== 0 || d.error !== 'net::ERR_BLOCKED_BY_CLIENT' || !isWeb(d.url)) return;
      const host = hostOf(d.url), site = C.siteFor(S.sites, host), cur = tabs.get(d.tabId), owner = site && byId(S.sites[site].id);
      if (owner && owner.id !== cur && !exempt[d.tabId]?.includes(site)) {
        if (!S.sites[site].ask) return quiet(move(d.tabId, owner.id, d.url));
        const t = await chrome.tabs.get(d.tabId).catch(() => null);
        return t && post({ ask: { windowId: t.windowId, tabId: d.tabId, url: d.url, site, to: owner.id, from: cur || null } });
      }
      if (cur && byId(cur)?.limited && owner?.id !== cur) return quiet(move(d.tabId, null, d.url));
      const opened = fresh.get(d.tabId);
      if (!opened || Date.now() - opened > 15000) return;
      fresh.delete(d.tabId); // once only: another blocker may be the one stopping it
      for (let i = 0; i < 20 && !known.has(d.tabId); i++) await wait(25);
      await quiet(sync().then(() => go(d.tabId, d.url)));
    };
    const bypassed = new Map();
    const onCommitted = async d => {
      if (d.frameId === 0) fresh.delete(d.tabId);
      const id = tabs.get(d.tabId);
      if (!id || !isWeb(d.url)) return;
      const set = d.frameId === 0 ? new Set() : hosts.get(d.tabId) || new Set(), h = hostOf(d.url);
      if (d.frameId === 0 || !set.has(h)) { set.add(h); hosts.set(d.tabId, set); quiet(sync()); }
      const [byWorker] = await tell(d.tabId, d.frameId) || [];
      // The page came through the site's service worker, which works for ordinary tabs and used their login: load it without.
      const k = d.tabId + d.url;
      if (byWorker && d.frameId === 0 && !(Date.now() - bypassed.get(k) < 10000)) { bypassed.set(k, Date.now()); chrome.tabs.reload(d.tabId, { bypassCache: true }); }
    };
    const onRemoved = (tabId, info) => {
      const id = tabs.get(tabId), host = id && [...hosts.get(tabId) || []][0];
      if (host) S.closed = [...new Set([host, ...S.closed])].slice(0, 20);
      for (const m of [tabs, known, targets, fresh, hosts, holds, bodies]) m.delete(tabId);
      delete exempt[tabId];
      if (info?.isWindowClosing) return id && save(); // perhaps the browser closing: keep everything for the next start
      if (!id) return tabs.size || S.closed.length ? quiet(sync()) : undefined;
      // S.byExt keeps the closed tab's container, so reopening it brings it back there.
      const ids = Object.keys(S.byExt);
      if (ids.length > 2000) ids.slice(0, 500).forEach(x => delete S.byExt[x]);
      watch(); save(); announce();
      quiet(sync().then(() => reap(id)));
    };

    // ---- proxy: browser-wide, so only taken while a container uses one, and given back after
    let ownsProxy = false;
    const setProxy = async () => {
      const data = C.pac(S.list, S.sites);
      if (data) { await chrome.proxy.settings.set({ value: { mode: 'pac_script', pacScript: { data } } }); ownsProxy = true; }
      else if (ownsProxy || saved?.list?.some(c => c.proxy)) { await chrome.proxy.settings.clear({}); ownsProxy = false; }
    };
    const refresh = async () => {
      save(); announce(); await setProxy().catch(e => console.warn('[Containers] proxy', e));
      quiet(helper('menu', { title: 'Open Link in Container', items: S.list.filter(c => !c.temp).map(c => ({ id: c.id, title: label(c) })).concat({ id: 'temp', title: '⏳ New temporary container' }) }));
      return sync();
    };

    // ---- what the UI (in any window) can ask for
    const api = {
      snap: async () => snap(),
      async create({ name, icon = ICONS[0], color = 'blue', temp = false }) {
        const c = { id: 'c' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5), name, icon, color, gen: 1, ...(temp ? { temp } : {}) };
        S.list.push(c);
        await quiet(refresh());
        return c;
      },
      temp: async () => { const n = S.list.filter(c => c.temp).length; return api.create({ name: 'Temporary' + (n ? ' ' + (n + 1) : ''), icon: '⏳', color: Object.keys(COLORS)[n % 8], temp: true }); },
      async edit(id, patch) { Object.assign(byId(id), patch); await refresh(); },
      async remove(id) {
        const open = tabsOf(id);
        S.list = S.list.filter(c => c.id !== id);
        for (const h of Object.keys(S.sites)) if (S.sites[h].id === id) delete S.sites[h];
        for (const x of Object.keys(S.byExt)) if (S.byExt[x] === id) delete S.byExt[x];
        delete jars[id]; delete S.hidden[id];
        saveJars();
        if (open.length) await chrome.tabs.remove(open);
        await refresh();
      },
      // Forget logins and site data: new cookies, and a new storage prefix so nothing old is seen again.
      async clear(id) {
        jars[id] = []; byId(id).gen++;
        saveJars(); await refresh();
        for (const t of tabsOf(id)) chrome.tabs.reload(t);
      },
      async open(id, { url, windowId, active = true, index } = {}) {
        if (!ready) await sync(); // fails here, before any tab opens, when the helper is missing
        const t = await chrome.tabs.create({ url: 'about:blank', windowId, active, ...(index !== undefined ? { index } : {}) });
        known.add(t.id);
        try { await place(t.id, id); } catch (e) { chrome.tabs.remove(t.id); throw e; }
        if (url) await go(t.id, url);
        return t.id;
      },
      // Show a tab's page in another container (null: none).
      async reopen(tabId, id) {
        const t = await chrome.tabs.get(tabId), site = C.siteFor(S.sites, hostOf(urlOf(t)));
        if (site && S.sites[site].id !== id) (exempt[tabId] ||= []).push(site);
        await place(tabId, id);
        await (isWeb(urlOf(t)) ? go(tabId, urlOf(t)) : 0);
      },
      async assign(host, id, ask = true) { if (id) S.sites[host] = { id, ask }; else delete S.sites[host]; await refresh(); },
      async answer({ tabId, url, site, to, from }, choice) {
        if (choice === 'always') S.sites[site].ask = false;
        if (choice === 'stay') { (exempt[tabId] ||= []).push(site); await sync(); return go(tabId, url); }
        save();
        return move(tabId, choice ? to : from, choice ? url : 'about:blank');
      },
      // Vivaldi can't hide tabs, so hiding closes them and remembers their pages, as Firefox's add-on does.
      async hide(id) {
        const all = await chrome.tabs.query({}), mine = all.filter(t => tabs.get(t.id) === id && isWeb(urlOf(t)));
        if (!mine.length) return;
        S.hidden[id] = [...(S.hidden[id] || []), ...mine.map(t => urlOf(t))];
        await save();
        for (const w of new Set(mine.map(t => t.windowId))) if (all.filter(t => t.windowId === w && !VM.ext(t).panelId).every(t => mine.includes(t))) await chrome.tabs.create({ windowId: w });
        await chrome.tabs.remove(mine.map(t => t.id));
      },
      async show(id, windowId) {
        const urls = S.hidden[id] || [];
        while (urls.length) { await api.open(id, { url: urls[0], windowId, active: false }); urls.shift(); await save(); }
        delete S.hidden[id]; save(); announce();
      },
      async sort(windowId) {
        const order = t => { const i = S.list.findIndex(c => c.id === tabs.get(t.id)); return i < 0 ? 1e6 : i; };
        const here = (await chrome.tabs.query({ windowId })).filter(t => { const e = VM.ext(t); return !t.pinned && !e.panelId && !e.group && (e.workspaceId || 0) === (VM.activeWorkspace() || 0); });
        const want = [...here].sort((a, b) => order(a) - order(b) || a.index - b.index);
        if (want.every((t, i) => t === here[i])) return;
        await chrome.tabs.move(want.map(t => t.id), { index: -1 });
      },
      async retry() { reset = true; await connect(); return ready; },
    };

    // ---- start: the browser's, or taking over from a window that closed
    async function connect() {
      const { rules, guard } = await helper('hello');
      for (const t of await chrome.tabs.query({})) {
        known.add(t.id);
        const id = S.byExt[extId(t)];
        if (byId(id)) { tabs.set(t.id, id); if (isWeb(urlOf(t))) hosts.set(t.id, new Set([hostOf(urlOf(t))])); }
      }
      watch();
      await sync();
      // No rules yet means the browser has just started and the helper's guard stopped these pages: load them now.
      if (!rules) for (const t of await chrome.tabs.query({})) if ((tabs.has(t.id) || guard.some(g => C.within(hostOf(urlOf(t)), g))) && isWeb(urlOf(t)) && !t.discarded && t.status !== 'unloaded') go(t.id, urlOf(t));
      S.list = S.list.filter(c => !c.temp || tabsOf(c.id).length);
      await refresh();
    }
    for (const [ev, fn] of [[chrome.tabs.onCreated, onCreated], [chrome.tabs.onRemoved, onRemoved], [chrome.webNavigation.onCreatedNavigationTarget, onTarget],
      [chrome.webNavigation.onErrorOccurred, onError], [chrome.webNavigation.onCommitted, d => quiet(onCommitted(d))]]) ev.addListener(fn);
    chrome.runtime.onMessageExternal.addListener((m, sender, reply) => {
      if (sender.id !== HELPER) return;
      if (m.from === 'settle') { setTimeout(() => sync().catch(() => {}).then(reply), 4); return true; } // 4 ms: the response's own event may be right behind
      if (m.from === 'page') {
        const id = tabs.get(sender.tab?.id);
        if (!id || !isWeb(sender.url)) return;
        const c = C.parse(m.cookie, sender.url, { js: true });
        if (c) { jars[id] = C.put(jar(id), c, { js: true }); quiet(changed(id)); }
      }
      if (m.from === 'menu' && isWeb(m.url)) quiet((async () => api.open(m.id === 'temp' ? (await api.temp()).id : m.id, { url: m.url, windowId: m.windowId, active: false }))());
    });
    // The helper was switched off: its rules are gone, so its tabs are ordinary tabs now. Empty them rather than let
    // them carry on with the browser's own logins.
    const lost = e => { if ((e.id || e) !== HELPER || !ready) return; ready = false; reset = true; for (const [t] of tabs) go(t, 'about:blank'); announce(); toastAll('Containers Helper is off, so container tabs were emptied'); };
    chrome.management.onDisabled.addListener(lost);
    chrome.management.onUninstalled.addListener(lost);
    for (const ev of ['onEnabled', 'onInstalled']) chrome.management[ev].addListener(e => { if (e.id === HELPER) { reset = true; quiet(connect()); } });

    engine = api;
    api._debug = { S, jars, tabs, known, hosts, applied: () => applied, sync };
    await quiet(connect());
    announce();
  }

  // ==== windows talk to the leader ================================================================================
  const bus = new BroadcastChannel('vivaldi-containers');
  const pending = new Map();
  let view = { list: [], sites: {}, hidden: {}, tabs: {}, ready: false };
  const receive = async m => {
    if (m.snap) { view = m.snap; paint(); }
    if (m.toast) VM.toast(m.toast);
    if (m.ask?.windowId === VM.windowId) askWhere(m.ask);
    if (m.call && engine) {
      let r;
      try { r = { value: await engine[m.call](...m.args) }; } catch (e) { r = { error: e.message }; }
      bus.postMessage({ reply: m.id, ...r });
    }
    if (m.reply && pending.has(m.reply)) { const [ok, bad] = pending.get(m.reply); pending.delete(m.reply); m.error ? bad(new Error(m.error)) : ok(m.value); }
  };
  const post = m => { const copy = JSON.parse(JSON.stringify(m)); bus.postMessage(copy); receive(copy); };
  const toastAll = toast => post({ toast });
  bus.onmessage = e => receive(e.data);
  const ask = (call, ...args) => (engine ? engine[call](...args) : new Promise((ok, bad) => {
    const id = Math.random().toString(36).slice(2);
    pending.set(id, [ok, bad]);
    setTimeout(() => { if (pending.delete(id)) bad(new Error('Containers did not answer')); }, 15000);
    bus.postMessage({ id, call, args });
  }));
  navigator.locks.request('vivaldi-containers', async () => { await lead(); await new Promise(() => {}); })
    .catch(e => console.error('[Containers]', e));

  // ==== UI: every window ==========================================================================================
  const run = async fn => {
    try { return await fn(); } catch (e) {
      console.error('[Containers]', e);
      if (!view.ready) return setup();
      VM.toast('Containers: ' + e.message);
    }
  };
  const byId = id => view.list.find(c => c.id === id);
  const activeTab = async () => (await chrome.tabs.query({ windowId: VM.windowId, active: true }))[0];

  const style = document.head.appendChild(Object.assign(document.createElement('style'), { id: 'containers-style' }));
  let activeId = 0;
  const css = s => `"${String(s).replace(/[\\"\n\r]/g, c => '\\' + c.charCodeAt(0).toString(16) + ' ')}"`;
  function paint() {
    const rows = Object.entries(view.tabs).map(([t, id]) => [t, byId(id)]).filter(([, c]) => c);
    const cur = byId(view.tabs[activeId]);
    style.textContent = rows.map(([t, c]) => `.tab-wrapper[data-id="tab-${t}"] { --container: ${COLORS[c.color] || COLORS.blue}; }`).join('\n')
      + (rows.length ? `\n${rows.map(([t]) => `.tab-wrapper[data-id="tab-${t}"] .tab`).join(',')} { box-shadow: inset 0 -3px 0 -0.5px var(--container) !important; }` : '')
      + (cur ? `\n.UrlBar-AddressField::after { content: ${css(label(cur))}; order: 99; flex: none; align-self: center; margin: 0 6px; padding: 1px 8px; border-radius: 9px; font-size: 11px; line-height: 16px;
        white-space: nowrap; max-width: 140px; overflow: hidden; text-overflow: ellipsis; color: #15141a; background: ${COLORS[cur.color] || COLORS.blue}; pointer-events: none; }` : '');
  }
  chrome.tabs.onActivated.addListener(i => { if (i.windowId === VM.windowId) { activeId = i.tabId; paint(); } });
  activeTab().then(t => { activeId = t?.id || 0; paint(); });
  ask('snap').then(s => { view = s; paint(); }, () => {});

  async function setup() {
    const go = await VM.pick({ placeholder: 'Containers needs its helper extension', items: [
      { label: 'Open the extensions page to load it', hint: 'Developer mode → Load unpacked → the containers/helper folder', value: 'page' },
      { label: 'I have loaded it: try again', value: 'retry' }] });
    if (go === 'page') chrome.tabs.create({ url: 'vivaldi://extensions', windowId: VM.windowId });
    if (go === 'retry') VM.toast(await ask('retry').catch(() => false) ? 'Containers is ready' : 'The helper still does not answer');
  }

  const pickContainer = (placeholder, { except, none, temp = true } = {}) => VM.pick({ placeholder, items: [
    ...(none ? [{ label: 'No container', value: 'none' }] : []),
    ...view.list.filter(c => c.id !== except).map(c => ({ label: label(c), hint: c.temp ? 'temporary' : '', value: c.id })),
    ...(temp ? [{ label: '⏳ New temporary container', value: 'temp' }] : [])] });
  const idFrom = async v => (v === 'none' ? null : v === 'temp' ? (await ask('temp')).id : v);
  const openNew = v => run(async () => {
    if (!view.ready) return setup();
    const id = await idFrom(v);
    if (view.hidden[id]?.length) return ask('show', id, VM.windowId);
    await ask('open', id, { windowId: VM.windowId });
    setTimeout(() => document.querySelector('.UrlBar-UrlField, .UrlBar-AddressField input')?.focus(), 150);
  });
  const reopen = (ids, v) => run(async () => { if (!view.ready) return setup(); const id = await idFrom(v); for (const t of ids) await ask('reopen', t, id); });

  function askWhere(q) {
    const to = byId(q.to), from = byId(q.from);
    VM.pick({ placeholder: `${q.site} opens in ${label(to)}. Open it there?`, items: [
      { label: `Open in ${label(to)}`, value: 'once' },
      { label: `Always open in ${label(to)}, don't ask again`, value: 'always' },
      { label: `Stay in ${from ? label(from) : 'this tab, no container'}`, value: 'stay' }] }).then(choice => run(() => ask('answer', q, choice)));
  }

  async function askText(placeholder, text, make) {
    return VM.pick({ placeholder, text, items: [], freeText: t => make(t) });
  }
  const askName = (text = '') => askText('Container name', text, t => ({ label: `Name it “${t}”`, value: t }));
  const askColor = () => VM.pick({ placeholder: 'Color', items: Object.keys(COLORS).map(k => ({ label: k[0].toUpperCase() + k.slice(1), value: k })) });
  const askIcon = () => VM.pick({ placeholder: 'Icon', items: ICONS.map(i => ({ label: i, value: i })), freeText: t => ({ label: `Use ${[...t].slice(0, 2).join('')}`, value: [...t].slice(0, 2).join('') }) });
  async function createFlow() {
    const name = await askName(); if (!name) return;
    const color = await askColor(); if (!color) return;
    const icon = await askIcon(); if (!icon) return;
    await ask('create', { name, icon, color });
    VM.toast(`Container “${name}” added`);
  }
  async function editFlow(id) {
    const c = byId(id), sites = Object.keys(view.sites).filter(h => view.sites[h].id === id), open = Object.values(view.tabs).filter(x => x === id).length;
    const what = await VM.pick({ placeholder: `${label(c)}: change…`, items: [
      { label: 'Rename', hint: c.name, value: 'name' }, { label: 'Color', hint: c.color, value: 'color' }, { label: 'Icon', hint: c.icon, value: 'icon' },
      { label: 'Sites that always open here', hint: String(sites.length), value: 'sites' },
      { label: c.limited ? 'Allow all sites' : 'Limit to its own sites', hint: c.limited ? 'limited now' : sites.length ? 'others open outside' : 'add a site first', value: 'limit' },
      { label: 'Proxy for its sites', hint: c.proxy || 'none', value: 'proxy' },
      { label: 'Clear logins and site data', value: 'clear' },
      { label: 'Delete', hint: open ? `closes ${open} tab${open > 1 ? 's' : ''}` : '', value: 'delete' }] });
    if (what === 'name') { const name = await askName(c.name); if (name) await ask('edit', id, { name }); }
    if (what === 'color') { const color = await askColor(); if (color) await ask('edit', id, { color }); }
    if (what === 'icon') { const icon = await askIcon(); if (icon) await ask('edit', id, { icon }); }
    if (what === 'limit') { if (!c.limited && !sites.length) return VM.toast('Give it a site first: “Always open this site in…”'); await ask('edit', id, { limited: !c.limited }); }
    if (what === 'proxy') {
      const v = await askText('socks5://host:port or http://host:port; “none” to remove', c.proxy ? '' : '', t => (/^none$/i.test(t) ? { label: 'No proxy', value: 'none' } : C.proxyToPac(t) ? { label: `Use ${t}`, value: C.proxyToPac(t) } : null));
      if (v) await ask('edit', id, { proxy: v === 'none' ? undefined : v });
    }
    if (what === 'sites') {
      const host = await VM.pick({ placeholder: sites.length ? 'Pick a site to remove, or type one to add' : 'Type a site to add', items: sites.map(h => ({ label: h, hint: view.sites[h].ask ? 'asks first' : 'always', value: '-' + h })),
        freeText: t => { const h = hostOf(isWeb(t) ? t : 'https://' + t); return h.includes('.') ? { label: `Add ${h}`, value: '+' + h } : null; } });
      if (host) await ask('assign', host.slice(1), host[0] === '+' ? id : null);
    }
    if (what === 'clear' || what === 'delete') {
      const yes = await VM.pick({ placeholder: `${what === 'clear' ? 'Sign out everywhere in' : 'Delete'} ${label(c)}? This can't be undone`, items: [{ label: 'Cancel', value: null }, { label: what === 'clear' ? 'Clear logins and site data' : 'Delete the container and its logins', value: 'yes' }] });
      if (yes) await ask(what === 'clear' ? 'clear' : 'remove', id);
    }
  }

  async function main() {
    if (!view.ready) return setup();
    const tab = await activeTab(), host = hostOf(urlOf(tab)), cur = view.tabs[tab?.id], web = isWeb(urlOf(tab)), site = web && C.siteFor(view.sites, host);
    const count = id => Object.values(view.tabs).filter(x => x === id).length;
    const v = await VM.pick({ placeholder: 'New tab in container, or…', items: [
      { label: 'New tab in', header: true },
      ...view.list.map(c => ({ label: label(c), hint: view.hidden[c.id]?.length ? `${view.hidden[c.id].length} hidden, click to show` : count(c.id) ? `${count(c.id)} open` : '', value: ['new', c.id] })),
      { label: '⏳ New temporary container', value: ['new', 'temp'] },
      ...(web ? [{ label: host.replace(/^www\./, ''), header: true }, { label: 'Reopen this page in…', hint: cur ? 'now in ' + label(byId(cur)) : '', value: ['reopen'] },
        site ? { label: `Stop always opening ${site} in ${label(byId(view.sites[site].id))}`, value: ['unassign'] } : { label: 'Always open this site in…', value: ['assign'] }] : []),
      { label: 'Containers', header: true },
      ...(cur ? [{ label: `Hide ${label(byId(cur))} tabs`, value: ['hide'] }] : []),
      { label: 'Sort tabs by container', value: ['sort'] }, { label: 'Add a container…', value: ['add'] }, { label: 'Edit containers…', value: ['edit'] }] });
    if (!v) return;
    const [what, arg] = v;
    if (what === 'new') return openNew(arg);
    if (what === 'reopen') { const to = await pickContainer('Reopen this page in', { except: cur, none: !!cur }); return to && reopen([tab.id], to); }
    if (what === 'unassign') return ask('assign', site, null);
    if (what === 'assign') {
      const to = await pickContainer(`Always open ${host} in`, { temp: false }); if (!to) return;
      await ask('assign', host.replace(/^www\./, ''), to);
      return to === cur || reopen([tab.id], to);
    }
    if (what === 'hide') return ask('hide', cur);
    if (what === 'sort') return ask('sort', VM.windowId);
    if (what === 'add') return createFlow();
    const id = await pickContainer('Edit which container?', { temp: false });
    if (id) return editFlow(id);
  }
  const openMain = () => run(main);

  VM.add('tab', async ctx => {
    const ids = ctx.tabIds || [], cur = view.tabs[ctx.tabId], here = cur && byId(cur);
    if (!view.ready || !view.list.length) return [];
    const to = v => () => reopen(ids, v);
    return [{ label: here ? `Container: ${label(here)}` : 'Reopen in Container', items: [
      ...(here ? [{ label: 'No container', run: to('none') }] : []),
      ...view.list.filter(c => c.id !== cur).map(c => ({ label: label(c), run: to(c.id) })),
      { label: '⏳ New temporary container', run: to('temp') },
      ...(here ? [{ separator: true }, { label: `Hide ${label(here)} tabs`, run: () => run(() => ask('hide', cur)) }] : [])] }];
  });
  VM.shortcut('alt+shift+c', openMain);
  for (let n = 1; n <= 9; n++) VM.shortcut(`alt+shift+${n}`, () => { const c = view.list[n - 1]; if (c) openNew(c.id); });
  (window.ModCommandsQueue ||= []).push({ id: 'containers', label: 'Containers', toolbar: true, run: openMain,
    icon: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 28 28" fill="none" stroke="currentColor" stroke-width="1.6"><rect x="6.5" y="6.5" width="6" height="6" rx="1.2"/><rect x="15.5" y="6.5" width="6" height="6" rx="1.2"/><rect x="6.5" y="15.5" width="6" height="6" rx="1.2"/><path d="M18.5 15.3v6.4M15.3 18.5h6.4"/></svg>' });
  (window.ModDoctorQueue ||= []).push({ mod: 'Containers', apis: ['vivaldi.utilities.osCrypt', 'vivaldi.utilities.osDecrypt'] });

  window.Containers = { ask, get view() { return view; }, get leading() { return !!engine; }, get _debug() { return engine?._debug; } };
})();
