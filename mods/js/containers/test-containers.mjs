// Live test for Containers against the sandbox Vivaldi. SANDBOX ONLY: it closes tabs and resets the mod's storage.
//   VH_EXT=mods/js/containers/helper node tools/harness/vh.mjs launch <new empty folder>
//   VH_EXT=mods/js/containers/helper node mods/js/containers/test-containers.mjs <that folder> [parts]
import http from 'node:http';
import { page, check, finish, inject } from '../vivid-menu/test-helpers.mjs';
import { readFileSync } from 'node:fs';
import { attach, evaluate, launch, list, stop } from '../../../tools/harness/vh.mjs';

const P = 7899, A = `http://127.0.0.1:${P}`, B = `http://localhost:${P}`; // two different sites
const seen = [];
const server = http.createServer((q, r) => {
  const u = new URL(q.url, 'http://' + q.headers.host), p = u.pathname, v = u.searchParams.get('v');
  let body = '';
  q.on('data', d => { body += d; });
  q.on('end', () => {
    seen.push({ host: q.headers.host, path: p, query: u.search, cookie: q.headers.cookie || '', method: q.method, dest: q.headers['sec-fetch-dest'] });
    const go = (to, code = 302, ...set) => { r.writeHead(code, { location: to, 'set-cookie': set }); r.end(); };
    const html = (s, h = {}) => { r.writeHead(200, { 'content-type': 'text/html', ...h }); r.end(`<!doctype html><title>${p}</title>${s}`); };
    if (p === '/login') return go('/hop', 302, `sid=${v}; HttpOnly; Path=/`, `vis=${v}; Path=/`);
    if (p === '/hop') return go('/me#done', 302, 'hop=1; Path=/');
    if (p === '/post307') return go('/echo', 307, 'p307=1; Path=/');
    if (p === '/echo') return html(`<pre id=c>${q.method} ${body} | ${q.headers.cookie || ''}</pre>`);
    if (p === '/api') { r.writeHead(200, { 'access-control-allow-origin': '*' }); return r.end(q.headers.cookie || ''); }
    if (p === '/set') { r.writeHead(200, { 'set-cookie': `f=${v}; Path=/`, 'content-type': 'text/plain' }); return r.end('ok'); }
    if (p === '/w.js') { r.writeHead(200, { 'content-type': 'text/javascript' }); return r.end('self.onfetch=e=>{if(e.request.mode==="navigate")e.respondWith(fetch(e.request.url,{credentials:"include"}))};self.oninstall=()=>skipWaiting();self.onactivate=e=>e.waitUntil(clients.claim())'); }
    if (p === '/early') return html('<script>window.early=document.cookie;window.earlyLS=localStorage.getItem("k")</script>');
    if (p === '/frame') return html(`<iframe src="${B}/me"></iframe><img src="${B}/api?img">`);
    if (p === '/links') return html(`<a id=blank href="/me" target=_blank rel=noopener>x</a><a id=other href="${B}/me" target=_blank>y</a>`);
    html(`<pre id=c>${q.headers.cookie || ''}</pre>`);
  });
}).listen(P);

