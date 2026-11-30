// Live test for Steady Close against the harness Vivaldi (node tools/harness/vh.mjs launch first).
// Uses one CDP connection for all mouse input: closing a connection makes Chrome fire mouseleave,
// which would release the frozen layout mid-test.
// Run: node mods/js/steady-close/test-steady-close.mjs
import { readFileSync } from 'node:fs';
import { connect } from '../../../tools/harness/vh.mjs';

const c = await connect();
const sleep = ms => new Promise(r => setTimeout(r, ms));
const ev = async expr => {
  const r = await c.send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
  if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
  return r.result.value;
};
const mouse = async (x, y, kind = 'move') => {
  const evs = kind === 'move' ? [['mouseMoved', 'none']] : [['mousePressed', kind], ['mouseReleased', kind]];
  for (const [type, button] of evs) await c.send('Input.dispatchMouseEvent', { type, x, y, button, clickCount: 1 });
};
const layout = () => ev(`[...document.querySelectorAll('#tabs-container .tab-strip > span > .tab-position')]
  .map(p => { const r = p.getBoundingClientRect(); return { x: Math.round(r.x), w: Math.round(r.width) }; })`);
const closeOf = i => ev(`(() => { const b = document.querySelectorAll('#tabs-container .tab-strip > span > .tab-position')[${i}]
  ?.querySelector('button.close')?.getBoundingClientRect(); return b && b.width ? [Math.round(b.x + b.width / 2), Math.round(b.y + b.height / 2)] : null; })()`);

const results = [];
const ok = (name, pass, detail = '') => results.push({ name, pass, detail });

if (!(await ev('!!document.getElementById("steady-close-style") || !!window.__steadyCloseLoaded'))) {
  await ev(readFileSync(new URL('./SteadyClose.js', import.meta.url), 'utf8') + ';window.__steadyCloseLoaded = true');
}
// Enough tabs that Vivaldi shrinks them below their maximum (so a close would normally widen the rest),
// but not so many that it hides their close buttons.
const want = await ev(`new Promise(r => chrome.tabs.query({ currentWindow: true }, ts => r(Math.max(0, 8 - ts.length))))`);
await ev(`new Promise(r => { let n = 0; if (!${want}) r(); for (let i = 0; i < ${want}; i++) chrome.tabs.create({ url: 'https://example.com/?sc=' + i, active: false }, () => ++n === ${want} && r()); })`);
await sleep(2000);

await mouse(700, 600); // start outside the tab bar
await sleep(200);
// Hover the second tab so its close button shows, then close it. Measure while hovering:
// Vivaldi draws a hovered tab wider, and that is the layout the close freezes.
const start = await layout();
await mouse(start[1].x + start[1].w / 2, 20);
await sleep(300);
const before = await layout();
let btn = await closeOf(1);
ok('close button found', !!btn, JSON.stringify(btn));
await mouse(...btn); await sleep(150); await mouse(...btn, 'left'); await sleep(600);
const after1 = await layout();
ok('one tab fewer', after1.length === before.length - 1, `${before.length} -> ${after1.length}`);
const kept = before.filter((_, i) => i !== 1).map(t => t.w); // the closed tab drops out
ok('widths kept', after1.every((t, i) => Math.abs(t.w - kept[i]) <= 1), `${kept.join(',')} vs ${after1.map(t => t.w).join(',')}`);
ok('next tab slid under the cursor', Math.abs(after1[1].x - before[1].x) <= 1, `${before[1].x} vs ${after1[1].x}`);

// Close again at the same spot (a 1px nudge lets the hover show the close button).
await mouse(btn[0] + 1, btn[1]); await sleep(300);
const btn2 = await closeOf(1);
ok('next close button under the cursor', btn2 && Math.abs(btn2[0] - btn[0]) <= 2, JSON.stringify(btn2));
if (btn2) { await mouse(...btn2, 'left'); await sleep(600); }
const after2 = await layout();
const kept2 = kept.filter((_, i) => i !== 1);
ok('second close keeps widths', after2.length === before.length - 2 && after2.every((t, i) => Math.abs(t.w - kept2[i]) <= 1), `${kept2.join(',')} vs ${after2.map(t => t.w).join(',')}`);

// Leaving the tab bar releases the layout back to Vivaldi's.
await mouse(700, 600); await sleep(500);
const released = await layout();
ok('released after leaving the tab bar', released[0].w > start[0].w, `${start[0].w} -> ${released[0].w}`);
ok('no leftover overrides', await ev(`![...document.querySelectorAll('.tab-position')].some(p => p.style.getPropertyValue('--steady-x'))`));

// Tidy up the test tabs.
await ev(`new Promise(r => chrome.tabs.query({ currentWindow: true }, ts => chrome.tabs.remove(ts.filter(t => /[?]sc=/.test(t.url || t.pendingUrl || '')).map(t => t.id), r)))`);
c.close();

for (const r of results) console.log(`${r.pass ? 'PASS' : 'FAIL'}  ${r.name}${r.detail ? `  (${r.detail})` : ''}`);
process.exit(results.every(r => r.pass) ? 0 : 1);
