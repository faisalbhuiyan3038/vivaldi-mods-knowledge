// Screenshots for the installer's mod cards, taken in the harness's sandbox Vivaldi (a fresh profile per mod).
//
//   node dev/screenshots/capture.mjs [id,id,...]            -> dev/screenshots/out/<id>.png
//   node dev/screenshots/capture.mjs [id,id,...] --install  -> also copies them to mods/<kind>/<id>/screenshot.png
// Compare scenes also give <id>-before.png and <id>-after.png, for the installer page's before/after slider.
//
// 1280x720 (16:9) for mods, 1280x320 (4:1) for libraries, like the cards. See README.md next to this file.
import { readFileSync, writeFileSync, mkdirSync, copyFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import http from 'node:http';
import { launch, evaluate, connect, injectCss, setPrefs, stop, runCommand, list } from '../../tools/harness/vh.mjs';

// Which files each mod needs (itself, its libraries and optional extras, in load order), from the patcher's catalog.
const manifestPy = new URL('./manifest.py', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1');
const manifest = JSON.parse((() => { for (const py of ['python', 'python3', 'py']) { try { return execFileSync(py, [manifestPy], { encoding: 'utf8' }); } catch (e) { if (e.code !== 'ENOENT') throw e; } } throw new Error('Python not found'); })());
const OUT = new URL('./out/', import.meta.url);
mkdirSync(OUT, { recursive: true });
const sleep = ms => new Promise(r => setTimeout(r, ms));
const ev = (expr, t) => evaluate(expr, t, { timeout: 30000 });
const log = (...a) => console.log(new Date().toISOString().slice(11, 19), ...a);

// Neutral sites only: no location-based banners or widgets (never the start page, never Wikipedia).
const S = {
  rust: 'https://www.rust-lang.org/', py: 'https://www.python.org/', hn: 'https://news.ycombinator.com/',
  mdn: 'https://developer.mozilla.org/en-US/', gh: 'https://github.com/', node: 'https://nodejs.org/en',
  go: 'https://go.dev/', ts: 'https://www.typescriptlang.org/', svelte: 'https://svelte.dev/', ex: 'https://example.com/',
  mdnHtml: 'https://developer.mozilla.org/en-US/docs/Web/HTML', mdnCss: 'https://developer.mozilla.org/en-US/docs/Web/CSS',
  ghExplore: 'https://github.com/explore', rustBook: 'https://doc.rust-lang.org/book/', pyDocs: 'https://docs.python.org/3/',
};
const STD = [S.rust, S.py, S.hn, S.mdn, S.gh];

// Local pages: an audio tone (19 kHz, inaudible), an upload form, a page that never finishes loading, a link list.
const wav = (() => { const n = 44100, b = Buffer.alloc(44 + n * 2); b.write('RIFF', 0); b.writeUInt32LE(36 + n * 2, 4); b.write('WAVEfmt ', 8);
  b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22); b.writeUInt32LE(44100, 24); b.writeUInt32LE(88200, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34);
  b.write('data', 36); b.writeUInt32LE(n * 2, 40); for (let i = 0; i < n; i++) b.writeInt16LE(Math.round(Math.sin(i / 44100 * 2 * Math.PI * 19000) * 300), 44 + i * 2); return b; })();
const PAGE = (title, body) => `<!doctype html><meta charset=utf-8><title>${title}</title><body style="font:17px system-ui;margin:48px 64px;background:#fbfbfd;color:#1d1d1f">${body}</body>`;
const server = http.createServer((q, r) => {
  const u = q.url;
  if (u === '/t.wav') { r.setHeader('content-type', 'audio/wav'); return r.end(wav); }
  r.setHeader('content-type', 'text/html; charset=utf-8');
  if (u.startsWith('/music')) return r.end(PAGE('Lo-fi beats to code to', '<h1>Lo-fi beats</h1><audio id="a" loop src="/t.wav"></audio>'));
  if (u.startsWith('/podcast')) return r.end(PAGE('Dev Talk podcast #42', '<h1>Dev Talk #42</h1><audio id="a" loop src="/t.wav"></audio>'));
  if (u.startsWith('/video')) return r.end(PAGE('Conference keynote', '<h1>Keynote</h1><audio id="a" loop src="/t.wav"></audio>'));
  if (u.startsWith('/upload')) return r.end(PAGE('Upload a profile photo', '<h1>Upload a profile photo</h1><p>Pick an image to use as your avatar.</p><p><input id="f" type="file" accept="image/*" style="font-size:17px"></p>'));
  if (u.startsWith('/slow')) { r.write(`<!doctype html><title>Quarterly report</title><body style="font:17px system-ui;margin:48px"><h1>Loading…</h1>`); setTimeout(() => r.end('</body>'), 60000); return; }
  if (u.startsWith('/links')) return r.end(PAGE('Reading list', '<h1>Reading list</h1><p style="height:' + (u.includes('low') ? 420 : 10) + 'px"></p><ul style="line-height:2.2">' +
    [['l0', 'https://developer.mozilla.org/en-US/docs/Web/HTML', 'HTML reference'], ['l1', 'https://doc.rust-lang.org/book/', 'The Rust book'], ['l2', 'https://docs.python.org/3/tutorial/', 'Python tutorial']]
      .map(([id, h, t]) => `<li><a id="${id}" href="${h}">${t}</a></li>`).join('') + '</ul>'));
  r.end(PAGE('Local', 'ok'));
});
await new Promise(r => server.listen(0, '127.0.0.1', r));
const LOCAL = `http://127.0.0.1:${server.address().port}`;

// ---------------------------------------------------------------- helpers
async function setTabs(urls, activeIndex = 0) {
  return ev(`(async () => {
    const urls = ${JSON.stringify(urls)}, ids = [];
    for (const [i, url] of urls.entries()) ids.push((await chrome.tabs.create({ url, active: i === ${activeIndex} })).id);
    const keep = new Set(ids);
    const others = (await chrome.tabs.query({ currentWindow: true })).filter(t => !keep.has(t.id) && !t.pinned && !(t.vivExtData || '').includes('panelId'));
    if (others.length) await chrome.tabs.remove(others.map(t => t.id));
    for (const [i, id] of ids.entries()) await chrome.tabs.move(id, { index: i });
    const t0 = Date.now();
    while (Date.now() - t0 < 15000) { const ts = await Promise.all(ids.map(id => chrome.tabs.get(id))); if (ts.every(t => t.status === 'complete' || t.url.includes('/slow'))) break; await new Promise(r => setTimeout(r, 300)); }
    return ids; })()`);
}
async function injectMod(id, only) {
  const files = manifest[id].files.filter(f => !only || only(f));
  // Installed mods load in every profile. An installed VModToast's rules would mix with this copy's: drop them first.
  if (files.some(f => /VividToast\.css$/.test(f))) await ev(`(() => {
    for (const sheet of document.styleSheets) { let rules; try { rules = sheet.cssRules; } catch { continue; }
      for (let i = rules.length - 1; i >= 0; i--) if (/vmod-toast/.test(rules[i].selectorText || rules[i].name || '')) sheet.deleteRule(i); }
    document.querySelectorAll('#vmod-toast-container').forEach(n => n.remove()); return 1; })()`);
  const css = files.filter(f => f.endsWith('.css')).map(f => readFileSync(f, 'utf8')).join('\n');
  if (css) await ev(injectCss(css, 'shot-css-' + id));
  for (const f of files.filter(f => f.endsWith('.js'))) {
    const r = await ev(`(() => { try { (function(){\n${readFileSync(f, 'utf8')}\n})(); return 'ok'; } catch (e) { return String(e); } })()`);
    if (r !== 'ok') log('  inject error', f.split(/[\\/]/).pop(), r);
  }
}
const rect = sel => ev(`(() => { for (const s of ${JSON.stringify([].concat(sel))}) { const e = document.querySelector(s); if (!e) continue; const r = e.getBoundingClientRect(); if (r.width) return { x: r.left, y: r.top, w: r.width, h: r.height }; } return null; })()`);
// The toasts on screen as one box (an installed VModToast may leave its own empty container around).
const toastsRect = () => ev(`(() => { const rs = [...document.querySelectorAll('.vmod-toast')].filter(t => !t._vmodDismissed).map(t => t.getBoundingClientRect()).filter(r => r.width);
  if (!rs.length) return null; const x = Math.min(...rs.map(r => r.left)), y = Math.min(...rs.map(r => r.top));
  return { x, y, w: Math.max(...rs.map(r => r.right)) - x, h: Math.max(...rs.map(r => r.bottom)) - y }; })()`);
const settled = () => ev(`(async () => { for (let i = 0; i < 50 && (await chrome.tabs.query({ status: 'loading' })).length; i++) await new Promise(r => setTimeout(r, 300)); return 1; })()`);
const tabRect = i => ev(`(() => { const t = [...document.querySelectorAll('#tabs-container .tab-position')].map(e => e.getBoundingClientRect()).filter(r => r.width).sort((a, b) => a.left - b.left || a.top - b.top)[${i}];
  return t ? { x: t.left, y: t.top, w: t.width, h: t.height } : null; })()`);
const win = () => ev('({ w: innerWidth, h: innerHeight })');
async function mouse(x, y, { type = 'move', modifiers = 0, button = 'left' } = {}) {
  const c = await connect();
  try {
    await c.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y, modifiers });
    if (type === 'click') for (const t of ['mousePressed', 'mouseReleased']) await c.send('Input.dispatchMouseEvent', { type: t, x, y, button, clickCount: 1, modifiers });
  } finally { c.close(); }
}
const center = r => [r.x + r.w / 2, r.y + r.h / 2];
const reloadBtn = () => ev(`(() => { const bs = [...document.querySelectorAll('.toolbar-mainbar .button-toolbar > button')].filter(b => b.getBoundingClientRect().width);
  const b = bs.find(b => /reload/i.test((b.getAttribute('name') || '') + (b.title || '') + (b.getAttribute('aria-label') || ''))) || bs[3]; const r = b.getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height }; })()`);