const setup = async () => {
  await inject('containers/containers-core.js', 'containers/Containers.js', 'mod-commands/ModCommands.js');
  await evaluate(`(async () => {
    const sleep = ms => new Promise(r => setTimeout(r, ms));
    for (let i = 0; i < 100 && !Containers.view.ready; i++) await sleep(50);
    const done = async id => { for (let i = 0, ok = 0; i < 100 && ok < 3; i++) { await sleep(60); const t = await chrome.tabs.get(id).catch(() => null); ok = t?.status === 'complete' && !t.pendingUrl ? ok + 1 : 0; } await sleep(120); };
    const js = async (id, code) => { const w = document.querySelector('webview[tab_id="' + id + '"]'); if (!w) return 'no webview'; const s = document.createElement('script');
      return (await chrome.scripting.executeScript({ target: { tabId: id }, world: 'MAIN', args: [code], func: c => new Promise(r => { const k = '__r' + Math.random(); window[k] = r; const s = document.createElement('script'); s.textContent = '(async()=>{try{window["' + k + '"](await (async()=>{' + c + '})())}catch(e){window["' + k + '"]("ERR "+e)}})()'; document.documentElement.append(s); }) }))[0].result; };
    window.__c = { sleep, done, js, open: async (c, url) => { const id = c ? await Containers.ask('open', c, { url, windowId: VividMenu.windowId }) : (await chrome.tabs.create({ url })).id; await done(id); return id; },
      go: async (id, url) => { await chrome.tabs.update(id, { url }); await done(id); }, text: id => js(id, 'return document.querySelector("#c")?.textContent'), url: async id => (await chrome.tabs.get(id)).url };
    return Containers.view.ready;
  })()`);
};
const only = process.argv[3]?.split(','); // part numbers, e.g. 1,3 (part 1 makes the tabs the others use)
const part = async (name, fn) => { if (only && !only.includes(name.split(' ')[0])) return; console.log('\n' + name); try { await fn(); } catch (e) { check(name, false, e.message); } };

await setup();
check('the helper answers', (await evaluate('Containers.view.ready')));

let ids;
await part('1 isolation', async () => {
  ids = await page(async (A) => {
    const plain = await __c.open(null, A + '/login?v=plain');
    const one = await __c.open('c1', A + '/login?v=one'), two = await __c.open('c2', A + '/login?v=two');
    const out = { plain, one, two, first: [await __c.text(plain), await __c.text(one), await __c.text(two)], hash: await __c.url(one) };
    for (const t of [plain, one, two]) await __c.go(t, A + '/me?again');
    out.again = [await __c.text(plain), await __c.text(one), await __c.text(two)];
    out.dc = [await __c.js(plain, 'return document.cookie'), await __c.js(one, 'return document.cookie'), await __c.js(two, 'return document.cookie')];
    out.real = (await chrome.cookies.getAll({ domain: '127.0.0.1' })).map(c => c.name + '=' + c.value).sort().join();
    return out;
  }, A);
  const want = ['plain', 'one', 'two'].map(v => `sid=${v}; vis=${v}; hop=1`);
  check('three logins at once, through two redirects that set cookies', JSON.stringify(ids.first) === JSON.stringify(want), ids.first);
  check('the redirect keeps its #hash', ids.hash.endsWith('/me#done'), ids.hash);
  check('each stays signed in on the next page', JSON.stringify(ids.again) === JSON.stringify(want), ids.again);
  check('document.cookie shows its own cookies, not HttpOnly ones', ids.dc.join('|') === ['plain', 'one', 'two'].map(v => `vis=${v}; hop=1`).join('|'), ids.dc);
  check("the browser's own cookies are untouched", ids.real === 'hop=1,sid=plain,vis=plain', ids.real);
});

