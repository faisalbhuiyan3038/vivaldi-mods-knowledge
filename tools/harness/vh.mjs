#!/usr/bin/env node
// Vivaldi harness: drive a real Vivaldi over CDP, by default on a hidden Windows desktop the user never sees.
// Zero deps (Node 22+). Library for tests and mcp.mjs, and a CLI:
//   node vh.mjs launch [sandbox|persistent|<dir>] [--mode=hidden|offscreen|visible] [--fresh]
//   node vh.mjs stop | status | targets
//   node vh.mjs eval "<js>" [target]       evaluate JS (awaits promises), print JSON result
//   node vh.mjs css <file.css> [target]    live-inject/replace a stylesheet, no files touched
//   node vh.mjs js <file.js> [target]      run a JS file (refused if already injected this UI load)
//   node vh.mjs shot <out.png|jpg> [page]  screenshot the window (or only the page with "page")
//   node vh.mjs mouse <x> <y> [move|left|right]  trusted mouse input (CSS px, as in shot)
//   node vh.mjs key <Key|Ctrl+Key>         key press inside the UI or focused page
//   node vh.mjs cmd <COMMAND_NAME|guid|label>    run any Vivaldi command (no key press, no focus)
//   node vh.mjs cmds [filter]              list Vivaldi commands
// target = "ui" (window.html, default), "main" (main.html) or a substring of a target URL. Env: VH_PORT (9333), VIVALDI_EXE.
import { readFileSync, writeFileSync, mkdirSync, rmSync, statSync, utimesSync } from 'node:fs';
import { spawn, execFileSync } from 'node:child_process';
import { join, resolve, basename, dirname, extname } from 'node:path';
import { pathToFileURL, fileURLToPath } from 'node:url';

export const PORT = +(process.env.VH_PORT || 9333);
const EXE = process.env.VIVALDI_EXE || join(process.env.LOCALAPPDATA || '', 'Vivaldi/Application/vivaldi.exe');
const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(process.env.LOCALAPPDATA || '', 'vh');
// sandbox: throwaway state. persistent: keeps logins and cookies for sites that care (sign in once with mode visible).
export const PROFILES = { sandbox: join(ROOT, 'sandbox'), persistent: join(ROOT, 'persistent') };
export const MODES = ['hidden', 'offscreen', 'visible'];
const DESKTOP = 'vh-hidden';
// Idle cleanup: every CDP use touches LEASE; a reaper started with each launch closes the harness once the
// lease is older than IDLE minutes, whoever started it (MCP, CLI, a test) and however that caller ended.
const LEASE = join(ROOT, 'lease');
const IDLE = +(process.env.VH_IDLE_MIN || 10);
const touch = () => { const t = new Date(); try { utimesSync(LEASE, t, t); } catch { try { mkdirSync(ROOT, { recursive: true }); writeFileSync(LEASE, ''); } catch {} } };
const sleep = ms => new Promise(r => setTimeout(r, ms));
const ALIAS = { ui: 'window.html', main: 'main.html' };

