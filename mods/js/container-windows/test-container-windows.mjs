// Live test for Container Windows. SANDBOX ONLY: use a new, empty folder, it creates and deletes profiles.
// Usage: node tools/harness/vh.mjs launch <new empty folder>, then node test-container-windows.mjs
import http from 'node:http';
import { readFileSync } from 'node:fs';
import { check, finish } from '../vivid-menu/test-helpers.mjs';
import { attach, list } from '../../../tools/harness/vh.mjs';

const A = 'http://127.0.0.1:7897', sleep = ms => new Promise(r => setTimeout(r, ms));
const server = http.createServer((q, r) => { r.writeHead(200, { 'content-type': 'text/html' }); r.end(`<title>t</title>${q.headers.cookie || 'none'}`); }).listen(7897);
const read = f => readFileSync(new URL(`../${f}`, import.meta.url), 'utf8');
const mod = ['vivid-menu/VividMenu.js', 'container-windows/ContainerWindows.js'].map(read).join(';\n') + ';1';
const ev = async (c, e) => { const r = await c.send('Runtime.evaluate', { expression: e, awaitPromise: true, returnByValue: true, userGesture: true }); if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text); return r.result.value; };
const windows = async () => (await list()).filter(t => t.url.includes('window.html'));
const waitFor = async fn => { for (let i = 0; i < 50; i++) { const v = await fn(); if (v) return v; await sleep(200); } };
const type = text => `(async () => { for (let i = 0; i < 60 && !document.querySelector('.vm-pick-input'); i++) await new Promise(r => setTimeout(r, 50)); const i = document.querySelector('.vm-pick-input'); i.value = ${JSON.stringify(text)}; i.dispatchEvent(new Event('input')); i.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })); })()`;

const [first] = await windows(), main = await attach(first);
await ev(main, mod);
await ev(main, `chrome.cookies.set({ url: '${A}', name: 'who', value: 'main' }).then(() => chrome.tabs.create({ url: '${A}/page' })).then(t => { window.tab = t.id; return new Promise(r => setTimeout(r, 700)); })`);
// Right-click the tab, run the menu item by name.
const item = name => ev(main, `(async () => { const hub = chrome.extension.getViews().find(v => v.location.pathname.endsWith('/main.html')).__vividMenuHub, el = document.querySelector('.tab-wrapper[data-id="tab-' + tab + '"]');
  el.addEventListener('contextmenu', e => e.stopPropagation(), { once: true }); el.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true }));
  const find = ns => { for (const n of ns) { if (n.item?.name === ${JSON.stringify(name)}) return n; const c = n.children && find(n.children); if (c) return c; } };
  const n = find(await hub.builders.get(window.vivaldiWindowId)()); if (!n) return 'no item'; void VividMenu._actions.get(n.item.id)(); return 'ok'; })()`);
check('the tab menu offers a new container window', await item('New container window…') === 'ok');
await ev(main, type('Work'));
const second = await waitFor(async () => (await windows()).find(t => t.id !== first.id));
check('a window opens for it', !!second);
await sleep(1200);
const work = await attach(second);
await ev(work, mod); // installed mods load by themselves; here it is injected
const tabsOf = c => ev(c, `chrome.tabs.query({}).then(ts => ts.map(t => t.url || t.pendingUrl))`);
check('the tab moved there', !!await waitFor(async () => (await tabsOf(work)).includes(A + '/page')), await tabsOf(work));
check('and left the first window', !!await waitFor(async () => !(await tabsOf(main)).includes(A + '/page')), await tabsOf(main));
const text = await ev(work, `chrome.tabs.query({}).then(ts => ts.find(t => t.url === '${A}/page')).then(t => chrome.scripting.executeScript({ target: { tabId: t.id }, func: () => document.body.innerText })).then(r => r[0].result)`);
check('without the first window\'s login', text === 'none', text);
const name = await ev(main, `ContainerWindows.all().then(a => a.map(c => [c.name, c.windowId]))`);
check('its name stays readable', name.length === 1 && name[0][0] === 'Work' && name[0][1] > 0, name);
await ev(main, `chrome.tabs.create({ url: '${A}/two' }).then(t => { window.tab = t.id; return new Promise(r => setTimeout(r, 700)); })`);
check('an open container window is listed', await item('Work') === 'ok');
check('and takes a second tab', !!await waitFor(async () => (await tabsOf(work)).includes(A + '/two')), await tabsOf(work));
work.close();
await ev(main, `void ContainerWindows.menu()`); await ev(main, type('Delete Work')); await sleep(300); await ev(main, type('Delete everything'));
check('deleting removes it and closes its window', !!await waitFor(async () => !(await ev(main, 'ContainerWindows.all()')).length && (await windows()).length === 1), (await windows()).length);
server.close();
finish();
