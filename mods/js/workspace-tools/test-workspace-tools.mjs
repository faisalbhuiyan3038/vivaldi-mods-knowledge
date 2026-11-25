// Live test for Workspace Tools against the sandbox Vivaldi (node tools/harness/vh.mjs launch).
// SANDBOX ONLY: it closes the window's tabs. Usage: node test-workspace-tools.mjs
import { execFileSync } from 'node:child_process';
import { page, check, finish, inject } from '../vivid-menu/test-helpers.mjs';

// The OS title of the sandbox window (the one started with the harness's --user-data-dir).
const osTitle = () => execFileSync('powershell', ['-NoProfile', '-Command',
  "[Console]::OutputEncoding=[Text.Encoding]::UTF8; $ids=(Get-CimInstance Win32_Process -Filter \"name='vivaldi.exe'\" | ? CommandLine -match 'user-data-dir' | ? CommandLine -notmatch 'type=').ProcessId; (Get-Process -Id $ids | ? MainWindowTitle | Select -First 1).MainWindowTitle"], { encoding: 'utf8' }).trim();

await inject('workspace-tools/WorkspaceTools.js');

const fx = await page(async () => {
  const { cleanSlate, mk, sleep } = __t;
  const { W1, W2 } = await cleanSlate();
  const home = await mk('https://example.net/home', W2);
  const w1a = await mk('https://example.com/w1a', W1), w1b = await mk('https://example.com/w1b', W1);
  await sleep(300);
  return { W1, W2, home, w1a, w1b };
});

// 1. Window title.
await page(async W2 => { await VividMenu.switchWorkspace(W2); await new Promise(r => setTimeout(r, 900)); return 1; }, fx.W2);
const inHome = osTitle();
const raw = await page(() => document.title);
check('the OS window title starts with the workspace name', /Home · /.test(inHome), inHome);
check('Vivaldi still reads its own title (no prefix)', !raw.includes(' · '), raw);

// 2. Last-workspace toggle (Alt+`), sent as Vivaldi's UI sees it.
const press = () => page(async () => {
  document.dispatchEvent(new KeyboardEvent('keydown', { key: '`', altKey: true, bubbles: true }));
  await new Promise(r => setTimeout(r, 900));
  return VividMenu.activeWorkspace();
});
const t1 = await press();
const t2 = await press();
check('Alt+` goes back to the previous workspace', t1 === 0, t1);
check('pressed again, it returns', t2 === fx.W2, t2);
await page(async () => { await VividMenu.switchWorkspace(0); await new Promise(r => setTimeout(r, 900)); return 1; });
const dflt = osTitle();
check('the default workspace shows no prefix', !dflt.includes(' · '), dflt);

// 3. Sleep: "Work" not opened for 5 h goes to sleep; "Home" and the active workspace don't.
const sl = await page(async fx => {
  const stored = { 0: Date.now(), [fx.W1]: Date.now() - 5 * 36e5, [fx.W2]: Date.now() - 1 * 36e5 };
  await chrome.storage.local.set({ [WorkspaceTools.KEY]: stored });
  const slept = await WorkspaceTools.sleepIdle();
  await new Promise(r => setTimeout(r, 500));
  // Hibernating gives a tab a new id here, so find them by URL.
  const all = await chrome.tabs.query({ windowId: VividMenu.windowId });
  const d = path => all.find(t => (t.url || t.pendingUrl || '').endsWith(path))?.discarded;
  return { slept: slept.length, w1: [d('/w1a'), d('/w1b')], home: d('/home') };
}, fx);
check('tabs of the idle workspace are hibernated', sl.w1.every(Boolean), sl);
check('a recently opened workspace is left alone', sl.home === false, sl);

await page(async () => { await chrome.storage.local.remove(WorkspaceTools.KEY); return 1; });
finish();