export const list = async () => { touch(); return (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json(); };

function session(url) {
  touch();
  const ws = new WebSocket(url);
  let id = 0; const pending = new Map(), handlers = new Map(); let onclose = () => {};
  ws.onmessage = e => {
    const m = JSON.parse(e.data);
    if (m.id) { pending.get(m.id)?.(m); pending.delete(m.id); } else handlers.get(m.method)?.forEach(f => f(m.params));
  };
  ws.onclose = () => { for (const f of pending.values()) f({ error: { message: 'connection closed' } }); pending.clear(); onclose(); };
  const send = (method, params = {}) => new Promise((ok, bad) => {
    if (ws.readyState !== WebSocket.OPEN) return bad(new Error('connection closed'));
    const i = ++id; pending.set(i, m => m.error ? bad(new Error(m.error.message)) : ok(m.result));
    ws.send(JSON.stringify({ id: i, method, params }));
  });
  const on = (method, f) => handlers.set(method, [...(handlers.get(method) || []), f]);
  return new Promise((ok, bad) => {
    ws.onopen = () => ok({ send, on, close: () => ws.close(), set onclose(f) { onclose = f; } });
    ws.onerror = () => bad(new Error(`cannot open ${url}`));
  });
}

// A CDP session on one target from list().
export const attach = t => session(t.webSocketDebuggerUrl);

export async function connect(match = 'window.html') {
  match = ALIAS[match] || match;
  const t = (await list()).find(t => t.url.includes(match) && t.type !== 'service_worker');
  if (!t) throw new Error(`no target matching "${match}"`);
  return session(t.webSocketDebuggerUrl);
}

export async function evaluate(expr, match, { timeout = 15000 } = {}) {
  const c = await connect(match);
  try {
    const r = await Promise.race([
      c.send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true, userGesture: true }),
      // unref: a pending timer would otherwise keep Node running after the result is in.
      new Promise((_, bad) => setTimeout(() => bad(new Error(`eval timed out after ${timeout / 1000}s (promise never settled?)`)), timeout).unref()),
    ]);
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
    return r.result.value;
  } finally { c.close(); }
}

export const injectCss = (css, id = 'vh-live') => `(()=>{let s=document.getElementById(${JSON.stringify(id)});if(!s){s=document.createElement('style');s.id=${JSON.stringify(id)};document.head.append(s)}s.textContent=${JSON.stringify(css)};return 'injected '+s.textContent.length+' chars'})()`;

// ---------- process lifecycle ----------

const ps = (...args) => execFileSync('powershell', ['-NoProfile', '-ExecutionPolicy', 'Bypass', ...args], { encoding: 'utf8', windowsHide: true }).trim();
const argOf = (cmd, name) => cmd.match(new RegExp(`--${name}=(?:"([^"]*)"|(\\S+))`))?.slice(1).find(Boolean);

// The harness's browser process (the one with our debugging port and no --type=), never the user's everyday Vivaldi.
export function running() {
  const out = ps('-Command', `[Console]::OutputEncoding=[Text.Encoding]::UTF8; Get-CimInstance Win32_Process -Filter "name='vivaldi.exe'" | ? { $_.CommandLine -match '--remote-debugging-port=${PORT}(\\s|$)' -and $_.CommandLine -notmatch '--type=' } | % { "$($_.ProcessId)\`t$($_.CommandLine)" }`);
  if (!out) return null;
  const [pid, cmd] = out.split('\n')[0].split('\t');
  return { pid: +pid, profile: argOf(cmd, 'user-data-dir'), mode: argOf(cmd, 'vh-mode') || 'visible' };
}

const samePath = (a, b) => resolve(a || '').toLowerCase() === resolve(b || '').toLowerCase();

export async function launch({ mode = 'hidden', profile = 'sandbox', fresh = false, restart = false } = {}) {
  if (!MODES.includes(mode)) throw new Error(`mode must be one of ${MODES.join(', ')}`);
  const dir = PROFILES[profile] || resolve(profile);
  const cur = running();
  if (cur && !restart && !fresh && samePath(cur.profile, dir) && cur.mode === mode) return status();
  if (cur) await stop();
  if (fresh) {
    if (samePath(dir, PROFILES.persistent)) throw new Error('fresh wipes the profile; refusing for the persistent profile');
    rmSync(dir, { recursive: true, force: true });
  }
  mkdirSync(dir, { recursive: true });
  const args = [`--remote-debugging-port=${PORT}`, `--user-data-dir=${dir}`, '--no-first-run', '--no-default-browser-check', '--window-size=1400,900',
    // Keep drawing when covered: an occluded window reports "hidden" and Vivaldi stops rendering tabs.
    '--disable-features=CalculateNativeWinOcclusion', '--disable-backgrounding-occluded-windows', '--disable-renderer-backgrounding',
    `--vh-mode=${mode}`]; // ignored by Vivaldi; lets status() and later launches see the mode
  // Never --enable-automation: it sets navigator.webdriver and shows the "controlled by automated software" bar.
  if (mode === 'offscreen') args.push('--window-position=-32000,-32000');
  if (mode === 'hidden') ps('-File', join(HERE, 'vhdesk.ps1'), '-Launch', '-Exe', EXE, '-Desktop', DESKTOP,
    '-ArgLine', args.map(a => a.includes(' ') ? a.replace(/=(.*)$/, '="$1"') : a).join(' '));
  else spawn(EXE, args, { detached: true, stdio: 'ignore' }).unref();
  // Ready means the UI is drawn, not just that the port answers.
  const until = Date.now() + 45000;
  for (;;) {
    try { if (await evaluate(`!!document.querySelector('#browser') && document.readyState === 'complete'`, 'ui', { timeout: 3000 })) break; } catch {}
    if (Date.now() > until) throw new Error(`Vivaldi did not come up within 45s (exe: ${EXE})`);
    await sleep(400);
  }
  if (mode === 'offscreen') await parkOffscreen();
  // visible mode is the user's window (e.g. signing in): they close it, no idle reaper.
  if (mode !== 'visible') spawn(process.execPath, [fileURLToPath(import.meta.url), 'reaper', String(running().pid)], { detached: true, stdio: 'ignore', windowsHide: true }).unref();
  return status();
}

