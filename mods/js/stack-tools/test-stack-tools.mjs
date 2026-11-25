// Live test for Stack Tools + VividMenu against the sandbox Vivaldi (node tools/harness/vh.mjs launch).
// Injects both mods, builds fixtures (workspaces, stacks, a bookmark folder), runs every menu item and
// checks the result in Vivaldi's own tab data. Changes no files.
// SANDBOX ONLY: it starts by closing every tab in the window. Usage: node test-stack-tools.mjs
import { page, check, finish, inject } from '../vivid-menu/test-helpers.mjs';

await inject('stack-tools/StackTools.js');

// 1. Pure function.
const urls = await page(() => [
  StackTools.extractUrls('a https://x.com/1, [y](https://y.com/2)\n- z.org\nfile.txt'),
  StackTools.extractUrls('one https://x.com'),
]);
check('extractUrls finds URLs, markdown links and bare-domain lines', JSON.stringify(urls[0]) === JSON.stringify(['https://x.com/1', 'https://y.com/2', 'https://z.org/']), urls[0]);
check('extractUrls ignores a single URL case (caller needs 2+)', urls[1].length === 1, urls[1]);

// 2. Fixtures: two workspaces, a stack in "Home", a stack and a loose tab in the default workspace.
const fx = await page(async () => {
  const { cleanSlate, sleep } = __t;
  const { W2 } = await cleanSlate();
  const mk = async u => (await chrome.tabs.create({ url: u, active: false })).id;
  const [h1, h2, l1, l2, loose] = [await mk('https://example.net/h1'), await mk('https://example.net/h2'), await mk('https://example.com/l1'), await mk('https://example.com/l2'), await mk('https://example.org/loose')];
  // Stack first, then move it: creating a stack pulls its tabs into the active workspace.
  const home = await VividMenu.moveToStack([h1, h2], { title: 'Home stack' });
  await VividMenu.moveToWorkspace([h1, h2], W2);
  const local = await VividMenu.moveToStack([l1, l2], { title: 'Local stack' });
  await sleep(600);
  return { W2, h1, h2, l1, l2, loose, home, local };
});
check('fixtures: two stacks created', !!fx.home && !!fx.local, fx);

// 3. Move to stack menu: stacks from every workspace under workspace headings.
const menu = await page(async id => __t.names(await __t.menuFor(__t.wrapper(id))), fx.loose);
const sub = menu.find(n => n && n['Move to stack'])?.['Move to stack'] || [];
check('tab menu gets "Move to stack ▸"', sub.length > 0, menu);
check('lists stacks from every workspace with headings', ['[Default]', 'Local stack', '[🏠 Home]', 'Home stack'].every(x => sub.includes(x)), sub);
check('no "Remove from stack" for a loose tab', !sub.includes('Remove from stack'), sub);

// 4. Into a stack in another workspace.
const moved = await page(async (id, home) => {
  await __t.run(await __t.menuFor(__t.wrapper(id)), 'Home stack');
  const e = await __t.ext(id);
  return { group: e.group, ws: e.workspaceId, home };
}, fx.loose, fx.home);
check('joins the other workspace\'s stack and moves there', moved.group === moved.home && moved.ws === fx.W2, moved);

