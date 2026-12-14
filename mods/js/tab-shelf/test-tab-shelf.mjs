// Live test for Tab Shelf against the sandbox Vivaldi (node tools/harness/vh.mjs launch).
// SANDBOX ONLY: it closes the window's tabs and resets Tab Shelf's storage. Usage: node test-tab-shelf.mjs
import { page, check, finish, inject } from '../vivid-menu/test-helpers.mjs';

await inject('tab-shelf/TabShelf.js', 'mod-commands/ModCommands.js');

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

// 5. The toolbar menu: settings, search, remove, background reopen, a deleted workspace, Clear.
const menu = await page(async W2 => {
  const { cleanSlate, mk, sleep, ext } = __t;
  await cleanSlate();
  const at = Date.now() - 2 * 36e5;
  const item = (name, o = {}) => ({ url: `https://${name}.test/`, title: name, workspaceId: 0, stackId: null, stackTitle: null, closedAt: at, ...o });
  await chrome.storage.local.set({ [TabShelf.KEY]: { items: [item('alpha'), item('beta'), item('gone-ws', { workspaceId: 999 }), item('nap', { wakeAt: Date.now() + 36e5 })], lastActive: {} } });
  const q = s => document.querySelector(s), qa = s => [...document.querySelectorAll(s)];
  const titles = () => qa('.ts-menu .ts-title').map(n => n.textContent);
  const r = {};
  await TabShelf.toggleMenu();
  await sleep(200);
  r.open = !!q('.ts-menu:popover-open');
  r.rows = titles();
  r.defaults = q('.ts-switch').checked && q('.ts-hours').value === '12' && document.activeElement === q('.ts-search');
  r.snoozeHint = qa('.ts-menu .ts-hint')[0]?.textContent || '';

  const search = q('.ts-search');
  search.value = 'alp'; search.dispatchEvent(new Event('input'));
  await sleep(200);
  r.filtered = titles();
  r.filteredButtons = qa('.ts-sec > button').map(b => b.textContent);
  search.value = ''; search.dispatchEvent(new Event('input'));
  await sleep(200);

  // × removes beta without opening it.
  qa('.ts-row').find(n => n.textContent.includes('beta')).querySelector('.ts-del').click();
  await sleep(300);
  r.afterDel = { rows: titles(), stored: (await TabShelf.load()).items.map(i => i.title), tabs: (await chrome.tabs.query({})).some(t => (t.url || t.pendingUrl || '').includes('beta.test')) };

  // Ctrl+click reopens alpha in the background; the menu stays open.
  qa('.ts-row').find(n => n.textContent.includes('alpha')).querySelector('.ts-open').dispatchEvent(new MouseEvent('click', { bubbles: true, ctrlKey: true }));
  await sleep(800);
  const alpha = (await chrome.tabs.query({ windowId: VividMenu.windowId })).find(t => (t.url || t.pendingUrl || '').includes('alpha.test'));
  r.bg = { opened: !!alpha, active: alpha?.active, open: !!q('.ts-menu:popover-open'), rows: titles() };
  // The same entry again (a stale menu in another window) doesn't open a second tab.
  r.again = await TabShelf.restore([item('alpha')], { focus: false });

  // An entry whose workspace was deleted reopens in the current one, where you can see it.
  qa('.ts-row').find(n => n.textContent.includes('gone-ws')).querySelector('.ts-open').click();
  await sleep(800);
  const gone = (await chrome.tabs.query({ windowId: VividMenu.windowId })).find(t => (t.url || t.pendingUrl || '').includes('gone-ws.test'));
  r.goneWs = { ws: gone && (await ext(gone.id)).workspaceId || 0, active: VividMenu.activeWorkspace(), focused: gone?.active, closed: !q('.ts-menu:popover-open') };

  // Settings: off stops archiving; on again starts every clock from now; a shorter time too; bad input is fixed.
  const old = await mk('https://example.org/idle');
  await sleep(400);
  const setIdle = async () => { const s = await TabShelf.load(); s.lastActive[(await ext(old)).ext_id] = Date.now() - 13 * 36e5; await chrome.storage.local.set({ [TabShelf.KEY]: s }); };
  const alive = async () => (await chrome.tabs.query({})).some(t => t.id === old);
  await TabShelf.toggleMenu(); await sleep(200);
  const sw = q('.ts-switch'), hours = q('.ts-hours');
  sw.click(); await sleep(300);
  r.off = { stored: (await TabShelf.load()).settings?.autoArchive, hoursDisabled: hours.disabled };
  await setIdle(); await TabShelf.sweep(); await sleep(300);
  r.off.kept = await alive();
  sw.click(); await sleep(300);
  await setIdle(); await TabShelf.sweep(); await sleep(300);
  r.reOn = { stored: (await TabShelf.load()).settings?.autoArchive, kept: await alive() };
  hours.value = '0'; hours.dispatchEvent(new Event('change')); await sleep(300);
  r.clamped = { shown: hours.value, stored: (await TabShelf.load()).settings?.hours };
  await setIdle(); await TabShelf.sweep(); await sleep(300);
  r.clamped.kept = await alive();
  hours.value = ''; hours.dispatchEvent(new Event('change')); await sleep(300);
  r.emptyReverts = hours.value;
  // With `since` in the past again, the 1 h limit does archive it.
  const s = await TabShelf.load(); s.settings.since = 0; await chrome.storage.local.set({ [TabShelf.KEY]: s });
  await setIdle(); await TabShelf.sweep(); await sleep(500);
  r.archivesAfter = !await alive();

  // Clear asks first, then empties the archive but keeps the snooze.
  await sleep(300);
  const clear = () => qa('.ts-sec > button').find(b => /^Clear|^Remove all/.test(b.textContent));
  clear().click(); await sleep(200);
  r.armed = { text: clear().textContent, left: (await TabShelf.load()).items.length };
  clear().click(); await sleep(400);
  r.cleared = (await TabShelf.load()).items.map(i => i.title);
  r.emptyText = titles();
  q('.ts-menu').hidePopover();
  return r;
}, arch.W2);
check('the menu opens with archived and snoozed tabs, and the defaults', menu.open && menu.rows.join() === 'nap,alpha,beta,gone-ws' && menu.defaults && /^wakes /.test(menu.snoozeHint), menu);
check('search filters the rows and the bulk buttons follow it', menu.filtered.join() === 'alpha' && menu.filteredButtons.join() === 'Reopen 1,Remove 1', menu);
check('× removes an entry without opening it', !menu.afterDel.rows.includes('beta') && !menu.afterDel.stored.includes('beta') && !menu.afterDel.tabs, menu.afterDel);
check('Ctrl+click reopens in the background and keeps the menu open', menu.bg.opened && !menu.bg.active && menu.bg.open && !menu.bg.rows.includes('alpha'), menu.bg);
check('an entry already reopened isn\'t opened twice', menu.again === 0, menu.again);
check('a deleted workspace reopens in the current one', menu.goneWs.ws === menu.goneWs.active && menu.goneWs.focused && menu.goneWs.closed, menu.goneWs);
check('switching archiving off keeps idle tabs open', menu.off.stored === false && menu.off.hoursDisabled && menu.off.kept, menu.off);
check('switching it back on closes nothing at once', menu.reOn.stored === true && menu.reOn.kept, menu.reOn);
check('0 h is clamped to 1 h, which also counts from now', menu.clamped.shown === '1' && menu.clamped.stored === 1 && menu.clamped.kept, menu.clamped);
check('an empty time puts the saved one back', menu.emptyReverts === '1', menu.emptyReverts);
check('the new time archives once its clock runs out', menu.archivesAfter, menu);
check('Clear asks first, then keeps only snoozed tabs', /\?$/.test(menu.armed.text) && menu.armed.left > 1 && menu.cleared.join() === 'nap', menu);

