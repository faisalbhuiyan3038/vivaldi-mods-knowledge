#!/usr/bin/env node
// Halo scenario matrix: drives a sandbox Vivaldi (tools/harness, `node vh.mjs launch`) through layout
// combinations, injects Halo live, checks layout invariants and that Quick Commands really shows,
// and writes a screenshot per scenario plus a contact sheet. Restores every pref it touches.
// Usage: node test-halo.mjs [outDir] [--no-qc] [--only name,name]
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { dirname, join, resolve } from 'node:path';
import { evaluate, connect, injectCss } from '../../../tools/harness/vh.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const harness = resolve(here, '../../../tools/harness');
const args = process.argv.slice(2);
const flag = n => { const i = args.indexOf(n); return i < 0 ? null : args.splice(i, 2)[1]; };
const only = flag('--only')?.split(',') ?? null;
const withQc = !args.includes('--no-qc');
const OUT = resolve(args.find(a => !a.startsWith('--')) || 'halo-test-out');
mkdirSync(OUT, { recursive: true });

const sleep = ms => new Promise(r => setTimeout(r, ms));
const ps = (file, ...a) => spawnSync('powershell', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', join(harness, file), ...a.map(String)], { encoding: 'utf8' });

const PREFS = ['vivaldi.auto_hide.enabled', 'vivaldi.tabs.bar.position', 'vivaldi.address_bar.position',
  'vivaldi.panels.position', 'vivaldi.panels.as_overlay.enabled', 'vivaldi.status_bar.display',
  'vivaldi.bookmarks.bar.visible', 'vivaldi.tabs.visible', 'vivaldi.tabs.stacking.mode', 'vivaldi.theme.schedule.o_s'];
const BASE = { 'vivaldi.auto_hide.enabled': true, 'vivaldi.tabs.bar.position': 'top', 'vivaldi.address_bar.position': 'top',
  'vivaldi.panels.position': 'left', 'vivaldi.panels.as_overlay.enabled': false, 'vivaldi.status_bar.display': 'on',
  'vivaldi.bookmarks.bar.visible': false, 'vivaldi.tabs.visible': true, 'vivaldi.tabs.stacking.mode': 'substrip',
  'vivaldi.theme.schedule.o_s': { light: 'Vivaldi2', dark: 'Vivaldi2' } };

const getPrefs = () => evaluate(`Promise.all(${JSON.stringify(PREFS)}.map(p=>new Promise(r=>vivaldi.prefs.get(p,v=>r([p,v&&v.value!==undefined?v.value:v])))))`);
const setPrefs = async o => { await evaluate(`(()=>{for(const [path,value] of ${JSON.stringify(Object.entries(o))}) vivaldi.prefs.set({path,value});return 1})()`); await sleep(1300); };
const inject = async () => {
  await evaluate(injectCss(readFileSync(join(here, 'Halo.css'), 'utf8')));
  await evaluate(`document.getElementById('halo-pill') ? 1 : (eval(${JSON.stringify(readFileSync(join(here, 'Halo.js'), 'utf8'))}), 1)`);
};
const panelsShown = () => evaluate(`(()=>{const p=document.querySelector('#panels-container');return !!p&&p.getBoundingClientRect().width>0})()`);

// Runs in the UI. Forces auto-hide bars open, measures, returns [{name, ok, detail}].
const CHECKS = `(async () => {
  const B = document.querySelector('#browser'), vw = innerWidth, vh = innerHeight, res = [];
  const ok = (name, cond, detail = '') => res.push({ name, ok: !!cond, detail: String(detail) });
  const R = e => e.getBoundingClientRect();
  const shown = e => { if (!e) return false; const c = getComputedStyle(e), r = R(e); return c.display !== 'none' && c.visibility !== 'hidden' && r.width > 0 && r.height > 0; };
  const inView = r => r.width > 0 && r.height > 0 && r.left >= -1 && r.top >= -1 && r.right <= vw + 1 && r.bottom <= vh + 1;
  const fmt = r => [r.left, r.top, r.width, r.height].map(Math.round).join(',');
  const fullscreen = B.classList.contains('fullscreen'), autoHide = B.classList.contains('auto-hide');
  const wraps = [...document.querySelectorAll('#browser > .auto-hide-wrapper')];
  wraps.forEach(w => w.classList.add('show'));
  await new Promise(r => setTimeout(r, 450));

  for (const w of wraps) if (shown(w)) ok('bar inside window: ' + w.className.replace('auto-hide-wrapper ', ''), inView(R(w)), fmt(R(w)));
  for (let i = 0; i < wraps.length; i++) for (let j = i + 1; j < wraps.length; j++) {
    const a = R(wraps[i]), b = R(wraps[j]);
    const area = Math.max(0, Math.min(a.right, b.right) - Math.max(a.left, b.left)) * Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top));
    if (autoHide && !fullscreen && shown(wraps[i]) && shown(wraps[j])) ok('bars do not overlap: ' + wraps[i].classList[1] + '/' + wraps[j].classList[1], area < 4, Math.round(area) + 'px²');
  }
  const stack = document.querySelector('#webpage-stack');
  ok('page area visible', stack && inView(R(stack)), stack && fmt(R(stack)));
  if (!fullscreen) ok('page rounded (Halo applied)', stack && getComputedStyle(stack).borderTopLeftRadius === '16px', stack && getComputedStyle(stack).borderTopLeftRadius);
  const url = document.querySelector('.UrlBar-AddressField');
  if (url && shown(url)) ok('address field usable', inView(R(url)) && R(url).width >= 160, fmt(R(url)));
  const tabsOn = await new Promise(r => vivaldi.prefs.get('vivaldi.tabs.visible', v => r(v.value ?? v)));
  if (tabsOn && !fullscreen) {
    const tabs = [...document.querySelectorAll('.tab-position .tab')].filter(shown);
    ok('tabs visible', tabs.length > 0 && tabs.every(t => inView(R(t))), tabs.length + ' tabs');
    const active = document.querySelector('.tab-position .tab.active');
    ok('active tab readable', active && R(active).height >= 20 && R(active).width >= 24, active && fmt(R(active)));
  }
  const pill = document.getElementById('halo-pill');
  ok('resting pill only with auto-hide', !!pill && (getComputedStyle(pill).display === 'flex') === (autoHide && !fullscreen), pill && getComputedStyle(pill).display);
  // Regression guard for the Quick Commands bug: no filtered/blurred element may contain fixed-position UI.
  const bad = [...B.querySelectorAll('*')].filter(e => !e.classList.contains('auto-hide-wrapper') && !e.matches('#halo-pill') && (() => { const c = getComputedStyle(e); return c.backdropFilter !== 'none' || c.filter !== 'none'; })())
    .filter(e => [...e.querySelectorAll('*')].some(d => getComputedStyle(d).position === 'fixed'));
  ok('no blur/filter wraps fixed popups', bad.length === 0, bad.map(e => e.id || e.className).join(' ; '));
  if (document.querySelector('.vivaldi-settings')) {
    const cur = document.querySelector('.vivaldi-settings .tree-row:has(.category-selected)');
    // A group's first row (it has Vivaldi's 12px spacer) paints its pill on ::before, below the gap.
    const pillBg = cur && getComputedStyle(cur, cur.querySelector('.spacer') ? '::before' : null).backgroundColor;
    ok('settings: open section highlighted', pillBg === getComputedStyle(B).getPropertyValue('--colorHighlightBg').trim().replace(/^#(..)(..)(..)$/, (m, r, g, b) => 'rgb(' + [r, g, b].map(h => parseInt(h, 16)).join(', ') + ')'), pillBg);
    ok('settings: open section pill as tall as other rows', cur && (cur.querySelector('.spacer') ? parseFloat(getComputedStyle(cur, '::before').height) : cur.getBoundingClientRect().height) <= 30, cur && getComputedStyle(cur, '::before').height);
    const cb = document.querySelector('.vivaldi-settings input[type=checkbox]');
    ok('settings: checkboxes are switches', cb && Math.round(R(cb).width) >= 30, cb && fmt(R(cb)));
  }
  return res;
})()`;

const QC_CHECK = `(()=>{const q=document.querySelector('.quick-command-container');if(!q)return null;const r=q.getBoundingClientRect();const h=document.elementFromPoint(r.left+r.width/2,r.top+Math.min(30,r.height/2));return {visible:!!h&&q.contains(h)&&r.width>200&&r.height>60,rect:[r.left,r.top,r.width,r.height].map(Math.round).join(',')}})()`;
async function quickCommands() {
  for (let i = 0; i < 4; i++) {
    const st = await evaluate(QC_CHECK);
    if (st) { ps('winkey.ps1', 27); await sleep(400); return { name: 'Quick Commands opens visibly (real F2)', ok: st.visible, detail: st.rect }; }
    ps('winkey.ps1', 113); await sleep(900);
  }
  return { name: 'Quick Commands opens visibly (real F2)', ok: false, detail: 'never opened (window focus?)' };
}

const SCENARIOS = [
  ['tabs-top_autohide', {}],
  ['tabs-top_classic', { 'vivaldi.auto_hide.enabled': false }],
  ['tabs-bottom_autohide', { 'vivaldi.tabs.bar.position': 'bottom' }],
  ['tabs-bottom_classic', { 'vivaldi.tabs.bar.position': 'bottom', 'vivaldi.auto_hide.enabled': false }],
  ['tabs-left_autohide', { 'vivaldi.tabs.bar.position': 'left' }],
  ['tabs-left_classic', { 'vivaldi.tabs.bar.position': 'left', 'vivaldi.auto_hide.enabled': false }],
  ['tabs-right_autohide', { 'vivaldi.tabs.bar.position': 'right' }],
  ['tabs-right_classic', { 'vivaldi.tabs.bar.position': 'right', 'vivaldi.auto_hide.enabled': false }],
  ['address-bottom_autohide', { 'vivaldi.address_bar.position': 'bottom' }],
  ['address-bottom_classic', { 'vivaldi.address_bar.position': 'bottom', 'vivaldi.auto_hide.enabled': false }],
  ['panels-right_autohide', { 'vivaldi.panels.position': 'right' }],
  ['panels-right_tabs-left_classic', { 'vivaldi.panels.position': 'right', 'vivaldi.tabs.bar.position': 'left', 'vivaldi.auto_hide.enabled': false }],
  ['panels-overlay_autohide', { 'vivaldi.panels.as_overlay.enabled': true }],
  ['panels-hidden_tabs-left_classic', { 'vivaldi.tabs.bar.position': 'left', 'vivaldi.auto_hide.enabled': false }, 'hidePanels'],
  ['panels-f4-reveal_tabs-top_autohide', {}, 'f4Reveal'],
  ['panel-open_autohide', {}, 'openPanel'],
  ['panel-open_bookmarkbar_stack_autohide', { 'vivaldi.bookmarks.bar.visible': true }, 'openPanel'],
  ['panel-open_tabs-right_panels-right_autohide', { 'vivaldi.tabs.bar.position': 'right', 'vivaldi.panels.position': 'right' }, 'openPanel'],
  ['tabbar-hidden_autohide', { 'vivaldi.tabs.visible': false }],
  ['tabbar-hidden_classic', { 'vivaldi.tabs.visible': false, 'vivaldi.auto_hide.enabled': false }],
  ['statusbar-off_classic', { 'vivaldi.status_bar.display': 'off', 'vivaldi.auto_hide.enabled': false }],
  ['statusbar-overlay_autohide', { 'vivaldi.status_bar.display': 'overlay' }],
  ['bookmarkbar_autohide', { 'vivaldi.bookmarks.bar.visible': true }],
  ['bookmarkbar_classic', { 'vivaldi.bookmarks.bar.visible': true, 'vivaldi.auto_hide.enabled': false }],
  ['stack-substrip_tabs-top_autohide', {}, 'stack'],
  ['stack-accordion_tabs-left_classic', { 'vivaldi.tabs.stacking.mode': 'accordion', 'vivaldi.tabs.bar.position': 'left', 'vivaldi.auto_hide.enabled': false }, 'stack'],
  ['stack-dotted_tabs-top_classic', { 'vivaldi.tabs.stacking.mode': 'dotted', 'vivaldi.auto_hide.enabled': false }, 'stack'],
  ['light-theme_autohide', { 'vivaldi.theme.schedule.o_s': { light: 'Vivaldi1', dark: 'Vivaldi1' } }],
  ['light-theme_tabs-left_classic', { 'vivaldi.theme.schedule.o_s': { light: 'Vivaldi1', dark: 'Vivaldi1' }, 'vivaldi.tabs.bar.position': 'left', 'vivaldi.auto_hide.enabled': false }],
  ['settings-page_autohide', {}, 'settings'],
  ['settings-page_classic', { 'vivaldi.auto_hide.enabled': false }, 'settings'],
  ['fullscreen_autohide', {}, 'fullscreen'],
  ['fullscreen_classic', { 'vivaldi.auto_hide.enabled': false }, 'fullscreen'],
];

const original = Object.fromEntries(await getPrefs());
const tabsBefore = await evaluate(`new Promise(r=>chrome.tabs.query({currentWindow:true},ts=>r(ts.map(t=>t.id))))`);
const results = [];
try {
  await inject();
  for (let [name, prefs, special] of SCENARIOS) {
    if (only && !only.includes(name)) continue;
    await setPrefs({ ...BASE, ...prefs });
    await inject(); // re-applied every time: cheap, and survives any UI rebuild
    let undo = async () => {};
    if (special === 'stack') {
      const ids = await evaluate(`new Promise(r=>chrome.tabs.create({url:'about:blank',active:false},a=>chrome.tabs.create({url:'about:blank',active:true},b=>chrome.tabs.group({tabIds:[a.id,b.id]},()=>r([a.id,b.id])))))`);
      await sleep(900);
      undo = () => evaluate(`new Promise(r=>chrome.tabs.remove(${JSON.stringify(ids)},()=>r(1)))`);
    } else if (special === 'settings') {
      const id = await evaluate(`new Promise(r=>chrome.tabs.create({url:'vivaldi://settings/appearance/'},t=>setTimeout(()=>r(t.id),1500)))`);
      undo = () => evaluate(`new Promise(r=>chrome.tabs.remove(${id},()=>r(1)))`);
    } else if (special === 'fullscreen') {
      await evaluate(`new Promise(r=>chrome.windows.getCurrent(w=>chrome.windows.update(w.id,{state:'fullscreen'},()=>setTimeout(()=>r(1),1200))))`);
      undo = () => evaluate(`new Promise(r=>chrome.windows.getCurrent(w=>chrome.windows.update(w.id,{state:'maximized'},()=>setTimeout(()=>r(1),1200))))`);
    } else if (special === 'openPanel') { // open the first side panel (trusted click; synthetic DOM events are ignored)
      const OPEN = `(()=>{const g=document.querySelector('#panels-container .panel-group');return !!g&&g.getBoundingClientRect().width>60})()`;
      const clickFirstPanel = async () => {
        const [x, y] = await evaluate(`new Promise(r=>{document.querySelectorAll('#browser > .auto-hide-wrapper').forEach(w=>w.classList.add('show'));setTimeout(()=>{const b=document.querySelector('#switch button').getBoundingClientRect();r([b.left+b.width/2,b.top+b.height/2])},450)})`);
        const c = await connect();
        for (const type of ['mousePressed', 'mouseReleased']) await c.send('Input.dispatchMouseEvent', { type, x, y, button: 'left', clickCount: 1 });
        c.close(); await sleep(900);
      };
      if (!(await evaluate(OPEN))) await clickFirstPanel();
      special = { name: 'panel opened for this scenario', ok: await evaluate(OPEN), detail: '' };
      undo = async () => { if (await evaluate(OPEN)) await clickFirstPanel(); await evaluate(`document.querySelectorAll('#browser > .auto-hide-wrapper').forEach(w=>w.classList.remove('show'));1`); };
    } else if (special === 'f4Reveal') { // with auto-hide, F4 slides the panel bar in instead of hiding it
      // Record the first moment a side bar gets .show (Vivaldi may auto-hide it again shortly after).
      await evaluate(`(()=>{window.__haloF4=null;const mo=new MutationObserver(()=>{const w=document.querySelector('.auto-hide-wrapper.left.show,.auto-hide-wrapper.right.show');if(w&&!window.__haloF4){setTimeout(()=>{const r=w.getBoundingClientRect();window.__haloF4={inside:r.left>=-1&&r.right<=innerWidth+1&&r.top>=-1&&r.bottom<=innerHeight+1,rect:[r.left,r.top,r.width,r.height].map(Math.round).join(',')};mo.disconnect()},350)}});mo.observe(document.getElementById('browser'),{subtree:true,attributes:true,attributeFilter:['class']});return 1})()`);
      let seen = null;
      for (let i = 0; i < 3 && !seen; i++) { ps('winkey.ps1', 115); await sleep(1000); seen = await evaluate('window.__haloF4'); }
      special = { name: 'F4 reveals the panel rail inside the window', ok: seen?.inside === true, detail: seen ? seen.rect : 'never shown (key not delivered?)' };
      // no undo: the checks below close every auto-hide bar afterwards
    } else if (special === 'hidePanels') {
      if (await panelsShown()) { ps('winkey.ps1', 115); await sleep(900); } // F4 toggles the panel bar
      undo = async () => { if (!(await panelsShown())) { ps('winkey.ps1', 115); await sleep(900); } };
    }
    const checks = await evaluate(CHECKS);
    if (special?.name) checks.push(special);
    if (special === 'hidePanels') checks.push({ name: 'panel bar hidden (F4)', ok: !(await panelsShown()), detail: '' });
    const c = await connect();
    const { data } = await c.send('Page.captureScreenshot', { format: 'png' }); c.close();
    writeFileSync(join(OUT, name + '.png'), Buffer.from(data, 'base64'));
    await evaluate(`document.querySelectorAll('#browser > .auto-hide-wrapper').forEach(w=>w.classList.remove('show'));1`);
    if (withQc) { checks.push(await quickCommands()); }
    await undo();
    results.push({ name, checks });
    const failed = checks.filter(x => !x.ok);
    console.log(`${failed.length ? 'FAIL' : 'ok  '} ${name}${failed.map(f => `\n       ✗ ${f.name}  [${f.detail}]`).join('')}`);
  }
} finally {
  await setPrefs(original);
  await evaluate(`new Promise(r=>chrome.tabs.query({currentWindow:true},ts=>{const extra=ts.filter(t=>!${JSON.stringify(tabsBefore)}.includes(t.id)).map(t=>t.id);extra.length?chrome.tabs.remove(extra,()=>r(1)):r(1)}))`);
}

writeFileSync(join(OUT, 'results.json'), JSON.stringify(results, null, 1));
// contact sheet: all scenario screenshots tiled, names burned in
spawnSync('powershell', ['-NoProfile', '-Command', `
Add-Type -AssemblyName System.Drawing
$files = Get-ChildItem '${OUT}' -Filter *.png | Where-Object Name -ne 'contact-sheet.png' | Sort-Object Name
$w=480; $h=300; $cols=4; $rows=[math]::Ceiling($files.Count/$cols)
$sheet = New-Object System.Drawing.Bitmap ($w*$cols), ($h*$rows); $g=[System.Drawing.Graphics]::FromImage($sheet); $g.Clear([System.Drawing.Color]::Black)
$font = New-Object System.Drawing.Font 'Segoe UI', 11, ([System.Drawing.FontStyle]::Bold)
for ($i=0; $i -lt $files.Count; $i++) { $img=[System.Drawing.Image]::FromFile($files[$i].FullName); $x=($i%$cols)*$w; $y=[math]::Floor($i/$cols)*$h
  $g.DrawImage($img, $x+2, $y+22, $w-4, $h-24); $g.DrawString($files[$i].BaseName, $font, [System.Drawing.Brushes]::Yellow, $x+4, $y+2); $img.Dispose() }
$sheet.Save('${join(OUT, 'contact-sheet.png')}')`]);
const failedCount = results.filter(r => r.checks.some(c => !c.ok)).length;
console.log(`\n${results.length - failedCount}/${results.length} scenarios passed. Screenshots + contact-sheet.png in ${OUT}`);
process.exitCode = failedCount ? 1 : 0;
