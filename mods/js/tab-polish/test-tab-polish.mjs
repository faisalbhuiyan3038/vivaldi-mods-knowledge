// Live test for Tab Polish against the sandbox Vivaldi (node tools/harness/vh.mjs launch).
// SANDBOX ONLY: it closes the window's tabs and resets Tab Polish's storage. Usage: node test-tab-polish.mjs
import { createServer } from 'node:http';
import { page, check, finish, inject } from '../vivid-menu/test-helpers.mjs';
import { connect, evaluate } from '../../../tools/harness/vh.mjs';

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

// 2b. The note in Vivaldi's hover card: real pointer moves, since Vivaldi opens the card on hover.
const cdp = await connect();
const moveTo = (x, y) => cdp.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y });
async function hover(id) { // a tab id, or null for the collapsed stack
  const p = await page(async id => { const r = (id ? await __t.wrapper(id) : document.querySelector('.tab-wrapper.group')).getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; }, id);
  await moveTo(p.x - 3, p.y);
  await moveTo(p.x, p.y);
  return page(async () => {
    await __t.sleep(1200);
    return [...document.querySelectorAll('#vivaldi-tooltip .tooltip-item')].map(i => { const n = i.querySelector('.tp-card-note'); return { title: i.querySelector('.title').textContent, note: n?.textContent ?? null, seen: !!n?.checkVisibility() && n.getBoundingClientRect().bottom <= i.getBoundingClientRect().bottom }; });
  });
}
const away = async () => { await moveTo(700, 55); await page(() => __t.sleep(800).then(() => 1)); }; // the address bar: over page content the card stays
const card1 = await hover(fx.noted), card2 = await hover(fx.media), card3 = await hover(fx.noted);
check('the hover card shows the note', card1.length === 1 && card1[0].note === 'reply by Friday' && card1[0].seen, card1);
check('moving on to a tab without a note clears it', card2.length === 1 && card2[0].note === null, card2);
check('moving back shows it again', card3[0]?.note === 'reply by Friday', card3);
// A collapsed stack's card lists its tabs (two-level and accordion stacks show single cards).
const stacking = await page(async ids => {
  const { value } = await vivaldi.prefs.get('vivaldi.tabs.stacking.mode');
  await vivaldi.prefs.set({ path: 'vivaldi.tabs.stacking.mode', value: 'dotted' });
  await chrome.tabs.group({ tabIds: ids });
  await __t.sleep(1500);
  return value;
}, [fx.noted, fx.media]);
await away();
const stackCard = await hover(null);
check('a stack card shows the note on the right tab only', stackCard.length === 2 && stackCard.filter(c => c.note).length === 1 && stackCard.find(c => c.note)?.seen && stackCard.find(c => c.note).note === 'reply by Friday', stackCard);
await away();
await page(async (ids, value) => { await VividMenu.unstack(ids); await vivaldi.prefs.set({ path: 'vivaldi.tabs.stacking.mode', value }); await __t.sleep(1500); return 1; }, [fx.noted, fx.media], stacking);
cdp.close();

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

