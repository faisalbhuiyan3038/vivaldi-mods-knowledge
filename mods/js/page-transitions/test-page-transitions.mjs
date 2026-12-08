// Live test for Page Transitions against the harness Vivaldi (node tools/harness/vh.mjs launch first). Needs network.
// Run: node mods/js/page-transitions/test-page-transitions.mjs
import { readFileSync } from 'node:fs';
import { connect } from '../../../tools/harness/vh.mjs';

const c = await connect();
const sleep = ms => new Promise(r => setTimeout(r, ms));
const ev = async expr => {
  const r = await c.send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
  if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
  return r.result.value;
};
const results = [];
const ok = (name, pass, detail = '') => results.push({ name, pass, detail });

if (!(await ev('!!window.PageTransitions'))) await ev(readFileSync(new URL('./PageTransitions.js', import.meta.url), 'utf8'));

const steps = await ev(`(() => { const h = { urls: ['a'], at: 0 }, s = PageTransitions.step;
  return [s(h, 'b', false), s(h, 'c', false), s(h, 'a', true), s(h, 'b', true), s(h, 'd', false), s(h, 'zzz', true)].join(); })()`);
ok('direction logic', steps === 'new,new,back,forward,new,back', steps);

const id = await ev(`chrome.tabs.create({ url: 'https://example.com/?1', active: true }).then(t => t.id)`);
await sleep(2500);
// What animates on the tab's webview right after a navigation, as the starting offset.
const nav = action => ev(`(async () => { const wv = document.querySelector('webview[tab_id="${id}"]'); ${action};
  for (let i = 0; i < 300; i++) { const a = wv.getAnimations()[0]; if (a) return a.effect.getKeyframes()[0].transform; await new Promise(r => setTimeout(r, 10)); } return null; })()`);
const check = (name, got, want) => ok(name, !!got && got.replace(', 0px', '') === want, String(got));
// A real click on the page's link: Chromium drops history entries made without one, leaving nothing to go back to.
const [x, y] = await ev(`(async () => { const wv = document.querySelector('webview[tab_id="${id}"]'), r = wv.getBoundingClientRect();
  const [{ result }] = await chrome.scripting.executeScript({ target: { tabId: ${id} }, func: () => { const a = document.querySelector('a'); a.scrollIntoView({ block: 'center' }); const b = a.getBoundingClientRect(); return [b.x + b.width / 2, b.y + b.height / 2]; } });
  return [r.x + result[0], r.y + result[1]]; })()`);
const arrived = nav('');
for (const type of ['mousePressed', 'mouseReleased']) await c.send('Input.dispatchMouseEvent', { type, x, y, button: 'left', clickCount: 1 });
check('new page rises', await arrived, 'translate(0px, 48px)');
await sleep(2500);
check('Back slides from the left', await nav(`chrome.tabs.goBack(${id})`), 'translate(-48px)');
await sleep(2000);
check('Forward slides from the right', await nav(`chrome.tabs.goForward(${id})`), 'translate(48px)');
await sleep(2000);
const reload = await nav(`chrome.tabs.reload(${id})`);
ok('reload does not animate', reload === null, String(reload));

await ev(`PageTransitions.snapshot(${id})`);
const old = await ev(`(async () => { PageTransitions.play(${id}, 'forward'); for (let i = 0; i < 30; i++) { const img = document.querySelector('.page-transition-old'); if (img) return img.src.slice(0, 15); await new Promise(r => setTimeout(r, 10)); } return null; })()`);
ok('connected: old page snapshot slides out', !!old, String(old));
await sleep(600);
ok('snapshot is removed afterwards', await ev(`!document.querySelector('.page-transition-old')`));

await ev(`chrome.tabs.remove(${id})`);
await sleep(200);
c.close();
for (const x of results) console.log(`${x.pass ? 'PASS' : 'FAIL'}  ${x.name}${x.detail ? `  (${x.detail})` : ''}`);
process.exit(results.every(x => x.pass) ? 0 : 1);