async function typeText(text) { const c = await connect(); try { await c.send('Input.insertText', { text }); } finally { c.close(); } }
async function pagePoint(tabId, sel) {
  const r = await ev(`new Promise(ok => chrome.scripting.executeScript({ target: { tabId: ${tabId} }, func: s => { const e = document.querySelector(s); if (!e) return null; const r = e.getBoundingClientRect(); return { x: r.left + Math.min(r.width / 2, 60), y: r.top + r.height / 2 }; }, args: [${JSON.stringify(sel)}] }, res => ok(res && res[0] && res[0].result)))`);
  const w = await ev(`(() => { const r = document.querySelector('webview[tab_id="${tabId}"]')?.getBoundingClientRect(); return r && { x: r.left, y: r.top }; })()`);
  if (!r || !w) throw new Error('page point not found: ' + sel);
  return { x: w.x + r.x, y: w.y + r.y };
}
// The helpers VividMenu's tests use: workspaces by Vivaldi's own calls.
async function makeWorkspaces() {
  return ev(`(async () => {
    const MAIN = chrome.extension.getViews().find(v => v.location.pathname.endsWith('/main.html')); const hub = MAIN.__vividMenuHub; const req = hub.req;
    const internal = (src, pred) => { for (const id of Object.keys(req.m)) { if (!req.m[id].toString().includes(src)) continue; const ex = req(id); for (const k of Object.keys(ex)) { try { if (ex[k] && pred(ex[k])) return ex[k]; } catch {} } } };
    const WA = internal('addWorkspaceWithId(e,t,n,i)', v => typeof v.addWorkspaceWithId === 'function');
    const have = (await VividMenu.workspaces()).map(w => w.id);
    const list = [[1700000000101, 'Work', '💼'], [1700000000102, 'Home', '🏠'], [1700000000103, 'Research', '🔬']];
    for (const [id, name, icon] of list) if (!have.includes(id)) WA.addWorkspaceWithId(id, name, '', icon);
    await new Promise(r => setTimeout(r, 500)); return list.map(l => l[0]); })()`);
}

