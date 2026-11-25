// Shared helpers for the live tests of VividMenu-based mods (stack-tools, tab-shelf, workspace-tools, tab-polish).
// They drive the sandbox Vivaldi from tools/harness/vh.mjs. SANDBOX ONLY: cleanSlate() closes the window's tabs.
import { readFileSync } from 'node:fs';
import { evaluate, injectCss } from '../../../tools/harness/vh.mjs';

export const page = (fn, ...args) => evaluate(`(${fn})(...${JSON.stringify(args)})`);

let failed = 0;
export const check = (name, ok, detail = '') => {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok ? '' : '  ' + JSON.stringify(detail)}`);
  if (!ok) failed++;
};
export const finish = () => { console.log(failed ? `\n${failed} check(s) failed` : '\nall checks passed'); process.exit(failed ? 1 : 0); };

// Inject VividMenu plus the given mod files (paths relative to mods/js/), replacing earlier injections.
export async function inject(...files) {
  const read = p => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
  await evaluate(injectCss(read('vivid-menu/VividMenu.css') + files.filter(f => f.endsWith('.css')).map(read).join('\n')));
  const js = ['vivid-menu/VividMenu.js', ...files.filter(f => f.endsWith('.js'))].map(read).join(';\n');
  await evaluate(`delete window.VividMenu; ${js}; 'ok'`);
  await page(installPageHelpers);
}

// Runs in the page: window.__t with what every test needs.
function installPageHelpers() {
  const MAIN = chrome.extension.getViews().find(v => v.location.pathname.endsWith('/main.html'));
  const hub = MAIN.__vividMenuHub;
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  const internal = (src, pred) => { const req = hub.req; for (const id of Object.keys(req.m)) { if (!req.m[id].toString().includes(src)) continue; const ex = req(id); for (const k of Object.keys(ex)) { try { if (ex[k] && pred(ex[k])) return ex[k]; } catch {} } } };
  const ext = async id => { try { return JSON.parse((await chrome.tabs.get(id)).vivExtData || '{}'); } catch { return null; } };
  const wrapper = async id => { // the tab strip renders a new tab a little later
    for (let i = 0; i < 40; i++) { const el = document.querySelector(`.tab-wrapper[data-id="tab-${id}"]`); if (el) return el; await sleep(50); }
    return null;
  };
  // Right-click without Vivaldi seeing it (no native menu pops up): stop at the target, after
  // VividMenu's document-capture listener and before React's root listener.
  const menuFor = async el => {
    el = await el;
    if (!el) throw new Error('menu target not in the DOM');
    el.addEventListener('contextmenu', e => e.stopPropagation(), { once: true });
    el.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true }));
    return hub.builders.get(window.vivaldiWindowId)();
  };
  const names = nodes => nodes.map(n => n.separator ? '—' : n.children ? { [n.item.name]: names(n.children) } : n.item.enabled ? n.item.name : `[${n.item.name}]`);
  const find = (nodes, name) => { for (const n of nodes) { if (n.item?.name === name || (name instanceof RegExp && name.test(n.item?.name))) return n; const c = n.children && find(n.children, name); if (c) return c; } };
  // Native clicks can't be scripted; run the handler a click on that item reaches.
  const run = async (nodes, name) => { const n = find(nodes, name); if (!n) throw new Error('no item ' + name); await VividMenu._actions.get(n.item.id)(); await sleep(500); };
  const answerPicker = async (text, key = 'Enter') => {
    for (let i = 0; i < 40 && !document.querySelector('.vm-pick'); i++) await sleep(50);
    const input = document.querySelector('.vm-pick-input');
    if (!input) throw new Error('picker did not open');
    if (text != null) { input.value = text; input.dispatchEvent(new Event('input')); }
    input.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }));
  };
  const PA = () => internal('PageActions.moveToWorkspace', v => typeof v.setActiveWorkspace === 'function');
  // Two workspaces ("Work", "Home"), the default one in front, and one loose tab; every other tab closed.
  const cleanSlate = async () => {
    const WA = internal('addWorkspaceWithId(e,t,n,i)', v => typeof v.addWorkspaceWithId === 'function');
    const W1 = 1700000000101, W2 = 1700000000102;
    const have = (await VividMenu.workspaces()).map(w => w.id);
    if (!have.includes(W1)) WA.addWorkspaceWithId(W1, 'Work', '', '💼');
    if (!have.includes(W2)) WA.addWorkspaceWithId(W2, 'Home', '', '🏠');
    await PA().setActiveWorkspace(VividMenu.windowId, undefined);
    await sleep(400);
    // Vivaldi adds new tabs to the active tab's stack, so the one tab kept must not be stacked.
    const start = (await chrome.tabs.create({ url: 'https://example.com/start', active: true })).id;
    await sleep(300);
    await VividMenu.unstack([start]);
    const others = (await chrome.tabs.query({ windowId: VividMenu.windowId })).filter(t => t.id !== start && !VividMenu.ext(t).panelId);
    await chrome.tabs.remove(others.map(t => t.id));
    await sleep(600);
    return { W1, W2, start };
  };
  const mk = async (url, ws) => { const id = (await chrome.tabs.create({ url, active: false })).id; if (ws) await VividMenu.moveToWorkspace([id], ws); return id; };
  window.__t = { MAIN, hub, sleep, internal, ext, wrapper, menuFor, names, find, run, answerPicker, cleanSlate, mk, PA };
  return 'helpers';
}
