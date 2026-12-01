// Live test for Auto Stack against the harness Vivaldi (node tools/harness/vh.mjs launch).
// SANDBOX ONLY: it starts by closing every tab in the window, and adds the toolbar button (via ModCommands).
// Checks site grouping, joining an existing stack, and AI topic grouping (fetch stubbed, no network).
// Run: node mods/js/auto-stack/test-auto-stack.mjs
import { readFileSync } from 'node:fs';
import { connect } from '../../../tools/harness/vh.mjs';

const c = await connect();
const sleep = ms => new Promise(r => setTimeout(r, ms));
const ev = async expr => {
  const r = await c.send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
  if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
  return r.result.value;
};
const file = p => readFileSync(new URL(p, import.meta.url), 'utf8');
let failed = 0;
const check = (name, ok, detail = '') => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok ? '' : '  ' + JSON.stringify(detail)}`); if (!ok) failed++; };

if (await ev('!window.AutoStack')) {
  await ev(file('./AutoStack.js'));
  if (await ev('!window.ModCommands')) await ev(file('../mod-commands/ModCommands.js'));
}
await sleep(1500);

// Clean slate: one blank tab, so leftovers aren't stacked and new tabs don't open inside a leftover stack.
await ev(`(async () => {
  const keep = await chrome.tabs.create({ url: 'about:blank', active: true, windowId: vivaldiWindowId });
  const rest = (await chrome.tabs.query({ windowId: vivaldiWindowId })).filter(t => t.id !== keep.id && !JSON.parse(t.vivExtData || '{}').panelId);
  await chrome.tabs.remove(rest.map(t => t.id)); })()`);
await sleep(500);

// Open fixtures, run, report each fixture tab's stack title ('' = loose), then close them.
const scenario = (urls, before = '') => ev(`(async () => {
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  const ids = [];
  for (const u of ${JSON.stringify(urls)}) ids.push((await chrome.tabs.create({ url: u, active: false, windowId: vivaldiWindowId })).id);
  await sleep(400);
  ${before}
  await AutoStack.run();
  await sleep(600);
  const titles = new Map((await chrome.tabGroups.query({})).map(g => [g.id, g.title]));
  const tabs = await chrome.tabs.query({ windowId: vivaldiWindowId });
  const out = ids.map(id => titles.get(tabs.find(t => t.id === id)?.groupId) || '');
  await chrome.tabs.remove(ids);
  return out;
})()`);

const btn = await ev(`(() => { const r = document.querySelector('[data-name="COMMAND_mod_autoStack"]')?.getBoundingClientRect(); return r && r.width ? [r.x + r.width / 2, r.y + r.height / 2] : null; })()`);
check('toolbar button is on screen', !!btn, btn);

// Site grouping, run through a real CDP click on the toolbar button.
const urls = ['https://example.com/1', 'https://example.com/2', 'https://example.org/1', 'https://www.example.org/2', 'https://example.net/solo'];
const clicked = await ev(`(async () => {
  const ids = [];
  for (const u of ${JSON.stringify(urls)}) ids.push((await chrome.tabs.create({ url: u, active: false, windowId: vivaldiWindowId })).id);
  window.__ids = ids; return ids.length; })()`);
await sleep(400);
for (const type of ['mousePressed', 'mouseReleased']) await c.send('Input.dispatchMouseEvent', { type, x: btn[0], y: btn[1], button: 'left', clickCount: 1 });
await sleep(1500);
const site = await ev(`(async () => {
  const titles = new Map((await chrome.tabGroups.query({})).map(g => [g.id, g.title]));
  const tabs = await chrome.tabs.query({ windowId: vivaldiWindowId });
  const out = __ids.map(id => titles.get(tabs.find(t => t.id === id)?.groupId) || '');
  await chrome.tabs.remove(__ids); return out; })()`);
check('button click stacks by site, lone site stays loose', clicked && JSON.stringify(site) === JSON.stringify(['example.com', 'example.com', 'example.org', 'example.org', '']), site);

// Joins an existing stack with the same name (even a single tab).
const join = await scenario(['https://a.example.com/1', 'https://a.example.com/2', 'https://b.example.com/x'], `
  const g = await chrome.tabs.group({ tabIds: [ids[0], ids[1]] });
  await chrome.tabGroups.update(g, { title: 'b.example.com' }); await sleep(400);`);
check('a lone tab joins the stack named after its site', join[2] === 'b.example.com', join);

// AI path with a stubbed fetch: bad ids and duplicates are ignored.
const ai = await scenario(['https://x.com/a', 'https://y.com/b', 'https://z.com/c', 'https://w.com/d'], `
  window.__fetch = window.fetch; Object.assign(AutoStack.AI, { endpoint: 'https://ai.test/v1', model: 'm' });
  const idOf = (p, site) => +p.split(/\\n/).find(l => l.includes(': ' + site)).split(':')[0]; // strip order isn't creation order
  window.fetch = async (url, o) => { const p = JSON.parse(o.body).messages[0].content; return new Response(JSON.stringify({ choices: [{ message: { content: JSON.stringify({ groups: [
    { name: 'Plan trip', tab_ids: [idOf(p, 'x.com'), idOf(p, 'z.com'), 99, idOf(p, 'x.com')] },
    { name: 'Solo', tab_ids: [idOf(p, 'y.com')] }, { name: 'Bad', tab_ids: 'x' }] }) } }] })); };`);
await ev("window.fetch = window.__fetch; Object.assign(AutoStack.AI, { endpoint: '', model: '' })");
check('AI groups by topic, skips invalid ids and 1-tab new stacks', JSON.stringify(ai) === JSON.stringify(['Plan trip', '', 'Plan trip', '']), ai);

console.log(failed ? `\n${failed} check(s) failed` : '\nall checks passed');
process.exit(failed ? 1 : 0);