// Off-screen: beyond every monitor, so even a focus grab shows nothing. Chromium may clamp the launch position.
async function parkOffscreen() {
  const b = await session((await (await fetch(`http://127.0.0.1:${PORT}/json/version`)).json()).webSocketDebuggerUrl);
  try {
    const ui = (await list()).find(t => t.url.includes('window.html'));
    const { windowId } = await b.send('Browser.getWindowForTarget', { targetId: ui.id });
    await b.send('Browser.setWindowBounds', { windowId, bounds: { windowState: 'normal' } });
    await b.send('Browser.setWindowBounds', { windowId, bounds: { left: -32000, top: -32000, width: 1400, height: 900 } });
  } finally { b.close(); }
}

// Runs detached next to a harness browser: stops it after IDLE minutes without CDP use; exits when it is gone.
async function reaper(pid) {
  touch();
  const alive = () => { try { process.kill(pid, 0); return true; } catch { return false; } };
  while (alive()) {
    await sleep(Math.min(30000, IDLE * 30000));
    if (!alive()) break;
    if (Date.now() - statSync(LEASE).mtimeMs > IDLE * 60000) {
      if (running()?.pid === pid) await stop(); // not a newer harness on the same port
      break;
    }
  }
}

export async function stop() {
  const cur = running();
  if (!cur) return 'not running';
  try { // a clean shutdown keeps the persistent profile healthy (no "restore pages?" next time)
    const b = await session((await (await fetch(`http://127.0.0.1:${PORT}/json/version`)).json()).webSocketDebuggerUrl);
    await b.send('Browser.close').catch(() => {});
  } catch {}
  for (let i = 0; i < 40 && running(); i++) await sleep(250);
  if (running()) execFileSync('taskkill', ['/PID', String(cur.pid), '/T', '/F'], { stdio: 'ignore' });
  return `stopped pid ${cur.pid}`;
}

export async function status() {
  const cur = running();
  if (!cur) return { running: false };
  const version = await (await fetch(`http://127.0.0.1:${PORT}/json/version`)).json();
  const tabs = await evaluate(`chrome.tabs.query({}).then(ts => ts.map(t => ({ id: t.id, windowId: t.windowId, active: t.active, status: t.status, title: t.title, url: t.url })))`);
  return { running: true, ...cur, port: PORT, browser: version.Browser, tabs };
}

// The OS title of the harness window (EnumWindows can't see other desktops, so ask the right one).
export function windowTitle() {
  const cur = running();
  if (!cur) throw new Error('harness not running');
  const out = ps('-Command', `[Console]::OutputEncoding=[Text.Encoding]::UTF8; & '${join(HERE, 'vhdesk.ps1')}' -Title -Desktop '${cur.mode === 'hidden' ? DESKTOP : 'Default'}'`);
  return out.split('\n').map(l => l.split('\t')).find(([pid]) => +pid === cur.pid)?.[1]?.trim() ?? '';
}

