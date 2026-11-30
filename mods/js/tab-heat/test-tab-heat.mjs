// Live test for Tab Heat against the harness Vivaldi (node tools/harness/vh.mjs launch first).
// Ages tabs artificially (through TabHeat._last) and checks the fade levels and the hover label.
// Run: node mods/js/tab-heat/test-tab-heat.mjs [screenshot.png]
import { readFileSync, writeFileSync } from 'node:fs';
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
await sleep(600);
if (!(await ev('!!window.TabHeat'))) await ev(readFileSync(new URL('./TabHeat.js', import.meta.url), 'utf8'));
const ids = await ev(`(async () => { const ts = await chrome.tabs.query({ currentWindow: true }); const out = [];
  for (const [i, name] of ['fresh', 'hour', 'days', 'weeks'].entries())
    out.push(await new Promise(r => chrome.tabs.create({ url: 'data:text/html,<title>' + name + '</title>', active: false, index: ts.length + i }, t => r(t.id))));
  return out; })()`);
await sleep(1500);
const min = 60000;
await ev(`(() => { const now = Date.now(), L = TabHeat._last;
  L.set(${ids[0]}, now - 10 * ${min}); L.set(${ids[1]}, now - 2 * 60 * ${min}); L.set(${ids[2]}, now - 3 * 24 * 60 * ${min}); L.set(${ids[3]}, now - 21 * 24 * 60 * ${min});
  TabHeat.refresh(); })()`);
await sleep(700);

const read = id => ev(`(() => { const w = document.querySelector('.tab-wrapper[data-id="tab-${id}"]'); const t = w.querySelector('.tab');
  return { heat: t.dataset.heat, ago: w.querySelector('.tab-header').dataset.heatAgo, opacity: getComputedStyle(w.querySelector('.title')).opacity }; })()`);
const [fresh, hour, days, weeks] = await Promise.all(ids.map(read));
ok('used 10 min ago: not faded', fresh.heat === '0' && fresh.opacity === '1', JSON.stringify(fresh));
ok('2 hours ago: faded', hour.heat === '2' && Math.abs(hour.opacity - 0.72) < 0.01, JSON.stringify(hour));
ok('3 days ago: more faded', days.heat === '4' && Math.abs(days.opacity - 0.48) < 0.01, JSON.stringify(days));
ok('labels read 10m / 2h / 3d / 3w', [fresh.ago, hour.ago, days.ago, weeks.ago].join() === '10m,2h,3d,3w', [fresh.ago, hour.ago, days.ago, weeks.ago].join());
const active = await ev(`(() => { const t = document.querySelector('#tabs-container .tab.active'); return { heat: t.dataset.heat, ago: t.querySelector('.tab-header').dataset.heatAgo }; })()`);
ok('active tab never fades and has no label', active.heat === '0' && active.ago === '', JSON.stringify(active));

// Hover the 3-day tab: it lights up and shows "3d".
const r = await ev(`(() => { const b = document.querySelector('.tab-wrapper[data-id="tab-${ids[2]}"]').getBoundingClientRect(); return [b.x + b.width / 2, b.y + b.height / 2]; })()`);
await c.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: r[0], y: r[1] });
await sleep(600);
const hovered = await ev(`(() => { const w = document.querySelector('.tab-wrapper[data-id="tab-${ids[2]}"]');
  return { opacity: getComputedStyle(w.querySelector('.title')).opacity, label: getComputedStyle(w.querySelector('.tab-header'), '::after').content }; })()`);
ok('hover lights the tab up', hovered.opacity === '1', hovered.opacity);
ok('hover shows the age', hovered.label === '"3d"', hovered.label);
if (process.argv[2]) {
  const { data } = await c.send('Page.captureScreenshot', { format: 'png', clip: { x: 0, y: 0, width: 1100, height: 60, scale: 1 } });
  writeFileSync(process.argv[2], Buffer.from(data, 'base64'));
}

// Switching to a faded tab makes it fresh.
await ev(`new Promise(r => chrome.tabs.update(${ids[3]}, { active: true }, r))`);
await ev(`new Promise(r => chrome.tabs.update(${ids[0]}, { active: true }, r))`);
await sleep(600);
ok('a tab you just left is fresh', (await read(ids[3])).heat === '0');

await ev(`new Promise(r => chrome.tabs.remove(${JSON.stringify(ids)}, r))`);
c.close();
for (const x of results) console.log(`${x.pass ? 'PASS' : 'FAIL'}  ${x.name}${x.detail ? `  (${x.detail})` : ''}`);
process.exit(results.every(x => x.pass) ? 0 : 1);
