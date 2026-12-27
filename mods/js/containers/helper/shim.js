// Page script (main world, before the page's own scripts). Does nothing in ordinary tabs. In a container tab it
// gives the page that container's document.cookie and its own part of the site's storage.
// It keeps logins apart; it is not a wall against a hostile page.
(function install(window, inherited) {
  'use strict';
  const HOOK = Symbol.for('vivaldi.containers');
  if (window[HOOK]) return;
  const { document, location, performance, navigator, Document, Window, Storage, StorageEvent, IDBDatabase, BroadcastChannel } = window;
  const MARK = '__vct_'; // every container prefix starts with this
  let box = inherited || { p: '', jar: new Map(), doc: document };
  const on = () => box.p;

  const fill = c => new Map(c.split('; ').filter(Boolean).map(kv => { const i = kv.indexOf('='); return i < 0 ? ['', kv] : [kv.slice(0, i), kv.slice(i + 1)]; }));
  const swc = window.ServiceWorkerContainer?.prototype;
  const realController = swc && Object.getOwnPropertyDescriptor(swc, 'controller')?.get;
  // Containers.js calls this with new cookies. Tells it whether a service worker, shared by all tabs, runs this page.
  const update = s => {
    box.p = s.p; box.jar = fill(s.c);
    try { return !!realController?.call(navigator.serviceWorker); } catch { return false; }
  };

  const timing = !inherited && performance.getEntriesByType('navigation')[0]?.serverTiming?.find(e => e.name === 'vct');
  if (timing) { try { update(JSON.parse(decodeURIComponent(timing.description))); } catch {} }
  else if (!inherited && !/^https?:$/.test(location.protocol)) {
    // about:blank, srcdoc and blob: pages belong to the page that made them: share its state.
    for (const w of [window.parent !== window && window.parent, window.opener]) {
      try { const b = w && w[HOOK]?.box; if (b) { box = b; break; } } catch {}
    }
  }
  Object.defineProperty(window, HOOK, { value: { box, update } });

  const define = (o, k, value) => { try { Object.defineProperty(o, k, { value, configurable: true, writable: true }); } catch {} };
  const wrap = (proto, k, make) => { const f = proto?.[k]; if (typeof f === 'function') define(proto, k, make(f)); };

  // ---- cookies ----
  const dc = Object.getOwnPropertyDescriptor(Document.prototype, 'cookie');
  Object.defineProperty(Document.prototype, 'cookie', {
    configurable: true, enumerable: true,
    get() { return on() ? [...box.jar].map(([k, v]) => (k ? `${k}=${v}` : v)).join('; ') : dc.get.call(this); },
    set(s) {
      if (!on()) return dc.set.call(this, s);
      s = String(s);
      const pair = s.split(';')[0], i = pair.indexOf('='), k = i < 0 ? '' : pair.slice(0, i).trim();
      const age = /;\s*max-age\s*=\s*(-?\d+)/i.exec(s), exp = /;\s*expires\s*=\s*([^;]+)/i.exec(s), path = /;\s*path\s*=\s*(\/[^;]*)/i.exec(s)?.[1].trim();
      if (age ? +age[1] <= 0 : exp && Date.parse(exp[1]) <= Date.now()) box.jar.delete(k);
      else if (!path || location.pathname.startsWith(path)) box.jar.set(k, pair.slice(i + 1).trim()); // the mod sends the final word
      box.doc.dispatchEvent(new CustomEvent('__vct_cookie', { detail: s }));
      holdNext();
    },
  });
  // The Cookie Store API talks to the browser's real cookies: hide it, so sites use document.cookie.
  const cs = Object.getOwnPropertyDescriptor(window, 'cookieStore') || Object.getOwnPropertyDescriptor(Window.prototype, 'cookieStore');
  if (cs?.get) { try { Object.defineProperty(window, 'cookieStore', { configurable: true, get: () => (on() ? undefined : cs.get.call(window)) }); } catch {} }

  // ---- localStorage and sessionStorage: same storage, keys prefixed per container ----
  const views = new WeakMap();
  const view = real => {
    const p = box.p, hit = views.get(real);
    if (hit?.p === p) return hit.v;
    const keys = () => { const out = []; for (let i = 0; i < real.length; i++) { const k = real.key(i); if (k.startsWith(p)) out.push(k.slice(p.length)); } return out; };
    const api = Object.assign(Object.create(Storage.prototype), {});
    const own = {
      getItem: k => real.getItem(p + k), setItem: (k, v) => real.setItem(p + k, String(v)), removeItem: k => real.removeItem(p + k),
      clear: () => keys().forEach(k => real.removeItem(p + k)), key: i => keys()[i] ?? null,
    };
    const v = new Proxy(api, {
      get: (t, k) => (k === 'length' ? keys().length : typeof k === 'symbol' ? Reflect.get(t, k, real) : own[k] ?? real.getItem(p + k) ?? (k in Object.prototype ? Object.prototype[k] : undefined)),
      set: (t, k, val) => (own.setItem(String(k), val), true),
      deleteProperty: (t, k) => (own.removeItem(String(k)), true),
      has: (t, k) => k in t || typeof k === 'string' && real.getItem(p + k) !== null,
      ownKeys: () => keys(),
      getOwnPropertyDescriptor: (t, k) => { const x = typeof k === 'string' ? real.getItem(p + k) : null; return x === null ? undefined : { value: x, writable: true, enumerable: true, configurable: true }; },
    });
    views.set(real, { p, v });
    return v;
  };
  for (const name of ['localStorage', 'sessionStorage']) {
    const d = Object.getOwnPropertyDescriptor(window, name) || Object.getOwnPropertyDescriptor(Window.prototype, name);
    if (d?.get) { try { Object.defineProperty(window, name, { configurable: true, enumerable: true, get: () => { const r = d.get.call(window); return on() ? view(r) : r; } }); } catch {} }
  }
  // An ordinary tab signing out often clears localStorage: leave the containers' keys alone.
  wrap(Storage.prototype, 'clear', clear => function () {
    const keys = Array.from({ length: this.length }, (_, i) => this.key(i));
    if (!keys.some(k => k.startsWith(MARK))) return clear.call(this);
    for (const k of keys) if (!k.startsWith(MARK)) this.removeItem(k);
  });
  window.addEventListener('storage', e => {
    if (!e.isTrusted) return;
    const p = on();
    if (e.key === null || !e.key.startsWith(MARK) && !p) return;
    e.stopImmediatePropagation();
    if (!p || !e.key.startsWith(p)) return;
    window.dispatchEvent(new StorageEvent('storage', { key: e.key.slice(p.length), oldValue: e.oldValue, newValue: e.newValue, url: e.url }));
  }, true);

  // ---- things found by name: databases, caches, channels, locks, shared workers ----
  const n = name => on() + String(name);
  const mine = name => (on() ? name.startsWith(box.p) : !name.startsWith(MARK));
  const bare = name => (on() ? name.slice(box.p.length) : name);
  const idb = window.IDBFactory?.prototype;
  wrap(idb, 'open', f => function (name, ...r) { return f.call(this, n(name), ...r); });
  wrap(idb, 'deleteDatabase', f => function (name) { return f.call(this, n(name)); });
  wrap(idb, 'databases', f => async function () { return (await f.call(this)).filter(d => mine(d.name)).map(d => ({ ...d, name: bare(d.name) })); });
  const dbName = window.IDBDatabase && Object.getOwnPropertyDescriptor(IDBDatabase.prototype, 'name');
  if (dbName) Object.defineProperty(IDBDatabase.prototype, 'name', { ...dbName, get() { return bare(dbName.get.call(this)); } });
  const cache = window.CacheStorage?.prototype;
  if (cache) {
    const { open, keys, match } = cache;
    for (const k of ['open', 'has', 'delete']) wrap(cache, k, f => function (name) { return f.call(this, n(name)); });
    define(cache, 'keys', async function () { return (await keys.call(this)).filter(mine).map(bare); });
    define(cache, 'match', async function (req, opts) {
      if (opts?.cacheName !== undefined) return match.call(this, req, { ...opts, cacheName: n(opts.cacheName) });
      for (const name of (await keys.call(this)).filter(mine)) { const r = await (await open.call(this, name)).match(req, opts); if (r) return r; }
    });
  }
  const named = (key, prefixArgs) => {
    const Real = window[key];
    if (typeof Real === 'function') define(window, key, new Proxy(Real, { construct: (t, args, nt) => Reflect.construct(t, on() ? prefixArgs(args) : args, nt) }));
  };
  named('BroadcastChannel', ([name]) => [n(name)]);
  named('SharedWorker', ([url, o]) => [url, typeof o === 'object' && o ? { ...o, name: n(o.name ?? '') } : n(o ?? '')]);
  const chName = window.BroadcastChannel && Object.getOwnPropertyDescriptor(BroadcastChannel.prototype, 'name');
  if (chName) Object.defineProperty(BroadcastChannel.prototype, 'name', { ...chName, get() { return bare(chName.get.call(this)); } });
  wrap(window.LockManager?.prototype, 'request', f => function (name, ...r) { return f.call(this, n(name), ...r); });

  // ---- service workers: one per site for all tabs, and their requests belong to no tab, so none in containers ----
  if (swc) {
    const refuse = () => Promise.reject(new DOMException('Service workers are off in container tabs', 'SecurityError'));
    wrap(swc, 'register', f => function (...a) { return on() ? refuse() : f.apply(this, a); });
    wrap(swc, 'getRegistration', f => function (...a) { return on() ? Promise.resolve(undefined) : f.apply(this, a); });
    wrap(swc, 'getRegistrations', f => function () { return on() ? Promise.resolve([]) : f.call(this); });
    if (realController) Object.defineProperty(swc, 'controller', { configurable: true, enumerable: true, get() { return on() ? null : realController.call(this); } });
  }

  // ---- a new frame can be used before its page script has run: set it up on first touch ----
  const frame = window.HTMLIFrameElement?.prototype;
  for (const k of ['contentWindow', 'contentDocument']) {
    const d = frame && Object.getOwnPropertyDescriptor(frame, k);
    if (d?.get) Object.defineProperty(frame, k, { ...d, get() {
      const got = d.get.call(this);
      if (on() && got) { try { const w = k === 'contentWindow' ? got : got.defaultView; if (w && !w[HOOK] && w.location.href === 'about:blank') install(w, box); } catch {} } // throws for other sites
      return got;
    } });
  }

  // ---- timing: a cookie set by one request must be in the rules before the page sends the next ----
  const pause = ms => new Promise(r => setTimeout(r, ms));
  // Asks the mod to answer once the rules hold everything it has seen. The limit is for when it can't answer.
  const settled = () => Promise.race([pause(300), new Promise(r => {
    const id = Math.random(), heard = e => { if (e.detail !== id) return; box.doc.removeEventListener('__vct_settled', heard); r(); };
    box.doc.addEventListener('__vct_settled', heard);
    box.doc.dispatchEvent(new CustomEvent('__vct_settle', { detail: id }));
  })]);
  wrap(window, 'fetch', f => async function (...a) {
    const r = await f.apply(this, a);
    if (on()) { if (r.headers.has('x-vct')) await settled(); else if (r.type === 'cors' || r.type === 'opaque') await pause(8); }
    return r;
  });
  // XHR events can't be held back, so hold the next request instead.
  let hold = null;
  function holdNext() { const h = hold = settled().then(() => { if (hold === h) hold = null; }); }
  // A page that sets a cookie and moves on at once: leave when the cookie is ready.
  window.navigation?.addEventListener('navigate', e => {
    if (!on() || !hold || !e.cancelable || e.hashChange || e.formData || e.downloadRequest !== null || e.destination.sameDocument || !/^https?:/.test(e.destination.url)) return;
    e.preventDefault(); e.stopImmediatePropagation();
    const { navigationType: type, destination: { url } } = e;
    hold.then(() => (type === 'reload' ? location.reload() : type === 'replace' ? location.replace(url) : location.assign(url)));
  });
  const xhr = window.XMLHttpRequest?.prototype;
  const sync = new WeakSet();
  wrap(xhr, 'open', f => function (m, u, async = true, ...r) { if (async) sync.delete(this); else sync.add(this); return f.call(this, m, u, async, ...r); });
  wrap(xhr, 'send', send => function (body) {
    if (!on()) return send.call(this, body);
    this.addEventListener('readystatechange', () => { if (this.readyState === 2 && /^x-vct:/im.test(this.getAllResponseHeaders())) holdNext(); });
    if (!hold || sync.has(this)) return send.call(this, body);
    hold.then(() => { if (this.readyState === 1) send.call(this, body); });
  });
})(window);