// ---------- UI helpers ----------

// Screenshot of the whole window (UI and page content). Default scale is CSS px, so image coordinates are click coordinates.
export async function screenshot({ scope = 'window', selector, format = 'png', quality, fullRes = false } = {}) {
  if (scope === 'page') { // via the browser, without attaching to the page
    const url = await evaluate(`new Promise((ok, bad) => chrome.tabs.captureVisibleTab({ format: ${JSON.stringify(format === 'jpeg' ? 'jpeg' : 'png')}${quality ? `, quality: ${quality}` : ''} }, d => d ? ok(d) : bad(new Error(chrome.runtime.lastError?.message || 'capture failed'))))`);
    return Buffer.from(url.split(',')[1], 'base64');
  }
  const box = await evaluate(`(() => { const e = ${selector ? `document.querySelector(${JSON.stringify(selector)})` : 'document.documentElement'};
    if (!e) return null; const r = e.getBoundingClientRect(); return { x: r.left, y: r.top, width: r.width || innerWidth, height: r.height || innerHeight, dpr: devicePixelRatio }; })()`);
  if (!box) throw new Error(`no element matches ${selector}`);
  const c = await connect();
  try {
    const { data } = await c.send('Page.captureScreenshot', { format, quality, clip: { x: box.x, y: box.y, width: box.width, height: box.height, scale: fullRes ? 1 : 1 / box.dpr } });
    return Buffer.from(data, 'base64');
  } finally { c.close(); }
}

const VK = { Enter: 13, Escape: 27, Tab: 9, Backspace: 8, Delete: 46, Space: 32, ' ': 32, ArrowLeft: 37, ArrowUp: 38, ArrowRight: 39, ArrowDown: 40,
  Home: 36, End: 35, PageUp: 33, PageDown: 34, Insert: 45, Control: 17, Shift: 16, Alt: 18, Meta: 91 };
const MOD = { Alt: 1, Ctrl: 2, Control: 2, Meta: 4, Cmd: 4, Shift: 8 };

// Trusted input through the browser UI target. Lands in the page under the point / with focus too,
// without a debugger on the page. Vivaldi's own shortcuts don't fire from it: use runCommand.
export async function input({ action, x, y, selector, pageSelector, tabId, button = 'left', clickCount = 1, key, text, deltaX = 0, deltaY = 0 }) {
  if (selector || pageSelector) ({ x, y } = await locate({ selector, pageSelector, tabId }));
  const c = await connect();
  try {
    if (action === 'click' || action === 'move') {
      await c.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y, button: 'none' });
      if (action === 'click') for (const type of ['mousePressed', 'mouseReleased']) await c.send('Input.dispatchMouseEvent', { type, x, y, button, clickCount });
    } else if (action === 'wheel') await c.send('Input.dispatchMouseEvent', { type: 'mouseWheel', x: x ?? 400, y: y ?? 400, deltaX, deltaY });
    else if (action === 'type') await c.send('Input.insertText', { text });
    else if (action === 'key') {
      const parts = key.split('+'), k = parts.pop() || '+', modifiers = parts.reduce((m, p) => m | (MOD[p] ?? 0), 0);
      const named = /^F\d{1,2}$/.test(k) ? 111 + +k.slice(1) : VK[k];
      const vk = named ?? (/^[a-z0-9]$/i.test(k) ? k.toUpperCase().charCodeAt(0) : 0); // punctuation: the text carries it
      const printable = named === undefined && k.length === 1 && !(modifiers & 7);
      const code = named !== undefined ? (k === ' ' ? 'Space' : k) : /[a-z]/i.test(k) ? 'Key' + k.toUpperCase() : /\d/.test(k) ? 'Digit' + k : k;
      const base = { key: k, code, windowsVirtualKeyCode: vk, nativeVirtualKeyCode: vk, modifiers };
      await c.send('Input.dispatchKeyEvent', { type: printable ? 'keyDown' : 'rawKeyDown', ...base, ...(printable ? { text: k } : k === 'Enter' ? { text: '\r' } : {}) });
      await c.send('Input.dispatchKeyEvent', { type: 'keyUp', ...base });
    } else throw new Error('action must be click, move, wheel, key or type');
  } finally { c.close(); }
  return { action, x, y };
}

