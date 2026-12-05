// Imports themes/dist/<name>.zip into the sandbox Vivaldi the way Settings > Themes > Import does
// (vivaldi.themePrivate.import), makes it the active theme for light and dark mode, and saves a real
// screenshot of the window to themes/<name>/screenshot.jpg. Restores the previous theme at the end.
// Usage: node tools/harness/vh.mjs launch; python tools/themes/build_themes.py; node tools/themes/preview-themes.mjs [name ...]
import { readFileSync, readdirSync, existsSync, writeFileSync } from 'node:fs';
import { evaluate, screenshot } from '../harness/vh.mjs';

const themes = new URL('../../themes/', import.meta.url);
const names = process.argv.slice(2).length ? process.argv.slice(2)
  : readdirSync(new URL('dist/', themes)).filter(f => f.endsWith('.zip')).map(f => f.slice(0, -4));

const prefs = `const v = async p => { const r = await vivaldi.prefs.get(p); return Array.isArray(r) ? r : r?.value; };`;
const saved = await evaluate(`(async () => { ${prefs} return { current: await v('vivaldi.themes.current'), os: await v('vivaldi.theme.schedule.o_s') }; })()`);

for (const name of names) {
  const zip = new URL(`dist/${name}.zip`, themes);
  if (!existsSync(zip)) { console.log(`${name}: no zip, run build_themes.py`); continue; }
  const b64 = readFileSync(zip).toString('base64');
  const id = await evaluate(`(async () => {
    const bytes = Uint8Array.from(atob(${JSON.stringify(b64)}), c => c.charCodeAt(0));
    const { error, themeID } = await vivaldi.themePrivate.import({ dataBlob: bytes.buffer });
    if (error) throw new Error(error.kind + ' - ' + error.details);
    // Import only opens a 30 s preview; install it the way the preview's Install button does.
    ${prefs}
    const preview = (await v('vivaldi.themes.preview'))[0];
    if (preview) {
      const user = (await v('vivaldi.themes.user')).filter(t => t.id !== preview.id);
      await vivaldi.prefs.set({ path: 'vivaldi.themes.user', value: [...user, preview] });
      await vivaldi.prefs.set({ path: 'vivaldi.themes.preview', value: [] });
    }
    await vivaldi.prefs.set({ path: 'vivaldi.themes.current', value: themeID });
    await vivaldi.prefs.set({ path: 'vivaldi.theme.schedule.o_s', value: { light: themeID, dark: themeID } });
    await new Promise(r => setTimeout(r, 1500));
    return themeID;
  })()`);
  // Two shots: a website (only the frame shows the art) and the Start Page (the whole image shows).
  for (const [file, match] of [['screenshot', 'wikipedia.org'], ['startpage', 'startpage']]) {
    await evaluate(`chrome.tabs.query({ currentWindow: true }).then(ts => { const t = ts.find(x => (x.url || '').includes(${JSON.stringify(match)})); return t ? chrome.tabs.update(t.id, { active: true }).then(() => new Promise(r => setTimeout(r, 1200))).then(() => 1) : 0; })`);
    // JPEG at 85 is a fifth of the PNG's size and looks the same for README screenshots.
    writeFileSync(new URL(`${name}/${file}.jpg`, themes), await screenshot({ format: 'jpeg', quality: 85, fullRes: true }));
  }
  console.log(`${name}: installed as ${id}`);
}

await evaluate(`(async () => {
  await vivaldi.prefs.set({ path: 'vivaldi.theme.schedule.o_s', value: ${JSON.stringify(saved.os)} });
  await vivaldi.prefs.set({ path: 'vivaldi.themes.current', value: ${JSON.stringify(saved.current)} });
  return 1;
})()`);
