// Live test for Mod Doctor against the harness Vivaldi (node tools/harness/vh.mjs launch first, ideally on a
// fresh profile). Builds a real bundle with the patcher's build_js, from the new mods plus three broken ones,
// and loads it as vivaldi-mods.js, the way the patcher does.
// Run: node mods/js/mod-doctor/test-mod-doctor.mjs
import { execFileSync } from 'node:child_process';
import { mkdtempSync, writeFileSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { connect } from '../../../tools/harness/vh.mjs';

const root = resolve(fileURLToPath(new URL('../../../', import.meta.url)));
const dir = mkdtempSync(join(tmpdir(), 'mod-doctor-test-'));
const broken = {
  'BrokenOnLoad.js': `const a = 1;\nundefinedFunctionCall();\n`,
  'MissingUi.js': `(window.ModDoctorQueue ||= []).push({ mod: 'MissingUi', selectors: ['#this-element-is-gone'], apis: ['vivaldi.noSuchApi.call'] });\n`,
  'LateThrower.js': `// throws a while after loading\nsetTimeout(() => {\n  const cfg = null;\n  cfg.value = 1;\n}, 7000);\n`,
};
for (const [n, code] of Object.entries(broken)) writeFileSync(join(dir, n), code);
const mods = ['mods/js/vivid-toast/VividToast.js', 'mods/js/mod-doctor/ModDoctor.js', 'mods/js/mod-commands/ModCommands.js',
  'mods/js/tab-overview/TabOverview.js', 'mods/js/steady-close/SteadyClose.js', 'mods/js/undo-toast/UndoToast.js']
  .map(p => join(root, p)).concat(Object.keys(broken).map(n => join(dir, n)));
const py = `import importlib.util, pathlib, sys
spec = importlib.util.spec_from_file_location('vp', sys.argv[1]); vp = importlib.util.module_from_spec(spec); spec.loader.exec_module(vp)
open(sys.argv[2], 'w', encoding='utf-8', newline='').write(vp.build_js([pathlib.Path(p) for p in sys.argv[3:]], 0))`;
const bundlePath = join(dir, 'vivaldi-mods.js');
execFileSync('python', ['-c', py, join(root, 'tools/patcher/vivaldi_patcher.py'), bundlePath, ...mods]);

const c = await connect();
const sleep = ms => new Promise(r => setTimeout(r, ms));
const ev = async expr => {
  const r = await c.send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
  if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
  return r.result.value;
};
const results = [];
const ok = (name, pass, detail = '') => results.push({ name, pass, detail });

if (await ev('!!window.ModDoctor')) throw new Error('Mod Doctor is already loaded here; start the harness on a fresh profile');
await ev(`(() => { const s = document.createElement('style'); s.textContent = ${JSON.stringify(readFileSync(join(root, 'mods/js/vivid-toast/VividToast.css'), 'utf8'))}; document.head.append(s); })()`);
// sourceURL makes stack traces name the file vivaldi-mods.js, as the patcher's <script src> does.
await c.send('Runtime.evaluate', { expression: readFileSync(bundlePath, 'utf8') + '\n//# sourceURL=vivaldi-mods.js' });
await sleep(7000); // patcher start delay + Mod Doctor's check

let p = await ev('window.ModDoctor?.problems()');
ok('load failure reported', p?.BrokenOnLoad?.some(m => m.startsWith('Failed to load')), JSON.stringify(p?.BrokenOnLoad));
ok('missing element reported', p?.MissingUi?.some(m => m.includes('#this-element-is-gone')), JSON.stringify(p?.MissingUi));
ok('missing API reported', p?.MissingUi?.some(m => m.includes('vivaldi.noSuchApi.call')));
ok('healthy mods not reported', !['TabOverview', 'SteadyClose', 'UndoToast', 'ModCommands', 'ModDoctor'].some(m => p?.[m]), JSON.stringify(Object.keys(p || {})));
ok('status bar dot shown', await ev(`!!document.querySelector('.toolbar-statusbar .mod-doctor-dot')`));
ok('toast shown', await ev(`[...document.querySelectorAll('.vmod-toast')].some(t => t._vmodToastId === 'mod-doctor')`));

await sleep(3000); // LateThrower fires 7 s after loading
p = await ev('window.ModDoctor.problems()');
ok('later error matched to its mod', p?.LateThrower?.some(m => m.includes("Cannot set properties of null")), JSON.stringify(p?.LateThrower));

// The panel: click the dot over CDP.
const dot = await ev(`(() => { const r = document.querySelector('.mod-doctor-dot button').getBoundingClientRect(); return [Math.round(r.x + r.width / 2), Math.round(r.y + r.height / 2)]; })()`);
for (const type of ['mousePressed', 'mouseReleased']) await c.send('Input.dispatchMouseEvent', { type, x: dot[0], y: dot[1], button: 'left', clickCount: 1 });
await sleep(300);
const panel = await ev(`document.getElementById('mod-doctor-panel')?.innerText || null`);
ok('dot opens the details panel', !!panel && ['BrokenOnLoad', 'MissingUi', 'LateThrower'].every(m => panel.includes(m)), panel?.split('\n').slice(0, 3).join(' | '));
for (const type of ['mousePressed', 'mouseReleased']) await c.send('Input.dispatchMouseEvent', { type, x: dot[0], y: dot[1], button: 'left', clickCount: 1 });
await sleep(300);
ok('clicking the dot again closes it', !(await ev(`!!document.getElementById('mod-doctor-panel')`)));
c.close();

for (const r of results) console.log(`${r.pass ? 'PASS' : 'FAIL'}  ${r.name}${r.detail ? `  (${r.detail})` : ''}`);
process.exit(results.every(r => r.pass) ? 0 : 1);