// Center of a UI element, or of an element inside a tab's page (found from the isolated world).
async function locate({ selector, pageSelector, tabId }) {
  if (selector) {
    const p = await evaluate(`(() => { const e = document.querySelector(${JSON.stringify(selector)}); if (!e) return null; const r = e.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })()`);
    if (!p) throw new Error(`no UI element matches ${selector}`);
    return p;
  }
  const id = tabId ?? await activeTab();
  const r = await pageEval({ tabId: id, expression: `(() => { const e = document.querySelector(${JSON.stringify(pageSelector)}); if (!e) return null; e.scrollIntoView({ block: 'center', inline: 'center' }); const r = e.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2, zoom: visualViewport.scale }; })()` });
  if (!r) throw new Error(`no page element matches ${pageSelector}`);
  const w = await evaluate(`(() => { const r = document.querySelector('webview[tab_id="${id}"]')?.getBoundingClientRect(); return r && { x: r.left, y: r.top }; })()`);
  if (!w) throw new Error(`tab ${id} is not shown in the window`);
  const zoom = await evaluate(`new Promise(r => chrome.tabs.getZoom(${id}, r))`);
  return { x: w.x + r.x * zoom, y: w.y + r.y * zoom };
}

// Vivaldi's command table, found in main.html through webpack by its contents (never by a minified id).
const COMMANDS = `(() => {
  const M = chrome.extension.getViews().find(v => v.location.pathname.endsWith('/main.html'));
  if (M.__vhCommands) return M.__vhCommands;
  let req; M.webpackChunkgapp_browser_react.push([[Symbol('vh')], {}, r => { req = r; }]);
  for (const id of Object.keys(req.m)) {
    if (!req.m[id].toString().includes('name:"COMMAND_SHOW_QUICK_COMMANDS",action')) continue;
    const list = Object.values(req(id)).find(v => Array.isArray(v) && v.some(c => c?.name === 'COMMAND_SHOW_QUICK_COMMANDS'));
    if (list) return (M.__vhCommands = list);
  }
  throw new Error('Vivaldi command table not found (bundle layout changed?)');
})()`;

export const listCommands = (filter = '') => evaluate(`${COMMANDS}.filter(c => (c.name + ' ' + (c.labelEnglish || c.label || '')).toLowerCase().includes(${JSON.stringify(filter.toLowerCase())}))
  .map(c => ({ name: c.name, label: c.labelEnglish || c.label, category: c.category }))`);

// Runs a command the way a keyboard shortcut does, in the current window. Accepts name, guid or English label.
export const runCommand = (cmd, param) => evaluate(`new Promise((ok, bad) => chrome.windows.getCurrent(w => { try {
  const q = ${JSON.stringify(String(cmd).toLowerCase())}, all = ${COMMANDS};
  const c = all.find(c => c.name.toLowerCase() === q || c.name.toLowerCase() === 'command_' + q || c.guid === q || (c.labelEnglish || '').toLowerCase() === q);
  if (!c) return bad(new Error('unknown command ' + ${JSON.stringify(String(cmd))} + '; near: ' + all.filter(x => x.name.toLowerCase().includes(q.replace(/^command_/, '').split(/[_ ]/)[0])).slice(0, 8).map(x => x.name).join(', ')));
  const ctx = { origin: 'shortcut', windowId: w.id, keyState: { shiftKey: false, ctrlKey: false, altKey: false, metaKey: false, key: '' }, param: ${JSON.stringify(param ?? null)} };
  let enabled = true; try { enabled = !c.isEnabled || c.isEnabled(ctx) !== false; } catch {}
  if (!enabled) return bad(new Error(c.name + ' is disabled right now'));
  Promise.resolve(c.action(ctx)).then(() => ok(c.name), bad);
} catch (e) { bad(e); } }))`);