await part('2 page storage', async () => {
  const r = await page(async (A, { plain, one, two }) => {
    const set = v => `document.cookie='js=${v}; path=/';localStorage.k='${v}';sessionStorage.setItem('k','${v}');await new Promise((r,j)=>{const q=indexedDB.open('db');q.onupgradeneeded=()=>q.result.createObjectStore('s');q.onsuccess=()=>{const t=q.result.transaction('s','readwrite');t.objectStore('s').put('${v}','k');t.oncomplete=()=>{q.result.close();r()}};q.onerror=j});await (await caches.open('c')).put('/x',new Response('${v}'));return 1`;
    const get = `return [document.cookie.match(/js=(\\w+)/)?.[1],localStorage.k,localStorage.length,Object.keys(localStorage).join(),sessionStorage.k,await new Promise(r=>{const q=indexedDB.open('db');q.onsuccess=()=>{const g=q.result.transaction('s').objectStore('s').get('k');g.onsuccess=()=>{q.result.close();r(g.result)}}}),await (await caches.match('/x')).text(),(await indexedDB.databases()).map(d=>d.name).join(),(await caches.keys()).join()].join()`;
    const T = [[plain, 'p'], [one, 'o'], [two, 't']], out = {};
    for (const [t, v] of T) await __c.js(t, set(v));
    out.same = []; for (const [t] of T) out.same.push(await __c.js(t, get));
    out.plainKeys = await __c.js(plain, 'return Object.keys(localStorage)');
    await __c.js(plain, 'localStorage.clear();return 1');
    out.afterClear = await __c.js(one, 'return localStorage.k');
    await __c.go(one, A + '/early'); await __c.go(plain, A + '/early');
    out.early = await __c.js(one, 'return early+"/"+earlyLS'); out.earlyPlain = await __c.js(plain, 'return early+"/"+earlyLS');
    await __c.go(one, A + '/me'); out.sent = await __c.text(one);
    // one container's channel must not reach another
    await __c.js(two, 'window.got=[];new BroadcastChannel("x").onmessage=e=>got.push(e.data);return 1'); await __c.js(one, 'new BroadcastChannel("x").postMessage("hi");return 1');
    await __c.sleep(200); out.got = await __c.js(two, 'return got.length');
    out.blank = await __c.js(one, 'const f=document.createElement("iframe");document.body.append(f);return f.contentWindow.localStorage.k+"/"+f.contentDocument.cookie.includes("js=o")');
    return out;
  }, A, ids);
  check('localStorage, sessionStorage, IndexedDB, caches and script cookies are apart', r.same.every((s, i) => s === `${'pot'[i]},${'pot'[i]},${i ? 1 : r.plainKeys.length},${i ? 'k' : r.plainKeys.join()},${'pot'[i]},${'pot'[i]},${'pot'[i]},db,c`), r.same);
  check('clearing localStorage in a normal tab spares the containers', r.afterClear === 'o', r);
  check("the page's first script already sees its own cookies and storage", /js=o/.test(r.early) && r.early.endsWith('/o'), r.early);
  check('a script cookie is sent with the next page', /js=o/.test(r.sent), r.sent);
  check('BroadcastChannel stays inside a container', r.got === 0, r.got);
  check('about:blank frames share the page\'s container', r.blank === 'o/true', r.blank);
});

await part('3 timing', async () => {
  const r = await page(async (A, { one }) => {
    await __c.go(one, A + '/me');
    let t = Date.now();
    const f = await __c.js(one, 'let m=0;for(let i=0;i<30;i++){await fetch("/set?v="+i);if(!(await (await fetch("/api")).text()).includes("f="+i))m++}return m');
    const fMs = Date.now() - t; t = Date.now();
    const x = await __c.js(one, `const q=u=>new Promise(r=>{const x=new XMLHttpRequest();x.open('GET',u);x.onload=()=>r(x.responseText);x.send()});let m=0;for(let i=100;i<130;i++){await q('/set?v='+i);if(!(await q('/api')).includes('f='+i))m++}return m`);
    return { f, x, fMs, xMs: Date.now() - t };
  }, A, ids);
  console.log(`      30 cookie-setting fetches ${r.fMs} ms, XHRs ${r.xMs} ms`);
  r.nav = await page(async (A, { one }) => {
    let miss = 0;
    for (let i = 200; i < 212; i++) { __c.js(one, `document.cookie='n=${i};path=/';location.href='/me?${i}';return 1`).catch(() => {}); await __c.sleep(150); await __c.done(one); if (!(await __c.text(one)).includes('n=' + i)) miss++; }
    return miss;
  }, A, ids);
  r.red = await page(async (A, { one }) => {
    let miss = 0;
    for (let i = 300; i < 312; i++) { await __c.go(one, A + '/login?v=r' + i); if (!(await __c.text(one)).includes('sid=r' + i)) miss++; }
    return miss;
  }, A, ids);
  check('fetch after a fetch that set a cookie: 0 of 30 missed', r.f === 0, r);
  check('the same with XMLHttpRequest: 0 of 30 missed', r.x === 0, r);
  check('page change right after document.cookie: 0 of 12 missed', r.nav === 0, r);
  check('redirect that sets a cookie: 0 of 12 missed', r.red === 0, r);
  const post = await page(async (A, { one }) => { await __c.go(one, A + '/me'); __c.js(one, 'const f=document.createElement("form");f.method="post";f.action="/post307";f.innerHTML="<input name=q value=7>";document.body.append(f);f.submit();return 1').catch(() => {}); await __c.sleep(600); await __c.done(one); return __c.text(one); }, A, ids);
  check('a 307 redirect repeats the form', /^POST q=7 \|.*p307=1/.test(post || ''), post);
});

