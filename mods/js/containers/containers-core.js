// Containers, pure logic: cookies per container and the header rules made from them. No chrome.* calls, so
// test-core.mjs runs it in Node. Loads before Containers.js (file order).
(() => {
  'use strict';
  const DOCS = ['main_frame', 'sub_frame'];
  const TYPES = [...DOCS, 'stylesheet', 'script', 'image', 'font', 'object', 'xmlhttprequest', 'ping', 'csp_report', 'media', 'websocket', 'webtransport', 'webbundle', 'other'];
  const SUB = TYPES.filter(t => t !== 'main_frame');
  const BLOCK = 1e6; // above every cookie rule
  const BASE = 3; // above the helper's start-up guard (1) and what lifts it (2)
  const MAX_VALUE = 4096, MAX_PER_DOMAIN = 180; // Chromium's own limits

  const IP = /^(\d{1,3}(\.\d{1,3}){3}|\[.*\])$/;
  const trusted = host => host === 'localhost' || host.endsWith('.localhost') || /^127\./.test(host);
  const within = (host, domain) => host === domain || (!IP.test(host) && host.endsWith('.' + domain));
  // shortcut: a rule of thumb for "co.uk"-like suffixes, use a public suffix list if a site is judged wrong.
  const isSuffix = d => {
    const l = d.split('.');
    return l.length === 1 ? d !== 'localhost' : l.length === 2 && l[1].length === 2 && /^(com?|net|org|gov|edu|mil|ac|or|ne|go|gob|nom|ltd|plc|sch)$/.test(l[0]);
  };
  const siteOf = host => {
    if (IP.test(host)) return host;
    const l = host.split('.');
    return l.slice(isSuffix(l.slice(-2).join('.')) ? -3 : -2).join('.');
  };

  // One Set-Cookie line (or document.cookie write) from `url` -> cookie, or null if a browser would refuse it.
  function parse(line, url, { now = Date.now(), js = false } = {}) {
    const u = new URL(url), host = u.hostname, secure = u.protocol === 'https:' || trusted(host);
    const [pair, ...attrs] = String(line).split(';');
    const eq = pair.indexOf('=');
    const name = eq < 0 ? '' : pair.slice(0, eq).trim(), value = pair.slice(eq + 1).trim();
    if (!name && !value || /[\x00-\x1f\x7f]/.test(name + value) || name.length + value.length > MAX_VALUE) return null;
    const dir = u.pathname.slice(0, u.pathname.lastIndexOf('/')) || '/';
    const c = { name, value, domain: host, hostOnly: true, path: dir, secure: false, httpOnly: false, sameSite: '', expires: null, created: now };
    let maxAge = null, explicitPath = false;
    for (const a of attrs) {
      const i = a.indexOf('='), k = (i < 0 ? a : a.slice(0, i)).trim().toLowerCase(), v = i < 0 ? '' : a.slice(i + 1).trim();
      if (k === 'domain' && v) {
        const d = v.replace(/^\./, '').toLowerCase();
        if (!within(host, d)) return null;
        if (isSuffix(d)) { if (d !== host) return null; } else { c.domain = d; c.hostOnly = IP.test(host); }
      } else if (k === 'path') { c.path = v.startsWith('/') ? v : dir; explicitPath = v.startsWith('/'); }
      else if (k === 'secure') c.secure = true;
      else if (k === 'httponly') c.httpOnly = true;
      else if (k === 'samesite') c.sameSite = /^(strict|lax|none)$/i.test(v) ? v.toLowerCase() : '';
      else if (k === 'max-age' && /^-?\d+$/.test(v)) maxAge = +v;
      else if (k === 'expires' && !Number.isNaN(Date.parse(v))) c.expires = Date.parse(v);
    }
    if (maxAge !== null) c.expires = now + maxAge * 1000;
    if (js && c.httpOnly || c.secure && !secure || c.sameSite === 'none' && !c.secure) return null;
    if (/^__secure-/i.test(name) && !c.secure) return null;
    if (/^__host-/i.test(name) && !(c.secure && c.hostOnly && explicitPath && c.path === '/')) return null;
    if (c.path.length > 1) c.path = c.path.replace(/\/+$/, '') || '/';
    if (/[*^|]|[^\x21-\x7e]/.test(c.path)) c.path = '/'; // can't be written as a rule filter
    return c;
  }

  // Adds, replaces or (when expired) removes a cookie. Returns the new list. Page scripts can't touch HttpOnly ones.
  function put(list, c, { now = Date.now(), js = false } = {}) {
    const same = x => x.name === c.name && x.domain === c.domain && x.path === c.path && x.hostOnly === c.hostOnly;
    if (js && list.some(x => same(x) && x.httpOnly)) return list;
    const rest = list.filter(x => !same(x) && (x.expires === null || x.expires > now));
    if (c.expires !== null && c.expires <= now) return rest;
    const peers = rest.filter(x => x.domain === c.domain);
    if (peers.length >= MAX_PER_DOMAIN) rest.splice(rest.indexOf(peers[0]), 1);
    return [...rest, c];
  }

  const pathOk = (path, want) => want === '/' || path === want || path.startsWith(want + '/');
  // SameSite: 'same' site; 'cross' = subresource or frame of another site; 'post' = form sent here from another site.
  const siteOk = { same: () => true, cross: c => c.sameSite === 'none', post: c => c.sameSite === 'none' || c.sameSite === '' };
  // `sub` = asking for some subdomain of host, so host-only cookies don't count.
  const matching = (list, { host, path = '/', secure = true, ctx = 'same', js = false, sub = false, now = Date.now() }) => list
    .filter(c => (c.hostOnly ? !sub && c.domain === host : within(host, c.domain)) && pathOk(path, c.path)
      && (secure || !c.secure || trusted(host)) && (c.expires === null || c.expires > now) && !(js && c.httpOnly) && siteOk[ctx](c))
    .sort((a, b) => b.path.length - a.path.length);
  const header = (list, q) => matching(list, q).map(c => (c.name ? `${c.name}=${c.value}` : c.value)).join('; ');
  const forUrl = (list, url, q = {}) => {
    const u = new URL(url);
    return matching(list, { host: u.hostname, path: u.pathname, secure: u.protocol === 'https:', ...q });
  };
  const headerFor = (list, url, q) => forUrl(list, url, q).map(c => (c.name ? `${c.name}=${c.value}` : c.value)).join('; ');

  // Server-Timing is the one thing a page script can read synchronously before the page's own scripts run.
  const state = (p, c) => [{ header: 'server-timing', operation: 'set', value: `vct;desc="${encodeURIComponent(JSON.stringify({ p, c }))}"` },
    { header: 'timing-allow-origin', operation: 'remove' }];
  const cookieOp = v => (v ? { header: 'cookie', operation: 'set', value: v } : { header: 'cookie', operation: 'remove' });

  // Header rules for one container's tabs. The most specific rule wins, by priority.
  function rulesFor({ tabIds, cookies, prefix }, now = Date.now()) {
    if (!tabIds.length) return [];
    const out = [];
    const add = (priority, condition, action) => out.push({ priority, condition: { tabIds, resourceTypes: TYPES, ...condition }, action: { type: 'modifyHeaders', ...action } });
    // Nothing known about the site: no cookies out, none into the real jar.
    add(BASE, {}, { requestHeaders: [cookieOp('')], responseHeaders: [{ header: 'set-cookie', operation: 'remove' }] });
    add(BASE, { resourceTypes: DOCS }, { responseHeaders: state(prefix, '') });
    // The HTTP cache is shared by all tabs: don't let a page or API answer cached for another login be used here.
    add(BASE, { resourceTypes: [...DOCS, 'xmlhttprequest'] }, { requestHeaders: [{ header: 'cache-control', operation: 'set', value: 'no-cache' }] });
    // Hold a redirect that sets a cookie: Containers.js follows it once the new cookie is in the rules.
    add(BASE, { resourceTypes: ['main_frame'], responseHeaders: [{ header: 'set-cookie' }] }, { responseHeaders: [{ header: 'location', operation: 'remove' }] });
    // Tells the page script to wait for the new cookie before the page goes on.
    add(BASE, { resourceTypes: ['xmlhttprequest'], responseHeaders: [{ header: 'set-cookie' }] }, { responseHeaders: [{ header: 'x-vct', operation: 'set', value: '1' }] });

    const live = cookies.filter(c => c.expires === null || c.expires > now);
    const scopes = new Map();
    for (const c of live) scopes.set(`${c.hostOnly}|${c.domain}`, { exact: c.hostOnly, host: c.domain });
    // An exact host also needs its own rule when only a parent's cookies carry a path the parent rule would miss: the
    // parent rule covers that, since paths are taken from every cookie that reaches the scope.
    for (const { exact, host } of scopes.values()) {
      const q = { host, sub: !exact, now };
      const reach = live.filter(c => (c.hostOnly ? exact && c.domain === host : within(host, c.domain)));
      const paths = [...new Set(['/', ...reach.map(c => c.path)])].sort((a, b) => a.length - b.length);
      for (const path of paths) {
        const base = 100 + host.split('.').length * 1000 + (exact ? 500 : 0) + Math.min(path === '/' ? 0 : path.split('/').length - 1, 40) * 10;
        const tail = path === '/' ? '^' : `*${path}^`;
        const variants = exact
          ? [[0, true, `|https://${host}${tail}`], [0, true, `|wss://${host}${tail}`], [0, false, `|http://${host}${tail}`]]
          : [[0, true, path === '/' ? undefined : `||${host}*${path}^`], [1, false, path === '/' ? '|http:' : `|http:*${path}^`]];
        for (const [bump, secure, urlFilter] of variants) {
          const ws = urlFilter?.startsWith('|wss:');
          const cond = { requestDomains: [host], ...(urlFilter ? { urlFilter } : {}) };
          const h = ctx => header(live, { ...q, path, secure, ctx }), j = ctx => header(live, { ...q, path, secure, ctx, js: true });
          const [all, cross, post, jsAll, jsCross] = [h('same'), h('cross'), h('post'), j('same'), j('cross')];
          const p = base + bump;
          add(p, { ...cond, ...(ws ? { resourceTypes: ['websocket'] } : {}) }, { requestHeaders: [cookieOp(all)] });
          if (cross !== all) add(p + 2, { ...cond, resourceTypes: ws ? ['websocket'] : SUB, domainType: 'thirdParty' }, { requestHeaders: [cookieOp(cross)] });
          if (ws) continue;
          if (post !== all) add(p + 4, { ...cond, resourceTypes: ['main_frame'], domainType: 'thirdParty', excludedRequestMethods: ['get', 'head', 'options'] }, { requestHeaders: [cookieOp(post)] });
          add(p, { ...cond, resourceTypes: DOCS }, { responseHeaders: state(prefix, jsAll) });
          if (jsCross !== jsAll) add(p + 2, { ...cond, resourceTypes: ['sub_frame'], domainType: 'thirdParty' }, { responseHeaders: state(prefix, jsCross) });
        }
      }
    }
    return out;
  }

  // Pages that must not load where they are: Containers.js sees the block and puts them where they belong.
  function blockRules({ sites = {}, tabsOf, exempt = {}, limited = [], known = [], hosts = [], closed = [] }) {
    const out = [{ priority: 2, condition: { resourceTypes: ['main_frame'] }, action: { type: 'allow' } }], block = condition => out.push({ priority: BLOCK, condition: { resourceTypes: ['main_frame'], ...condition }, action: { type: 'block' } });
    const all = Object.keys(sites);
    for (const host of all) {
      const inner = all.filter(h => h !== host && within(h, host)); // the closer site decides
      const ok = [...tabsOf(sites[host].id), ...Object.keys(exempt).filter(t => exempt[t].includes(host)).map(Number)];
      block({ requestDomains: [host], ...(inner.length ? { excludedRequestDomains: inner } : {}), ...(ok.length ? { excludedTabIds: ok } : {}) });
    }
    for (const id of limited) {
      const tabIds = tabsOf(id), mine = all.filter(h => sites[h].id === id);
      if (tabIds.length && mine.length) block({ tabIds, excludedRequestDomains: mine });
    }
    // A tab nobody has placed yet, opened by a site that is open in a container.
    if (hosts.length) block({ initiatorDomains: hosts, excludedTabIds: known });
    // The same for sites of closed container tabs, which may be coming back.
    if (closed.length) block({ requestDomains: closed, excludedTabIds: known });
    return out;
  }

  const siteFor = (sites, host) => Object.keys(sites).filter(h => within(host, h)).sort((a, b) => b.length - a.length)[0];

  // Proxies are browser-wide, so a container's proxy goes by its assigned sites. null = none needed.
  function pac(containers, sites) {
    const rows = Object.keys(sites).sort((a, b) => b.length - a.length)
      .map(h => [h, containers.find(c => c.id === sites[h].id)?.proxy]).filter(([, p]) => p);
    return rows.length ? `function FindProxyForURL(u,h){var r=${JSON.stringify(rows)};for(var i=0;i<r.length;i++)if(h===r[i][0]||dnsDomainIs(h,'.'+r[i][0]))return r[i][1];return 'DIRECT'}` : null;
  }
  const PROXY = /^(http|https|socks4|socks5):\/\/([\w.-]+|\[[0-9a-f:]+\]):(\d{1,5})$/i;
  const proxyToPac = s => { const m = PROXY.exec(s.trim()); return m && +m[3] < 65536 ? `${{ http: 'PROXY', https: 'HTTPS', socks4: 'SOCKS', socks5: 'SOCKS5' }[m[1].toLowerCase()]} ${m[2]}:${m[3]}` : null; };

  globalThis.ContainersCore = { parse, put, forUrl, headerFor, rulesFor, blockRules, siteFor, siteOf, within, pac, proxyToPac };
})();
