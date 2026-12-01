// Live test for Workspace Themes against the harness Vivaldi (node tools/harness/vh.mjs launch).
// Gives two workspaces the same theme and one its own, switches between them with the theme schedule on
// and off, and checks the theme shown and that your own setup comes back. Restores prefs at the end.
// Run: node mods/js/workspace-themes/test-workspace-themes.mjs
import { readFileSync } from 'node:fs';
import { evaluate } from '../../../tools/harness/vh.mjs';

const sleep = ms => new Promise(r => setTimeout(r, ms));
let failed = 0;
const check = (name, ok, detail = '') => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok ? '' : '  ' + JSON.stringify(detail)}`); if (!ok) failed++; };
const ev = expr => evaluate(`(async () => { ${expr} })()`);
const pref = p => `(r => r && !Array.isArray(r) && 'value' in r ? r.value : r)(await vivaldi.prefs.get('${p}'))`;
const shown = () => ev(`return document.getElementById('browser').className.match(/theme-id-(\\S+)/)[1]`);
const state = async () => ev(`return { shown: document.getElementById('browser').className.match(/theme-id-(\\S+)/)[1], schedule: ${pref('vivaldi.theme.schedule.enabled')}, current: ${pref('vivaldi.themes.current')} }`);
const go = async id => { await ev(`VividMenu.switchWorkspace(${id}); return 1`); await sleep(1500); };
const W = 9001, H = 9002, P = 9003; // Work, Home, Play

const saved = await ev(`return { ws: ${pref('vivaldi.workspaces.list')}, schedule: ${pref('vivaldi.theme.schedule.enabled')}, os: ${pref('vivaldi.theme.schedule.o_s')}, current: ${pref('vivaldi.themes.current')}, store: (await chrome.storage.local.get('workspaceThemes')).workspaceThemes ?? null }`);
await ev(`await chrome.storage.local.remove('workspaceThemes');
  await vivaldi.prefs.set({ path: 'vivaldi.workspaces.list', value: [...${JSON.stringify(saved.ws || [])}, { id: ${W}, name: 'Work' }, { id: ${H}, name: 'Home' }, { id: ${P}, name: 'Play' }] });
  await vivaldi.prefs.set({ path: 'vivaldi.theme.schedule.o_s', value: { light: 'VivaldiZen', dark: 'VivaldiZen' } });
  await vivaldi.prefs.set({ path: 'vivaldi.theme.schedule.enabled', value: 'system' });
  return 1`);
await go(0);
if (!(await ev('return !!window.VividMenu'))) await evaluate(readFileSync(new URL('../vivid-menu/VividMenu.js', import.meta.url), 'utf8'));
await evaluate(readFileSync(new URL('./WorkspaceThemes.js', import.meta.url), 'utf8') + '; 1');
await ev(`await WorkspaceThemes.setTheme(${W}, 'VivaldiForest'); await WorkspaceThemes.setTheme(${H}, 'VivaldiForest'); await WorkspaceThemes.setTheme(${P}, 'VivaldiSoria'); return 1`);
await sleep(800);

// The tab menu offers the themes, with the workspace's own one ticked.
const menu = await ev(`VividMenu.switchWorkspace(${W}); await new Promise(r => setTimeout(r, 1200));
  const t = (await chrome.tabs.query({ active: true, windowId: VividMenu.windowId }))[0];
  const el = document.querySelector('.tab-wrapper[data-id="tab-' + t.id + '"]');
  if (!el) return null;
  // Right-click without Vivaldi seeing it (no native menu opens), then ask VividMenu's builder directly.
  el.addEventListener('contextmenu', e => e.stopPropagation(), { once: true });
  el.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true }));
  const hub = chrome.extension.getViews().find(v => v.location.pathname.endsWith('/main.html')).__vividMenuHub;
  const items = await hub.builders.get(VividMenu.windowId)();
  const folder = items.find(i => i.item?.name === 'Workspace theme');
  return folder && folder.children.filter(c => c.item).map(c => c.item.name);`);
check('tab menu has a Workspace theme folder', !!menu, menu);
check('the workspace\'s own theme is ticked', !!menu?.some(n => n.startsWith('✓') && /forest/i.test(n)), menu);
await sleep(300);

let s = await state();
check('Work shows its theme, with the schedule paused', s.shown === 'VivaldiForest' && s.schedule === 'off', s);
await go(H);
check('Home shares the same theme', (await shown()) === 'VivaldiForest', await state());
await go(P);
check('Play shows its own theme', (await shown()) === 'VivaldiSoria', await state());
await go(0);
s = await state();
check('Default (no theme) brings back the scheduled theme and the schedule', s.shown === 'VivaldiZen' && s.schedule === 'system', s);

// Without a schedule, the theme you had comes back.
await ev(`await vivaldi.prefs.set({ path: 'vivaldi.theme.schedule.enabled', value: 'off' }); await vivaldi.prefs.set({ path: 'vivaldi.themes.current', value: 'Vivaldi1' }); return 1`);
await sleep(800);
await go(P);
check('no schedule: Play shows its theme', (await shown()) === 'VivaldiSoria', await state());
await go(0);
check('no schedule: Default brings back your theme', (await shown()) === 'Vivaldi1', await state());

// Clearing a workspace's theme from the menu path makes it follow your normal theme.
await ev(`await WorkspaceThemes.setTheme(${W}, null); return 1`);
await go(W);
check('a workspace set back to "Your normal theme" shows your theme', (await shown()) === 'Vivaldi1', await state());

await go(0);
await ev(`WorkspaceThemes.stop();
  const s = ${JSON.stringify(saved)};
  await (s.store == null ? chrome.storage.local.remove('workspaceThemes') : chrome.storage.local.set({ workspaceThemes: s.store }));
  await vivaldi.prefs.set({ path: 'vivaldi.workspaces.list', value: s.ws || [] });
  await vivaldi.prefs.set({ path: 'vivaldi.theme.schedule.o_s', value: s.os });
  await vivaldi.prefs.set({ path: 'vivaldi.themes.current', value: s.current });
  await vivaldi.prefs.set({ path: 'vivaldi.theme.schedule.enabled', value: s.schedule });
  return 1`);
console.log(failed ? `\n${failed} check(s) failed` : '\nall checks passed');
process.exit(failed ? 1 : 0);