export async function getPrefs(paths) {
  return evaluate(`Promise.all(${JSON.stringify(paths)}.map(p => new Promise(r => vivaldi.prefs.get(p, v => r([p, v && v.value !== undefined ? v.value : v]))))).then(Object.fromEntries)`);
}
export const setPrefs = values => evaluate(`Promise.all(Object.entries(${JSON.stringify(values)}).map(([path, value]) => vivaldi.prefs.set({ path, value }))).then(() => Object.keys(${JSON.stringify(values)}))`);

// CSS replaces its <style> (idempotent). JS runs once per UI load: a second copy would double every listener.
export async function inject({ file, css, js, id, target = 'ui', force = false }) {
  if (file) { const text = readFileSync(file, 'utf8'); if (extname(file) === '.css') css = text; else js = text; }
  if (css !== undefined) return evaluate(injectCss(css, id || (file ? 'vh-css-' + basename(file, '.css') : 'vh-live')), target);
  const key = id || (file ? resolve(file) : 'inline:' + js.length + ':' + js.slice(0, 200));
  const name = file ? basename(file) : id || 'inline.js';
  const done = await evaluate(`(window.__vhInjected ||= []).includes(${JSON.stringify(key)})`, target);
  if (done && !force) throw new Error(`${name} is already injected in this UI load; a second copy doubles its listeners. Restart (launch restart:true) for a clean state, or pass force.`);
  const r = await evaluate(`${js}\n//# sourceURL=vh-injected/${name}`, target);
  await evaluate(`window.__vhInjected.push(${JSON.stringify(key)}), 1`, target);
  return r ?? `ran ${name}`;
}

// ---------- tabs and pages ----------

export const activeTab = () => evaluate(`chrome.tabs.query({ active: true, lastFocusedWindow: true }).then(([t]) => t?.id ?? chrome.tabs.query({ active: true }).then(([t]) => t.id))`);

const waitLoaded = id => evaluate(`(async () => { for (let i = 0; i < 100; i++) { const t = await chrome.tabs.get(${id}); if (t.status === 'complete') return { id: t.id, title: t.title, url: t.url }; await new Promise(r => setTimeout(r, 200)); } return { id: ${id}, status: 'still loading after 20s' }; })()`, 'ui', { timeout: 25000 });

export async function tabs({ action = 'list', url, tabId, active = true }) {
  const id = tabId ?? (action === 'open' || action === 'list' ? null : await activeTab());
  switch (action) {
    case 'list': return (await status()).tabs;
    case 'open': return waitLoaded(await evaluate(`chrome.tabs.create({ url: ${JSON.stringify(url)}, active: ${!!active} }).then(t => t.id)`));
    case 'navigate': await evaluate(`chrome.tabs.update(${id}, { url: ${JSON.stringify(url)} }).then(() => 1)`); await sleep(300); return waitLoaded(id);
    case 'reload': await evaluate(`chrome.tabs.reload(${id}).then(() => 1)`); await sleep(300); return waitLoaded(id);
    case 'activate': return evaluate(`chrome.tabs.update(${id}, { active: true }).then(t => t.id)`);
    case 'close': return evaluate(`chrome.tabs.remove(${id}).then(() => 'closed ${id}')`);
    default: throw new Error('action must be list, open, navigate, reload, activate or close');
  }
}

