// Live test for Tab Shelf against the sandbox Vivaldi (node tools/harness/vh.mjs launch).
// SANDBOX ONLY: it closes the window's tabs and resets Tab Shelf's storage. Usage: node test-tab-shelf.mjs
import { page, check, finish, inject } from '../vivid-menu/test-helpers.mjs';

await inject('tab-shelf/TabShelf.js');

// 1. Auto-archive: a stacked pair and a loose tab in "Home", idle for 13 h, go to the archive; a tab with
// no clock yet (first seen now) and a pinned tab stay.
const arch = await page(async () => {
  const { cleanSlate, mk, sleep, ext } = __t;
  const { W2 } = await cleanSlate();
  await chrome.storage.local.remove(TabShelf.KEY);
  const s1 = await mk('https://example.net/s1'), s2 = await mk('https://example.net/s2'), lone = await mk('https://example.org/lone');
  const fresh = await mk('https://example.org/fresh'), pinned = await mk('https://example.org/pinned');
  await chrome.tabs.update(pinned, { pinned: true });
  await VividMenu.moveToStack([s1, s2], { title: 'Reading' });
  await VividMenu.moveToWorkspace([s1, s2, lone], W2);
  await sleep(500);
  const old = Date.now() - 13 * 36e5;
  const lastActive = {};
  for (const id of [s1, s2, lone, pinned]) lastActive[(await ext(id)).ext_id] = old;
  await chrome.storage.local.set({ [TabShelf.KEY]: { items: [], lastActive } });
  await TabShelf.sweep();
  await sleep(500);
  const open = new Set((await chrome.tabs.query({})).map(t => t.id));
  const { items } = await TabShelf.load();
  return { W2, closed: [s1, s2, lone].every(id => !open.has(id)), kept: open.has(fresh) && open.has(pinned), items: items.map(i => ({ url: i.url, ws: i.workspaceId, stack: i.stackTitle })), pinned };
});
check('idle tabs are archived', arch.closed, arch);
check('a tab first seen now and a pinned tab stay open', arch.kept, arch);
check('the archive remembers workspace and stack', arch.items.length === 3 && arch.items.every(i => i.ws === arch.W2) && arch.items.filter(i => i.stack === 'Reading').length === 2, arch.items);

// 2. Reopen all from the picker: back in "Home", the pair stacked again under its old title.
const back = await page(async () => {
  const { answerPicker, sleep, ext } = __t;
  const p = TabShelf.openShelf();
  await answerPicker(null); // first row: "Reopen all from the last 24 h (3)"
  await p;
  await sleep(800);
  const tabs = (await chrome.tabs.query({ windowId: VividMenu.windowId })).filter(t => /example\.(net|org)\/(s1|s2|lone)/.test(t.url || t.pendingUrl));
  const exts = await Promise.all(tabs.map(t => ext(t.id)));
  const stacks = (await VividMenu.stacks()).filter(s => s.title === 'Reading');
  return { n: tabs.length, ws: exts.map(e => e.workspaceId), stacks: stacks.map(s => s.tabIds.length), active: VividMenu.activeWorkspace(), left: (await TabShelf.load()).items.length, ids: tabs.map(t => t.id) };
});
check('"Reopen all" brings back all 3 tabs', back.n === 3 && back.left === 0, back);
check('they reopen in their workspace, which comes to the front', back.ws.every(w => w === arch.W2) && back.active === arch.W2, back);
check('the lost stack is rebuilt with its title', back.stacks.length === 1 && back.stacks[0] === 2, back);

// 3. Snooze ▸ Later today, then the wake loop reopens it once it's due.
const snz = await page(async () => {
  const { cleanSlate, mk, menuFor, wrapper, run, names, sleep } = __t;
  await cleanSlate();
  const t = await mk('https://example.edu/later');
  const nodes = await menuFor(wrapper(t));
  const labels = names(nodes).find(n => n && n.Snooze)?.Snooze || [];
  await run(nodes, /^Later today/);
  const gone = !(await chrome.tabs.query({})).some(x => x.id === t);
  const s = await TabShelf.load();
  const item = s.items.find(i => i.url.includes('/later'));
  item.wakeAt = Date.now() - 1000; // due now
  await chrome.storage.local.set({ [TabShelf.KEY]: s });
  await TabShelf.wakeDue();
  await sleep(600);
  const woke = (await chrome.tabs.query({ windowId: VividMenu.windowId })).find(x => (x.url || x.pendingUrl).includes('/later'));
  return { labels, gone, woke: !!woke, left: (await TabShelf.load()).items.length, id: woke?.id };
});
check('tab menu gets "Snooze ▸" with times and workspaces', snz.labels.length === 4 && snz.labels.some(l => l && l['Next time I open']), snz.labels);
check('snoozing closes the tab', snz.gone, snz);
check('a due snooze reopens and leaves the shelf', snz.woke && snz.left === 0, snz);

// 4. Snooze ▸ Next time I open ▸ Home: reopens when "Home" is opened.
const ws = await page(async W2 => {
  const { mk, menuFor, wrapper, run, sleep, PA } = __t;
  const t = await mk('https://example.edu/home-later');
  await run(await menuFor(wrapper(t)), '🏠 Home');
  const gone = !(await chrome.tabs.query({})).some(x => x.id === t);
  await PA().setActiveWorkspace(VividMenu.windowId, W2);
  await sleep(1200);
  const woke = (await chrome.tabs.query({ windowId: VividMenu.windowId })).find(x => (x.url || x.pendingUrl || '').includes('/home-later'));
  await PA().setActiveWorkspace(VividMenu.windowId, undefined);
  return { gone, woke: !!woke, ws: woke && VividMenu.ext(woke).workspaceId };
}, arch.W2);
check('"Next time I open ▸ Home" reopens the tab when Home opens', ws.gone && ws.woke, ws);

await page(async () => { await chrome.storage.local.remove(TabShelf.KEY); return 'reset'; });
finish();
