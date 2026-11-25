// Live test for Tab Polish against the sandbox Vivaldi (node tools/harness/vh.mjs launch).
// SANDBOX ONLY: it closes the window's tabs and resets Tab Polish's storage. Usage: node test-tab-polish.mjs
import { page, check, finish, inject } from '../vivid-menu/test-helpers.mjs';

await inject('tab-polish/TabPolish.js', 'tab-polish/TabPolish.css');

const fx = await page(async () => {
  const { cleanSlate, sleep } = __t;
  await cleanSlate();
  await chrome.storage.local.remove(['tabPolish.notes', 'tabPolish.volume']);
  const mk = async u => (await chrome.tabs.create({ url: u, active: false })).id;
  const media = await mk('https://example.com/media'), noted = await mk('https://example.org/noted'), sleepy = await mk('https://example.net/sleepy');
  for (let i = 0; i < 40; i++) { const ts = await chrome.tabs.query({}); if ([media, noted, sleepy].every(id => ts.find(t => t.id === id)?.status === 'complete')) break; await sleep(150); }
  return { media, noted, sleepy };
});

// 1. Hibernated look (hibernating gives the tab a new id, so look it up by URL).
const hib = await page(async () => {
  const { sleep } = __t;
  const t = (await chrome.tabs.query({})).find(x => x.url.endsWith('/sleepy'));
  await chrome.tabs.discard(t.id);
  await sleep(800);
  const now = (await chrome.tabs.query({})).find(x => x.url.endsWith('/sleepy'));
  const w = document.querySelector(`.tab-wrapper[data-id="tab-${now.id}"]`);
  const fav = w?.querySelector('.favicon');
  return { discarded: now.discarded, marked: w?.hasAttribute('data-tp-discarded'), filter: fav && getComputedStyle(fav).filter, others: document.querySelectorAll('.tab-wrapper[data-tp-discarded]').length };
});
check('a hibernated tab is marked and its favicon greyed', hib.discarded && hib.marked && /grayscale/.test(hib.filter), hib);
check('only hibernated tabs are marked', hib.others === 1, hib);

// 2. Notes: add from the tab menu, survive a reload of the mod, remove.
const note = await page(async id => {
  const { menuFor, wrapper, run, names, answerPicker, sleep } = __t;
  const before = names(await menuFor(wrapper(id)));
  const p = run(await menuFor(wrapper(id)), 'Add note…');
  await answerPicker('reply by Friday');
  await p;
  await sleep(300);
  const dot = (await wrapper(id)).querySelector('.tp-note');
  return { before, title: dot?.title, label: dot?.getAttribute('aria-label') };
}, fx.noted);
check('tab menu gets "Add note…"', note.before.includes('Add note…'), note.before);
check('the note shows as a dot with the text as its tooltip', note.title === 'reply by Friday' && /Note: reply by Friday/.test(note.label), note);

await inject('tab-polish/TabPolish.js', 'tab-polish/TabPolish.css'); // like a restart: fresh mod, notes from storage
const kept = await page(async id => {
  const { wrapper, sleep, menuFor, names, run } = __t;
  await sleep(600);
  const title = (await wrapper(id)).querySelector('.tp-note')?.title;
  const menu = names(await menuFor(wrapper(id)));
  await run(await menuFor(wrapper(id)), 'Remove note');
  await sleep(300);
  return { title, menu, gone: !(await wrapper(id)).querySelector('.tp-note') };
}, fx.noted);
check('the note comes back after the mod reloads', kept.title === 'reply by Friday', kept);
check('"Edit note…" and "Remove note" replace "Add note…"', kept.menu.includes('Edit note…') && kept.menu.includes('Remove note'), kept.menu);
check('"Remove note" removes the dot', kept.gone, kept);

// 3. Volume: the mixer's slider sets the page's media volume and remembers it for the site.
const vol = await page(async id => {
  const { sleep } = __t;
  await chrome.scripting.executeScript({ target: { tabId: id }, func: () => { document.body.append(Object.assign(document.createElement('audio'), { id: 'probe' })); } });
  await chrome.tabs.update(id, { muted: true }); // muted tabs are listed even when silent
  await TabPolish.openMixer();
  const rows = [...document.querySelectorAll('.tp-mixer .tp-mix-row')];
  const row = rows.find(r => r.textContent.includes('Example Domain'));
  const slider = row?.querySelector('input[type=range]');
  slider.value = 30;
  slider.dispatchEvent(new Event('input'));
  await sleep(800);
  const [{ result }] = await chrome.scripting.executeScript({ target: { tabId: id }, func: () => document.getElementById('probe').volume });
  const remembered = (await chrome.storage.local.get('tabPolish.volume'))['tabPolish.volume'];
  document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
  await sleep(100);
  return { rows: rows.length, pct: row?.querySelector('.tp-mix-pct').textContent, pageVolume: result, remembered, closed: !document.querySelector('.tp-mixer') };
}, fx.media);
check('the mixer lists the tab', vol.rows >= 1, vol);
check('moving the slider sets the page\'s media volume', Math.abs(vol.pageVolume - 0.3) < 0.001 && vol.pct === '30%', vol);
check('the volume is remembered for the site', vol.remembered?.['example.com'] === 0.3, vol);
check('Esc closes the mixer', vol.closed, vol);

await page(async () => { await chrome.storage.local.remove(['tabPolish.notes', 'tabPolish.volume']); return 1; });
finish();
