// Live test for Find Problem Extension against the harness Vivaldi (node tools/harness/vh.mjs launch).
// SANDBOX ONLY: chrome.management is replaced with fake extensions, so run it on a fresh launch.
// Run: node mods/js/extension-toggles/test-find-problem-extension.mjs [screenshot.png]
import { readFileSync, writeFileSync } from 'node:fs';
import { connect } from '../../../tools/harness/vh.mjs';

const c = await connect();
const sleep = ms => new Promise(r => setTimeout(r, ms));
const ev = async expr => {
  const r = await c.send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
  if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
  return r.result.value;
};
let failed = 0;
const check = (name, ok, detail = '') => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok ? '' : '  ' + JSON.stringify(detail)}`); if (!ok) failed++; };

await ev(`(() => { const on = { a: true, b: true, c: true, d: true, e: true, off: false }; window.__on = on;
  const info = id => ({ id, name: 'Ext ' + id, type: 'extension', enabled: on[id], mayDisable: true });
  chrome.management.getAll = async () => Object.keys(on).map(info);
  chrome.management.get = async id => info(id);
  chrome.management.setEnabled = async (id, v) => { on[id] = v; }; })()`);
if (await ev('!window.FindProblemExtension')) await ev(readFileSync(new URL('./FindProblemExtension.js', import.meta.url), 'utf8'));

// The search finds every possible culprit, and reports the two ways it can fail.
const logic = await ev(`(() => { const { begin, advance } = FindProblemExtension;
  const run = broken => { let s = begin(['a','b','c','d','e']); while (!s.done) s = advance(s, broken(s.blocked)); return s.id || s.done; };
  return [...['a','b','c','d','e'].map(x => run(off => off.includes(x))), run(() => false), run(off => off.includes('a') && off.includes('e') || off.length === 5)].join(); })()`);
check('search logic', logic === 'a,b,c,d,e,outside,multiple', logic);

const bar = () => ev(`(() => { const b = document.querySelector('.fpe-bar:popover-open'); return b ? b.querySelector('span').textContent : ''; })()`);
const press = async label => { await ev(`[...document.querySelectorAll('.fpe-bar button')].find(b => b.textContent === ${JSON.stringify(label)}).click()`); await sleep(500); };
const state = () => ev('JSON.stringify(__on)');
const before = await state();

await ev('FindProblemExtension.start()'); await sleep(500);
check('starts with every enabled extension off', (await state()) === '{"a":false,"b":false,"c":false,"d":false,"e":false,"off":false}', await state());
if (process.argv[2]) writeFileSync(process.argv[2], Buffer.from((await c.send('Page.captureScreenshot')).data, 'base64'));
await press('Cancel');
check('Cancel turns them back on', (await state()) === before && !(await bar()), await state());

await ev('FindProblemExtension.start()'); await sleep(500);
for (let i = 0; i < 8 && /Does the site work/.test(await bar()); i++) await press((await ev('__on.d')) ? 'No' : 'Yes');
check('names the culprit', (await bar()) === 'Ext d is breaking this site.', await bar());
check('everything is restored, the already-off one stays off', (await state()) === before, await state());
await press('Turn it off');
check('Turn it off disables only the culprit', (await ev('__on.d')) === false && (await ev('__on.a')) === true && !(await bar()));

check('nothing left in storage', await ev(`chrome.storage.local.get('findProblemExtensionSaved').then(r => !Object.keys(r).length)`));
c.close();
process.exit(failed ? 1 : 0);