async function inSettings(code) {
  const ts = await list(); log('  targets', JSON.stringify(ts.map(t => t.type + ' ' + t.url.slice(0, 90))));
  const t = ts.find(t => /settings/.test(t.url) && t.type !== 'service_worker');
  if (!t) return 'no settings target';
  const inUi = await ev(code).catch(e => 'ui: ' + e.message); if (!/not found|no section/.test(String(inUi))) return 'ui ' + inUi;
  return evaluate(code, t.url, { timeout: 15000 });
}
async function inTab(tabId, code) {
  return ev(`new Promise(ok => { const w = document.querySelector('webview[tab_id="${tabId}"]'); if (!w) return ok('no webview'); w.executeScript({ code: ${JSON.stringify(code)} }, r => ok(r && r[0])); })`);
}
const activeId = () => ev('chrome.tabs.query({ active: true, currentWindow: true }).then(t => t[0].id)');
const diag = async (label, expr) => log('  diag', label, JSON.stringify(await ev(expr).catch(e => 'ERR ' + e.message)).slice(0, 900));
// Filmstrip: frames of an animation side by side.
async function filmstrip(id, frames, labels, region) {
  const name = manifest[id].name;
  await ev(`(() => { document.getElementById('shot-compose')?.remove();
    const d = document.createElement('div'); d.id = 'shot-compose';
    d.style.cssText = 'position:fixed;left:0;top:0;width:1280px;height:720px;z-index:2147483647;background:#18191d;display:flex;flex-direction:column;justify-content:center;align-items:center;gap:26px;font:600 22px system-ui;color:#e8e8ea;transform-origin:0 0';
    const t = document.createElement('div'); t.textContent = ${JSON.stringify(name)}; t.style.cssText = 'color:#8fb0ff;font-size:26px';
    const wide = ${(region.w / region.h) > 2.5}; const row = document.createElement('div'); row.style.cssText = 'display:flex;gap:' + (wide ? 14 : 18) + 'px;flex-direction:' + (wide ? 'column' : 'row');
    ${JSON.stringify(frames)}.forEach((src, i) => { const f = document.createElement('div'); f.style.cssText = 'display:flex;flex-direction:column;gap:10px;align-items:center';
      const im = document.createElement('img'); im.src = src; im.style.cssText = (wide ? 'width:1000px' : 'width:400px') + ';border-radius:8px;box-shadow:0 0 0 1px #2c2d33,0 8px 24px rgba(0,0,0,.45)';
      const l = document.createElement('div'); l.textContent = ${JSON.stringify(labels)}[i]; l.style.cssText = 'color:#9a9ba3;font-size:18px' + (wide ? ';align-self:flex-start;width:110px' : '');
      if (wide) { f.style.flexDirection = 'row'; f.style.alignItems = 'center'; f.style.gap = '16px'; f.append(l, im); } else f.append(im, l); row.append(f); });
    d.append(t, row); d.style.transform = 'scale(' + (innerWidth / 1280) + ')'; document.body.append(d); return 1; })()`);
  await sleep(600);
  const { w: W } = await win();
  await shot(id, { x: 0, y: 0, w: W });
}
async function frames(region, times, start) {
  const out = []; const t0 = Date.now(); await start();
  for (const ms of times) { const wait = ms - (Date.now() - t0); if (wait > 0) await sleep(wait); out.push(await strip(region, 1)); }
  return out;
}

// Real demo images in a temp folder (never the user's Downloads), so Easy Files can show previews.
async function demoImages() {
  const { tmpdir } = await import('node:os'); const { join } = await import('node:path'); const fs = await import('node:fs');
  const dir = join(tmpdir(), 'vm-demo'); fs.mkdirSync(dir, { recursive: true });
  const data = await ev(`(() => [['#ff8a00', '#e52e71'], ['#00c6ff', '#0072ff'], ['#11998e', '#38ef7d']].map(([a, b]) => { const c = Object.assign(document.createElement('canvas'), { width: 640, height: 400 }); const g = c.getContext('2d'); const gr = g.createLinearGradient(0, 0, 640, 400); gr.addColorStop(0, a); gr.addColorStop(1, b); g.fillStyle = gr; g.fillRect(0, 0, 640, 400); g.fillStyle = 'rgba(255,255,255,.85)'; g.beginPath(); g.arc(320, 200, 90, 0, 7); g.fill(); return c.toDataURL('image/png').split(',')[1]; }))()`);
  return data.map((b, i) => { const f = join(dir, ['sunset.png', 'ocean.png', 'forest.png'][i]); fs.writeFileSync(f, Buffer.from(b, 'base64')); return [f, 'image/png']; });
}

// Crop a region to 16:9 (4:1 for libraries) and save it 1280 px wide.
async function shot(id, { x = 0, y = 0, w } = {}) {
  const { w: W, h: H } = await win();
  const ratio = manifest[id].library ? 4 : 16 / 9;
  w = Math.min(w || W, W, (H - Math.max(0, y)) * ratio);
  const h = w / ratio;
  x = Math.max(0, Math.min(x, W - w)); y = Math.max(0, Math.min(y, H - h));
  const c = await connect();
  try {
    const { data } = await c.send('Page.captureScreenshot', { format: 'png', clip: { x, y, width: w, height: h, scale: 1280 / w } });
    writeFileSync(new URL(`${id}.png`, OUT), Buffer.from(data, 'base64'));
  } finally { c.close(); }
}
const around = (r, w, ratio = 16 / 9) => ({ x: r.x + r.w / 2 - w / 2, y: r.y + r.h / 2 - (w / ratio) / 2, w });
async function strip(region, scale = 2) {
  const c = await connect();
  try { const { data } = await c.send('Page.captureScreenshot', { format: 'png', clip: { x: region.x, y: region.y, width: region.w, height: region.h, scale } }); return 'data:image/png;base64,' + data; }
  finally { c.close(); }
}
// Before/after card: two strips with labels, drawn over the window and captured at 16:9.
async function compose(id, before, after, labels, tall) {
  const name = manifest[id].name;
  await ev(`(() => { document.getElementById('shot-compose')?.remove();
    const d = document.createElement('div'); d.id = 'shot-compose';
    d.style.cssText = 'position:fixed;left:0;top:0;width:${1280}px;height:${720}px;z-index:2147483647;background:#18191d;display:flex;${tall ? 'flex-direction:row' : 'flex-direction:column'};justify-content:center;align-items:center;gap:${tall ? 56 : 30}px;font:600 22px system-ui;color:#e8e8ea;transform-origin:0 0;padding:28px;box-sizing:border-box';
    const fig = (src, label, accent) => { const f = document.createElement('div'); f.style.cssText = 'display:flex;flex-direction:column;gap:12px;align-items:${tall ? 'center' : 'flex-start'};max-width:100%;max-height:100%';
      const l = document.createElement('div'); l.textContent = label; l.style.cssText = 'letter-spacing:.02em;' + (accent ? 'color:#8fb0ff' : 'color:#9a9ba3');
      const i = document.createElement('img'); i.src = src; i.style.cssText = '${tall ? 'max-height:600px' : 'max-width:1224px;max-height:270px'};border-radius:10px;box-shadow:0 0 0 1px #2c2d33,0 8px 28px rgba(0,0,0,.45)'; f.append(l, i); return f; };
    d.append(fig(${JSON.stringify(before)}, ${JSON.stringify(labels?.[0] || 'Stock Vivaldi')}, false), fig(${JSON.stringify(after)}, ${JSON.stringify(labels?.[1] || 'With ' + name)}, true));
    const sc = innerWidth / 1280; d.style.transform = 'scale(' + sc + ')'; document.body.append(d); return 1; })()`);
  await sleep(600);
  const { w: W } = await win();
  await shot(id, { x: 0, y: 0, w: W });
}

