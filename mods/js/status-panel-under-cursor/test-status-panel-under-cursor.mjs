// Live test for Status Panel Under Cursor (node tools/harness/vh.mjs launch first). Needs network.
// Run: node mods/js/status-panel-under-cursor/test-status-panel-under-cursor.mjs [screenshot.png]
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

if (!(await ev(`!!document.getElementById('viv-status-bar')`))) await ev(readFileSync(new URL('../firefox-status-panel/firefox-status-panel.js', import.meta.url), 'utf8'));
if (!(await ev('!!window.StatusPanelUnderCursor'))) await ev(readFileSync(new URL('./StatusPanelUnderCursor.js', import.meta.url), 'utf8'));
const id = await ev(`chrome.tabs.create({ url: 'https://example.com/', active: true }).then(t => t.id)`);
await sleep(3500);
const [x, y] = await ev(`(async () => { const r = document.querySelector('webview[tab_id="${id}"]').getBoundingClientRect();
  const [{ result }] = await chrome.scripting.executeScript({ target: { tabId: ${id} }, func: () => { const a = document.querySelector('a'); a.scrollIntoView({ block: 'center' }); const b = a.getBoundingClientRect(); return [b.x + b.width / 2, b.y + b.height / 2]; } });
  return [r.x + result[0], r.y + result[1]]; })()`);
const read = () => ev(`(() => { const b = document.getElementById('viv-status-bar'), r = b.getBoundingClientRect();
  return { cls: b.className, text: b.textContent, cx: r.x + r.width / 2, top: r.top, bottom: r.bottom, h: innerHeight }; })()`);

await c.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y });
await sleep(500);
const over = await read();
ok('hovering a link shows its URL under the pointer', over.cls.includes('at-cursor') && over.text.includes('iana.org') && Math.abs(over.cx - x) < 6 && Math.abs(over.top - y - 22) < 4,
  JSON.stringify({ ...over, x, y }));
if (process.argv[2]) writeFileSync(process.argv[2], Buffer.from((await c.send('Page.captureScreenshot', { format: 'png' })).data, 'base64'));

await c.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: x + 400, y: y - 100 });
await sleep(800);
ok('leaving the link hides it', !(await read()).cls.includes('visible'));

await ev(`chrome.tabs.reload(${id})`);
await sleep(150);
const loading = await read();
ok('load status stays in the corner', !loading.cls.includes('at-cursor'), JSON.stringify(loading));

await sleep(2000);
await ev(`chrome.tabs.remove(${id})`);
await sleep(200);
c.close();
for (const r of results) console.log(`${r.pass ? 'PASS' : 'FAIL'}  ${r.name}${r.detail ? `  (${r.detail})` : ''}`);
process.exit(results.every(r => r.pass) ? 0 : 1);