// 3. A tab in use isn't idle: one switched to 13 h ago and shown since then (a long video, or the tab restored
// as active at startup) stays open after you leave it.
const inUse = await page(async () => {
  const { mk, sleep } = __t;
  await chrome.storage.local.remove(TabShelf.KEY);
  const a = await mk('https://example.org/watching'), b = await mk('https://example.org/next');
  // Leaving a tab stamps it too: leave one that is never archived, so only `a` gets the faked time.
  const blank = (await chrome.tabs.create({ url: 'about:blank', active: true })).id;
  await sleep(400);
  const realNow = Date.now;
  Date.now = () => realNow() - 13 * 36e5; // the switch to it happened 13 h ago
  try { await chrome.tabs.update(a, { active: true }); await sleep(300); } finally { Date.now = realNow; }
  await TabShelf.sweep(); await sleep(300); // while it's shown
  await chrome.tabs.update(b, { active: true }); await sleep(300);
  await TabShelf.sweep(); await sleep(500); // after leaving it
  const open = (await chrome.tabs.query({})).some(t => t.id === a);
  await chrome.tabs.remove([a, b, blank]).catch(() => {});
  return { open, archived: (await TabShelf.load()).items.map(i => i.url) };
});
check('a tab used for 13 h isn\'t archived when you leave it', inUse.open && !inUse.archived.length, inUse);

await page(async () => { await chrome.storage.local.remove(TabShelf.KEY); return 'reset'; });
finish();
