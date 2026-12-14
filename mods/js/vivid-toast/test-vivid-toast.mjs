// Live test for VModToast against the harness Vivaldi (node tools/harness/vh.mjs launch first).
// Run: node mods/js/vivid-toast/test-vivid-toast.mjs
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
const media = (name, value) => c.send('Emulation.setEmulatedMedia', { features: name ? [{ name, value }] : [] });
const results = [];
const ok = (name, pass, detail = '') => results.push({ name, pass, detail });

// Test this copy: drop an installed VModToast's rules from the patcher's bundled sheet (this UI load only), add ours,
// and replace an older installed script (it still had debugPosition).
await ev(`(() => {
  for (const sheet of document.styleSheets) {
    let rules; try { rules = sheet.cssRules; } catch { continue; }
    for (let i = rules.length - 1; i >= 0; i--) if (/vmod-toast/.test(rules[i].selectorText || rules[i].name || rules[i].conditionText && rules[i].cssText)) sheet.deleteRule(i);
  }
  const s = document.createElement('style'); s.id = 'vt-test-css'; s.textContent = ${JSON.stringify(file('./VividToast.css'))}; document.head.append(s); })()`);
if (await ev("typeof window.VModToast === 'undefined' || 'debugPosition' in window.VModToast")) {
  await ev("document.querySelectorAll('#vmod-toast-container').forEach(n => n.remove())");
  await ev(file('./VividToast.js'));
}
await ev(`window.__vt = {
  hits: [],
  show: (id, o = {}) => void (__vt[id] = VModToast.show('Message ' + id, { id, module: 'Test', duration: 60000, ...o })),
  style: (id, p) => getComputedStyle(__vt[id])[p],
  native: (cls, p) => { const n = Object.assign(document.createElement('div'), { className: cls }); document.querySelector('#browser').append(n); const v = getComputedStyle(n)[p]; n.remove(); return v; },
}`);

