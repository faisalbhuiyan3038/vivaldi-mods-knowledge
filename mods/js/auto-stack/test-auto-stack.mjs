// Live test for Auto Stack against the harness Vivaldi (node tools/harness/vh.mjs launch).
// SANDBOX ONLY: it starts by closing every tab in the window, and adds the toolbar button (via ModCommands).
// Checks the preview (nothing moves before Apply; Discard, moving tabs, renaming and dropping stacks, joining an
// existing stack), site grouping, and AI topic grouping (fetch stubbed, no network).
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

// Inject this copy unless it's already loaded (an installed older one is replaced: re-registering takes the button).
if (await ev('!window.AutoStack?.propose')) {
  if (await ev('!window.ModCommands')) await ev(file('../mod-commands/ModCommands.js'));
  await ev(file('./AutoStack.js'));
}
// In-page helpers: open the preview and wait for the editor; act on rows by url; read the tabs' stack titles.
await ev(`window.__as = {
  sleep: ms => new Promise(r => setTimeout(r, ms)),
  q: s => document.querySelector('.as-panel:popover-open ' + s),
  async open() { window.__runP = AutoStack.run(); for (let i = 0; i < 80 && !__as.q('.as-apply'); i++) await __as.sleep(100); return !!__as.q('.as-apply'); },
  async apply() { __as.q('.as-apply').click(); await window.__runP; await __as.sleep(600); },
  row: id => __as.q('.as-row[data-id="' + id + '"]'),
  moveTo(id, value) { const s = __as.row(id).querySelector('select'); s.value = value; s.dispatchEvent(new Event('change')); },
  group: id => __as.row(id).closest('.as-group').dataset.key,
  async titles(ids) {
    const titles = new Map((await chrome.tabGroups.query({})).map(g => [g.id, g.title]));
    const tabs = await chrome.tabs.query({ windowId: vivaldiWindowId });
    return ids.map(id => titles.get(tabs.find(t => t.id === id)?.groupId) || '');
  },
}; 'ok'`);
await sleep(1500);

// Clean slate: one blank tab, so leftovers aren't stacked and new tabs don't open inside a leftover stack.
await ev(`(async () => {
  const keep = await chrome.tabs.create({ url: 'about:blank', active: true, windowId: vivaldiWindowId });
  const rest = (await chrome.tabs.query({ windowId: vivaldiWindowId })).filter(t => t.id !== keep.id && !JSON.parse(t.vivExtData || '{}').panelId);
  await chrome.tabs.remove(rest.map(t => t.id)); })()`);
await sleep(500);

