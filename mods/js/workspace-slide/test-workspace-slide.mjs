// Live test for Workspace Slide against the harness Vivaldi (node tools/harness/vh.mjs launch <fresh folder>).
// Creates two workspaces, switches with VividMenu, and checks the overlay and the slide direction.
// Run: node mods/js/workspace-slide/test-workspace-slide.mjs
import { readFileSync } from 'node:fs';
import { connect } from '../../../tools/harness/vh.mjs';

const c = await connect();
const sleep = ms => new Promise(r => setTimeout(r, ms));
const ev = async expr => {
  const r = await c.send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
  if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
  return r.result.value;
};
const results = [];
const ok = (name, pass, detail = '') => results.push({ name, pass, detail });

// Windows with "Animation effects" off reports prefers-reduced-motion, and the mod rightly skips the slide.
await c.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'no-preference' }] });
await ev(`vivaldi.prefs.set({ path: 'vivaldi.tabs.bar.position', value: 'top' })`);
if (!(await ev('!!window.VividMenu'))) await ev(readFileSync(new URL('../vivid-menu/VividMenu.js', import.meta.url), 'utf8'));
// Create the workspaces the way Vivaldi's own "New Workspace" does: through its workspace store. Writing
// vivaldi.workspaces.list directly leaves the store (what Vivaldi and VividMenu read) without them.
await ev(`(async () => {
  const req = chrome.extension.getViews().find(v => v.location.pathname.endsWith('/main.html')).__vividMenuHub.req;
  const internal = (src, pred) => { for (const id of Object.keys(req.m)) { if (!req.m[id].toString().includes(src)) continue; const ex = req(id); for (const k of Object.keys(ex)) { try { if (ex[k] && pred(ex[k])) return ex[k]; } catch {} } } };
  const store = internal('addWorkspaceWithId(e,t,n,i)', v => typeof v.addWorkspaceWithId === 'function');
  const have = (await VividMenu.workspaces()).map(w => w.id);
  if (!have.includes(1001)) store.addWorkspaceWithId(1001, 'Work', '', '💼');
  if (!have.includes(1002)) store.addWorkspaceWithId(1002, 'Home', '', '🏠');
  return 1; })()`);
await sleep(800);
if (!(await ev('!!window.WorkspaceSlide'))) await ev(readFileSync(new URL('./WorkspaceSlide.js', import.meta.url), 'utf8'));
await sleep(800);
// Record animations on the tab strip as they start.
await ev(`(() => { window.__slides = []; const orig = (window.__origAnimate ||= Element.prototype.animate);
  Element.prototype.animate = function (frames, opts) { if (this.matches?.('.tab-strip')) window.__slides.push(frames[0].transform); return orig.call(this, frames, opts); }; })()`);

const switchTo = async id => { await ev(`VividMenu.switchWorkspace(${id})`); await sleep(500); };
const overlay = () => ev(`document.getElementById('workspace-slide-overlay')?.innerText || null`);

await switchTo(1002); // Default -> Home: later in the list, comes in from the right
ok('overlay names the workspace', (await overlay())?.includes('🏠 Home'), JSON.stringify(await overlay()));
ok('overlay shows its place', (await overlay())?.includes('3 of 3'));
await sleep(1300);
ok('overlay goes away', !(await overlay()));
await switchTo(1001); // Home -> Work: earlier, comes in from the left
await sleep(300);
const slides = await ev('window.__slides');
ok('moving right slides in from the right', slides[0] === 'translateX(48px)', JSON.stringify(slides));
ok('moving left slides in from the left', slides.at(-1) === 'translateX(-48px)', JSON.stringify(slides));
await sleep(1300);
// A workspace created after the mod loaded must get its real name (Vivaldi reports the changed pref as a string).
await ev(`(async () => {
  const req = chrome.extension.getViews().find(v => v.location.pathname.endsWith('/main.html')).__vividMenuHub.req;
  const internal = (src, pred) => { for (const id of Object.keys(req.m)) { if (!req.m[id].toString().includes(src)) continue; const ex = req(id); for (const k of Object.keys(ex)) { try { if (ex[k] && pred(ex[k])) return ex[k]; } catch {} } } };
  if (!(await VividMenu.workspaces()).some(w => w.id === 1003)) internal('addWorkspaceWithId(e,t,n,i)', v => typeof v.addWorkspaceWithId === 'function').addWorkspaceWithId(1003, 'Travel', '', '✈️');
  return 1; })()`);
await sleep(1000);
await switchTo(1003);
ok('a workspace added later is named', (await overlay())?.includes('✈️ Travel'), JSON.stringify(await overlay()));
await switchTo(0);
await c.send('Emulation.setEmulatedMedia', { features: [] });
c.close();

for (const x of results) console.log(`${x.pass ? 'PASS' : 'FAIL'}  ${x.name}${x.detail ? `  (${x.detail})` : ''}`);
process.exit(results.every(x => x.pass) ? 0 : 1);