// 5. New stack… via the picker, then Remove from stack.
const fresh = await page(async (a, b) => {
  const { menuFor, wrapper, run, answerPicker, ext, sleep, names } = __t;
  const t1 = (await chrome.tabs.create({ url: 'https://example.org/n1', active: false })).id;
  const t2 = (await chrome.tabs.create({ url: 'https://example.org/n2', active: false })).id;
  const single = names(await menuFor(wrapper(t1))).find(n => n && n['Move to stack'])?.['Move to stack'] || [];
  // Select t1 + t2 the way a user does: activate one, Ctrl+click the other.
  await chrome.tabs.update(t1, { active: true });
  await sleep(300);
  const el = (await wrapper(t2)).querySelector('.tab');
  for (const type of ['mousedown', 'mouseup', 'click']) el.dispatchEvent(new MouseEvent(type, { bubbles: true, cancelable: true, button: 0, ctrlKey: true }));
  await sleep(400);
  const nodes = await menuFor(wrapper(t2));
  const p = run(nodes, 'New stack from 2 tabs…');
  await answerPicker('Reading');
  await p;
  await sleep(500);
  const e1 = await ext(t1), e2 = await ext(t2);
  const titled = (await VividMenu.stacks()).find(s => s.id === e1.group && e2.group === e1.group);
  // Remove a tab from the default-workspace stack. Members show (in the substrip) only while the stack is active.
  await chrome.tabs.update(a, { active: true });
  await run(await menuFor(wrapper(a)), 'Remove from stack');
  const ea = await ext(a), eb = await ext(b);
  return { single, newGroup: !!e1.group, title: titled?.title, removed: !ea.group, t1, t2 };
}, fx.l1, fx.l2);
check('no "New stack" for a single tab (Vivaldi has no one-tab stacks)', !fresh.single.some(n => typeof n === 'string' && n.startsWith('New stack')), fresh.single);
check('"New stack from 2 tabs…" stacks the selection under the picker\'s name', fresh.newGroup && fresh.title === 'Reading', fresh);
check('"Remove from stack" ungroups only that tab', fresh.removed, fresh);

// 6. Bookmark folder → stack.
const folder = await page(async () => {
  const { menuFor, run, sleep, names } = __t;
  await vivaldi.prefs.set({ path: 'vivaldi.bookmarks.bar.visible', value: true });
  // The bar's folder isn't the tree root's first child in Vivaldi; ask a bar item for its parent.
  const onBar = document.querySelector('.bookmark-bar [data-id]');
  if (!onBar) return { error: 'bookmark bar is empty or hidden' };
  const [{ parentId }] = await chrome.bookmarks.get(onBar.dataset.id);
  const f = await chrome.bookmarks.create({ parentId, title: 'Trip plan', index: 0 }); // first, so it never overflows
  for (const n of [1, 2, 3]) await chrome.bookmarks.create({ parentId: f.id, title: 't' + n, url: `https://example.com/trip${n}` });
  await sleep(800);
  const el = document.querySelector(`.bookmarkbarItem.folder[data-id="${f.id}"]`);
  if (!el) return { error: 'folder not on bar' };
  const nodes = await menuFor(el);
  const label = names(nodes).find(n => typeof n === 'string' && n.startsWith('Open folder as stack'));
  await run(nodes, label);
  await sleep(800);
  const s = (await VividMenu.stacks()).find(x => x.title === 'Trip plan');
  await chrome.bookmarks.removeTree(f.id);
  return { label, size: s?.tabIds.length, ids: s?.tabIds };
});
check('bookmark folder menu gets "Open folder as stack (3)"', folder.label === 'Open folder as stack (3)', folder);
check('opens the folder as one stack named after it', folder.size === 3, folder);

// 7. Paste several links into the address field.
const pasted = await page(async () => {
  const { answerPicker, sleep } = __t;
  const input = document.querySelector('.UrlBar-AddressField input');
  input.focus();
  const dt = new DataTransfer();
  dt.setData('text/plain', 'https://example.edu/p1\nhttps://example.edu/p2\nhttps://example.edu/p3');
  input.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }));
  await answerPicker(null);
  await sleep(1200);
  const s = (await VividMenu.stacks()).find(x => x.title === 'example.edu');
  return { size: s?.tabIds.length, ids: s?.tabIds, fieldUntouched: !input.value.includes('example.edu/p2') };
});
check('pasting 3 links opens them as a stack named after the site', pasted.size === 3, pasted);
check('the address field doesn\'t get the pasted text', pasted.fieldUntouched, pasted);

// Cleanup: close everything the test opened.
await page(async ids => { await chrome.tabs.remove(ids.filter(Boolean)); return 'clean'; },
  [fx.h1, fx.h2, fx.l1, fx.l2, fx.loose, fresh.t1, fresh.t2, ...(folder.ids || []), ...(pasted.ids || [])]);

finish();