await part('4 other sites, new tabs, service worker', async () => {
  const r = await page(async (A, B, { plain, one }) => {
    const out = {};
    await __c.go(plain, B + '/login?v=plainB');
    await __c.go(one, A + '/frame');
    const frames = async t => (await chrome.scripting.executeScript({ target: { tabId: t, allFrames: true }, func: () => document.querySelector('#c')?.textContent }))[1]?.result;
    out.frame = await frames(one);
    await __c.go(plain, A + '/me');
    out.swPlain = await __c.js(plain, 'await navigator.serviceWorker.register("/w.js");await navigator.serviceWorker.ready;return 1');
    await __c.go(plain, A + '/login?v=plain2'); await __c.go(plain, A + '/me');
    await __c.go(one, A + '/me'); await __c.sleep(500); await __c.done(one);
    out.sw = await __c.text(one);
    out.swReg = await __c.js(one, 'return navigator.serviceWorker.register("/w.js").then(()=>"registered",e=>e.name)');
    await __c.js(plain, 'for(const r of await navigator.serviceWorker.getRegistrations())await r.unregister();return 1');
    return out;
  }, A, B, ids);
  await page(async (A, { one }) => { await __c.go(one, A + '/links'); window.before = new Set((await chrome.tabs.query({})).map(t => t.id)); }, A, ids);
  const from = seen.length;
  for (const id of ['blank', 'other']) await evaluate(`document.querySelector('#${id}').click()`, '/links'); // with a user gesture, or the popup blocker stops it
  r.kids = await page(async () => {
    await __c.sleep(700);
    const kids = (await chrome.tabs.query({})).filter(t => !before.has(t.id)), out = [];
    for (const t of kids) { await __c.done(t.id); out.push([(await chrome.tabs.get(t.id)).url, Containers._debug.tabs.get(t.id), await __c.text(t.id)]); }
    await chrome.tabs.remove(kids.map(t => t.id));
    return out;
  });
  check("a third-party frame doesn't get the browser's login", !/plainB/.test(r.frame || ''), r.frame);
  check('links to a new tab stay in the container', r.kids.length === 2 && r.kids.every(k => k[1] === 'c1'), r.kids);
  check('and never sent the normal login', r.kids.every(k => k[2] !== null) && !seen.slice(from).some(s => /plain/.test(s.cookie)), seen.slice(from));
  check("a normal tab's service worker doesn't answer for the container", /sid=r\d+/.test(r.sw) && !/plain/.test(r.sw), r.sw);
  check('service workers are refused in containers', r.swReg === 'SecurityError', r.swReg);
});