// ---------------------------------------------------------------- scenes
// Plain scene: run(T) after the mod is injected, returns the crop.
// Compare scene: { region(W,H) | async region(), before(T) (stock), after(T) (with the mod), labels, tall, setup(T) }.
const TABBAR = (W, w = 760) => ({ x: 0, y: 0, w: Math.min(w, W), h: 42 });
const TOPROWS = (W, w = 760) => ({ x: 0, y: 0, w: Math.min(w, W), h: 84 });
async function closeFourth() {
  await mouse(...center(await tabRect(3))); await sleep(500);
  const b = await ev(`(() => { const ts = [...document.querySelectorAll('#tabs-container .tab-position')].filter(e => e.getBoundingClientRect().width).sort((a, b) => a.getBoundingClientRect().left - b.getBoundingClientRect().left); const c = ts[3].querySelector('.close, button.close, [class*="close"]'); const r = c.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2, n: ts.length }; })()`);
  await mouse(b.x, b.y, { type: 'click' }); await sleep(900);
  log('  tabs before/after close', b.n, await ev(`document.querySelectorAll('#tabs-container .tab-position').length`));
}
const tabs8 = [S.rust, S.py, S.hn, S.mdn, S.gh, S.node, S.go, S.ts];
const tabs11 = [...tabs8, S.svelte, S.ex, S.mdnHtml];
const tabs16 = [...tabs8, S.svelte, S.ex, S.mdnHtml, S.mdnCss, S.ghExplore, S.rustBook, S.pyDocs, 'https://go.dev/doc/'];

