// Live test for Tree Tabs against the harness Vivaldi (node tools/harness/vh.mjs launch first).
// Run: node mods/js/tree-tabs/test-tree-tabs.mjs           (builds a tree and checks it)
//      node mods/js/tree-tabs/test-tree-tabs.mjs --after-restart   (after restarting the harness on the
//      same profile: checks the tree came back)
import { readFileSync } from 'node:fs';
import { connect } from '../../../tools/harness/vh.mjs';

const afterRestart = process.argv.includes('--after-restart');
const c = await connect();
const sleep = ms => new Promise(r => setTimeout(r, ms));
const ev = async expr => {
  const r = await c.send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
  if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
  return r.result.value;
};
const results = [];
const ok = (name, pass, detail = '') => results.push({ name, pass, detail });

await ev(`vivaldi.prefs.set({ path: 'vivaldi.tabs.bar.position', value: 'left' })`);
await sleep(800);
if (!(await ev('!!window.TreeTabs'))) await ev(readFileSync(new URL('./TreeTabs.js', import.meta.url), 'utf8'));
await sleep(1200);

// Rows as drawn: label, indent (px from the strip's left), visible.
const rows = () => ev(`(() => { const strip = document.querySelector('#tabs-container .tab-strip').getBoundingClientRect();
  return [...document.querySelectorAll('#tabs-container .tab-strip > span > .tab-position')].map(p => { const r = p.getBoundingClientRect();
    return { url: p.querySelector('.tab-wrapper').getAttribute('aria-label'), x: Math.round(r.x - strip.x), y: Math.round(r.y - strip.y),
      hidden: p.classList.contains('tree-hidden') }; }); })()`);
const byName = (rs, n) => rs.find(r => r.url.includes(n));
const tabsByTt = () => ev(`new Promise(r => chrome.tabs.query({ currentWindow: true }, ts => r(Object.fromEntries(ts.filter(t => /tt=/.test(t.url || t.pendingUrl || '')).map(t => [(t.url || t.pendingUrl).match(/tt=(\\w+)/)[1], t.id])))))`);

if (!afterRestart) {
  // Titles name the tabs so rows can be told apart (aria-label is the title).
  const mk = (name, opener, index) => `new Promise(r => chrome.tabs.create({ url: 'data:text/html,<title>${name}</title>?tt=${name}', active: false${opener ? `, openerTabId: ${opener}` : ''}, index: ${index} }, t => r(t.id)))`;
  const base = await ev(`new Promise(r => chrome.tabs.query({ currentWindow: true }, ts => r(ts.length)))`);
  const parent = await ev(mk('parent', 0, base));
  const child = await ev(mk('child', parent, base + 1));
  await ev(mk('grandchild', child, base + 2));
  await ev(mk('sibling', parent, base + 3));
  await ev(mk('loner', 0, base + 4));
  await sleep(1500);

  let rs = await rows();
  const P = byName(rs, 'parent'), C = byName(rs, 'child'), G = byName(rs, 'grandchild'), S = byName(rs, 'sibling'), L = byName(rs, 'loner');
  ok('child indented one level', C.x - P.x === 14, `${P.x} / ${C.x}`);
  ok('grandchild indented two levels', G.x - P.x === 28, `${G.x}`);
  ok('second child back at one level', S.x - P.x === 14, `${S.x}`);
  ok('unrelated tab not indented', L.x === P.x, `${L.x}`);

  // Collapse the parent by clicking its twisty.
  const tw = await ev(`(() => { const b = [...document.querySelectorAll('.tree-twisty')].find(b => b.closest('.tab-wrapper').getAttribute('aria-label').includes('parent'));
    const r = b?.getBoundingClientRect(); return r ? [Math.round(r.x + r.width / 2), Math.round(r.y + r.height / 2)] : null; })()`);
  ok('parent has a twisty', !!tw);
  const activeBefore = await ev(`new Promise(r => chrome.tabs.query({ active: true, currentWindow: true }, ([t]) => r(t.id)))`);
  for (const type of ['mousePressed', 'mouseReleased']) await c.send('Input.dispatchMouseEvent', { type, x: tw[0], y: tw[1], button: 'left', clickCount: 1 });
  await sleep(500);
  rs = await rows();
  ok('collapse hides the three children', ['child', 'grandchild', 'sibling'].every(n => byName(rs, n).hidden), rs.filter(r => r.hidden).map(r => r.url).join(','));
  ok('tab below moves up into the gap', byName(rs, 'loner').y === P.y + (C.y - P.y), `${L.y} -> ${byName(rs, 'loner').y}`);
  ok('twisty click did not switch tabs', (await ev(`new Promise(r => chrome.tabs.query({ active: true, currentWindow: true }, ([t]) => r(t.id)))`)) === activeBefore);
  ok('collapsed twisty shows the count', (await ev(`document.querySelector('.tree-twisty[aria-expanded="false"]')?.dataset.count`)) === '3');

  // Activating a hidden tab opens its branch.
  const ids = await tabsByTt();
  await ev(`new Promise(r => chrome.tabs.update(${ids.grandchild}, { active: true }, r))`);
  await sleep(600);
  rs = await rows();
  ok('activating a hidden tab expands its ancestors', !byName(rs, 'grandchild').hidden && !byName(rs, 'child').hidden);

  // Move the child out of its parent's run: it (and its subtree) go back to the edge.
  await ev(`new Promise(r => chrome.tabs.move(${ids.sibling}, { index: -1 }, r))`);
  await sleep(700);
  rs = await rows();
  ok('a tab moved away from its parent loses its indent', byName(rs, 'sibling').x === P.x, `${byName(rs, 'sibling').x}`);

  // Closing the parent: its children move up a level.
  await ev(`new Promise(r => chrome.tabs.remove(${ids.parent}, r))`);
  await sleep(700);
  rs = await rows();
  ok('after closing the parent, child is top level and grandchild one level', byName(rs, 'child').x === P.x && byName(rs, 'grandchild').x - P.x === 14,
    `${byName(rs, 'child').x} / ${byName(rs, 'grandchild').x}`);
  await sleep(1000); // let the tree save
} else {
  const rs = await rows();
  const Cx = byName(rs, 'child')?.x, Gx = byName(rs, 'grandchild')?.x;
  ok('tree is back after a restart', Cx != null && Gx - Cx === 14, `${Cx} / ${Gx}`);
  await ev(`new Promise(r => chrome.tabs.query({ currentWindow: true }, ts => chrome.tabs.remove(ts.filter(t => /tt=/.test(t.url || t.pendingUrl || '')).map(t => t.id), r)))`);
  await ev(`vivaldi.prefs.set({ path: 'vivaldi.tabs.bar.position', value: 'top' })`);
}
c.close();

for (const r of results) console.log(`${r.pass ? 'PASS' : 'FAIL'}  ${r.name}${r.detail ? `  (${r.detail})` : ''}`);
process.exit(results.every(r => r.pass) ? 0 : 1);
