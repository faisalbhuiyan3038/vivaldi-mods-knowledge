// Renders each theme's background with art.html in the sandbox Vivaldi (node tools/harness/vh.mjs launch)
// and saves it as themes/<style>/background.jpg. Usage: node tools/themes/make-art.mjs [style ...] [--w 2560 --h 1440]
import { writeFileSync, mkdirSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { evaluate } from '../harness/vh.mjs';

const args = process.argv.slice(2);
const opt = k => { const i = args.indexOf(k); return i >= 0 ? args.splice(i, 2)[1] : null; };
const W = +(opt('--w') || 2560), H = +(opt('--h') || 1440);
const styles = args.length ? args : ['aurora', 'ember', 'iris', 'lagoon', 'dusk', 'obsidian'];
const page = pathToFileURL(new URL('art.html', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')).href;

for (const style of styles) {
  const url = `${page}?style=${style}&w=${W}&h=${H}`;
  await evaluate(`chrome.tabs.create({ url: ${JSON.stringify(url)}, active: false }).then(() => 1)`);
  let data = null;
  for (let i = 0; i < 40 && !data; i++) {
    await new Promise(r => setTimeout(r, 250));
    try { data = await evaluate('window.art || null', `style=${style}&`); } catch {}
  }
  if (!data) throw new Error(`no image for ${style} (shader error? open ${url})`);
  await evaluate(`chrome.tabs.query({}).then(ts => chrome.tabs.remove(ts.filter(t => (t.url || '').includes('art.html?style=${style}&')).map(t => t.id))).then(() => 1)`);
  const dir = new URL(`../../themes/${style}/`, import.meta.url);
  mkdirSync(dir, { recursive: true });
  const out = new URL('background.jpg', dir);
  writeFileSync(out, Buffer.from(data.split(',')[1], 'base64'));
  console.log(`${style}: ${Math.round(data.length * 0.75 / 1024)} KB`);
}