const scenes = {
  // ---- CSS
  'compact-tabs': { compare: { region: W => TOPROWS(W, 700), setup: () => setTabs(tabs8) } },
  'tab-separators': { compare: { region: W => TABBAR(W, 900), setup: () => setTabs(tabs8, 2), before: () => mouse(600, 500), after: () => mouse(600, 500) } },
  'tab-hover-effects': { compare: { region: W => TABBAR(W, 640), setup: () => setTabs(tabs8),
    before: async () => { await mouse(...center(await tabRect(2))); await sleep(400); }, after: async () => { await mouse(600, 500); await sleep(200); await mouse(...center(await tabRect(2))); await sleep(600); } } },
  'interactive-mainbar-icons': { compare: { region: () => ({ x: 0, y: 40, w: 330, h: 44 }), scale: 3,
    setup: () => diag('mainbar buttons', `[...document.querySelectorAll('.toolbar-mainbar .button-toolbar > button')].map(b => [b.getAttribute('name'), b.title, b.getAttribute('aria-label'), Math.round(b.getBoundingClientRect().x)])`),
    before: async () => { await mouse(...center(await reloadBtn())); await sleep(500); },
    after: async () => { await mouse(600, 500); await sleep(300); await mouse(...center(await reloadBtn())); await sleep(800); } } },
  'remove-clutter': { compare: { tall: true, region: async () => { const r = await rect('#tabs-tabbar-container'); return { x: r.x, y: r.y, w: r.w, h: Math.min(r.h, 520) }; }, scale: 1.4,
    setup: async () => { await setPrefs({ 'vivaldi.tabs.bar.position': 'left' }); await sleep(800); await setTabs([...tabs8, S.svelte, S.ex, S.mdnHtml, S.mdnCss, S.ghExplore, S.rustBook, S.pyDocs, ...tabs8.map(u => u + '#2')]); await sleep(1000); } } },
  'tab-switch-transition': { film: { times: [60, 200, 380], labels: ['Switch', '+200 ms', '+380 ms'], start: T => ev(`chrome.tabs.update(${T[1]}, { active: true }); 1`) } },
  'tab-throbbers': { compare: { region: W => TABBAR(W, 640), scale: 2,
    setup: async () => { log('  page_load_info =', JSON.stringify(await ev(`new Promise(r => vivaldi.prefs.get('vivaldi.tabs.page_load_info', v => r(v)))`)));
      await setPrefs({ 'vivaldi.tabs.page_load_info': 'spinner' }).catch(e => log('  pref', e.message)); await setTabs([S.rust, `${LOCAL}/slow`, S.py]); await sleep(1500); } } },
  'vertical-extension-menu': null, // needs installed extensions; the sandbox has none

  // ---- JS
  'adaptive-accent': { run: async T => { await ev(`(async () => { const v = async p => { const r = await vivaldi.prefs.get(p); return Array.isArray(r) ? r : r?.value; };
      const sys = (await v('vivaldi.themes.system')).find(t => t.id === 'Vivaldi2');
      const t = { ...sys, id: '0aa0aa00-0000-4000-8000-0000000000aa', name: 'Accent', backgroundImage: '', accentFromPage: true, accentOnWindow: false, accentSaturationLimit: 1 };
      await vivaldi.prefs.set({ path: 'vivaldi.themes.user', value: [...(await v('vivaldi.themes.user')).filter(x => x.id !== t.id), t] });
      await vivaldi.prefs.set({ path: 'vivaldi.themes.current', value: t.id });
      await vivaldi.prefs.set({ path: 'vivaldi.theme.schedule.o_s', value: { light: t.id, dark: t.id } }); return 1; })()`);
    await ev(`chrome.tabs.update(${T[1]}, { active: true })`); await sleep(1500); await ev(`chrome.tabs.update(${T[2]}, { active: true })`); await sleep(2500); return { w: 1100 }; } },
  'auto-hide-panel': { run: async () => { await mouse(5, 400); await sleep(100); const r = await rect(['#panels #switch button[name="Bookmarks"]', '#switch button[name="Bookmarks"]', '#switch button']); if (r) await mouse(...center(r)); await sleep(1200); return { x: 0, y: 0, w: 1100 }; } },
  'auto-stack': { compare: { region: W => TABBAR(W, 1370), scale: 0.95, setup: () => setTabs([S.rust, S.mdnHtml, S.rustBook, S.gh, S.mdnCss, S.ghExplore, S.mdn, S.py]),
    after: async () => { await ev('AutoStack.run().then(() => 1)'); await sleep(3000); }, labels: ['Before: loose tabs', 'After one click on Auto Stack: stacked by site'] } },
  'colorful-loading-bar': { compare: { region: W => ({ x: 0, y: 0, w: Math.min(W, 900), h: 110 }), scale: 1.4,
    setup: async () => { await setTabs([S.rust, S.py]); }, before: async () => { await ev(`chrome.tabs.create({ url: '${LOCAL}/slow?a', active: true })`); await sleep(2500); },
    after: async () => { await ev(`chrome.tabs.create({ url: '${LOCAL}/slow?b', active: true })`); await sleep(2500); } } },
  'custom-lock': { run: async () => { await sleep(600); return {}; } },
  'diabar': { run: async () => { await sleep(2500); const r = await rect(['#switch button[data-name^="WEBPANEL_ask-in-page"]', '#panels button[data-name^="WEBPANEL_ask-in-page"]']);
    if (r) await mouse(...center(r), { type: 'click' }); await sleep(4000); return {}; } },
  'easy-files': { preInject: async () => {
      // Never read the real clipboard or Downloads: a generated image on a fake clipboard, and fake download entries.
      await ev(`(async () => { const c = Object.assign(document.createElement('canvas'), { width: 320, height: 200 }); const g = c.getContext('2d');
        const gr = g.createLinearGradient(0, 0, 320, 200); gr.addColorStop(0, '#5b7cfa'); gr.addColorStop(1, '#c86dd7'); g.fillStyle = gr; g.fillRect(0, 0, 320, 200);
        g.fillStyle = 'rgba(255,255,255,.85)'; g.beginPath(); g.arc(160, 100, 52, 0, 7); g.fill(); const blob = await new Promise(r => c.toBlob(r, 'image/png'));
        Object.defineProperty(navigator.clipboard, 'read', { configurable: true, value: async () => [new ClipboardItem({ 'image/png': blob })] });
        const items = ${JSON.stringify(await demoImages())}.map(([filename, mime], i) => ({ id: 900 + i, filename, mime, fileSize: 40000, exists: true, state: 'complete', startTime: new Date(Date.now() - i * 3600e3).toISOString() }));
        const orig = chrome.downloads.search.bind(chrome.downloads); chrome.downloads.search = async q => q && q.id ? items.filter(d => d.id === q.id) : items; return 1; })()`); },
    run: async () => { const id = (await setTabs([`${LOCAL}/upload`, S.rust]))[0]; await ev(`chrome.tabs.reload(${id}).then(() => 1)`); await sleep(2500); const p = await pagePoint(id, '#f'); await mouse(p.x, p.y, { type: 'click' }); await sleep(2500);
    await diag('easy', `[...document.querySelectorAll('.dialog-custom, [class*="easy-files"]')].map(e => [e.className, JSON.stringify(e.getBoundingClientRect())]).slice(0, 4)`);
    const d = await rect(['.easy-files.dialog-custom', '.dialog-custom']); return d ? around(d, Math.max(900, d.w + 240)) : {}; } },
  'extension-toggles': { run: async () => {
    await ev(`(() => { const on = { a: true, b: true, c: true, d: false, e: true }; const names = { a: 'uBlock Origin', b: 'Bitwarden', c: 'Dark Reader', d: 'Grammarly', e: 'Tampermonkey' };
      const info = id => ({ id, name: names[id], type: 'extension', enabled: on[id], mayDisable: true, icons: [] });
      chrome.management.getAll = async () => Object.keys(on).map(info); chrome.management.get = async id => info(id); chrome.management.setEnabled = async (id, v) => { on[id] = v; }; })()`);
    await sleep(800); const r = await rect(['button[data-name="COMMAND_mod_extensionToggles"]', '[data-name="COMMAND_mod_extensionToggles"] button']);
    if (r) await mouse(...center(r), { type: 'click' }); await sleep(1200); const m = await rect('.et-menu'); return m ? around({ ...m, y: m.y + 40 }, 820) : { x: 600, y: 0, w: 800 }; } },
  'firefox-status-panel': { run: async () => { await setPrefs({ 'vivaldi.status_bar.display': 'off' }); const id = (await setTabs([`${LOCAL}/links?low`, S.rust]))[0]; await sleep(800); const p = await pagePoint(id, '#l0'); await mouse(p.x, p.y); await sleep(900);
    const b = await rect('#viv-status-bar'); await diag('status bar', `(() => { const e = document.querySelector('#viv-status-bar'); return e && [e.textContent, e.getBoundingClientRect().toJSON()]; })()`); const { h } = await win(); return { x: 0, y: h - 380, w: 676 }; } },
  'status-panel-under-cursor': { run: async () => { const id = (await setTabs([`${LOCAL}/links`, S.rust]))[0]; await sleep(500); const p = await pagePoint(id, '#l1'); await mouse(p.x, p.y); await sleep(900);
    return { x: p.x - 160, y: p.y - 150, w: 620 }; } },
  'import-export-command-chains': { run: async () => { await ev(`chrome.tabs.create({ url: 'vivaldi://settings/qc', active: true })`); await sleep(5000);
    const chain = readFileSync(new URL('../../mods/command-chains/restart-browser/restart-browser.json', import.meta.url), 'utf8');
    await ev(`(() => { [...document.querySelectorAll('.Setting--ChainedCommand .master-toolbar button')].find(b => /import/i.test(b.title)).click(); return 1; })()`); await sleep(1200);
    await ev(`(() => { const ed = document.querySelector('.import-export-command-chains .editor'); ed.textContent = ${JSON.stringify(chain)}; ed.dispatchEvent(new Event('input', { bubbles: true })); return 1; })()`); await sleep(500);
    await ev(`(() => { [...document.querySelectorAll('.import-export-command-chains .dialog-footer input')].find(b => b.value === 'Import').click(); return 1; })()`); await sleep(2500);
    const ed = await rect('.Setting--ChainedCommand.master-detail'); await ev(`document.querySelector('.Setting--ChainedCommand.master-detail').scrollIntoView({ block: 'center' }); 1`); await sleep(600);
    const r = await rect('.Setting--ChainedCommand.master-detail'); return { x: r.x - 20, y: r.y + r.h - Math.max(r.w + 40, 700) * 9 / 16 + 20, w: Math.max(r.w + 40, 700) }; } },
  'interaction-feedback': { compare: { region: W => ({ x: 0, y: 0, w: Math.min(W, 900), h: 110 }), scale: 1.4,
    setup: async () => { await setPrefs({ 'vivaldi.auto_hide.enabled': true }); await mouse(600, 600); await sleep(1500); },
    before: async () => { await ev(`chrome.tabs.create({ url: '${S.go}', active: true })`); await sleep(250); },
    after: async () => { await sleep(1500); await ev(`chrome.tabs.create({ url: '${S.ts}', active: true })`); await sleep(250); }, labels: ['Stock Vivaldi: a tab opens, nothing shows', 'With Interaction Feedback: the hidden tab bar peeks out'] } },
  'markdown-editor-for-notes': { run: async () => {
    await ev(`new Promise(r => vivaldi.notes.create({ type: 'note', title: 'Meeting notes', content: '# Meeting notes\\n\\n- **Ship** the installer\\n- Review *screenshots*\\n\\n> Remember the changelog' }, r))`);
    const r = await rect('button[data-name="PanelNotes"]'); if (r) await mouse(...center(r), { type: 'click' }); await sleep(2000);
    await diag('notes dom', `[...new Set([...document.querySelectorAll('#panels-container *')].map(e => typeof e.className === 'string' ? e.className.split(' ')[0] : '').filter(c => /note|tree|row|Note/.test(c)))].slice(0, 30)`);
    const n = await ev(`(() => { const e = [...document.querySelectorAll('#panels-container *')].find(e => e.children.length === 0 && e.textContent.trim() === 'Meeting notes'); if (!e) return null; const r = e.getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height }; })()`);
    if (n) { await mouse(n.x + 20, n.y + n.h / 2, { type: 'click' }); await sleep(1800); }
    await diag('md toolbar', `document.querySelectorAll('.notes-custom').length`);
    return { x: 0, y: 230, w: 660 }; } },
  'mod-doctor': { run: async () => { await ev(`(window.ModDoctorQueue ||= []).push({ mod: 'TabOverview', apis: ['vivaldi.thumbnails.captureTabV2'] }); 1`); await sleep(6500);
    // An installed (older) Mod Doctor shows the same toast, maybe last: show it as this copy does (ModDoctor.js report()).
    await settled(); await ev(`(() => { const m = document.querySelector('.vmod-toast .vmod-toast-message')?.textContent || '';
      VModToast.show(m, { id: 'mod-doctor', title: 'Mod problem', type: 'warning', timeout: 60000, button: { text: 'Details', action: () => ModDoctor.open() } }); return 1; })()`); await sleep(800);
    await ev(injectCss('#viv-status-bar { display: none !important; }', 'shot-hide-status')); // "Transferring data…" covers the dot
    const tr = await toastsRect(), d = await rect('.mod-doctor-dot');
    const a = await strip({ x: tr.x - 16, y: tr.y - 12, w: tr.w + 32, h: tr.h + 24 }, 2), b = await strip({ x: 0, y: d.y - 8, w: 520, h: d.h + 16 }, 2);
    await compose('mod-doctor', a, b, ['A toast names the mod that broke', 'and a dot in the status bar opens the full report']); return null; } },
  'monochrome-icons': { compare: { tall: true, region: async () => { const r = await rect('#switch'); return { x: r.x, y: r.y, w: r.w, h: Math.min(r.h, 560) }; }, scale: 1.6 } },
  'page-transitions': { film: { pre: async T => { await ev(`chrome.tabs.update(${T[0]}, { url: '${S.go}' }).then(() => 1)`); await sleep(4500); },
    times: [260, 360, 520], labels: ['Page commits', '+100 ms', '+260 ms'], start: T => ev(`chrome.tabs.update(${T[0]}, { url: '${S.rust}' }); 1`) } },
  'pip-firefox-style': null, // replaces Vivaldi's own PiP script, not a window.html mod
  'search-engine-selector': { preInject: async () => { await ev(`new Promise(r => vivaldi.searchEngines.getTemplateUrls(res => { chrome.storage.local.set({ SES_favorites: res.templateUrls.slice(0, 5).map(e => e.guid) }, r); }))`); },
    run: async () => { await sleep(1200); await diag('ses', `new Promise(r => chrome.storage.local.get(null, v => r({ keys: Object.keys(v).filter(k => k.startsWith('SES')), fav: v.SES_favorites, box: !!document.querySelector('.SearchEngineSelector-Container') })))`);
      await diag('engines', `new Promise(r => vivaldi.searchEngines.getTemplateUrls(res => r(Object.keys(res || {}).concat((res.templateUrls || []).slice(0, 2).map(e => JSON.stringify(e).slice(0, 200))))))`); const r = await rect(['.UrlBar-AddressField input', '.UrlBar-AddressField']); await mouse(r.x + 200, r.y + r.h / 2, { type: 'click' }); await sleep(300);
      await typeText('vivaldi browser'); await sleep(1200); const c = await connect(); for (const type of ['rawKeyDown', 'keyUp']) await c.send('Input.dispatchKeyEvent', { type, key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 }); c.close(); await sleep(800);
      await diag('ses box', `(() => { const e = document.querySelector('.SearchEngineSelector-Container'); return e && [e.className, getComputedStyle(e).display, JSON.stringify(e.getBoundingClientRect()), document.activeElement && document.activeElement.tagName, document.querySelector('.UrlBar-AddressField input')?.value]; })()`);
      return { x: 470, y: 0, w: 900 }; } },
  'smart-throbber': { compare: { region: W => TABBAR(W, 760), scale: 2,
    setup: () => setTabs([S.rust, S.py, 'https://no-such-host.invalid/', S.hn]), before: () => sleep(2500), after: async () => { await ev(`(async () => { const t = (await chrome.tabs.query({ currentWindow: true })).find(t => t.url.includes('invalid')); await chrome.tabs.reload(t.id); return 1; })()`); await sleep(3500); } } },
  'stack-tools': { run: async () => { const r = await rect('.UrlBar-AddressField input'); await mouse(r.x + 100, r.y + r.h / 2, { type: 'click' }); await sleep(300);
    await ev(`(() => { const i = document.querySelector('.UrlBar-AddressField input'); const dt = new DataTransfer(); dt.setData('text/plain', 'https://developer.mozilla.org/en-US/docs/Web/HTML\\nhttps://doc.rust-lang.org/book/\\nhttps://docs.python.org/3/tutorial/'); i.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true })); return 1; })()`);
    await sleep(1000); const p = await rect('.vm-pick'); return p ? around({ ...p, y: p.y + 120 }, Math.max(900, p.w + 200)) : {}; } },
  'steady-close': { compare: { region: W => TABBAR(W, 1370), scale: 0.95, setup: () => setTabs(tabs11),
    before: () => closeFourth(), after: async () => { await setTabs(tabs11); await mouse(600, 500); await sleep(1000); await closeFourth(); },
    labels: ['Stock Vivaldi: after closing a tab, the others grow and move', 'With Steady Close: widths stay, the next ✕ is right under the pointer'] } },
  'tab-heat': { compare: { region: W => TABBAR(W, 1000), scale: 1.25, setup: () => setTabs([S.rust, S.py, S.hn, S.mdn, S.gh, S.node, S.go]),
    after: async () => { const ids = await ev(`chrome.tabs.query({ currentWindow: true }).then(ts => ts.filter(t => !(t.vivExtData || '').includes('panelId')).sort((a, b) => a.index - b.index).map(t => t.id))`);
      await ev(`(() => { const now = Date.now(), L = TabHeat._last, ids = ${JSON.stringify(ids)}; const ages = [0, 5, 70, 400, 2000, 9000, 40000]; ids.forEach((id, i) => L.set(id, now - ages[i] * 60000)); TabHeat.refresh(); return 1; })()`);
      await sleep(800); await mouse(...center(await tabRect(4))); await sleep(600); } } },
  'tab-overview': { run: async () => { await setTabs(tabs8); await sleep(2500); await ev('tabOverview.open()'); await sleep(4000); return {}; } },
  'tab-polish': { run: async () => { const ids = await setTabs([S.rust, `${LOCAL}/music`, `${LOCAL}/podcast`, `${LOCAL}/video`, S.py], 0); await sleep(1500);
    for (const [i, p] of [[1, '/music'], [2, '/podcast'], [3, '/video']]) { await ev(`chrome.tabs.update(${ids[i]}, { active: true }).then(() => 1)`); await sleep(700); await evaluate('a.play().then(() => 1)', LOCAL + p, { timeout: 8000 }).catch(e => log('  play', p, e.message)); }
    await ev(`chrome.tabs.update(${ids[0]}, { active: true }).then(() => 1)`);
    await sleep(3000); await ev(`(async () => { const t = (await chrome.tabs.query({ currentWindow: true })).find(t => t.url.includes('/video')); await chrome.tabs.update(t.id, { muted: true }); return 1; })()`);
    await sleep(800); await ev('TabPolish.openMixer()'); await sleep(1500); const p = await rect('.tp-mixer'); return p ? around(p, Math.max(800, p.w + 360)) : {}; } },
  'tab-shelf': { run: async () => { await ev(`(async () => { const now = Date.now(); const items = [
      ['Rust Programming Language', 'https://www.rust-lang.org/', 3], ['Welcome to Python.org', 'https://www.python.org/', 20], ['Hacker News', 'https://news.ycombinator.com/', 50], ['MDN Web Docs', 'https://developer.mozilla.org/en-US/', 200], ['Node.js — Run JavaScript Everywhere', 'https://nodejs.org/en', 1500]]
      .map(([title, url, min], i) => ({ id: 'x' + i, title, url, closedAt: now - min * 60000, archivedAt: now - min * 60000 }));
      await chrome.storage.local.set({ [TabShelf.KEY]: { items, lastActive: {} } }); return 1; })()`); await ev('TabShelf.openShelf(); 1'); await sleep(1500);
    const p = await rect('.vm-pick'); return p ? around({ ...p, y: p.y + 100 }, Math.max(900, p.w + 200)) : {}; } },
  'tree-tabs': { run: async () => { await setPrefs({ 'vivaldi.tabs.bar.position': 'left' }); await sleep(1000); await setTabs([S.rust]);
    await ev(`(async () => { let i = 1; const mk = (url, opener) => new Promise(r => chrome.tabs.create({ url, active: false, index: i++, ...(opener ? { openerTabId: opener } : {}) }, t => r(t.id)));
      const a = await mk('https://developer.mozilla.org/en-US/docs/Web'); const b = await mk('https://developer.mozilla.org/en-US/docs/Web/HTML', a); await mk('https://developer.mozilla.org/en-US/docs/Web/HTML/Element', b);
      await mk('https://developer.mozilla.org/en-US/docs/Web/CSS', a); const g = await mk('https://github.com/'); await mk('https://github.com/explore', g); await mk('https://github.com/trending', g); return 1; })()`);
    await sleep(3500); const r = await rect('#tabs-tabbar-container'); return { x: 0, y: 0, w: Math.max(700, (r ? r.x + r.w : 300) + 420) }; } },
  'undo-toast': { run: async T => { await settled(); await sleep(500); await ev(`chrome.tabs.remove(${T[3]})`); await sleep(1300);
    // The toast at the bottom center of the page, with the page around it.
    const t = await toastsRect(), page = await rect('#webview-container'); if (!t || !page) return {};
    const w = 900; return { x: t.x + t.w / 2 - w / 2, y: page.y + page.h + 24 - w * 9 / 16, w }; } },
  'workspace-slide': { film: {
    inject: async () => { await injectMod('workspace-slide', f => /VividMenu/.test(f)); await sleep(800); const [, w2] = await makeWorkspaces(); globalThis.__w2 = w2;
      await ev(`(async () => { const ids = []; for (const u of ['${S.go}', '${S.ts}', '${S.svelte}', '${S.node}']) ids.push((await chrome.tabs.create({ url: u, active: false })).id); await VividMenu.moveToWorkspace(ids, ${w2}); return 1; })()`); await sleep(3000);
      await injectMod('workspace-slide', f => /WorkspaceSlide/.test(f)); },
    region: { x: 0, y: 0, w: 1370, h: 230 }, times: [40, 150, 320], labels: ['Switch', '+150 ms', '+320 ms'], start: () => ev(`VividMenu.switchWorkspace(${globalThis.__w2}); 1`) } },
  'workspace-themes': null, 'workspace-tools': null,
  'yandex-address-bar': { compare: { region: W => ({ x: 0, y: 40, w: Math.min(W, 1100), h: 44 }), scale: 1.15, setup: async () => { await setTabs([S.mdnHtml, S.rust]); await sleep(1500); } } },
  'vivid-peek': { run: async () => { await sleep(1500); await ev(`ArcPeekDebug.openPeek('https://developer.mozilla.org/en-US/docs/Web/HTML'); 1`); await sleep(5000); return {}; } },

  // ---- Libraries (4:1)
  'vivid-toast': { run: async () => { await ev(`(() => { const o = { timeout: 60000 };
      VModToast.show('Moved 3 tabs to the stack “Research”', { ...o, type: 'success', module: 'Stack Tools' });
      VModToast.show('“Python.org”', { ...o, title: 'Closed', button: { text: 'Undo', action: () => {} } });
      VModToast.show('Tab Overview: thumbnails API missing', { ...o, type: 'warning', title: 'Mod problem', button: { text: 'Details', action: () => {} } }); return 1; })()`);
    await sleep(1200);
    // The stack and the bottom edge of the page under it, 4:1.
    const s = await toastsRect(), page = await rect('#webview-container');
    if (!s || !page) return {};
    const h = s.h + 56, w = h * 4;
    return { x: s.x + s.w / 2 - w / 2, y: page.y + page.h - h, w }; } },
  'vivid-menu': { run: async () => { await ev(`VividMenu.pick({ placeholder: 'Move to stack', items: [{ label: 'Research', hint: 'Work · 4 tabs', value: 1 }, { label: 'Shopping', hint: 'Home · 3 tabs', value: 2 }, { label: 'Reading list', hint: 'Home · 6 tabs', value: 3 }] }); 1`);
    await sleep(1000); const p = await rect('.vm-pick'); return p ? { x: p.x - 60, y: p.y - 14, w: p.w + 120 } : {}; } },
  'mod-commands': { run: async () => { await injectMod('tab-overview', f => /TabOverview/.test(f)); await sleep(1500); await runCommand('COMMAND_SHOW_QUICK_COMMANDS'); await sleep(900); await typeText('tab overview'); await sleep(1200);
    const p = await ev(`(() => { const e = [...document.querySelectorAll('*')].filter(e => e.children.length === 0 && /^Tab Overview$/.test(e.textContent.trim())).map(e => e.closest('[role="option"], li, .qc-entry, [class*="item"]') || e).find(e => e.getBoundingClientRect().width); if (!e) return null; const r = e.getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height }; })()`);
    return p ? around({ ...p, y: p.y - 30 }, Math.max(760, p.w + 80), 4) : {}; } },
  'mod-config': { run: async () => { await ev(`chrome.tabs.create({ url: 'vivaldi://settings/appearance', active: true })`); await sleep(7000);
    log('  panel', await ev(`(() => { const sec = document.getElementById('mod-config-section'); const s = sec && (sec.querySelector('[data-mod-config="configPanel"]') || [...sec.querySelectorAll('select')].find(x => [...x.options].some(o => o.value === 'ai'))); if (!s) return 'no select'; [...sec.querySelectorAll('*')].filter(e => e.children.length === 0 && /Quota/.test(e.textContent)).forEach(e => e.style.visibility = 'hidden'); s.value = 'ai'; s.dispatchEvent(new Event('change', { bubbles: true })); return [...s.options].map(o => o.value).join(); })()`).catch(e => e.message)); await sleep(1000);
    log('  scroll', await inSettings(`(() => { const s = document.getElementById('mod-config-section'); if (!s) return 'no section'; s.scrollIntoView({ block: 'start' }); return 'ok'; })()`).catch(e => e.message)); await sleep(1200);
    return { x: 230, y: 78, w: 1100 }; } },
  'vivid-ai': null, 'vivid-markdown': null,
};

