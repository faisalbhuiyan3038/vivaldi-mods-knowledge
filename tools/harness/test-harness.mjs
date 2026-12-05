#!/usr/bin/env node
// End-to-end test of the harness through its MCP server, the way an agent uses it. Starts mcp.mjs over stdio and
// calls every tool: hidden launch without touching the user's screen or focus, screenshots, trusted input,
// isolated page eval, automation-detection probe (detect.html), commands, prefs, injection dedupe, logs.
// Usage: node tools/harness/test-harness.mjs   (restarts the harness Vivaldi in hidden mode, sandbox profile; closes it at the end)
import { spawn, execFileSync } from 'node:child_process';
import { createServer } from 'node:http';
import { readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = new URL('.', import.meta.url);
let failed = 0;
const check = (name, ok, detail = '') => { if (!ok) failed++; console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${detail ? `  [${String(detail).slice(0, 300)}]` : ''}`); };

// --- a tiny MCP client ---
const srv = spawn(process.execPath, [fileURLToPath(new URL('mcp.mjs', here))], { stdio: ['pipe', 'pipe', 'inherit'] });
let buf = '', nextId = 0; const waiting = new Map();
srv.stdout.setEncoding('utf8');
srv.stdout.on('data', d => { buf += d; for (let i; (i = buf.indexOf('\n')) >= 0;) { const m = JSON.parse(buf.slice(0, i)); buf = buf.slice(i + 1); waiting.get(m.id)?.(m); } });
const rpc = (method, params) => new Promise(ok => { const id = ++nextId; waiting.set(id, ok); srv.stdin.write(JSON.stringify({ jsonrpc: '2.0', id, method, params }) + '\n'); });
const call = async (name, args = {}) => {
  const { result, error } = await rpc('tools/call', { name, arguments: args });
  if (error) throw new Error(error.message);
  const t = result.content.find(c => c.type === 'text')?.text;
  let value = t; try { value = JSON.parse(t); } catch {}
  return { error: result.isError ? t : null, value, content: result.content };
};
const ok = async (name, args) => { const r = await call(name, args); if (r.error) throw new Error(`${name}: ${r.error}`); return r.value; };

// The window that has the user's focus, and every visible window title on the user's desktop.
const desk = () => execFileSync('powershell', ['-NoProfile', '-Command', `Add-Type 'using System;using System.Runtime.InteropServices;public static class F{[DllImport("user32.dll")]public static extern IntPtr GetForegroundWindow();}'; [F]::GetForegroundWindow()`], { encoding: 'utf8' }).trim();

let page;
try {
  const init = await rpc('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'test', version: '0' } });
  check('initialize', init.result?.serverInfo?.name === 'vivaldi');
  const { result: { tools } } = await rpc('tools/list', {});
  check('12 tools listed', tools.length === 12, tools.map(t => t.name).join(','));

  // 1. Hidden launch never shows a window or takes focus.
  const fgBefore = desk();
  const st = await ok('vivaldi_launch', { mode: 'hidden', profile: 'sandbox', restart: true });
  check('launched hidden', st.running && st.mode === 'hidden', st.mode);
  check('focus untouched by launch', desk() === fgBefore);
  const onUserDesktop = execFileSync('powershell', ['-NoProfile', '-Command', `(Get-Process -Id ${st.pid} -EA SilentlyContinue).MainWindowHandle`], { encoding: 'utf8' }).trim();
  check('no harness window on the user\'s desktop', onUserDesktop === '0' || onUserDesktop === '', onUserDesktop);

  // 2. Detection probe page, driven only through the browser (no page attach).
  page = createServer((q, r) => { r.setHeader('content-type', 'text/html'); r.end(readFileSync(new URL('detect.html', here))); }).listen(0, '127.0.0.1');
  await new Promise(r => page.on('listening', r));
  const url = `http://127.0.0.1:${page.address().port}/`;
  const tab = await ok('vivaldi_tabs', { action: 'open', url });
  check('tab opened and loaded', tab.title === 'vh detect', JSON.stringify(tab));
  await ok('vivaldi_input', { action: 'click', pageSelector: '#probe' });
  await ok('vivaldi_input', { action: 'click', pageSelector: '#field' });
  await ok('vivaldi_input', { action: 'type', text: 'hello' });
  await ok('vivaldi_input', { action: 'key', key: '!' });
  const field = await ok('vivaldi_page_eval', { expression: 'document.getElementById("field").value' });
  check('typing reaches the page', field === 'hello!', field);
  check('isolated world hides page globals', await ok('vivaldi_page_eval', { expression: 'typeof window.pageVar' }) === 'undefined');
  check('isolated eval awaits promises', await ok('vivaldi_page_eval', { expression: 'new Promise(r => setTimeout(() => r(7), 50))' }) === 7);
  const shotR = await call('vivaldi_screenshot', {});
  const img = shotR.content.find(c => c.type === 'image');
  const png = img && Buffer.from(img.data, 'base64');
  check('window screenshot is a PNG', png && png.subarray(1, 4).toString() === 'PNG');
  if (png) writeFileSync(join(tmpdir(), 'vh-test-window.png'), png);
  const pageShot = (await call('vivaldi_screenshot', { scope: 'page' })).content.find(c => c.type === 'image');
  check('page screenshot (captureVisibleTab)', !!pageShot);
  await new Promise(r => setTimeout(r, 700));
  let probe = await ok('vivaldi_page_eval', { expression: 'JSON.parse(document.getElementById("out").textContent)' });
  check('detect.html: no automation signals (isolated path)', probe.ok && probe.clicks === 1, JSON.stringify(probe.failed));
  check('page main world reachable when asked', await ok('vivaldi_page_eval', { expression: 'window.pageVar', world: 'main' }) === 'page-only');
  await new Promise(r => setTimeout(r, 700));
  probe = await ok('vivaldi_page_eval', { expression: 'JSON.parse(document.getElementById("out").textContent)' });
  check('detect.html: still clean after a main-world eval', probe.ok, JSON.stringify(probe.failed));
  await ok('vivaldi_tabs', { action: 'close', tabId: tab.id });

  // 3. Commands without key presses.
  await ok('vivaldi_command', { name: 'SHOW_QUICK_COMMANDS' });
  await new Promise(r => setTimeout(r, 600));
  check('vivaldi_command opens Quick Commands', await ok('vivaldi_eval', { expression: "!!document.querySelector('.quick-command-container')" }) === true);
  await ok('vivaldi_input', { action: 'key', key: 'Escape' });
  await new Promise(r => setTimeout(r, 400));
  check('Escape closes it', await ok('vivaldi_eval', { expression: "!!document.querySelector('.quick-command-container')" }) === false);
  const found = await ok('vivaldi_command', { name: 'panel', list: true });
  check('command list search', found.some(c => c.name === 'COMMAND_TOGGLE_PANEL'), found.length);
  check('unknown command explains itself', /unknown command/.test((await call('vivaldi_command', { name: 'NOPE_NOT_A_COMMAND' })).error || ''));

  // 4. Prefs.
  const prefs = await ok('vivaldi_prefs', { get: ['vivaldi.tabs.bar.position'] });
  check('prefs read', typeof prefs.values['vivaldi.tabs.bar.position'] === 'string', JSON.stringify(prefs));

  // 5. Injection dedupe + logs.
  const mod = join(tmpdir(), 'vh-test-mod.js');
  writeFileSync(mod, "console.error('vh-test-marker', 42); 'mod ran'");
  check('inject JS', await ok('vivaldi_inject', { file: mod }) === 'mod ran');
  check('second injection refused', /already injected/.test((await call('vivaldi_inject', { file: mod })).error || ''));
  await new Promise(r => setTimeout(r, 300));
  const logs = await ok('vivaldi_logs', { contains: 'vh-test-marker' });
  check('console.error captured by vivaldi_logs', /\[error\].*vh-test-marker 42/.test(logs), logs);
  check('CSS inject', /injected/.test(await ok('vivaldi_inject', { css: '#browser{outline:0}' })));

  // 6. restart gives a clean UI (the injected mod is gone).
  await ok('vivaldi_launch', { restart: true });
  check('restart drops injected code', await ok('vivaldi_inject', { file: mod }) === 'mod ran');

  // 7. Cleanup: the server closes the harness when its session ends (checked below, after stdin closes).
} catch (e) { failed++; console.log('FAIL (threw)', e.stack || e); }
finally {
  srv.stdin.end(); page?.close(); page?.closeAllConnections();
  await new Promise(r => srv.on('exit', r));
  const { running } = await import('./vh.mjs');
  check('harness closed when the MCP session ended', !running());
}
console.log(failed ? `\n${failed} failed` : '\nall passed');
process.exitCode = failed ? 1 : 0;