await part('6 menus, colours, pickers', async () => {
  const r = await page(async (A, { plain }) => {
    const { menuFor, names, run, wrapper, answerPicker, sleep } = __t, out = {};
    await __c.go(plain, A + '/me'); await chrome.tabs.update(plain, { active: true }); await sleep(300);
    const menu = await menuFor(wrapper(plain));
    out.menu = names(menu);
    await run(menu, '💼 Work'); await __c.done(plain);
    out.moved = [Containers.view.tabs[plain], await __c.url(plain), await __c.text(plain)];
    out.shadow = getComputedStyle((await wrapper(plain)).querySelector('.tab')).boxShadow;
    out.chip = getComputedStyle(document.querySelector('.UrlBar-AddressField'), '::after').content;
    await run(await menuFor(wrapper(plain)), 'No container'); await __c.done(plain);
    out.back = [Containers.view.tabs[plain] ?? null, await __c.text(plain)];
    const step = async text => { await answerPicker(text); await sleep(150); };
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'C', code: 'KeyC', altKey: true, shiftKey: true, bubbles: true }));
    await step('Add a container'); await step('Testing "x" \\'); await step('Purple'); await step('🧪'); await sleep(300);
    const c = Containers.view.list.at(-1); out.made = c;
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'C', code: 'KeyC', altKey: true, shiftKey: true, bubbles: true }));
    await step('Edit containers'); await step('Testing'); await step('Rename'); await step('Lab'); await sleep(300);
    out.renamed = Containers.view.list.at(-1).name;
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'C', code: 'KeyC', altKey: true, shiftKey: true, bubbles: true }));
    await step('Edit containers'); await step('Lab'); await step('Delete'); await step('Delete the container'); await sleep(300);
    out.gone = !Containers.view.list.some(x => x.id === c.id);
    return out;
  }, A, ids);
  check('the tab menu lists the containers', JSON.stringify(r.menu).includes('Reopen in Container') && JSON.stringify(r.menu).includes('💰 Banking'), r.menu);
  check('reopening in a container keeps the page and changes the login', r.moved[0] === 'c2' && r.moved[1].endsWith('/me') && !/plain|keep/.test(r.moved[2]), r.moved);
  check('the tab shows the colour and the address bar the name', /255, 159, 0/.test(r.shadow) && /Work/.test(r.chip), [r.shadow, r.chip]);
  check('"No container" brings the normal login back', r.back[0] === null && /plain|keep/.test(r.back[1]), r.back);
  check('add, rename and delete through the picker', r.made?.name === 'Testing "x" \\' && r.made.color === 'purple' && r.renamed === 'Lab' && r.gone, r);
});

await part('7 always open, ask first, limits', async () => {
  const mark = seen.length;
  const r = await page(async (A, B, { plain }) => {
    const { answerPicker, sleep } = __t, out = {}, D = Containers._debug;
    await Containers.ask('assign', 'localhost', 'c2');
    const ask = async (choice) => { chrome.tabs.update(plain, { url: B + '/me?asked' }); await answerPicker(choice); await sleep(300); await __c.done(plain); };
    await ask('Stay in'); out.stay = [D.tabs.get(plain) ?? null, await __c.url(plain)];
    const other = await __c.open(null, A + '/me');
    chrome.tabs.update(other, { url: B + '/me?once' }); await answerPicker('Open in'); await sleep(300); await __c.done(other);
    out.once = [D.tabs.get(other), await __c.url(other), D.S.sites.localhost.ask];
    const third = await __c.open(null, A + '/me');
    chrome.tabs.update(third, { url: B + '/me?always' }); await answerPicker('Always'); await sleep(300); await __c.done(third);
    const fourth = (await chrome.tabs.create({ url: B + '/me?direct' })).id; await sleep(500); await __c.done(fourth);
    out.always = [D.tabs.get(third), D.tabs.get(fourth), await __c.url(fourth)];
    await Containers.ask('edit', 'c2', { limited: true });
    chrome.tabs.update(fourth, { url: A + '/me?limit' }); await sleep(500); await __c.done(fourth);
    out.limit = [D.tabs.get(fourth) ?? null, await __c.url(fourth)];
    await Containers.ask('edit', 'c2', { limited: false }); await Containers.ask('assign', 'localhost', null);
    await chrome.tabs.remove([other, third, fourth]);
    return out;
  }, A, B, ids);
  check('"stay" opens it where it was', r.stay[0] === null && r.stay[1].endsWith('?asked'), r.stay);
  check('"open in" moves the tab to the container', r.once[0] === 'c2' && r.once[1].endsWith('?once') && r.once[2] === true, r.once);
  check('"always" stops asking, for new tabs too', r.always.join() === `c2,c2,${B}/me?direct`, r.always);
  check('and the site got no request from outside the container', !seen.slice(mark).some(s => s.host.startsWith('localhost') && /plainB/.test(s.cookie) && s.path === '/me' && s.query !== '?asked'), seen.slice(mark));
  check('a limited container sends other sites outside', r.limit[0] === null && r.limit[1].endsWith('?limit'), r.limit);
});

