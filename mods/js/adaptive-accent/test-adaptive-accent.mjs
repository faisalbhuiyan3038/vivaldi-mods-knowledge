// Measures stock "Accent from page" against Adaptive Accent on the fixture pages (known top colours), checks
// the colour never lags a tab behind, that frame text stays readable, and reports a few real sites.
// Sandbox only (node tools/harness/vh.mjs launch): it switches the theme and opens tabs, and restores the theme.
// Usage: node mods/js/adaptive-accent/test-adaptive-accent.mjs [--no-web]
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { connect, evaluate } from '../../../tools/harness/vh.mjs';

const page = (fn, ...args) => evaluate(`(${fn})(...${JSON.stringify(args)})`);
let failed = 0;
const check = (name, ok, detail = '') => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok ? '' : '  ' + JSON.stringify(detail)}`); if (!ok) failed++; };
const fixture = f => pathToFileURL(new URL(`fixtures/${f}`, import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')).href;
// What the frame should show by default on the test's dark theme, as Firefox's Adaptive Tab Bar Colour would:
// theme-color ignored (grey-meta: its blue header; gradient-meta: the theme's own #26272b), late-overlay: the light page once
// its loading screen goes, 1.5 s after the tab is shown, which only the page watcher catches; and colours that read
// badly with both black and white text darkened until white reaches 4.5:1 (matching: orange; mid red).
const FIXTURES = {
  'matching.html': [199, 83, 0], 'grey-meta.html': [26, 115, 232], 'gradient-meta.html': [38, 39, 43], 'dark-body.html': [18, 18, 18],
  'sticky-header.html': [46, 125, 50], 'spa.html': [123, 31, 162], 'white.html': [255, 255, 255], 'dark-red.html': [122, 16, 16], 'mid-red.html': [220, 55, 51], 'late-overlay.html': [244, 243, 235], 'fixed-nav.html': [244, 243, 235],
};
const WEB = process.argv.includes('--no-web') ? [] : ['https://github.com/vivaldi', 'https://en.wikipedia.org/wiki/Aurora', 'https://news.ycombinator.com/', 'https://developer.mozilla.org/en-US/'];

await evaluate('window.AdaptiveAccent?.stop?.(); 1'); // the stock run must see Vivaldi alone
// A theme with "Accent from page" on, used for both runs; the user's theme comes back at the end.
const saved = await page(async () => {
  const v = async p => { const r = await vivaldi.prefs.get(p); return Array.isArray(r) ? r : r?.value; };
  const sys = (await v('vivaldi.themes.system')).find(t => t.id === 'Vivaldi2');
  const t = { ...sys, id: '0aa0aa00-0000-4000-8000-0000000000aa', name: 'Adaptive test', backgroundImage: '', alpha: 0.3, blur: 0, accentFromPage: true, accentOnWindow: false, accentSaturationLimit: 1, colorWindowBg: '#1c1d20', colorBg: '#26272b', colorFg: '#e7e8eb', colorAccentBg: '#34363c', transparencyTabBar: true, transparencyTabs: true };
  const out = { current: await v('vivaldi.themes.current'), os: await v('vivaldi.theme.schedule.o_s'), user: await v('vivaldi.themes.user') };
  await vivaldi.prefs.set({ path: 'vivaldi.themes.user', value: [...out.user.filter(x => x.id !== t.id), t] });
  await vivaldi.prefs.set({ path: 'vivaldi.themes.current', value: t.id });
  await vivaldi.prefs.set({ path: 'vivaldi.theme.schedule.o_s', value: { light: t.id, dark: t.id } });
  await new Promise(r => setTimeout(r, 800));
  return out;
});

const urls = [...Object.keys(FIXTURES).map(fixture), ...WEB];
const ids = await page(async urls => { const ids = []; for (const url of urls) ids.push((await chrome.tabs.create({ url, active: false })).id); await new Promise(r => setTimeout(r, 4000)); return ids; }, urls);

// Show each tab and read what the frame shows: Vivaldi's accent, and with the mod also the painted address row.
const measureOne = id => page(async id => {
  const rgb = s => { const c = document.createElement('canvas').getContext('2d'); c.fillStyle = '#000'; c.fillStyle = s; c.fillRect(0, 0, 1, 1); return [...c.getImageData(0, 0, 1, 1).data].slice(0, 3); };
  await chrome.tabs.update(id, { active: true });
  await new Promise(r => setTimeout(r, 2600)); // past the SPA fixture's recolour
  const b = document.getElementById('browser'), bar = document.querySelector('.mainbar');
  const aa = getComputedStyle(b).getPropertyValue('--aa-bg').trim();
  const newTab = document.querySelector('#header .newtab .ToolbarButton-Button');
  return { id, accent: rgb(getComputedStyle(b).getPropertyValue('--colorAccentBg').trim()), aa: aa ? rgb(aa) : null, bar: rgb(getComputedStyle(bar).backgroundColor), text: rgb(getComputedStyle(bar).color), icon: newTab && rgb(getComputedStyle(newTab).color) };
}, id);
const measure = async () => { const out = []; for (const id of ids) out.push(await measureOne(id)); return out; };

const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
const hex = c => c ? '#' + c.map(v => v.toString(16).padStart(2, '0')).join('') : '—';
const lum = rgb => { const [r, g, b] = rgb.map(v => { v /= 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
const contrast = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };

const stock = await measure();
await evaluate(`chrome.storage.local.remove('adaptiveAccentSource')`); // start from the default order
await evaluate(`${readFileSync(new URL('../mod-commands/ModCommands.js', import.meta.url), 'utf8')}; 'ok'`);
await evaluate(`${readFileSync(new URL('AdaptiveAccent.js', import.meta.url), 'utf8')}; 'ok'`);
const mod = await measure();

console.log('\npage                         want      stock     mod       source');
const fixtures = Object.entries(FIXTURES);
let stockHits = 0, modHits = 0;
for (const [i, [name, want]] of fixtures.entries()) {
  const s = stock[i].accent, m = mod[i].aa;
  const sHit = dist(s, want) < 12, mHit = !!m && dist(m, want) < 12;
  stockHits += sHit; modHits += mHit;
  const src = await page(async id => AdaptiveAccent.cache.get(id)?.source || '', ids[i]);
  console.log(`${name.padEnd(28)} ${hex(want)}   ${hex(s)}${sHit ? ' ' : '✗'}  ${hex(m)}${mHit ? ' ' : '✗'}  ${src}`);
  check(`${name}: picks the colour at the top of the page`, mHit, { want: hex(want), got: hex(m) });
  check(`${name}: the address row is painted with it`, dist(mod[i].bar, m || [0, 0, 0]) < 12, hex(mod[i].bar));
  check(`${name}: frame text is readable (white ≥ 4.5:1, black ≥ 9:1)`, contrast(mod[i].text, mod[i].bar) >= (lum(mod[i].text) < 0.5 ? 9 : 4.5), { text: hex(mod[i].text), bar: hex(mod[i].bar) });
  check(`${name}: tab bar buttons are visible (≥ 3:1)`, !!mod[i].icon && contrast(mod[i].icon, m || [0, 0, 0]) >= 3, { icon: hex(mod[i].icon), bg: hex(m) });
}

// Address-bar suggestions keep the theme's dark popup, so their text must not take the white page's black.
await page(async id => { await chrome.tabs.update(id, { active: true }); await new Promise(r => setTimeout(r, 800)); const f = document.querySelector('.UrlBar-UrlField'); f.focus(); f.select(); return 1; }, ids[Object.keys(FIXTURES).indexOf('white.html')]);
{ const c = await connect(); await c.send('Input.insertText', { text: 'git' }); c.close(); }
const drop = await page(async () => {
  await new Promise(r => setTimeout(r, 1000));
  const rgb = s => { const c = document.createElement('canvas').getContext('2d'); c.fillStyle = '#000'; c.fillStyle = s; c.fillRect(0, 0, 1, 1); return [...c.getImageData(0, 0, 1, 1).data].slice(0, 3); };
  const d = document.querySelector('.OmniDropdown'), item = d?.querySelector('.OmniLinkItem:not(.OmniLinkItem--Highlighted) .OmniLinkItem-DisplayText') || d?.querySelector('.OmniLinkItem-DisplayText');
  const out = d && item ? { bg: rgb(getComputedStyle(d).backgroundColor), text: rgb(getComputedStyle(item).color) } : null;
  document.activeElement?.blur();
  return out;
});
check('white.html: address-bar suggestions are readable (≥ 4.5:1)', !!drop && contrast(drop.text, drop.bg) >= 4.5, drop && { text: hex(drop.text), bg: hex(drop.bg) });
console.log(`\nfixtures matched: stock ${stockHits}/${fixtures.length}, Adaptive Accent ${modHits}/${fixtures.length}`);
check('Adaptive Accent matches at least as often as stock', modHits >= stockHits, { stockHits, modHits });

for (const [i, url] of WEB.entries()) {
  const j = fixtures.length + i;
  const src = await page(async id => AdaptiveAccent.cache.get(id)?.source || 'not scriptable', ids[j]);
  console.log(`web  ${url.padEnd(42)} stock ${hex(stock[j].accent)}  mod ${hex(mod[j].aa)}  (${src})`);
}

// "Prefer theme-color" (Quick Commands): the grey theme-color beats the painted blue header, and the choice is kept.
const labels = await evaluate('ModCommands.list().map(c => c.label)');
check('both source choices are in Quick Commands', ['Adaptive Accent: Prefer theme-color', 'Adaptive Accent: Prefer top colour'].every(l => labels.includes(l)), labels);
const greyId = ids[Object.keys(FIXTURES).indexOf('grey-meta.html')];
const topPick = await page(async id => {
  await chrome.tabs.update(id, { active: true });
  await AdaptiveAccent.setPrefer('theme-color');
  await new Promise(r => setTimeout(r, 1000));
  const out = { aa: getComputedStyle(document.getElementById('browser')).getPropertyValue('--aa-bg').trim(), saved: (await chrome.storage.local.get('adaptiveAccentSource')).adaptiveAccentSource };
  await AdaptiveAccent.setPrefer('top');
  await new Promise(r => setTimeout(r, 1000));
  out.back = getComputedStyle(document.getElementById('browser')).getPropertyValue('--aa-bg').trim();
  return out;
}, greyId);
check('grey-meta.html with "Prefer theme-color": picks the grey theme-color and saves the choice', topPick.aa === 'rgb(241 241 241)' && topPick.saved === 'theme-color', topPick);
check('grey-meta.html back on "Prefer top colour": picks the blue header', topPick.back === 'rgb(26 115 232)', topPick);

// Hovering an inactive tab on the white page (black text) over a dark theme: the hover colour must not go dark.
const whiteId = ids[Object.keys(FIXTURES).indexOf('white.html')];
const tabAt = await page(async id => {
  await chrome.tabs.update(id, { active: true });
  await new Promise(r => setTimeout(r, 800));
  const r = document.querySelector('#tabs-container .tab-position .tab:not(.active)').getBoundingClientRect();
  return [Math.round(r.x + r.width / 2), Math.round(r.y + r.height / 2)];
}, whiteId);
{ const c = await connect(); await c.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: tabAt[0], y: tabAt[1] }); c.close(); }
const hover = await page(async () => {
  await new Promise(r => setTimeout(r, 400));
  const cv = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
  const t = document.querySelector('#tabs-container .tab-position .tab-wrapper:hover .tab:not(.active)');
  if (!t) return null;
  cv.fillStyle = getComputedStyle(document.querySelector('.mainbar')).backgroundColor; cv.fillRect(0, 0, 1, 1);
  cv.fillStyle = getComputedStyle(t).backgroundColor; cv.fillRect(0, 0, 1, 1); // the tab's colour laid over the frame
  const bg = [...cv.getImageData(0, 0, 1, 1).data].slice(0, 3);
  cv.fillStyle = getComputedStyle(t.querySelector('.title')).color; cv.fillRect(0, 0, 1, 1);
  return { bg, text: [...cv.getImageData(0, 0, 1, 1).data].slice(0, 3) };
});
{ const c = await connect(); await c.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 5, y: 400 }); c.close(); }
check('white.html: a hovered inactive tab keeps its title readable (≥ 4.5:1)', !!hover && contrast(hover.text, hover.bg) >= 4.5, hover && { text: hex(hover.text), bg: hex(hover.bg) });

// Scrolling: the fixed nav's gaps show the section scrolled under it, and the frame follows (the page watcher).
const scrolled = await page(async id => {
  await chrome.tabs.update(id, { active: true });
  await new Promise(r => setTimeout(r, 800));
  const aa = () => getComputedStyle(document.getElementById('browser')).getPropertyValue('--aa-bg').trim(), out = [];
  for (const y of [900, 0]) {
    await chrome.scripting.executeScript({ target: { tabId: id }, func: y => scrollTo(0, y), args: [y] });
    await new Promise(r => setTimeout(r, 900));
    out.push(aa());
  }
  return out;
}, ids[Object.keys(FIXTURES).indexOf('fixed-nav.html')]);
check('fixed-nav.html: scrolling the dark section under the see-through nav turns the frame dark, and back', scrolled.join() === 'rgb(15 21 19),rgb(244 243 235)', scrolled);

// Never a tab behind: switch fast between two pages and check the frame follows the last one.
const lag = await page(async (a, b) => {
  await chrome.tabs.update(a, { active: true });
  await new Promise(r => setTimeout(r, 120));
  await chrome.tabs.update(b, { active: true });
  await new Promise(r => setTimeout(r, 700));
  const c = document.createElement('canvas').getContext('2d'); c.fillStyle = getComputedStyle(document.querySelector('.mainbar')).backgroundColor; c.fillRect(0, 0, 1, 1);
  return [...c.getImageData(0, 0, 1, 1).data].slice(0, 3);
}, ids[0], ids[1]);
check('after a fast switch the frame shows the current page, not the previous one', dist(lag, FIXTURES['grey-meta.html']) < 12, hex(lag));

await page(async (ids, saved) => {
  await chrome.tabs.remove(ids);
  window.AdaptiveAccent?.stop?.();
  await chrome.storage.local.remove('adaptiveAccentSource');
  await vivaldi.prefs.set({ path: 'vivaldi.theme.schedule.o_s', value: saved.os });
  await vivaldi.prefs.set({ path: 'vivaldi.themes.current', value: saved.current });
  await vivaldi.prefs.set({ path: 'vivaldi.themes.user', value: saved.user });
  return 1;
}, ids, saved);
console.log(failed ? `\n${failed} check(s) failed` : '\nall checks passed');
process.exit(failed ? 1 : 0);
