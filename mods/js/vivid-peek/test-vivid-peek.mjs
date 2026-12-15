// Live test for Vivid Peek's hidden tabs against the harness Vivaldi (node tools/harness/vh.mjs launch first).
// Checks that a closed peek leaves nothing behind: no Undo toast, no closed-tab entries, no "Restored workspace".
// SANDBOX ONLY: it closes tabs, empties the closed-tabs list and restarts the harness browser.
// Run: node mods/js/vivid-peek/test-vivid-peek.mjs
import { createServer } from 'node:http';
import { readFileSync } from 'node:fs';
import { connect, launch, status } from '../../../tools/harness/vh.mjs';

const STASH = 4242424242;
let c = await connect();
const sleep = ms => new Promise(r => setTimeout(r, ms));
const ev = async expr => {
  const r = await c.send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
  if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
  return r.result.value;
};
const until = async (fn, ms = 6000) => { for (const end = Date.now() + ms; ;) { const v = await fn(); if (v || Date.now() > end) return v; await sleep(150); } };
const file = p => readFileSync(new URL(p, import.meta.url), 'utf8');
const results = [];
const ok = (name, pass, detail = '') => results.push({ name, pass: !!pass, detail });
const click = async ([x, y]) => { for (const type of ['mousePressed', 'mouseReleased']) await c.send('Input.dispatchMouseEvent', { type, x, y, button: 'left', clickCount: 1 }); };

// Loads the repo's copies unless the patcher already put these mods in this Vivaldi.
const loadMods = async () => {
  await sleep(1500);
  if (!(await ev(`!!window.ArcPeekDebug`))) {
    for (const [name, p] of [['VModToast', '../vivid-toast/VividToast.js'], ['VividMenu', '../vivid-menu/VividMenu.js'], ['VividAI', '../vivid-ai/VividAI.js'], ['', '../undo-toast/UndoToast.js'], ['', './VividPeek.js']])
      if (!name || !(await ev(`!!window.${name}`))) await ev(file(p) + '\n;1');
  } else console.log('Testing the installed copies of the mods, not the files in this repo.');
  if (!(await until(() => ev(`!!window.ArcPeekDebug`)))) throw new Error('VividPeek did not start');
  await sleep(1500);
};
const restart = async () => { // a real browser restart, so Vivaldi restores the session
  const { mode, profile } = await status();
  c.close();
  await launch({ mode, profile, restart: true });
  c = await connect();
  await loadMods();
};

const tabs = () => ev(`chrome.tabs.query({}).then(ts => ts.map(t => ({ id: t.id, url: t.url || t.pendingUrl, viv: JSON.parse(t.vivExtData || '{}') })))`);
const has = async s => (await tabs()).some(t => t.url?.includes(s));
const open = (url, extra = {}) => ev(`new Promise(r => chrome.tabs.create(${JSON.stringify({ url, active: false, ...extra })}, t => r(t.id)))`);
const closeTab = id => ev(`new Promise(r => chrome.tabs.remove(${id}, () => r(1)))`);
const closedUrls = () => ev(`new Promise(r => chrome.sessions.getRecentlyClosed({}, s => r(s.filter(e => e.tab).map(e => e.tab.url))))`);
const listed = () => ev(`vivaldi.prefs.get('vivaldi.workspaces.list').then(p => ((Array.isArray(p) ? p : p?.value) || []).some(w => w.id === ${STASH}))`);
const toast = () => ev(`(() => { const t = [...document.querySelectorAll('.vmod-toast')].find(t => t._vmodToastId === 'undo-toast');
  if (!t) return null; const b = t.querySelector('.vmod-toast-action').getBoundingClientRect();
  return { text: t.querySelector('.vmod-toast-message').textContent, btn: [Math.round(b.x + b.width / 2), Math.round(b.y + b.height / 2)] }; })()`);
const toastGone = () => until(async () => !(await toast()), 9000);
const openPeek = async url => {
  await ev(`ArcPeekDebug.openPeek(${JSON.stringify(url)}, false), 1`);
  if (!(await until(() => ev(`[...ArcPeekDebug.webviews.values()].some(d => d.relatedTabId && d.parallelTabId && d.openingState === 'finished')`), 12000))) throw new Error(`peek did not open: ${url}`);
  await sleep(800);
};
const peekId = `[...ArcPeekDebug.webviews.keys()][0]`;
const closePeek = async () => {
  await ev(`ArcPeekDebug.closeLastPeek().then(() => 1)`);
  await until(() => ev(`ArcPeekDebug.webviews.size === 0`));
  await sleep(1000);
};
const workspaceMenu = async () => {
  const at = await ev(`(() => { const r = document.querySelector('.workspace-popup button').getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; })()`);
  await click(at);
  await sleep(1000);
};

