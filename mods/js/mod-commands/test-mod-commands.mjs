// Live test for ModCommands (with Tab Overview as the client) against the harness Vivaldi.
// Start it first: node tools/harness/vh.mjs launch. Run: node mods/js/mod-commands/test-mod-commands.mjs
// No OS key presses: Quick Commands is opened by clicking a temporary toolbar chain over CDP.
import { readFileSync } from 'node:fs';
import { connect } from '../../../tools/harness/vh.mjs';

const c = await connect();
const sleep = ms => new Promise(r => setTimeout(r, ms));
const ev = async expr => {
  const r = await c.send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
  if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
  return r.result.value;
};
const file = p => readFileSync(new URL(p, import.meta.url), 'utf8');
const click = async ([x, y]) => {
  for (const type of ['mousePressed', 'mouseReleased']) await c.send('Input.dispatchMouseEvent', { type, x, y, button: 'left', clickCount: 1 });
};
const center = sel => ev(`(() => { const r = document.querySelector(${JSON.stringify(sel)})?.getBoundingClientRect(); return r && r.width ? [Math.round(r.x + r.width / 2), Math.round(r.y + r.height / 2)] : null; })()`);
const prefs = `const get = p => new Promise(r => vivaldi.prefs.get(p, x => r(Array.isArray(x) ? x : x.value)));`;
const overview = () => ev(`document.querySelectorAll('#tab-overview').length`);
const results = [];
const ok = (name, pass, detail = '') => results.push({ name, pass, detail });

// Client first, library second: the queue must carry the command over.
if (await ev('!window.ModCommands')) {
  await ev(`(() => { const s = document.createElement('style'); s.textContent = ${JSON.stringify(file('../tab-overview/TabOverview.css'))}; document.head.append(s); })()`);
  await ev(file('../tab-overview/TabOverview.js'));
  await ev(file('./ModCommands.js'));
}
await sleep(1200);

const state = await ev(`(async () => { ${prefs} return { chain: (await get('vivaldi.chained_commands.command_list')).some(c => c.key === 'mod_tabOverview' && c.label === 'Tab Overview'),
  bar: (await get('vivaldi.toolbars.navigation')).join(','), listed: ModCommands.list() }; })()`);
ok('chain created from the queue', state.chain, JSON.stringify(state.listed));
ok('button placed after the address field', state.bar.includes('AddressField,COMMAND_mod_tabOverview'), state.bar);

const btn = await center('[data-name="COMMAND_mod_tabOverview"]');
ok('button is on screen', !!btn, JSON.stringify(btn));
const icon = await ev(`getComputedStyle(document.querySelector('[data-name="COMMAND_mod_tabOverview"] .button-icon'), '::before').webkitMaskImage.startsWith('url(')`);
ok('button shows the grid icon', icon);
if (btn) { await click(btn); await sleep(700); }
ok('button opens the overview', (await overview()) === 1);
await ev('tabOverview.close()'); await sleep(400);

// Quick Commands, opened through a temporary chain whose one step is "Quick Commands".
await ev(`(async () => { ${prefs} const l = await get('vivaldi.chained_commands.command_list');
  if (!l.some(c => c.key === 'vhOpenQC')) l.push({ category: 'CATEGORY_COMMAND_CHAIN', key: 'vhOpenQC', label: 'VH open QC', name: 'COMMAND_vhOpenQC', chain: [{ key: 'f8d653f3-1371-4cf2-ab83-b8c62ad98add' }] });
  vivaldi.prefs.set({ path: 'vivaldi.chained_commands.command_list', value: l });
  const t = await get('vivaldi.toolbars.navigation'); if (!t.includes('COMMAND_vhOpenQC')) t.push('COMMAND_vhOpenQC');
  vivaldi.prefs.set({ path: 'vivaldi.toolbars.navigation', value: t }); })()`);
await sleep(1000);
const openQc = async () => { await click(await center('[data-name="COMMAND_vhOpenQC"]')); await sleep(700);
  await ev(`(() => { const i = document.querySelector('.quick-command-search'); Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(i, 'tab overview'); i.dispatchEvent(new Event('input', { bubbles: true })); })()`);
  await sleep(600); };

await openQc();
const item = await ev(`(() => { const it = [...document.querySelectorAll('.quick-command')].find(n => n.querySelector('.quick-command-title')?.textContent.trim() === 'Tab Overview');
  const r = it?.getBoundingClientRect(); return r ? [Math.round(r.x + 40), Math.round(r.y + r.height / 2)] : null; })()`);
ok('listed in Quick Commands', !!item);
if (item) { await click(item); await sleep(900); }
ok('clicking the entry opens the overview', (await overview()) === 1 && !(await ev(`!!document.querySelector('.quick-command-container')`)));
await ev('tabOverview.close()'); await sleep(400);

await openQc();
for (const type of ['rawKeyDown', 'keyUp']) await c.send('Input.dispatchKeyEvent', { type, key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13 });
await sleep(900);
ok('Enter on the entry opens the overview', (await overview()) === 1);
ok('focus lands in the overview search', (await ev('document.activeElement?.className')) === 'tov-filter');
await ev('tabOverview.close()'); await sleep(400);

// A second register of the same command doesn't add a second chain.
await ev(`ModCommands.register({ id: 'tabOverview', label: 'Tab Overview', run: () => {} })`); await sleep(500);
ok('registering again adds no duplicate', await ev(`(async () => { ${prefs} return (await get('vivaldi.chained_commands.command_list')).filter(c => c.key === 'mod_tabOverview').length === 1; })()`));

// Remove the temporary chain.
await ev(`(async () => { ${prefs} vivaldi.prefs.set({ path: 'vivaldi.chained_commands.command_list', value: (await get('vivaldi.chained_commands.command_list')).filter(c => c.key !== 'vhOpenQC') });
  vivaldi.prefs.set({ path: 'vivaldi.toolbars.navigation', value: (await get('vivaldi.toolbars.navigation')).filter(x => x !== 'COMMAND_vhOpenQC') }); })()`);
c.close();

for (const r of results) console.log(`${r.pass ? 'PASS' : 'FAIL'}  ${r.name}${r.detail ? `  (${r.detail})` : ''}`);
process.exit(results.every(r => r.pass) ? 0 : 1);
