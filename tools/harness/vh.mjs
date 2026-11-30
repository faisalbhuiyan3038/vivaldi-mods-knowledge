#!/usr/bin/env node
// Vivaldi UI harness: drive a real Vivaldi over CDP. Zero deps (Node 22+ global WebSocket).
// Usage:
//   node vh.mjs launch [profileDir]        start sandboxed Vivaldi with remote debugging
//   node vh.mjs targets                    list debuggable targets
//   node vh.mjs eval "<js>" [target]       evaluate JS (awaits promises), print JSON result
//   node vh.mjs css <file.css> [target]    live-inject/replace stylesheet (id=vh-live), no files touched
//   node vh.mjs js <file.js> [target]      run a JS file in the target
//   node vh.mjs shot <out.png> [target]    screenshot the target
//   node vh.mjs mouse <x> <y> [move|left|right]  synthesize mouse input in the UI
//   node vh.mjs key <Key> <vkCode>         synthesize a key press (e.g. key F2 113 opens Quick Commands)
// target = substring of the target URL (default "window.html"). Env: VH_PORT (default 9333), VIVALDI_EXE.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { spawn } from 'node:child_process';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { tmpdir } from 'node:os';

const PORT = process.env.VH_PORT || 9333;
const EXE = process.env.VIVALDI_EXE || join(process.env.LOCALAPPDATA || '', 'Vivaldi/Application/vivaldi.exe');
const [cmd, a1, a2] = process.argv.slice(2);

export const list = async () => (await fetch(`http://localhost:${PORT}/json/list`)).json();

export async function connect(match = 'window.html') {
  const t = (await list()).find(t => t.url.includes(match) && t.type !== 'service_worker');
  if (!t) throw new Error(`no target matching "${match}"`);
  const ws = new WebSocket(t.webSocketDebuggerUrl);
  await new Promise((ok, bad) => { ws.onopen = ok; ws.onerror = bad; });
  let id = 0; const pending = new Map();
  ws.onmessage = e => { const m = JSON.parse(e.data); pending.get(m.id)?.(m); pending.delete(m.id); };
  const send = (method, params = {}) => new Promise((ok, bad) => {
    const i = ++id; pending.set(i, m => m.error ? bad(new Error(m.error.message)) : ok(m.result));
    ws.send(JSON.stringify({ id: i, method, params }));
  });
  return { send, close: () => ws.close() };
}

export async function evaluate(expr, match) {
  const c = await connect(match);
  try {
    const r = await Promise.race([
      c.send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true, userGesture: true }),
      // unref: a pending timer would otherwise keep Node running 15s after the result is in.
      new Promise((_, bad) => setTimeout(() => bad(new Error('eval timed out after 15s (promise never settled?)')), 15000).unref()),
    ]);
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
    return r.result.value;
  } finally { c.close(); }
}

export const injectCss = css => `(()=>{let s=document.getElementById('vh-live');if(!s){s=document.createElement('style');s.id='vh-live';document.head.append(s)}s.textContent=${JSON.stringify(css)};return 'injected '+s.textContent.length+' chars'})()`;

const isCli = import.meta.url === pathToFileURL(process.argv[1] || '').href;
if (isCli) switch (cmd) {
  case 'launch': {
    const prof = a1 || join(tmpdir(), 'vh-profile'); mkdirSync(prof, { recursive: true });
    spawn(EXE, [`--remote-debugging-port=${PORT}`, `--user-data-dir=${prof}`, '--no-first-run', '--no-default-browser-check', '--window-size=1400,900',
      // Keep drawing when other windows cover it: an occluded window reports "hidden" and Vivaldi stops rendering tabs.
      '--disable-features=CalculateNativeWinOcclusion', '--disable-backgrounding-occluded-windows', '--disable-renderer-backgrounding'], { detached: true, stdio: 'ignore' }).unref();
    for (let i = 0; i < 20; i++) { try { await list(); console.log(`up on :${PORT}, profile ${prof}`); process.exit(0); } catch { await new Promise(r => setTimeout(r, 500)); } }
    throw new Error('Vivaldi did not come up');
  }
  case 'targets': for (const t of await list()) console.log(t.type.padEnd(15), t.url); break;
  case 'eval': console.log(JSON.stringify(await evaluate(a1, a2), null, 1)); break;
  case 'js': console.log(JSON.stringify(await evaluate(readFileSync(a1, 'utf8'), a2), null, 1)); break;
  case 'css': console.log(await evaluate(injectCss(readFileSync(a1, 'utf8')), a2)); break;
  case 'shot': {
    const c = await connect(a2);
    const { data } = await c.send('Page.captureScreenshot', { format: 'png' });
    writeFileSync(a1, Buffer.from(data, 'base64')); c.close(); console.log(a1); break;
  }
  case 'mouse': { // mouse <x> <y> [move|right|left]: CSS px in the UI window
    const c = await connect(); const [x, y, kind = 'move'] = [+a1, +a2, process.argv[5]];
    const ev = kind === 'move' ? [['mouseMoved', 'none']] : [['mousePressed', kind], ['mouseReleased', kind]];
    for (const [type, button] of ev) await c.send('Input.dispatchMouseEvent', { type, x, y, button, clickCount: 1 });
    c.close(); break;
  }
  case 'key': { // key <Key> <windowsVirtualKeyCode>, e.g. key F2 113 / key Escape 27
    const c = await connect();
    for (const type of ['rawKeyDown', 'keyUp']) await c.send('Input.dispatchKeyEvent', { type, key: a1, code: a1, windowsVirtualKeyCode: +a2 });
    c.close(); break;
  }
  default: console.log(readFileSync(new URL(import.meta.url), 'utf8').split('\n').slice(1, 10).join('\n'));
}
