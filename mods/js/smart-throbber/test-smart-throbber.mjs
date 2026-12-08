// Live test for Smart Throbber against the harness Vivaldi (node tools/harness/vh.mjs launch first). Needs network.
// Run: node mods/js/smart-throbber/test-smart-throbber.mjs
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

await ev(`vivaldi.prefs.set({ path: 'vivaldi.tabs.bar.position', value: 'top' })`);
if (!(await ev('!!window.SmartThrobber'))) await ev(readFileSync(new URL('./SmartThrobber.js', import.meta.url), 'utf8'));

// Record every data-load value a new tab goes through.
const open = url => ev(`(async () => { const t = await chrome.tabs.create({ url: ${JSON.stringify(url)}, active: false }); const seen = new Set();
  for (let i = 0; i < 60; i++) { const w = document.querySelector('.tab-wrapper[data-id="tab-' + t.id + '"]'); const v = w?.getAttribute('data-load'); if (v) seen.add(v); await new Promise(r => setTimeout(r, 100)); }
  const w = document.querySelector('.tab-wrapper[data-id="tab-' + t.id + '"]');
  return { id: t.id, seen: [...seen], now: w.getAttribute('data-load'), outline: getComputedStyle(w.querySelector('.favicon')).outlineStyle }; })()`);

const good = await open('https://example.com/');
ok('finished load pops once, then clears', good.seen.join() === 'done' && good.now === null, JSON.stringify(good));
const bad = await open('http://nonexistent.invalid/');
ok('failed load keeps a red ring', bad.now === 'error' && bad.outline === 'solid', JSON.stringify(bad));
await ev(`chrome.tabs.update(${bad.id}, { url: 'https://example.com/' })`);
await sleep(3000);
ok('the next load clears the ring', (await ev(`document.querySelector('.tab-wrapper[data-id="tab-${bad.id}"]').getAttribute('data-load')`)) === null);

await ev(`chrome.tabs.remove(${JSON.stringify([good.id, bad.id])})`);
await sleep(200);
c.close();
for (const x of results) console.log(`${x.pass ? 'PASS' : 'FAIL'}  ${x.name}${x.detail ? `  (${x.detail})` : ''}`);
process.exit(results.every(x => x.pass) ? 0 : 1);