// ---------------------------------------------------------------- run
const args = process.argv.slice(2), install = args.includes('--install'), arg = args.find(a => !a.startsWith('--'));
const wanted = (arg && arg !== 'all') ? arg.split(',').map(s => s.trim()).filter(Boolean) : Object.keys(scenes);
const results = [], pairs = new Set();
try {
  for (const id of wanted) {
    const sc = scenes[id];
    if (!sc) { results.push([id, 'skipped']); continue; }
    log('---', id);
    try {
      await launch({ fresh: true });
      await sleep(2500);
      await mouse(700, 600);
      const T = await setTabs(STD, 0);
      await sleep(1500);
      if (sc.film) {
        const f = sc.film;
        if (f.preInject) await f.preInject(T);
        if (f.inject) await f.inject(); else await injectMod(id); await sleep(1500);
        if (f.pre) await f.pre(T);
        const { w: W, h: H } = await win();
        const region = f.region || { x: 0, y: 0, w: W, h: Math.min(H, W * 9 / 16) };
        const fr = await frames(region, f.times, () => f.start(T));
        await filmstrip(id, fr, f.labels, region);
      } else if (sc.compare) {
        const c = sc.compare;
        if (c.setup) await c.setup(T);
        await sleep(800);
        const { w: W, h: H } = await win();
        const region = typeof c.region === 'function' ? await c.region(W, H) : c.region;
        if (c.before) await c.before(T);
        const before = await strip(region, c.scale || 2);
        await injectMod(id);
        await sleep(1500);
        if (c.after) await c.after(T); else await sleep(500);
        const region2 = typeof c.region === 'function' ? await c.region(W, H) : c.region;
        const after = await strip(region2, c.scale || 2);
        for (const [side, data] of [['before', before], ['after', after]]) writeFileSync(new URL(`${id}-${side}.png`, OUT), Buffer.from(data.split(',')[1], 'base64'));
        pairs.add(id);
        await compose(id, before, after, c.labels, c.tall);
      } else {
        if (sc.preInject) await sc.preInject(T);
        await injectMod(id);
        await sleep(1500);
        const clip = await sc.run(T); if (clip !== null) await shot(id, clip || {});
      }
      results.push([id, 'ok']);
      log('ok', id);
    } catch (e) { results.push([id, 'ERROR ' + e.message.split('\n')[0]]); log('ERROR', id, e.message.split('\n')[0]); }
  }
} finally {
  log('stop:', await stop().catch(e => e.message));
  server.close();
  for (const [id, r] of results) {
    if (install && r === 'ok') {
      const to = name => new URL(`../../mods/${manifest[id].kind}/${id}/${name}.png`, import.meta.url);
      copyFileSync(new URL(`${id}.png`, OUT), to('screenshot'));
      if (pairs.has(id)) for (const side of ['before', 'after']) copyFileSync(new URL(`${id}-${side}.png`, OUT), to(side));
    }
    console.log(id.padEnd(30), r + (install && r === 'ok' ? ' (installed)' : ''));
  }
}
process.exit(0);