try {
  // 1. Looks like a native popup, as a pill
  await ev(`__vt.show('look', { button: { text: 'Do', action: () => __vt.hits.push('button') } })`);
  await sleep(500);
  for (const p of ['backgroundColor', 'boxShadow', 'color', 'fontFamily']) {
    const [a, b] = await ev(`[__vt.style('look', '${p}'), __vt.native('button-popup', '${p}')]`);
    ok(`${p} is Vivaldi's`, a === b, a);
  }
  const radius = await ev(`[__vt.style('look', 'borderTopLeftRadius'), getComputedStyle(document.querySelector('#browser')).getPropertyValue('--radius').trim()]`);
  ok('corner radius is the theme\'s plus 6px', parseFloat(radius[0]) === parseFloat(radius[1]) + 6, radius.join());
  const action = await ev(`(() => { const b = __vt.look.querySelector('.vmod-toast-action'), cs = getComputedStyle(b); return { h: b.offsetHeight, bg: cs.backgroundColor, color: cs.color, accent: getComputedStyle(__vt.look).getPropertyValue('--colorHighlightBg').trim() }; })()`);
  ok('the action is a 28px accent text button', action.h === 28 && /rgba\(0, 0, 0, 0\)|transparent/.test(action.bg), JSON.stringify(action));
  ok('without a title, no module heading', await ev(`!__vt.look.querySelector('.vmod-toast-title')`));
  await ev(`__vt.show('titled', { title: 'Closed' })`);
  ok('a title shows as a label before the message', await ev(`__vt.titled.querySelector('.vmod-toast-line').textContent.startsWith('Closed')`));
  await ev(`VModToast.dismiss(__vt.titled)`);
  await sleep(500);
  // Placement: bottom center of the page area, newest at the bottom, at most 4.
  const at = await ev(`(() => { const t = __vt.look.getBoundingClientRect(), h = document.getElementById('webview-container').getBoundingClientRect();
    return { center: Math.abs((t.left + t.right) / 2 - (h.left + h.right) / 2), gap: h.bottom - t.bottom }; })()`);
  ok('bottom center of the page area', at.center <= 1 && at.gap >= 8 && at.gap <= 40, JSON.stringify(at));
  await ev(`__vt.show('long', { description: 'Details', button: { text: 'Do' }, messageHtml: 'long text '.repeat(80) })`);
  await sleep(400);
  ok('a newer toast stacks below, the older one moves up', await ev(`__vt.long.getBoundingClientRect().top > __vt.look.getBoundingClientRect().bottom`));
  ok('long text stays inside', await ev(`__vt.long.scrollHeight <= __vt.long.clientHeight && __vt.long.querySelector('.vmod-toast-description').getBoundingClientRect().bottom <= __vt.long.getBoundingClientRect().bottom`));

  // 2. Behaviour
  await ev(`__vt.first = __vt.look; __vt.show('look', { button: { text: 'Do', action: () => __vt.hits.push('button') } })`);
  await sleep(400);
  ok('same id reuses the toast, still visible', await ev(`__vt.first === __vt.look && __vt.style('look', 'opacity') === '1'`));
  await ev(`__vt.look.querySelector('.vmod-toast-action').click()`);
  await sleep(500);
  ok('button runs and closes', await ev(`__vt.hits.includes('button') && !__vt.look.isConnected`));
  await ev(`__vt.show('click', { onClick: () => __vt.hits.push('click') }); __vt.click.click()`);
  await sleep(500);
  ok('click action runs and closes', await ev(`__vt.hits.includes('click') && !__vt.click.isConnected`));
  // Dismiss (x): closes without running the toast's click action, stays inside the toast, faint until pointed at.
  await ev(`__vt.show('close', { onClick: () => __vt.hits.push('close-click') })`);
  await sleep(400);
  const x = await ev(`(() => { const b = __vt.close.querySelector('.vmod-toast-close'), r = b.getBoundingClientRect(), t = __vt.close.getBoundingClientRect();
    return { label: b.getAttribute('aria-label'), inside: r.right <= t.right && r.top >= t.top && r.bottom <= t.bottom, opacity: +getComputedStyle(b).opacity, w: r.width }; })()`);
  ok('every toast has a labelled x inside it', x.label === 'Dismiss' && x.inside && x.w >= 20, JSON.stringify(x));
  ok('the x is faint at rest', x.opacity > 0 && x.opacity < 1, x.opacity);
  await ev(`__vt.close.querySelector('.vmod-toast-close').click()`);
  await sleep(400);
  ok('x closes without the click action', await ev(`!__vt.close.isConnected && !__vt.hits.includes('close-click')`));
  await ev(`__vt.first = __vt.look2 = VModToast.show('again', { id: 'again', duration: 60000 }); VModToast.dismiss(__vt.first); VModToast.dismiss(__vt.first); __vt.look2 = VModToast.show('again', { id: 'again', duration: 60000 })`);
  await sleep(500);
  ok('the same toast shown while the last one fades out stays up', await ev(`__vt.look2 !== __vt.first && __vt.look2.isConnected && !__vt.first.isConnected`));
  await ev(`VModToast.dismiss(__vt.look2)`);

  await ev(`VModToast.dismiss(__vt.long)`);
  ok('icon for every type', await ev(`['info', 'success', 'warning', 'error'].every(type => (__vt.show('t' + type, { type, duration: 1 }), __vt['t' + type].querySelector('.vmod-toast-icon svg')))`));
  await sleep(600);
  ok('times out', await ev(`!__vt.terror.isConnected`));

  await ev(`['s1', 's2', 's3', 's4', 's5'].forEach(id => __vt.show(id))`);
  await sleep(500);
  ok('at most 4 shown, the oldest goes first', await ev(`!__vt.s1.isConnected && ['s2', 's3', 's4', 's5'].every(id => __vt[id].isConnected)`));
  await ev(`['s2', 's3', 's4', 's5'].forEach(id => VModToast.dismiss(__vt[id]))`);
  await ev(`__vt.show('copy', { copyText: 'x' }); navigator.clipboard.writeText = async () => {}; __vt.copy.click()`);
  await sleep(100);
  ok('copy feedback reads Copied', await ev(`__vt.copy.querySelector('.vmod-toast-message').textContent`) === 'Copied');
  await ev(`VModToast.dismiss(__vt.copy)`);

  // 3. Reduced motion and forced colors
  await media('prefers-reduced-motion', 'reduce');
  await ev(`__vt.show('still')`);
  ok('reduced motion: no animation', await ev(`__vt.style('still', 'animationDuration')`) === '0s');
  await ev(`VModToast.dismiss(__vt.still)`);
  await sleep(200);
  ok('reduced motion: still closes', await ev(`!__vt.still.isConnected`));
  await media('forced-colors', 'active');
  const border = await ev(`__vt.show('forced'), [__vt.style('forced', 'borderTopColor'), __vt.style('forced', 'borderTopWidth')]`);
  ok('forced colors: border shows', !/, 0\)|transparent/.test(border[0]) && parseFloat(border[1]) >= 0.5, border.join()); // 1px snaps to device pixels
} finally {
  await media();
  await ev(`Object.values(__vt).forEach(t => t instanceof Element && VModToast.dismiss(t)); document.getElementById('vt-test-css').remove(); delete window.__vt`);
  c.close();
}

for (const r of results) console.log(`${r.pass ? 'PASS' : 'FAIL'}  ${r.name}${r.detail ? `  (${r.detail})` : ''}`);
process.exit(results.every(r => r.pass) ? 0 : 1);