await part('8 temporary, hide, sort, clear, proxy', async () => {
  const r = await page(async (A, { plain, one, two }) => {
    const { sleep } = __t, out = {}, D = Containers._debug;
    const tmp = await Containers.ask('temp'), t = await __c.open(tmp.id, A + '/login?v=tmp');
    out.temp = await __c.text(t); await chrome.tabs.remove(t); await sleep(400);
    out.reaped = !D.S.list.some(c => c.id === tmp.id) && !D.jars[tmp.id];
    await __c.go(two, A + '/login?v=two');
    await Containers.ask('hide', 'c2'); await sleep(400);
    out.hidden = [await chrome.tabs.get(two).then(() => 1, () => 0), Containers.view.hidden.c2];
    await Containers.ask('show', 'c2', VividMenu.windowId); await sleep(500);
    const back = Number(Object.keys(Containers.view.tabs).find(k => Containers.view.tabs[k] === 'c2')); await __c.done(back);
    out.shown = await __c.text(back);
    const last = await __c.open('c1', A + '/me');
    const s1 = await __t.mk('https://example.com/s1'), s2 = await __t.mk('https://example.com/s2'); await VividMenu.moveToStack([s1, s2], { title: 'Kept' });
    const place = async () => JSON.stringify((await chrome.tabs.query({ windowId: VividMenu.windowId })).map(t => [t.id, VividMenu.ext(t).group || 0, VividMenu.ext(t).workspaceId || 0]).sort((a, b) => a[0] - b[0]));
    const was = await place();
    await Containers.ask('sort', VividMenu.windowId); await sleep(500);
    out.kept = was === await place(); await chrome.tabs.remove([s1, s2]);
    out.order = (await chrome.tabs.query({ windowId: VividMenu.windowId })).sort((a, b) => a.index - b.index).filter(t => !VividMenu.ext(t).panelId).map(t => D.tabs.get(t.id) || '-');
    await __c.js(back, 'localStorage.k="secret";return 1');
    await Containers.ask('clear', 'c2'); await __c.done(back); out.cleared = [await __c.text(back), await __c.js(back, 'return localStorage.k ?? "none"')];
    out.others = await __c.text(last);
    const proxy = () => new Promise(r => chrome.proxy.settings.get({}, v => r([v.value.mode, v.value.pacScript?.data?.includes('SOCKS5 127.0.0.1:9') || false])));
    await Containers.ask('assign', 'example.test', 'c2'); await Containers.ask('edit', 'c2', { proxy: 'SOCKS5 127.0.0.1:9' });
    out.proxyOn = await proxy(); await Containers.ask('edit', 'c2', { proxy: undefined }); out.proxyOff = await proxy(); await Containers.ask('assign', 'example.test', null);
    return out;
  }, A, ids);
  check('a temporary container works and goes with its last tab', /sid=tmp/.test(r.temp) && r.reaped, r);
  check('hide closes its tabs, show brings them back signed in', r.hidden[0] === 0 && r.hidden[1].length === 1 && /sid=two/.test(r.shown), [r.hidden, r.shown]);
  check('sort groups tabs by container, others last', r.order.join().replace(/(c1,)+(c2,)+(-,?)+/, '') === '' && r.kept, [r.order, r.kept]);
  check('clear signs out only that container', r.cleared[0] === '' && r.cleared[1] === 'none' && /sid=/.test(r.others), [r.cleared, r.others]);
  check('a proxy is set for its sites and given back', r.proxyOn[1] && !r.proxyOff[1], [r.proxyOn, r.proxyOff]);
});

