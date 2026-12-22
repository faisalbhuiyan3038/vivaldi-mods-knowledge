// Load each bundle from build-bundles.py in a fresh test Vivaldi and report mods that throw.
//   node dev/live-load/load-bundles.mjs <output folder>/manifest.json [label,label]
// Read tools/harness/AGENTS.md first. Exits 1 if any bundle fails.
import { readFileSync } from 'node:fs';
import { launch, evaluate, inject, stop } from '../../tools/harness/vh.mjs';
const manifest = JSON.parse(readFileSync(process.argv[2], 'utf8'));
const sleep = ms => new Promise(r => setTimeout(r, ms));
const only = process.argv[3] ? process.argv[3].split(',') : null;
let bad = 0;
try {
  for (const b of manifest) {
    if (only && !only.includes(b.label)) continue;
    await launch({ restart: true });
    await sleep(2500);
    await evaluate(`(() => { window.__vmErr = [];
      addEventListener('error', e => __vmErr.push(String(e.error && e.error.stack || e.message)));
      addEventListener('unhandledrejection', e => __vmErr.push('rejection: ' + String(e.reason && e.reason.stack || e.reason)));
      const ce = console.error; console.error = (...a) => { __vmErr.push(a.map(String).join(' ')); ce(...a); }; return 1; })()`);
    await inject({ file: b.file });
    await sleep(9000);
    const r = await evaluate(`({ loaded: (window.__vivaldiMods || []).map(m => [m.name, m.ok, m.error || '']), errors: window.__vmErr })`);
    const failed = r.loaded.filter(([, ok]) => !ok);
    const refErr = r.errors.filter(e => /is not defined|Cannot read propert(y|ies) of undefined|undefined is not|not a function/.test(e));
    const ok = r.loaded.length === b.files.length && !failed.length && !refErr.length;
    if (!ok) bad++;
    console.log(`${ok ? 'PASS' : 'FAIL'} ${b.label}: ${r.loaded.length}/${b.files.length} files ran, ${failed.length} threw, ${r.errors.length} console errors`);
    for (const f of failed) console.log('   threw:', f[0], f[2].split('\n')[0].slice(0, 200));
    for (const e of (ok ? [] : r.errors).slice(0, 8)) console.log('   error:', e.split('\n')[0].slice(0, 220));
    if (ok && r.errors.length) for (const e of r.errors.slice(0, 5)) console.log('   (other error):', e.split('\n')[0].slice(0, 200));
  }
} finally { console.log('stop:', await stop()); }
process.exit(bad ? 1 : 0);
