#!/usr/bin/env node
// Prism scenario matrix (adapted from halo/test-halo.mjs): drives a sandbox Vivaldi (tools/harness, `node vh.mjs launch`)
// through layout combinations, injects Prism live, checks layout invariants, Prism's measurements from the
// Lumen spec (docs/05-concept-spec.md) and that Quick Commands really shows,
// and writes a screenshot per scenario plus a contact sheet. Restores every pref it touches.
// Usage: node test-prism.mjs [outDir] [--no-qc] [--only name,name]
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
const stock = args.includes('--stock'); // baseline: same scenarios and checks without Prism
const OUT = resolve(args.find(a => !a.startsWith('--')) || 'prism-test-out');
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
  if (stock) return;
  await evaluate(`(()=>{let s=document.getElementById('prism-fonts');if(!s){s=document.createElement('style');s.id='prism-fonts';document.head.prepend(s)}{s.textContent=${JSON.stringify(readFileSync(join(here, 'Prism-fonts.css'), 'utf8'))}}return 1})()`);
  await evaluate(injectCss(readFileSync(join(here, 'Prism.css'), 'utf8')));
  await evaluate(`window.__prismJs ? 1 : (window.__prismJs = 1, eval(${JSON.stringify(readFileSync(join(here, 'Prism.js'), 'utf8'))}), 1)`);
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

  const stack = document.querySelector('#webpage-stack');
  ok('page area visible', stack && inView(R(stack)), stack && fmt(R(stack)));
  if (!fullscreen) ok('page rounded (Prism applied)', stack && getComputedStyle(stack).borderTopLeftRadius === '16px', stack && getComputedStyle(stack).borderTopLeftRadius);
  const url = document.querySelector('.UrlBar-AddressField');
  if (url && shown(url)) ok('address field usable', inView(R(url)) && R(url).width >= 160, fmt(R(url)));
  const tabsOn = await new Promise(r => vivaldi.prefs.get('vivaldi.tabs.visible', v => r(v.value ?? v)));
  if (tabsOn && !fullscreen) {
    const tabs = [...document.querySelectorAll('.tab-position .tab')].filter(shown);
    ok('tabs visible', tabs.length > 0 && tabs.every(t => inView(R(t))), tabs.length + ' tabs');
    const active = document.querySelector('.tab-position .tab.active');
    ok('active tab readable', active && R(active).height >= 20 && R(active).width >= 24, active && fmt(R(active)));
  }
  // Prism measurements (Lumen spec: tabs 34px pills, 40px round buttons, 42px pill address bar, radial frame)
  const cs = e => getComputedStyle(e);
  if (!fullscreen) ok('frame is the radial site gradient', cs(B).backgroundImage.startsWith('radial-gradient'), cs(B).backgroundImage.slice(0, 40));
  const act = document.querySelector('.tab-position .tab.active');
  if (act && shown(act)) {
    const horiz = B.matches('.tabs-top, .tabs-bottom');
    if (horiz) ok('tab is a 34px pill', Math.round(R(act).height) === 34 && parseFloat(cs(act).borderTopLeftRadius) >= 17, fmt(R(act)) + ' r=' + cs(act).borderTopLeftRadius);
    else ok('vertical tab is a pill', parseFloat(cs(act).borderTopLeftRadius) >= R(act).height / 2, cs(act).borderTopLeftRadius);
    // Label contrast: active fill composited over the frame's brightest stop (the tint), against the label colour.
    const cv = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
    const px = c => { cv.clearRect(0, 0, 1, 1); cv.fillStyle = c; cv.fillRect(0, 0, 1, 1); return [...cv.getImageData(0, 0, 1, 1).data]; };
    const probe = B.appendChild(document.createElement('i')); probe.style.color = 'var(--prism-tint)';
    const tint = px(cs(probe).color); probe.remove();
    const fill = px(cs(act).backgroundColor), a = fill[3] / 255;
    const under = B.classList.contains('theme-light') ? tint.map((v, i) => i < 3 ? v * .45 + 255 * .55 : 255) : tint; // light frame: 55% tint + white
    const bg = [0, 1, 2].map(i => fill[i] * a + under[i] * (1 - a));
    const fg = px(cs(act).color);
    const lum = c => { const [r, g, b] = c.slice(0, 3).map(v => (v /= 255) <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4); return .2126 * r + .7152 * g + .0722 * b; };
    const [hi, lo] = [lum(fg), lum(bg)].sort((x, y) => y - x);
    const ratio = (hi + .05) / (lo + .05);
    // Lumen's rule (test/cases.js): only opaque-ish fills are judged; translucent ones read against the frame.
    if (a >= .5) ok('active tab label contrast >= 4.5', ratio >= 4.5, ratio.toFixed(2));
  }
  const back = document.querySelector('.toolbar-mainbar [data-name="Back"]');
  // 40/42px normally; smaller where the address bar shares the fixed title row (tabs at the side, no auto-hide).
  const btnPx = parseFloat(cs(B).getPropertyValue('--prism-btn')), urlPx = parseFloat(cs(B).getPropertyValue('--prism-url-h'));
  if (back && shown(back)) ok('nav button is a ' + btnPx + 'px round bubble', Math.round(R(back).width) === btnPx && Math.round(R(back).height) === btnPx && parseFloat(cs(back).borderTopLeftRadius) >= btnPx / 2, fmt(R(back)));
  if (url && shown(url)) ok('address bar is a ' + urlPx + 'px pill', Math.round(R(url).height) === urlPx && parseFloat(cs(url).borderTopLeftRadius) >= urlPx / 2, fmt(R(url)));
  ok('Sora font loaded', document.fonts.check('13px "Prism Sora"'), cs(B).fontFamily.slice(0, 30));
  // Regression guard for the Quick Commands bug: no filtered/blurred element may contain fixed-position UI.
  const bad = [...B.querySelectorAll('*')].filter(e => !e.classList.contains('auto-hide-wrapper') && (() => { const c = getComputedStyle(e); return c.backdropFilter !== 'none' || c.filter !== 'none'; })())
    .filter(e => [...e.querySelectorAll('*')].some(d => getComputedStyle(d).position === 'fixed'));
  ok('no blur/filter wraps fixed popups', bad.length === 0, bad.map(e => e.id || e.className).join(' ; '));
  if (document.querySelector('.vivaldi-settings')) {
    const cur = document.querySelector('.vivaldi-settings .tree-row:has(.category-selected)');
    ok('settings: open section highlighted', cur && getComputedStyle(cur).backgroundColor !== 'rgba(0, 0, 0, 0)', cur && getComputedStyle(cur).backgroundColor);
    const grp = document.querySelector('.vivaldi-settings .setting-group');
    ok('settings: groups are rounded cards', grp && getComputedStyle(grp).borderTopLeftRadius === '14px', grp && getComputedStyle(grp).borderTopLeftRadius);
  }
  // Runs last: re-enabling the sheet restarts transitions, which would skew the colour checks above.
  // Parity with stock: Prism must not move Vivaldi's bars (it only grows the toolbar row for 40px buttons,
  // so heights may change; bars compare the edge they are anchored to). Same moment, Prism's sheet switched off and on again.
  const BARS = '#browser > .auto-hide-wrapper, #tabs-tabbar-container, #panels-container, #footer, .mainbar, #webview-container';
  const edges = () => [...document.querySelectorAll(BARS)].filter(shown).map(e => [e.id || e.className.split(' ').slice(0, 2).join('.'), R(e)]);
  const sheet = document.getElementById('vh-live')?.sheet;
  if (sheet) {
    const withPrism = edges();
    sheet.disabled = true; // synchronous, unlike toggling the media attribute
    const stockEdges = Object.fromEntries(edges().map(([k, r]) => [k, r]));
    sheet.disabled = false;
    const moved = withPrism.filter(([k, r]) => stockEdges[k] && (k.startsWith('auto-hide-wrapper') ? ['left', 'width', k.endsWith('.bottom') ? 'bottom' : 'top'] : ['left', 'width']).some(p => Math.abs(r[p] - stockEdges[k][p]) > 1))
      .map(([k, r]) => k + ' ' + fmt(stockEdges[k]) + ' -> ' + fmt(r));
    ok('bars keep stock position and width', moved.length === 0, moved.join(' ; '));
  }  return res;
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
  // The first scenario often flips auto-hide on; Vivaldi needs longer than 1.3 s to build its wrappers the first time.
  await setPrefs(BASE); await sleep(2500);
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
      await evaluate(`(()=>{window.__prismF4=null;const mo=new MutationObserver(()=>{const w=document.querySelector('.auto-hide-wrapper.left.show,.auto-hide-wrapper.right.show');if(w&&!window.__prismF4){setTimeout(()=>{const r=w.getBoundingClientRect();window.__prismF4={inside:r.left>=-1&&r.right<=innerWidth+1&&r.top>=-1&&r.bottom<=innerHeight+1,rect:[r.left,r.top,r.width,r.height].map(Math.round).join(',')};mo.disconnect()},350)}});mo.observe(document.getElementById('browser'),{subtree:true,attributes:true,attributeFilter:['class']});return 1})()`);
      let seen = null;
      for (let i = 0; i < 3 && !seen; i++) { ps('winkey.ps1', 115); await sleep(1000); seen = await evaluate('window.__prismF4'); }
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