await part('9 two windows, helper switched off', async () => {
  const first = await page(async A => { const w = await chrome.windows.create({ url: A + '/me' }); await __t.sleep(2500); return w.id; }, A);
  const read = f => readFileSync(new URL(`../${f}`, import.meta.url), 'utf8');
  let c;
  for (const t of (await list()).filter(t => t.url.includes('window.html'))) { const x = await attach(t); if ((await x.send('Runtime.evaluate', { expression: 'window.vivaldiWindowId', returnByValue: true })).result.value === first) c = x; else x.close(); }
  const there = async e => { const r = await c.send('Runtime.evaluate', { expression: e, awaitPromise: true, returnByValue: true }); if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description); return r.result.value; };
  await there(['vivid-menu/VividMenu.js', 'containers/containers-core.js', 'containers/Containers.js'].map(read).join(';\n') + ';1');
  const w2 = await there(`(async () => { const s = ms => new Promise(r => setTimeout(r, ms)); await s(500); const id = await Containers.ask('open', 'c1', { url: '${A}/me?w2', windowId: ${first} }); await s(900);
    return { leading: Containers.leading, tab: Containers.view.tabs[id], win: (await chrome.tabs.get(id)).windowId === ${first}, bar: getComputedStyle(document.querySelector('.tab-wrapper[data-id="tab-' + id + '"] .tab')).boxShadow }; })()`);
  check('a second window uses the first one\'s containers', !w2.leading && w2.tab === 'c1' && w2.win && /55, 173, 255/.test(w2.bar), w2);
  await there(`void chrome.windows.remove(${first})`); c.close(); await new Promise(r => setTimeout(r, 1000));
  const off = await page(async A => {

    const t = await __c.open('c1', A + '/me'), H = 'illeoamodbhddblibclnnolelbpllgai', flip = v => new Promise(r => chrome.management.setEnabled(H, v, () => r(chrome.runtime.lastError?.message)));
    const err = await flip(false); await __t.sleep(700);
    const out = { err, url: await __c.url(t), ready: Containers.view.ready, refused: await Containers.ask('open', 'c1', { url: A + '/me' }).then(() => 'opened', () => 'refused') };
    await flip(true); await __t.sleep(1500);
    const t2 = await __c.open('c1', A + '/me').catch(e => 0); out.again = t2 && await __c.text(t2);
    return out;
  }, A);
  check('without the helper container tabs are emptied and none open', off.url === 'about:blank' && !off.ready && off.refused === 'refused', off);
  check('and it recovers when the helper is back', /sid=/.test(off.again || ''), off);
});

