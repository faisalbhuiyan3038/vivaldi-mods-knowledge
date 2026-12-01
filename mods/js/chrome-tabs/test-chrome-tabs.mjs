// Live test for Chrome Tabs against the sandbox Vivaldi (node tools/harness/vh.mjs launch).
// SANDBOX ONLY: it closes the window's tabs and resets Chrome Tabs' storage. Usage: node test-chrome-tabs.mjs
import { page, check, finish, inject } from '../vivid-menu/test-helpers.mjs';

await inject('chrome-tabs/ChromeTabs.js', 'chrome-tabs/ChromeTabs.css');

// Page-side helpers for this test.
await page(() => {
  window.__ct = {
    group: async (urls, title, color) => {
      const ids = [];
      for (const url of urls) ids.push((await chrome.tabs.create({ url, active: false })).id);
      const gid = await chrome.tabs.group({ tabIds: ids });
      await chrome.tabGroups.update(gid, { title, color });
      await __t.sleep(400);
      return { ids, key: VividMenu.ext(await chrome.tabs.get(ids[0])).group };
    },
    settle: async () => { await __t.sleep(300); await ChromeTabs.sync(); await __t.sleep(300); },
    chip: key => { const c = document.querySelector(`.ct-saved .ct-chip[data-key="${key}"]`); return c && { cls: c.className, text: c.textContent }; },
  };
  return 'ok';
});

// 1. An open stack is saved and shows as a chip in its colour.
const open = await page(async () => {
  await __t.cleanSlate();
  await chrome.storage.local.remove(ChromeTabs.KEY);
  const g = await __ct.group(['https://example.com/r1', 'https://example.com/r2'], 'Reading', 'blue');
  await __ct.settle();
  // tabs.get reports groupId -1 for a just-grouped tab; Vivaldi's own stack id is reliable.
  const order = (await chrome.tabs.query({})).filter(t => VividMenu.ext(t).group === g.key).map(t => t.url || t.pendingUrl).join();
  return { ...g, order, saved: (await ChromeTabs.load()).groups[g.key], chip: __ct.chip(g.key) };
});
check('an open stack is saved', open.saved?.open === true && open.saved.title === 'Reading' && open.saved.tabs.length === 2, open.saved);
check('its chip is on the bookmarks bar in the group colour', open.chip?.text === 'Reading' && /\bcolor2\b/.test(open.chip.cls) && !/closed/.test(open.chip.cls), open.chip);

// 2. Closing the stack's tabs keeps it, as a closed chip.
const closed = await page(async key => {
  const ids = (await chrome.tabs.query({})).filter(t => VividMenu.ext(t).group === key).map(t => t.id);
  await chrome.tabs.remove(ids);
  await __ct.settle();
  return { saved: (await ChromeTabs.load()).groups[key], chip: __ct.chip(key) };
}, open.key);
check('closing the stack keeps it saved, marked closed', closed.saved?.open === false && closed.saved.tabs.map(t => t.url).join() === open.order, closed.saved);
check('the chip stays, drawn as closed', /closed/.test(closed.chip?.cls || ''), closed.chip);

// 3. Clicking the chip reopens the group: same title, colour and tabs, saved once under its new key.
const back = await page(async key => {
  document.querySelector(`.ct-chip[data-key="${key}"]`).click();
  await __t.sleep(1200);
  await __ct.settle();
  const groups = await chrome.tabGroups.query({ title: 'Reading' });
  const tabs = groups[0] ? await chrome.tabs.query({ groupId: groups[0].id }) : [];
  const all = Object.values((await ChromeTabs.load()).groups).filter(g => g.title === 'Reading');
  return { color: groups[0]?.color, urls: tabs.map(t => t.url || t.pendingUrl), saved: all.map(g => ({ key: g.key, open: g.open })), oldGone: !all.some(g => g.key === key) };
}, open.key);
check('the chip reopens the group with its title, colour and tab order', back.color === 'blue' && back.urls.join() === open.order, back);
check('the group is saved once, under its new key', back.saved.length === 1 && back.saved[0].open && back.oldGone, back);

// 4. Ungrouping drops the save; the tabs stay open.
const ungrouped = await page(async () => {
  const g = await __ct.group(['https://example.org/u1', 'https://example.org/u2'], 'Loose', 'green');
  await __ct.settle();
  const before = !!(await ChromeTabs.load()).groups[g.key];
  await VividMenu.unstack(g.ids);
  await __ct.settle();
  const open = (await chrome.tabs.query({})).filter(t => g.ids.includes(t.id)).length;
  return { before, after: !!(await ChromeTabs.load()).groups[g.key], open };
});
check('ungrouping a stack forgets it and keeps its tabs', ungrouped.before && !ungrouped.after && ungrouped.open === 2, ungrouped);

// 5. Tab menu ▸ Close group / Delete group.
const menu = await page(async () => {
  const a = await __ct.group(['https://example.net/c1', 'https://example.net/c2'], 'Closer', 'red');
  const b = await __ct.group(['https://example.net/d1', 'https://example.net/d2'], 'Doomed', 'purple');
  await __ct.settle();
  const labels = __t.names(await __t.menuFor(__t.wrapper(a.ids[0])));
  await __t.run(await __t.menuFor(__t.wrapper(a.ids[0])), 'Close group');
  await __t.run(await __t.menuFor(__t.wrapper(b.ids[0])), 'Delete group');
  await __ct.settle();
  const s = await ChromeTabs.load();
  const open = new Set((await chrome.tabs.query({})).map(t => t.id));
  return { labels, a: s.groups[a.key]?.open, b: !!s.groups[b.key], aTabs: a.ids.some(id => open.has(id)), bTabs: b.ids.some(id => open.has(id)), chipB: !!__ct.chip(b.key) };
});
check('a stacked tab\'s menu offers Close group and Delete group', menu.labels.includes('Close group') && menu.labels.includes('Delete group'), menu.labels);
check('Close group closes the tabs and keeps the group', menu.a === false && !menu.aTabs, menu);
check('Delete group closes the tabs and forgets the group', !menu.b && !menu.bTabs && !menu.chipB, menu);

await page(async () => { await chrome.storage.local.remove(ChromeTabs.KEY); return 'reset'; });
finish();