// Open fixtures, run `before`, open the preview, run `edit` in it, Apply, report each fixture tab's stack title
// ('' = loose), then close them. `edit` may return a value: it's reported as `seen`.
const scenario = (urls, before = '', edit = '') => ev(`(async () => {
  const { sleep } = __as;
  const ids = [];
  for (const u of ${JSON.stringify(urls)}) ids.push((await chrome.tabs.create({ url: u, active: false, windowId: vivaldiWindowId })).id);
  await sleep(400);
  ${before}
  if (!await __as.open()) throw new Error('no preview');
  const seen = await (async () => { ${edit} })();
  await __as.apply();
  const out = await __as.titles(ids);
  await chrome.tabs.remove(ids.filter(Boolean)).catch(() => {});
  return seen === undefined ? out : { out, seen };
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
const preview = await ev(`(async () => {
  const shown = !!__as.q('.as-apply');
  const before = await __as.titles(__ids);
  const groups = __ids.map(id => __as.group(id));
  window.__runP = Promise.resolve(); // the button started run(): Apply resolves it
  return { shown, untouched: before.every(t => !t), groups, apply: __as.q('.as-apply').textContent };
})()`);
check('button opens a preview and nothing is stacked yet', preview.shown && preview.untouched && preview.apply === 'Apply (4)', preview);
check('the preview groups by site, the lone site under Not stacked', preview.groups[0] === preview.groups[1] && preview.groups[2] === preview.groups[3] && preview.groups[0] !== preview.groups[2] && preview.groups[4] === 'none', preview);
const site = await ev(`(async () => { await __as.apply(); const out = await __as.titles(__ids); await chrome.tabs.remove(__ids); return out; })()`);
check('Apply stacks by site, lone site stays loose', clicked && JSON.stringify(site) === JSON.stringify(['example.com', 'example.com', 'example.org', 'example.org', '']), site);

// Discard (button, then Esc) changes nothing.
const discard = await ev(`(async () => {
  const { sleep } = __as;
  const ids = [];
  for (const u of ['https://d.example/1', 'https://d.example/2']) ids.push((await chrome.tabs.create({ url: u, active: false, windowId: vivaldiWindowId })).id);
  await sleep(400);
  await __as.open(); [...document.querySelectorAll('.as-foot > button')].find(b => b.textContent === 'Discard').click(); await window.__runP; await sleep(300);
  const afterButton = await __as.titles(ids);
  await __as.open(); document.querySelector('.as-panel').dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
  document.querySelector('.as-panel').hidePopover(); await window.__runP; await sleep(300); // Esc = light dismiss = hidePopover
  const afterEsc = await __as.titles(ids);
  const closed = !document.querySelector('.as-panel:popover-open');
  await chrome.tabs.remove(ids);
  return { afterButton, afterEsc, closed };
})()`);
check('Discard and dismissing the preview change nothing', discard.closed && [...discard.afterButton, ...discard.afterEsc].every(t => !t), discard);

// Edits: one tab out to Not stacked, one into the other stack, a rename, and a stack dropped with ×.
const edits = await scenario(['https://e1.example/a', 'https://e1.example/b', 'https://e1.example/c', 'https://e2.example/a', 'https://e2.example/b', 'https://e3.example/a', 'https://e3.example/b'], '', `
  __as.moveTo(ids[2], 'none');
  __as.moveTo(ids[3], __as.group(ids[0]));
  const name = __as.row(ids[0]).closest('.as-group').querySelector('input');
  name.value = 'Renamed'; name.dispatchEvent(new Event('input')); name.dispatchEvent(new Event('change'));
  __as.row(ids[5]).closest('.as-group').querySelector('.as-del').click();
  return __as.q('.as-apply').textContent;`);
check('moved, renamed and dropped stacks are applied as edited', JSON.stringify(edits.out) === JSON.stringify(['Renamed', 'Renamed', '', 'Renamed', '', '', '']) && edits.seen === 'Apply (3)', edits);

// A loose tab moved into an existing stack joins it; the stack's own tabs stay. A tab closed meanwhile is skipped.
const existing = await scenario(['https://x1.example/a', 'https://x1.example/b', 'https://y1.example/a', 'https://z1.example/a', 'https://z1.example/b'], `
  const g = await chrome.tabs.group({ tabIds: [ids[0], ids[1]] });
  await chrome.tabGroups.update(g, { title: 'Mine' }); await sleep(400); window.__g = g;`, `
  __as.moveTo(ids[2], 'g' + window.__g);
  await chrome.tabs.remove(ids[3]); ids[3] = 0;
  return [...__as.row(ids[2]).querySelectorAll('option')].map(o => o.textContent);`);
check('a tab moved into an existing stack joins it, its own tabs untouched', JSON.stringify(existing.out.slice(0, 3)) === JSON.stringify(['Mine', 'Mine', 'Mine']) && existing.seen.includes('✓ Mine'), existing);
check('a tab closed during the preview is skipped', existing.out[4] === '', existing);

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

// Cancel while the AI is still answering: the request is aborted and nothing moves.
const cancel = await ev(`(async () => {
  const { sleep } = __as;
  const ids = [];
  for (const u of ['https://c1.example/a', 'https://c1.example/b']) ids.push((await chrome.tabs.create({ url: u, active: false, windowId: vivaldiWindowId })).id);
  await sleep(400);
  window.__fetch = window.fetch; Object.assign(AutoStack.AI, { endpoint: 'https://ai.test/v1', model: 'm' });
  let aborted = false;
  window.fetch = (url, o) => new Promise((_, reject) => o.signal.addEventListener('abort', () => { aborted = true; reject(o.signal.reason); }));
  const p = AutoStack.run(); await sleep(300);
  const waiting = __as.q('.as-wait')?.textContent;
  __as.q('.as-foot > button').click(); await p; await sleep(300);
  window.fetch = window.__fetch; Object.assign(AutoStack.AI, { endpoint: '', model: '' });
  const out = await __as.titles(ids);
  await chrome.tabs.remove(ids);
  return { waiting, aborted, out, closed: !document.querySelector('.as-panel:popover-open') };
})()`);
check('Cancel while grouping aborts the AI request and changes nothing', cancel.waiting && cancel.aborted && cancel.closed && cancel.out.every(t => !t), cancel);

console.log(failed ? `\n${failed} check(s) failed` : '\nall checks passed');
process.exit(failed ? 1 : 0);
