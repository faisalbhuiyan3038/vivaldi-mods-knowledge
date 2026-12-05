#!/usr/bin/env node
// MCP server (stdio) for the Vivaldi harness: thin tools over vh.mjs, screenshots returned as images, and a
// console/exception log collected from the browser UI for as long as the server runs. Zero deps (Node 22+).
// Register: .mcp.json -> { "mcpServers": { "vivaldi": { "command": "node", "args": ["tools/harness/mcp.mjs"] } } }
import { writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import * as vh from './vh.mjs';

// ---------- console / exception log for window.html and main.html ----------
const LOG = [], MAX = 1000, watched = new Map(); // targetId -> session
const short = u => u.replace(/^chrome-extension:\/\/[a-z]+\//, '');
const push = e => { LOG.push({ t: new Date().toISOString().slice(11, 23), ...e }); if (LOG.length > MAX) LOG.shift(); };
const fmtArg = a => a.value !== undefined ? (typeof a.value === 'string' ? a.value : JSON.stringify(a.value)) : a.description ?? a.type;

async function watchLogs() {
  let targets; try { targets = await vh.list(); } catch { return; }
  for (const t of targets) {
    if (watched.has(t.id) || t.type === 'service_worker' || !/\/(window|main)\.html/.test(t.url)) continue;
    watched.set(t.id, null);
    try {
      const s = await vh.attach(t); // by target: every window's window.html has the same URL
      const where = short(t.url);
      s.on('Runtime.consoleAPICalled', p => push({ where, level: p.type, text: p.args.map(fmtArg).join(' '), at: p.stackTrace?.callFrames[0] ? `${short(p.stackTrace.callFrames[0].url)}:${p.stackTrace.callFrames[0].lineNumber + 1}` : undefined }));
      s.on('Runtime.exceptionThrown', p => push({ where, level: 'exception', text: p.exceptionDetails.exception?.description || p.exceptionDetails.text, at: p.exceptionDetails.url ? `${short(p.exceptionDetails.url)}:${p.exceptionDetails.lineNumber + 1}` : undefined }));
      s.on('Log.entryAdded', p => push({ where, level: p.entry.level, text: p.entry.text, at: p.entry.url ? short(p.entry.url) : undefined }));
      s.onclose = () => watched.delete(t.id);
      await s.send('Runtime.enable'); await s.send('Log.enable'); // browser UI only: page targets are never enabled
      watched.set(t.id, s);
    } catch { watched.delete(t.id); }
  }
}

// ---------- tools ----------
const S = (props, required = []) => ({ type: 'object', properties: props, required, additionalProperties: false });
const str = description => ({ type: 'string', description });
const num = description => ({ type: 'number', description });
const bool = description => ({ type: 'boolean', description });
const TARGET = str('Where to run: "ui" (window.html, the browser UI; default), "main" (main.html, where Vivaldi\'s React app and vivaldi.* calls live) or a substring of a target URL.');

const image = (buf, mimeType) => ({ type: 'image', data: buf.toString('base64'), mimeType });
const text = v => ({ type: 'text', text: typeof v === 'string' ? v : JSON.stringify(v, null, 1) });
// Auto-start (hidden, sandbox) so a tool call never fails just because the harness isn't up yet.
const ensure = async () => { try { await vh.list(); } catch { await vh.launch(); } await watchLogs(); };

const TOOLS = [
  { name: 'vivaldi_launch', description: 'Start (or reuse) the harness Vivaldi. Default: hidden mode = on a separate invisible Windows desktop, so it never appears on or steals focus from the user\'s screen; see it with vivaldi_screenshot. "offscreen" = normal desktop, window parked off every monitor. "visible" = a normal window: only when the user asks (e.g. to sign in to a site in the persistent profile, or to capture native menus). Profiles: "sandbox" (default, throwaway), "persistent" (keeps logins/cookies; use for sites that detect automation or need an account), or a folder path. Re-calling with the same settings is a no-op; restart:true gives a clean UI (the way to drop injected mods); fresh:true also wipes the sandbox profile. Mods installed by the patcher load in every profile.',
    inputSchema: S({ mode: { type: 'string', enum: vh.MODES }, profile: str('"sandbox" | "persistent" | folder path'), restart: bool('Restart even if already running'), fresh: bool('Wipe the profile first (refused for persistent)') }),
    run: async a => { const r = await vh.launch(a); await watchLogs(); return [text(r)]; } },
  { name: 'vivaldi_stop', description: 'Close the harness Vivaldi cleanly (only the harness instance; the user\'s everyday Vivaldi is never touched).',
    inputSchema: S({}), run: async () => [text(await vh.stop())] },
  { name: 'vivaldi_status', description: 'Whether the harness runs, its mode, profile, Chromium version and open tabs (ids, urls, titles).',
    inputSchema: S({}), run: async () => [text(await vh.status())] },
  { name: 'vivaldi_eval', description: 'Evaluate a JS expression in the browser UI (awaits promises, returns JSON). Has chrome.* and vivaldi.* APIs. For web pages use vivaldi_page_eval.',
    inputSchema: S({ expression: str('JS expression; wrap statements in an async IIFE'), target: TARGET }, ['expression']),
    run: async a => { await ensure(); return [text(await vh.evaluate(a.expression, a.target) ?? null)]; } },
  { name: 'vivaldi_inject', description: 'Inject CSS or JS into the UI live, no files touched. CSS (file or text) replaces its own <style> each time. JS runs once per UI load: a repeat is refused because two copies double every listener; use vivaldi_launch restart:true for a clean state, or force.',
    inputSchema: S({ file: str('Absolute or repo-relative path to a .css or .js file'), css: str('CSS text'), js: str('JS text'), id: str('Style element id / dedupe key'), target: TARGET, force: bool('Run JS again even if already injected') }),
    run: async a => { await ensure(); return [text(await vh.inject({ ...a, file: a.file && resolve(a.file) }))]; } },
  { name: 'vivaldi_screenshot', description: 'Screenshot returned as an image. scope "window" (default) = the whole Vivaldi window, UI and page content; image pixels are CSS px, so they are the x/y for vivaldi_input. scope "page" = the active tab\'s visible page only. selector crops to one UI element. Native context menus are OS windows and never appear.',
    inputSchema: S({ scope: { type: 'string', enum: ['window', 'page'] }, selector: str('CSS selector of a UI element to crop to'), fullRes: bool('Device pixels instead of CSS px'), save: str('Also write the PNG to this path') }),
    run: async a => { await ensure(); const b = await vh.screenshot(a); if (a.save) writeFileSync(resolve(a.save), b); return [image(b, 'image/png'), ...(a.save ? [text('saved ' + resolve(a.save))] : [])]; } },
  { name: 'vivaldi_input', description: 'Trusted input (isTrusted=true) sent through the browser, so it reaches the UI and web pages without focusing any window and without attaching to the page. click/move at x,y (CSS px from a window screenshot), at a UI selector, or at pageSelector inside a tab (scrolled into view). key: "Enter", "Escape", "a", "Ctrl+a", "Shift+Tab", "F5"... goes to the focused element; Vivaldi\'s own keyboard shortcuts do NOT fire from it, use vivaldi_command. type: inserts text into the focused field. wheel: scroll by deltaY.',
    inputSchema: S({ action: { type: 'string', enum: ['click', 'move', 'key', 'type', 'wheel'] }, x: num('CSS px'), y: num('CSS px'), selector: str('UI element (window.html) to target'), pageSelector: str('Element inside the page to target'), tabId: num('Tab for pageSelector (default active)'), button: { type: 'string', enum: ['left', 'right', 'middle'] }, clickCount: num('2 for double click'), key: str('Key, optionally with modifiers'), text: str('Text for type'), deltaY: num('Scroll amount for wheel'), deltaX: num('Horizontal scroll') }, ['action']),
    run: async a => { await ensure(); return [text(await vh.input(a))]; } },
  { name: 'vivaldi_command', description: 'Run any Vivaldi command exactly as its keyboard shortcut would (Quick Commands, toggle panel, new tab, fullscreen...), without key presses or focus. Give a name (COMMAND_SHOW_QUICK_COMMANDS or SHOW_QUICK_COMMANDS), guid or English label. With list:true, returns commands matching the name/label filter instead.',
    inputSchema: S({ name: str('Command name, guid or label; or the filter when list is true'), list: bool('List matching commands instead of running') }, ['name']),
    run: async a => { await ensure(); return [text(a.list ? await vh.listCommands(a.name) : 'ran ' + await vh.runCommand(a.name))]; } },
  { name: 'vivaldi_prefs', description: 'Read or write Vivaldi prefs (e.g. vivaldi.tabs.bar.position, vivaldi.auto_hide.enabled, vivaldi.theme.schedule.o_s). Give get (paths) or set (path -> value).',
    inputSchema: S({ get: { type: 'array', items: { type: 'string' } }, set: { type: 'object', description: 'path -> value' } }),
    run: async a => { await ensure(); return [text({ ...(a.set ? { set: await vh.setPrefs(a.set) } : {}), ...(a.get ? { values: await vh.getPrefs(a.get) } : {}) })]; } },
  { name: 'vivaldi_tabs', description: 'Tabs through the browser (no page attach). open/navigate/reload wait until the page has loaded. tabId defaults to the active tab.',
    inputSchema: S({ action: { type: 'string', enum: ['list', 'open', 'navigate', 'reload', 'activate', 'close'] }, url: str('URL for open/navigate'), tabId: num('Tab id from list'), active: bool('open: make it the active tab (default true)') }, ['action']),
    run: async a => { await ensure(); return [text(await vh.tabs(a))]; } },
  { name: 'vivaldi_page_eval', description: 'Evaluate a JS expression in a web page (awaits promises, returns JSON). world "isolated" (default): like an extension content script; sees the DOM but not page JS globals, and nothing attaches a debugger to the page: use this on sites that detect automation. world "main": the page\'s own JS context over CDP (sees page globals); attaches a debugger to that page, so avoid it on sensitive sites.',
    inputSchema: S({ expression: str('JS expression; wrap statements in an IIFE'), tabId: num('Tab id (default active)'), world: { type: 'string', enum: ['isolated', 'main'] } }, ['expression']),
    run: async a => { await ensure(); return [text(await vh.pageEval(a) ?? null)]; } },
  { name: 'vivaldi_logs', description: 'Console messages, uncaught exceptions and browser log entries from the Vivaldi UI (window.html, main.html) collected since this server connected (or since the last clear). Use after injecting a mod or reproducing a bug.',
    inputSchema: S({ level: str('Only this level: error, warning, exception, log, info...'), contains: str('Only entries whose text contains this'), last: num('Only the last N (default 100)'), clear: bool('Empty the buffer after reading') }),
    run: async a => {
      await ensure();
      const out = LOG.filter(e => (!a.level || e.level === a.level) && (!a.contains || e.text.includes(a.contains))).slice(-(a.last || 100));
      if (a.clear) LOG.length = 0;
      return [text(out.length ? out.map(e => `${e.t} [${e.level}] ${e.where}${e.at ? ' ' + e.at : ''}: ${e.text}`).join('\n') : 'no entries')];
    } },
];

// ---------- JSON-RPC over stdio ----------
const reply = (id, result, error) => process.stdout.write(JSON.stringify({ jsonrpc: '2.0', id, ...(error ? { error } : { result }) }) + '\n');

async function handle(m) {
  const { id, method, params = {} } = m;
  if (id === undefined) return; // notifications (initialized, cancelled)
  switch (method) {
    case 'initialize': return reply(id, { protocolVersion: params.protocolVersion || '2025-06-18', capabilities: { tools: {} }, serverInfo: { name: 'vivaldi', version: '2.0.0' },
      instructions: 'Drives a separate harness Vivaldi for testing mods and debugging. It runs hidden by default: never use visible mode unless the user asks. Look with vivaldi_screenshot, act with vivaldi_input / vivaldi_command (never OS key presses). Check vivaldi_logs after injecting code.' });
    case 'ping': return reply(id, {});
    case 'tools/list': return reply(id, { tools: TOOLS.map(({ name, description, inputSchema }) => ({ name, description, inputSchema })) });
    case 'tools/call': {
      const tool = TOOLS.find(t => t.name === params.name);
      if (!tool) return reply(id, null, { code: -32602, message: `unknown tool ${params.name}` });
      try { reply(id, { content: await tool.run(params.arguments || {}) }); }
      catch (e) { reply(id, { content: [text(String(e?.message || e))], isError: true }); }
      return;
    }
    default: return reply(id, null, { code: -32601, message: `method not found: ${method}` });
  }
}

let buf = '';
process.stdin.setEncoding('utf8');
process.stdin.on('data', d => {
  buf += d;
  for (let i; (i = buf.indexOf('\n')) >= 0;) {
    const line = buf.slice(0, i).trim(); buf = buf.slice(i + 1);
    if (!line) continue;
    let m; try { m = JSON.parse(line); } catch { reply(null, null, { code: -32700, message: 'parse error' }); continue; }
    handle(m).catch(e => m.id !== undefined && reply(m.id, null, { code: -32603, message: String(e?.message || e) }));
  }
});
// Session over: close the harness too (except a visible window, which is the user's). If this process is
// killed outright, the idle reaper started by launch closes it instead.
let exiting = false;
async function shutdown() {
  if (exiting) return; exiting = true;
  try { const cur = vh.running(); if (cur && cur.mode !== 'visible') await vh.stop(); } catch {}
  process.exit(0);
}
process.stdin.on('end', shutdown);
for (const sig of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.on(sig, shutdown);