const dir = process.argv[2];
if (dir) await part('5 restart', async () => {
  const before = await page(async (A, { one, plain }) => { await __c.go(plain, A + '/login?v=keep'); await __c.go(one, A + '/login?v=stay'); await chrome.tabs.update(one, { active: true }); await __c.sleep(1200);
    return { jar: JSON.stringify((await chrome.storage.local.get('containersJars')).containersJars) }; }, A, ids);
  check('the saved cookies are encrypted', before.jar.length > 50 && !before.jar.includes('stay'), before.jar.slice(0, 80));
  await stop();
  seen.length = 0;
  await launch({ profile: dir });
  await setup();
  const after = await page(async () => { await __c.sleep(1500); const [t] = await chrome.tabs.query({ active: true, windowId: VividMenu.windowId }); await __c.done(t.id); return { url: t.url, c: Containers._debug.tabs.get(t.id), text: await __c.text(t.id), tabs: (await chrome.tabs.query({})).map(t => t.url) }; });
  check('after a restart the tab is back in its container, signed in', after.c === 'c1' && /sid=stay/.test(after.text), after);
  check('and it was never loaded with the normal login', !seen.some(s => /sid=keep/.test(s.cookie)), seen);
});
await part('10 reopen a closed tab', async () => {
  const n = seen.length;
  const r = await page(async (A, { plain }) => {
    await __c.go(plain, A + '/login?v=plain'); const t = await __c.open('c1', A + '/login?v=back'); await __c.go(t, A + '/me?closed'); await __t.sleep(1500);
    await chrome.tabs.remove(t); await __t.sleep(800);
    await new Promise(r => chrome.sessions.restore(r)); await __t.sleep(1200);
    const x = (await chrome.tabs.query({})).find(x => x.url.endsWith('?closed')); if (!x) return 'not restored';
    await __c.done(x.id); return { c: Containers._debug.tabs.get(x.id), text: await __c.text(x.id) };
  }, A, ids);
  check('it returns to its container, signed in', r.c === 'c1' && /sid=back/.test(r.text), r);
  check('without one request using the normal login', !seen.slice(n).some(s => s.query === '?closed' && /plain/.test(s.cookie)), seen.slice(n).filter(s => s.query === '?closed'));
});
await part('11 page-link menu, leader closes', async () => {
  const sw = await attach((await list()).find(t => t.type === 'service_worker' && t.url.includes('illeoamodbhddblibclnnolelbpllgai')));
  const items = (await sw.send('Runtime.evaluate', { expression: `Promise.all(['c:c1','c:c4','c:temp'].map(i => chrome.contextMenus.update(i, {}).then(() => 1, () => 0)))`, awaitPromise: true, returnByValue: true })).result.value;
  // Loading the helper by hand makes the mod send the menu twice at once.
  const errors = [];
  sw.on('Log.entryAdded', e => errors.push(e.entry.text)); sw.on('Runtime.exceptionThrown', e => errors.push(e.exceptionDetails.text));
  await sw.send('Log.enable'); await sw.send('Runtime.enable'); errors.length = 0;
  await evaluate(`Promise.all([1, 2, 3].map(() => chrome.runtime.sendMessage('illeoamodbhddblibclnnolelbpllgai', { call: 'menu', title: 'Open Link in Container', items: ['c1', 'c4', 'temp'].map(id => ({ id, title: id })) })))`);
  await new Promise(r => setTimeout(r, 300));
  check('menu updates sent at the same moment cause no errors', !errors.length, errors);
  const n = seen.length;
  await sw.send('Runtime.evaluate', { expression: `chrome.contextMenus.onClicked.dispatch({ menuItemId: 'c:c1', linkUrl: '${A}/me?menu' }, { id: 1, windowId: ${await evaluate('VividMenu.windowId')} })` });
  sw.close();
  await new Promise(r => setTimeout(r, 1200));
  check('the page menu has the containers and opens links in them', items?.join() === '1,1,1' && seen.slice(n).some(s => s.query === '?menu' && /sid=/.test(s.cookie) && !/plain/.test(s.cookie)), [items, seen.slice(n)]);
  // The leading window closes: the other one takes over with the same tabs and cookies.
  const w = await page(async A => { const x = await chrome.windows.create({ url: A + '/me' }); await __t.sleep(2500); return x.id; }, A);
  const read = f => readFileSync(new URL(`../${f}`, import.meta.url), 'utf8');
  for (const t of (await list()).filter(t => t.url.includes('window.html'))) {
    const c = await attach(t), ev = async e => (await c.send('Runtime.evaluate', { expression: e, awaitPromise: true, returnByValue: true })).result.value;
    if (await ev('window.vivaldiWindowId') !== w) { c.close(); continue; }
    await ev(['vivid-menu/VividMenu.js', 'containers/containers-core.js', 'containers/Containers.js'].map(read).join(';\n') + ';1');
    const r = await ev(`(async () => { const s = ms => new Promise(r => setTimeout(r, ms)); await s(500); const id = await Containers.ask('open', 'c1', { url: '${A}/me?lead', windowId: ${w} }); await s(800);
      for (const x of await chrome.windows.getAll()) if (x.id !== ${w}) await chrome.windows.remove(x.id);
      await s(1500); await chrome.tabs.update(id, { url: '${A}/me?after' }); await s(900);
      return { leading: Containers.leading, tab: Containers.view.tabs[id], text: (await chrome.scripting.executeScript({ target: { tabId: id }, func: () => document.body.innerText }))[0].result }; })()`);
    check('when the leading window closes, another takes over', r?.leading && r.tab === 'c1' && /sid=/.test(r.text) && !/plain/.test(r.text), r);
    c.close();
    break; // the list is out of date now
  }
});
server.close();
finish();
