// Live test for the Firefox-Style Status Panel (node tools/harness/vh.mjs launch first). Uses its own local server.
// Run: node mods/js/firefox-status-panel/test-firefox-status-panel.mjs
import { createServer } from 'node:http';
import { readFileSync } from 'node:fs';
import { connect } from '../../../tools/harness/vh.mjs';

const c = await connect();
const sleep = ms => new Promise(r => setTimeout(r, ms));
const ev = async expr => {
  const r = await c.send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
  if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
  return r.result.value;
};
const until = async (fn, ms = 6000) => { for (const end = Date.now() + ms; ;) { const v = await fn(); if (v || Date.now() > end) return v; await sleep(50); } };
const results = [];
const ok = (name, pass, detail = '') => results.push({ name, pass: !!pass, detail: JSON.stringify(detail) });

// While `hold` is on, /slow pages get half their HTML and stay loading until release().
let hold = false;
const held = new Set();
const release = () => { hold = false; for (const res of held) res.end('</body></html>'); held.clear(); };
const server = createServer((req, res) => {
  res.writeHead(200, { 'content-type': 'text/html', 'cache-control': 'no-store' });
  if (!req.url.startsWith('/slow') || !hold) return res.end('<!doctype html><title>t</title><a href="https://link.test/hovered" style="position:fixed;inset:0">link</a>');
  res.write(`<!doctype html><title>slow</title><body>${'x'.repeat(4096)}`);
  held.add(res);
});
await new Promise(r => server.listen(0, r));
const port = server.address().port;
const IDLE = `http://127.0.0.1:${port}/idle`, SLOW = `http://localhost:${port}/slow`; // two hosts, so the text tells the tabs apart

const opened = [];
const open = async (url, active = true) => { const id = await ev(`chrome.tabs.create({ url: ${JSON.stringify(url)}, active: ${active} }).then(t => t.id)`); opened.push(id); return id; };
const activate = id => ev(`chrome.tabs.update(${id}, { active: true }).then(() => 1)`);
const complete = id => until(() => ev(`chrome.tabs.get(${id}).then(t => t.status === 'complete')`));
const read = () => ev(`(() => { const b = document.getElementById('viv-status-bar'); return { visible: b.classList.contains('visible'), text: b.textContent }; })()`);
const showing = text => until(async () => { const b = await read(); return b.visible && b.text.includes(text); });
const hidden = ms => until(async () => !(await read()).visible, ms);

try {
  if (await ev(`!!document.getElementById('viv-status-bar')`)) console.log('Testing the installed copy of the mod, not the file in this repo.');
  else await ev(readFileSync(new URL('./firefox-status-panel.js', import.meta.url), 'utf8'));

  const idle = await open(IDLE);
  await complete(idle);
  ok('a normal load ends in Done', await showing('Done'), await read());
  ok('and then hides', await hidden(4000), await read());

  // Leaving a loading tab
  hold = true;
  const slow = await open(SLOW);
  ok('a loading tab shows its host', await showing('localhost'), await read());
  await activate(idle);
  ok('switching to an idle tab hides the panel', await hidden(1000), await read());
  await activate(slow);
  ok('going back to the loading tab shows its host again', await showing('localhost'), await read());
  await activate(idle);
  await hidden(1000);
  release();
  await complete(slow);
  await sleep(300);
  ok('it stays hidden when the tab left behind finishes', !(await read()).visible, await read());

  // The same with a hibernated tab
  const woken = await ev(`chrome.tabs.discard(${slow}).then(t => t.id)`);
  opened.push(woken);
  await sleep(500);
  hold = true;
  await activate(woken);
  ok('a waking tab shows its host', await showing('localhost'), await read());
  await activate(idle);
  ok('leaving it before it has loaded hides the panel', await hidden(1000), await read());
  await activate(woken);
  release();
  ok('a waking tab you stay on ends in Done', await showing('Done'), await read());
  await hidden(4000);
  await activate(idle);

  // Leaving a tab while it shows a hovered link
  const { x, y } = await ev(`(() => { const r = document.querySelector('webview[tab_id="${idle}"]').getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; })()`);
  const blank = await open(`${SLOW}?other`, false);
  await complete(blank);
  await c.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y });
  await sleep(100);
  await c.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: x + 5, y });
  ok('hovering a link shows its URL', await showing('link.test/hovered'), await read());
  await c.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 2, y: 2 });
  await hidden(2000);
  await ev(`(() => { const wv = document.querySelector('webview[tab_id="${idle}"]'); const e = new Event('targeturlchanged'); e.newUrl = 'https://link.test/stuck'; wv.dispatchEvent(e); })()`); // a hover whose end is never reported
  ok('(the second hover shows)', await showing('link.test/stuck'), await read());
  await activate(blank);
  ok('switching tabs drops the hovered link', await hidden(1000), await read());
  hold = true;
  await ev(`chrome.tabs.update(${blank}, { url: ${JSON.stringify(`${SLOW}?again`)} }).then(() => 1)`);
  ok('and the next load still shows', await showing('localhost'), await read());
  release();
} catch (e) { ok('the test ran to the end', false, e.stack); }

release();
await ev(`Promise.allSettled(${JSON.stringify(opened)}.map(id => chrome.tabs.remove(id))).then(() => 1)`);
c.close();
server.closeAllConnections();
server.close();
for (const r of results) console.log(`${r.pass ? 'PASS' : 'FAIL'}  ${r.name}${r.pass ? '' : `  (${r.detail})`}`);
process.exit(results.every(r => r.pass) ? 0 : 1);
