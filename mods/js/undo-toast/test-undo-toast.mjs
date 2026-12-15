// Live test for Undo Toast against the harness Vivaldi (node tools/harness/vh.mjs launch first).
// Loads VividToast, VividMenu (to build a stack) and UndoToast if they aren't there yet.
// Run: node mods/js/undo-toast/test-undo-toast.mjs
import { readFileSync } from 'node:fs';
import { connect } from '../../../tools/harness/vh.mjs';

const c = await connect();
const sleep = ms => new Promise(r => setTimeout(r, ms));
const ev = async expr => {
  const r = await c.send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
  if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
  return r.result.value;
};
const file = p => readFileSync(new URL(p, import.meta.url), 'utf8');
const click = async ([x, y]) => {
  for (const type of ['mousePressed', 'mouseReleased']) await c.send('Input.dispatchMouseEvent', { type, x, y, button: 'left', clickCount: 1 });
};
const results = [];
const ok = (name, pass, detail = '') => results.push({ name, pass, detail });

if (!(await ev('typeof window.VModToast'))?.includes('object')) {
  await ev(`(() => { const s = document.createElement('style'); s.textContent = ${JSON.stringify(file('../vivid-toast/VividToast.css'))}; document.head.append(s); })()`);
  await ev(file('../vivid-toast/VividToast.js'));
}
if (!(await ev('typeof window.VividMenu?.moveToStack')).includes('function')) await ev(file('../vivid-menu/VividMenu.js'));
if (!(await ev('!!window.__undoToastLoaded'))) await ev(file('./UndoToast.js') + ';window.__undoToastLoaded = true');

const open = urls => ev(`Promise.all(${JSON.stringify(urls)}.map(url => new Promise(r => chrome.tabs.create({ url, active: false }, t => r(t.id)))))`);
const urlsOpen = () => ev(`new Promise(r => chrome.tabs.query({ currentWindow: true }, ts => r(ts.map(t => t.url || t.pendingUrl))))`);
const toastState = () => ev(`(() => { const t = [...document.querySelectorAll('.vmod-toast')].find(t => t._vmodToastId === 'undo-toast');
  if (!t) return null; const b = t.querySelector('.vmod-toast-action').getBoundingClientRect();
  return { text: t.querySelector('.vmod-toast-message').textContent, bar: !!t.querySelector('.undo-toast-bar'), btn: [Math.round(b.x + b.width / 2), Math.round(b.y + b.height / 2)] }; })()`);
const waitGone = async () => { for (let i = 0; i < 20 && (await toastState()); i++) await sleep(100); };

// 1. One tab
const [one] = await open(['https://example.com/?ut=single']);
await sleep(1500);
await ev(`new Promise(r => chrome.tabs.remove(${one}, r))`);
await sleep(700);
let t = await toastState();
ok('toast after closing a tab', !!t && t.bar, JSON.stringify(t?.text));
if (t) { await click(t.btn); await sleep(1500); }
ok('undo reopens the tab', (await urlsOpen()).some(u => u?.includes('ut=single')));
await waitGone();

// 2. A stack, closed in one go
const ids = await open(['https://example.com/?ut=s1', 'https://example.org/?ut=s2', 'https://example.net/?ut=s3']);
await sleep(1500);
await ev(`VividMenu.moveToStack(${JSON.stringify(ids)}, { title: 'Undo test' })`);
await sleep(1000);
const order = () => urlsOpen().then(us => us.filter(u => /ut=s\d/.test(u || '')).map(u => u.match(/ut=(s\d)/)[1]).join());
const orderBefore = await order();
await ev(`new Promise(r => chrome.tabs.remove(${JSON.stringify(ids)}, r))`);
await sleep(900);
t = await toastState();
ok('one toast for the whole stack', t?.text.includes('Undo test') && t.text.includes('3 tabs'), JSON.stringify(t?.text));
if (t) { await click(t.btn); await sleep(2500); }
const back = (await urlsOpen()).filter(u => /ut=s\d/.test(u || ''));
ok('undo reopens all three, in their order', back.length === 3 && (await order()) === orderBefore, `${orderBefore} -> ${await order()}`);
const stacked = await ev(`new Promise(r => chrome.tabs.query({ currentWindow: true }, ts => r(ts.filter(t => /ut=s\\d/.test(t.url || t.pendingUrl || '')).map(t => { try { return JSON.parse(t.vivExtData).group || null; } catch { return null; } }))))`);
ok('restored tabs are back in one stack', stacked.length === 3 && stacked[0] && stacked.every(g => g === stacked[0]), JSON.stringify(stacked));
await waitGone();

// 3. Tabs a mod opened for itself (window.VModInternalTabs) are ignored
const [own, own2, mine] = await open(['https://example.com/?ut=own', 'https://example.com/?ut=own2', 'https://example.org/?ut=mine']);
await sleep(1500);
await ev(`(window.VModInternalTabs ||= new Set()).add(${own}).add(${own2}), 1`);
await ev(`new Promise(r => chrome.tabs.remove(${own}, r))`);
await sleep(900);
ok('no toast for a mod\'s own tab', !(await toastState()), JSON.stringify((await toastState())?.text));
await ev(`new Promise(r => chrome.tabs.remove(${JSON.stringify([own2, mine])}, r))`);
await sleep(900);
t = await toastState();
ok('closed together with a normal tab, only that one counts', !!t && !t.text.includes('tabs'), JSON.stringify(t?.text));
for (let i = 0; i < 90 && (await toastState()); i++) await sleep(100); // let it time out

// 4. A whole window. It opens minimized and unfocused, so the test never takes focus from the user.
const win = await ev(`new Promise(r => chrome.windows.create({ url: ['https://example.com/?ut=w1', 'https://example.org/?ut=w2'], focused: false, state: 'minimized' }, w => r(w.id)))`);
await sleep(2500);
await ev(`new Promise(r => chrome.windows.remove(${win}, r))`);
await sleep(900);
t = await toastState();
ok('toast for a closed window', t?.text.includes('Window') && t.text.includes('2 tabs'), JSON.stringify(t?.text));
await waitGone();
const restoredWin = await ev(`new Promise(r => chrome.sessions.getRecentlyClosed({ maxResults: 1 }, ([e]) => r(!!e?.window)))`);
ok('window still in recently closed (not restored by itself)', restoredWin);
// Undo for a window isn't clicked here: restoring it would open a window in front of the user.

// Clean up
await ev(`new Promise(r => chrome.tabs.query({ currentWindow: true }, ts => chrome.tabs.remove(ts.filter(t => /ut=/.test(t.url || t.pendingUrl || '')).map(t => t.id), r)))`);
await sleep(1200);
c.close();

for (const r of results) console.log(`${r.pass ? 'PASS' : 'FAIL'}  ${r.name}${r.detail ? `  (${r.detail})` : ''}`);
process.exit(results.every(r => r.pass) ? 0 : 1);