try {
  await loadMods();
  await ev(`new Promise(r => { vivaldi.utilities.clearAllRecentlyClosedSessions(); setTimeout(r, 300, 1); })`);
  await open('https://example.com/?source', { active: true });
  await sleep(2500);

  // 1. Closing a peek leaves no trace
  await openPeek('https://example.org/?peek1');
  const peekTabs = (await tabs()).filter(t => t.url?.includes('peek1'));
  ok('a peek has its runtime tab and a marked preload', peekTabs.length === 2 && peekTabs.some(t => t.viv.arcPeekRuntime) && peekTabs.some(t => t.viv.arcPeekPreload), JSON.stringify(peekTabs));
  await closePeek();
  ok('no toast after closing a peek', !(await toast()), JSON.stringify(await toast()));
  ok('peek tabs are gone', !(await has('peek1')));
  ok('peek tabs are not in closed tabs', !(await closedUrls()).some(u => u.includes('peek1')), JSON.stringify(await closedUrls()));

  // 2. Undo after closing a tab and then a peek brings back the tab
  const real = await open('https://example.net/?real');
  await sleep(1500);
  await openPeek('https://example.org/?peek2');
  await closeTab(real);
  await sleep(600);
  await closePeek();
  let t = await toast();
  ok('toast counts only the real tab', t && !/2 tabs|3 tabs/.test(t.text), JSON.stringify(t));
  if (t) await click(t.btn);
  ok('undo brings back the real tab', await until(() => has('?real')));
  ok('undo does not bring back the peek', !(await has('peek2')));
  await toastGone();

  // 3. A peek opened as a tab is a normal tab
  await openPeek('https://example.org/?peek3');
  await ev(`ArcPeekDebug.openNewTab(${peekId}, true).then(() => 1)`);
  await sleep(1500);
  let mine = (await tabs()).filter(x => x.url?.includes('peek3'));
  ok('open in new tab leaves one unmarked tab outside the stash workspace', mine.length === 1 && !mine[0].viv.arcPeekPreload && mine[0].viv.workspaceId !== STASH, JSON.stringify(mine));
  ok('no toast while opening it', !(await toast()), JSON.stringify(await toast()));
  if (mine[0]) await closeTab(mine[0].id);
  t = await until(toast, 2000);
  ok('closing that tab shows the toast', t);
  if (t) await click(t.btn);
  ok('and undo reopens it', await until(() => has('peek3')));
  await toastGone();

  // A page that rewrites its URL when it gets focus, as the Chrome Web Store does, must not be focused again for that
  const focusServer = createServer((req, res) => res.writeHead(200, { 'content-type': 'text/html' }).end(
    '<!doctype html><title>0</title><script>let n = 0; addEventListener("focus", () => { document.title = ++n; history.replaceState(n, ""); });</script>'));
  await new Promise(r => focusServer.listen(0, '127.0.0.1', r));
  await openPeek(`http://127.0.0.1:${focusServer.address().port}/?focus`);
  await sleep(3000);
  const focused = Number(await ev(`chrome.tabs.get([...ArcPeekDebug.webviews.values()][0].relatedTabId).then(t => t.title)`));
  ok('a page that rewrites its URL on focus is not focused in a loop', focused > 0 && focused < 10, `focused ${focused} times`);
  await closePeek();
  focusServer.closeAllConnections();
  focusServer.close();

  // 4. The workspace Vivaldi's menu makes during a peek goes away with the peek
  await openPeek('https://example.org/?peek4');
  await workspaceMenu();
  ok('(Vivaldi adds "Restored workspace" when its menu opens during a peek)', await listed());
  await c.send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
  await closePeek();
  ok('it is removed when the peek closes', await until(async () => !(await listed()), 3000));
  await openPeek('https://example.org/?peek4b');
  await workspaceMenu();
  await ev(`ArcPeekDebug.disposePeek(${peekId}, { animated: false }).then(() => 1)`);
  ok('also with the menu still open', await until(async () => !(await listed()), 3000));
  await sleep(1000);
  ok('and it is not made again', !(await listed()));
  await workspaceMenu();
  await sleep(500);

  // 5. A tab the user put in that workspace is never closed
  await open('https://example.net/?kept', { workspaceId: STASH });
  await sleep(1000);
  if (!(await listed())) { await workspaceMenu(); if (!(await listed())) await workspaceMenu(); }
  ok('(workspace listed, with a user tab in it)', await listed());
  await ev(`document.body.click(), 1`);
  await openPeek('https://example.org/?peek5');
  await closePeek();
  ok('user tab survives closing a peek', (await has('?kept')) && (await listed()));
  await restart();
  ok('user tab survives the startup sweep', (await has('?kept')) && (await listed()));
  await closeTab((await tabs()).find(t => t.url?.includes('?kept')).id); // ids change in a restart
  await sleep(600);
  await restart();
  ok('the empty workspace is removed at startup', await until(async () => !(await listed()), 3000));

  // 6. A peek left open by a closing browser is swept at startup
  await openPeek('https://example.org/?peek6');
  await restart();
  ok('leftover peek tabs are swept at startup', await until(async () => !(await has('peek6')), 3000));
  ok('and are not in closed tabs', !(await closedUrls()).some(u => u.includes('peek6')), JSON.stringify(await closedUrls()));
} catch (e) { ok('the test ran to the end', false, e.stack); }
c.close();

for (const r of results) console.log(`${r.pass ? 'PASS' : 'FAIL'}  ${r.name}${!r.pass && r.detail ? `  (${r.detail})` : ''}`);
process.exit(results.every(r => r.pass) ? 0 : 1);