// 4. Vivaldi's tab icon after each mixer action, on a tab really playing sound (a faint 19 kHz tone nobody hears).
const RATE = 44100, N = RATE * 2, wav = Buffer.alloc(44 + N * 2);
wav.write('RIFF', 0); wav.writeUInt32LE(36 + N * 2, 4); wav.write('WAVEfmt ', 8); wav.writeUInt32LE(16, 16); wav.writeUInt16LE(1, 20); wav.writeUInt16LE(1, 22);
wav.writeUInt32LE(RATE, 24); wav.writeUInt32LE(RATE * 2, 28); wav.writeUInt16LE(2, 32); wav.writeUInt16LE(16, 34); wav.write('data', 36); wav.writeUInt32LE(N * 2, 40);
for (let i = 0; i < N; i++) wav.writeInt16LE(Math.sin(i / RATE * 2 * Math.PI * 19000) * 300, 44 + i * 2);
const server = createServer((q, r) => {
  r.setHeader('content-type', q.url === '/t.wav' ? 'audio/wav' : 'text/html');
  r.end(q.url === '/t.wav' ? wav : '<title>Tone</title><audio id="a" loop src="/t.wav"></audio>');
});
await new Promise(ok => server.listen(0, '127.0.0.1', ok));
const origin = `http://127.0.0.1:${server.address().port}`;
const tone = await page(async url => (await chrome.tabs.create({ url, active: true })).id, origin + '/one');
const play = async () => { await page(() => __t.sleep(1500).then(() => 1)); await evaluate('a.play().then(() => 1)', origin); }; // through CDP: counts as a user gesture
const state = () => page(async id => {
  await __t.sleep(2500); // Chromium waits about 2 s before calling a tab silent
  const t = await chrome.tabs.get(id), cls = (await __t.wrapper(id)).querySelector('.tab').classList;
  const icon = document.querySelector(`.tab-wrapper[data-id="tab-${id}"] .tab-audio`) ? (cls.contains('audio-muted') ? 'muted' : 'playing') : 'none';
  const row = [...document.querySelectorAll('.tp-mix-row')].find(r => r.textContent.includes('Tone'));
  return { icon, audible: t.audible, muted: t.mutedInfo.muted, flag: !!VividMenu.ext(t).vivaldi_tab_muted, pct: row?.querySelector('.tp-mix-pct').textContent, button: row?.querySelector('button').textContent };
}, tone);
const volume = () => evaluate('a.volume', origin);
const act = (what, v) => page(async (what, v) => {
  if (!document.querySelector('.tp-mixer')) await TabPolish.openMixer();
  const row = [...document.querySelectorAll('.tp-mix-row')].find(r => r.textContent.includes('Tone')), s = row.querySelector('input');
  if (what === 'button') row.querySelector('button').click();
  else { for (const x of v) { s.value = x; s.dispatchEvent(new Event('input')); await __t.sleep(30); } s.dispatchEvent(new Event('change')); }
}, what, v);
const is = (x, icon, muted) => x.icon === icon && x.muted === muted && x.flag === muted && x.audible;
await play();
const on = await state();
check('a playing tab shows the playing icon', is(on, 'playing', false), on);
let s = null;
for (const [name, what, v, icon, muted] of [
  ['slider to 30%', 'slide', [60, 30], 'playing', false], ['Mute', 'button', 0, 'muted', true], ['Unmute', 'button', 0, 'playing', false],
  ['dragging to 0 shows muted, not no icon', 'slide', [20, 10, 2, 0], 'muted', true], ['dragging back up', 'slide', [10, 50], 'playing', false],
  ['dragging to 0 again', 'slide', [20, 0], 'muted', true],
]) { await act(what, v); s = await state(); check(`icon: ${name}`, is(s, icon, muted), s); }
check('the volume under a drag to 0 is kept', await volume() === 0.5 && s.button === 'Unmute' && s.pct === '0%', [await volume(), s]);
await act('button'); s = await state();
check('Unmute after a drag to 0 brings that volume back', is(s, 'playing', false) && s.pct === '50%' && await volume() === 0.5, s);
// Muted in Vivaldi, unmuted in the mixer, then a page load: it used to come back muted.
const native = (id, muteTab) => page((id, muteTab) => vivaldi.tabsPrivate.update(id, { muteTab }).then(() => 1), id, muteTab);
await native(tone, true); await state(); await page(() => { TabPolish.closeMixer(); return 1; });
await act('button'); s = await state();
check('icon: muted in Vivaldi, unmuted in the mixer', is(s, 'playing', false), s);
await page((id, url) => chrome.tabs.update(id, { url }).then(() => 1), tone, origin.replace('127.0.0.1', 'localhost') + '/two');
await page(() => { TabPolish.closeMixer(); return __t.sleep(1500).then(() => 1); });
await evaluate('a.play().then(() => 1)', '/two'); s = await state();
check('icon: still playing after loading another page', is(s, 'playing', false), s);
// The native speaker still works in one click after the mixer.
await page(async id => { (await __t.wrapper(id)).querySelector('.tab-audio').click(); return 1; }, tone); s = await state();
check('icon: one click on the tab speaker mutes after using the mixer', is(s, 'muted', true), s);
await page(id => chrome.tabs.remove(id).then(() => 1), tone);
server.close();

await page(async () => { await chrome.storage.local.remove(['tabPolish.notes', 'tabPolish.volume']); return 1; });
finish();
