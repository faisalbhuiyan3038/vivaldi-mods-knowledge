// Live test for Extension Toggles against the harness Vivaldi (node tools/harness/vh.mjs launch).
// SANDBOX ONLY: adds the toolbar button (via ModCommands) and switches one extension off and on again.
// Run: node mods/js/extension-toggles/test-extension-toggles.mjs
import { readFileSync, writeFileSync } from 'node:fs';
import { connect } from '../../../tools/harness/vh.mjs';

const c = await connect();
const sleep = ms => new Promise(r => setTimeout(r, ms));
const ev = async expr => {
  const r = await c.send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
  if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
  return r.result.value;
};
const file = p => readFileSync(new URL(p, import.meta.url), 'utf8');
let failed = 0;
const check = (name, ok, detail = '') => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok ? '' : '  ' + JSON.stringify(detail)}`); if (!ok) failed++; };
const click = async (x, y) => {
  for (const type of ['mousePressed', 'mouseReleased']) await c.send('Input.dispatchMouseEvent', { type, x, y, button: 'left', clickCount: 1 });
  await sleep(500);
};
const center = sel => ev(`(() => { const r = document.querySelector(${JSON.stringify(sel)})?.getBoundingClientRect(); return r && r.width ? [r.x + r.width / 2, r.y + r.height / 2] : null; })()`);
const open = () => ev(`!!document.querySelector('.et-menu:popover-open')`);

if (await ev('!window.ExtensionToggles')) {
  await ev(file('./ExtensionToggles.js'));
  if (await ev('!window.ModCommands')) await ev(file('../mod-commands/ModCommands.js'));
}
await sleep(1500);

const btn = await center('[data-name="COMMAND_mod_extensionToggles"]');
check('toolbar button is on screen', !!btn);
check('closed menu is hidden', await ev(`getComputedStyle(document.querySelector('.et-menu')).display === 'none'`));
await click(...btn);
check('button opens the menu', await open());
const box = await ev(`(() => { const r = document.querySelector('.et-menu').getBoundingClientRect(); return [r.left, r.top, r.right - innerWidth, r.bottom - innerHeight]; })()`);
check('menu is inside the window', box[0] >= 0 && box[1] >= 0 && box[2] <= 0 && box[3] <= 0, box);
if (process.argv[2]) writeFileSync(process.argv[2], Buffer.from((await c.send('Page.captureScreenshot')).data, 'base64'));
await click(...btn);
check('button closes the menu', !await open());

await click(...btn);
const all = await ev(`chrome.management.getAll().then(a => a.filter(e => e.type === 'extension').map(e => e.name).sort((a, b) => a.localeCompare(b)))`);
const names = () => ev(`[...document.querySelectorAll('.et-name')].map(n => n.textContent)`);
check('every extension is listed', JSON.stringify(await names()) === JSON.stringify(all), await names());
const target = await ev(`document.querySelector('.et-switch:not(:disabled)')?.getAttribute('aria-label') || ''`);
if (target) {
  const enabled = () => ev(`chrome.management.getAll().then(a => a.find(e => e.type === 'extension' && e.name === ${JSON.stringify(target)}).enabled)`);
  const was = await enabled();
  await click(...await center('.et-switch:not(:disabled)'));
  check('switch flips the extension', await enabled() === !was);
  check('menu stays open, rows stay put, focus kept', await open() && JSON.stringify(await names()) === JSON.stringify(all)
    && await ev(`document.activeElement.getAttribute('aria-label') === ${JSON.stringify(target)}`));
  await click(...await center('.et-switch:not(:disabled)'));
  check('switch flips it back', await enabled() === was);
} else console.log('SKIP  no extension to switch');
await ev(`document.querySelector('.webpageview.active webview, webview')?.focus()`);
await sleep(200);
check('focusing the page closes the menu', !await open());

await click(...btn);
for (const type of ['rawKeyDown', 'keyUp']) await c.send('Input.dispatchKeyEvent', { type, key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
await sleep(200);
check('Esc closes the menu', !await open());
await click(...btn);
await click(700, 500);
check('clicking the page closes the menu', !await open());
check("Vivaldi's extensions dropdown is untouched", !await ev(`!!document.querySelector('.extensionIconPopupMenu [class^="et-"]')`));
c.close();
process.exit(failed ? 1 : 0);