// JS in a web page. "isolated" (default) goes through the tab's <webview> from the browser UI, like an
// extension content script: no debugger touches the page, and page scripts can't see our globals.
// "main" evaluates in the page's own world over CDP (sees page globals; attaches a debugger to the page).
export async function pageEval({ expression, tabId, world = 'isolated', timeout = 15000 }) {
  const id = tabId ?? await activeTab();
  if (world === 'main') {
    const url = await evaluate(`chrome.tabs.get(${id}).then(t => t.url)`);
    const t = (await list()).find(t => t.type === 'page' && t.url === url);
    if (!t) throw new Error(`no page target for tab ${id} (${url})`);
    const c = await session(t.webSocketDebuggerUrl);
    try { // no Runtime.enable: enabling it is the classic CDP fingerprint
      const r = await c.send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
      if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
      return r.result.value;
    } finally { c.close(); }
  }
  // The expression is spliced in (no eval: the isolated world's CSP may forbid it). executeScript can't
  // return a promise, so a pending one parks its settled value in the isolated world and we poll for it.
  const slot = '__vh' + Math.random().toString(36).slice(2);
  const err = 'e => ({ e: String(e && e.stack || e) })';
  const code = `(() => { const s = ${JSON.stringify(slot)}, fail = ${err}; let v;
    try { v = (${expression}\n); } catch (e) { return fail(e); }
    if (v && typeof v.then === 'function') { v.then(x => { window[s] = { v: JSON.stringify(x ?? null) }; }, e => { window[s] = fail(e); }); return { pending: 1 }; }
    return { v: JSON.stringify(v ?? null) }; })()`;
  const exec = c => `new Promise((ok, bad) => { const w = document.querySelector('webview[tab_id="${id}"]'); if (!w) return bad(new Error('tab ${id} has no webview in this window (another window, or not loaded)'));
    w.executeScript({ code: ${JSON.stringify(c)} }, r => chrome.runtime.lastError ? bad(new Error(chrome.runtime.lastError.message)) : ok(r && r[0])); })`;
  let r = await evaluate(exec(code));
  const until = Date.now() + timeout;
  for (;;) {
    if (r === undefined || r === null) throw new Error('page eval returned nothing (syntax error in the expression? it must be an expression, e.g. wrap statements in an IIFE)');
    if (r.e) throw new Error(r.e);
    if (!r.pending) return JSON.parse(r.v);
    if (Date.now() > until) throw new Error(`page eval timed out after ${timeout / 1000}s`);
    await sleep(100);
    r = await evaluate(exec(`(() => { const r = window[${JSON.stringify(slot)}]; if (r) delete window[${JSON.stringify(slot)}]; return r || { pending: 1 }; })()`));
  }
}

// ---------- CLI ----------

const isCli = import.meta.url === pathToFileURL(process.argv[1] || '').href;
if (isCli) {
  const [cmd, ...rest] = process.argv.slice(2);
  const flags = Object.fromEntries(rest.filter(a => a.startsWith('--')).map(a => a.slice(2).split('=')).map(([k, v]) => [k, v ?? true]));
  const [a1, a2, a3] = rest.filter(a => !a.startsWith('--'));
  const out = v => console.log(typeof v === 'string' ? v : JSON.stringify(v, null, 1));
  switch (cmd) {
    case 'launch': out(await launch({ profile: a1 || 'sandbox', mode: flags.mode || 'hidden', fresh: !!flags.fresh, restart: !!flags.restart })); break;
    case 'stop': out(await stop()); break;
    case 'reaper': await reaper(+a1); break;
    case 'status': out(await status()); break;
    case 'targets': for (const t of await list()) console.log(t.type.padEnd(15), t.url); break;
    case 'eval': out(await evaluate(a1, a2)); break;
    case 'js': out(await inject({ file: a1, target: a2, force: !!flags.force })); break;
    case 'css': out(await inject({ file: a1, id: 'vh-live', target: a2 })); break;
    case 'shot': {
      const jpeg = /\.jpe?g$/i.test(a1);
      writeFileSync(a1, await screenshot({ scope: a2 === 'page' ? 'page' : 'window', format: jpeg ? 'jpeg' : 'png', quality: jpeg ? 85 : undefined, fullRes: !!flags.full }));
      out(a1); break;
    }
    case 'mouse': out(await input({ action: (a3 || 'move') === 'move' ? 'move' : 'click', button: a3 === 'right' ? 'right' : 'left', x: +a1, y: +a2 })); break;
    case 'key': out(await input({ action: 'key', key: a1 })); break;
    case 'cmd': out(await runCommand(a1)); break;
    case 'cmds': for (const c of await listCommands(a1 || '')) console.log(c.name.padEnd(44), c.label || ''); break;
    default: console.log(readFileSync(new URL(import.meta.url), 'utf8').split('\n').slice(1, 15).join('\n'));
  }
}
