// Stack Tools: "Move to stack ▸" in the tab menu (stacks from every workspace), "Open folder as stack"
// in the bookmark bar's folder menu, and pasting several links into the address bar opens them as a stack.
// Requires VividMenu (mods/js/vivid-menu), loaded first.
(async () => {
  'use strict';

  // Options: Settings → Appearance → Mod Config, panel "Stack Tools" (with ModConfig); without it, the defaults below.
  const modSettings = async p => { await new Promise(r => setTimeout(r)); // ModConfig may load after this mod
    return window.ModConfig ? window.ModConfig.settings(p) : Object.fromEntries(p.fields.map(f => [f.key, f.defaultValue])); };
  const opts = await modSettings({ key: 'stackTools', label: 'Stack Tools', hint: 'Restart Vivaldi after changing these.', fields: [
    { key: 'moveToStack', label: 'Move to stack', type: 'boolean', defaultValue: true, help: '"Move to stack ▸" in the tab menu.' },
    { key: 'folderAsStack', label: 'Open folder as stack', type: 'boolean', defaultValue: true, help: 'In the bookmark bar folder menu.' },
    { key: 'pasteLinksAsStack', label: 'Paste links as stack', type: 'boolean', defaultValue: true, help: 'Pasting several links into the address bar opens them as a stack.' },
    { key: 'askAbove', label: 'Ask above', type: 'number', min: 1, step: 1, defaultValue: 25, unit: 'tabs', help: 'Opening more tabs than this asks first.' },
  ] });
  const FEATURES = opts;
  const ASK_ABOVE = opts.askAbove; // opening more tabs than this asks first

  // Bare words like "file.txt" or "README.md" look like domains; a bare line counts only with a path,
  // "www." or one of these TLDs. shortcut: misses bare "site.xyz" lines, add TLDs here if that bites.
  const BARE_TLDS = /\.(com|org|net|io|dev|app|co|ai|edu|gov|me|info|uk|de|fr|ca|au|in|jp|nl|eu|tv|gg|so|xyz)$/i;

  // Pull URLs out of pasted text: full URLs anywhere, markdown links, and bare domains on a line of their own.
  function extractUrls(text) {
    const out = [];
    const add = u => {
      u = u.replace(/[.,;:!?'"’”>\]]+$/, '');
      if (u.endsWith(')') && !u.includes('(')) u = u.slice(0, -1);
      try { const url = new URL(/^[a-z][\w+.-]*:\/\//i.test(u) ? u : 'https://' + u); if (!out.includes(url.href)) out.push(url.href); } catch {}
    };
    for (const m of text.matchAll(/\bhttps?:\/\/[^\s<>"'`]+/gi)) add(m[0]);
    for (const line of text.split(/\r?\n/)) {
      const t = line.trim().replace(/^([-*•]|\d+[.)])\s+/, '');
      const m = t.match(/^(?!https?:)((?:[a-z0-9-]+\.)+[a-z]{2,24})(:\d+)?(\/\S*)?$/i);
      if (m && (m[3] || /^www\./i.test(m[1]) || BARE_TLDS.test(m[1]))) add(t);
    }
    return out;
  }
  // Self-check: cheap, runs once at load.
  [
    ['see https://a.com/x, and https://b.org/y.', ['https://a.com/x', 'https://b.org/y']],
    ['[docs](https://c.dev/p) (https://d.io/q)', ['https://c.dev/p', 'https://d.io/q']],
    ['- example.com\n- news.ycombinator.com/item?id=1\nnode.js is great', ['https://example.com/', 'https://news.ycombinator.com/item?id=1']],
    ['https://a.com https://a.com', ['https://a.com/']],
    ['just words, e.g. this', []],
    ['README.md\nfile.txt\nsite.xyz/page', ['https://site.xyz/page']],
  ].forEach(([input, want]) => console.assert(JSON.stringify(extractUrls(input)) === JSON.stringify(want), '[StackTools] extractUrls', input, extractUrls(input)));

  const VM = window.VividMenu;
  if (!VM) return console.warn('[StackTools] needs VividMenu loaded first');

  async function openAsStack(urls, title) {
    if (urls.length > ASK_ABOVE) {
      const ok = await VM.pick({ placeholder: `Open ${urls.length} tabs?`, items: [{ label: `Open ${urls.length} tabs as a stack`, value: true }, { label: 'Cancel', value: false }] });
      if (!ok) return;
    }
    const ids = [];
    for (const url of urls) ids.push((await chrome.tabs.create({ url, active: false, windowId: VM.windowId })).id);
    if (ids.length > 1) await VM.moveToStack(ids, { title });
    await chrome.tabs.update(ids[0], { active: true });
  }

  const hostTitle = urls => {
    const hosts = [...new Set(urls.map(u => new URL(u).hostname.replace(/^www\./, '')))];
    return hosts.length === 1 ? hosts[0] : `${urls.length} links`;
  };

  if (FEATURES.moveToStack) {
    const build = async ctx => {
      const ids = ctx.tabIds || [];
      if (!ids.length) return [];
      const [all, spaces] = await Promise.all([VM.stacks(), VM.workspaces()]);
      const own = new Set(all.filter(s => ids.every(id => s.tabIds.includes(id))).map(s => s.id));
      const targets = all.filter(s => !own.has(s.id));
      const here = VM.activeWorkspace();
      const order = [here, ...spaces.map(w => w.id).filter(id => id !== here)];
      const groups = order.map(id => [spaces.find(w => w.id === id), targets.filter(s => (s.workspaceId || 0) === id)]).filter(([w, s]) => w && s.length);
      const items = [];
      for (const [w, list] of groups) {
        if (groups.length > 1) items.push({ label: w.name, header: true });
        for (const s of list) items.push({ label: s.title, run: () => VM.moveToStack(ids, { stackId: s.id }) });
      }
      const extra = [];
      // Vivaldi has no one-tab stacks, so a new stack needs a selection of 2+ tabs.
      if (ctx.kind === 'tab' && ids.length > 1) extra.push({
        label: `New stack from ${ids.length} tabs…`,
        run: async () => {
          const title = await VM.pick({ placeholder: 'Name the new stack', freeText: t => ({ label: `Create “${t}”`, value: t }) });
          if (title) await VM.moveToStack(ids, { title });
        },
      });
      const inStack = all.some(s => ids.some(id => s.tabIds.includes(id)));
      if (inStack && ctx.kind === 'tab') extra.push({ label: 'Remove from stack', run: () => VM.unstack(ids) });
      if (items.length && extra.length) items.push({ separator: true });
      items.push(...extra);
      if (!items.length) return [];
      return [{ label: 'Move to stack', items }];
    };
    VM.add('tab', build);
    VM.add('stack', build);
  }

  if (FEATURES.folderAsStack) {
    VM.add('bookmark-folder', async ctx => {
      const [folder] = await chrome.bookmarks.get(ctx.bookmarkId);
      const urls = (await chrome.bookmarks.getChildren(ctx.bookmarkId)).filter(b => b.url).map(b => b.url);
      if (!urls.length) return [];
      return [{ label: `Open folder as stack (${urls.length})`, run: () => openAsStack(urls, folder.title) }];
    });
  }

  if (FEATURES.pasteLinksAsStack) {
    document.addEventListener('paste', async e => {
      const field = e.target.closest?.('.UrlBar-AddressField');
      if (!field) return;
      const text = e.clipboardData?.getData('text/plain') || '';
      const urls = extractUrls(text);
      if (urls.length < 2) return;
      e.preventDefault();
      e.stopPropagation();
      const input = e.target;
      const choice = await VM.pick({
        placeholder: `${urls.length} links on the clipboard`,
        items: [
          { label: `Open ${urls.length} links as a stack`, hint: hostTitle(urls), value: 'stack' },
          { label: 'Paste as text', value: 'text' },
        ],
      });
      if (choice === 'stack') openAsStack(urls, hostTitle(urls));
      else if (choice === 'text') { input.focus(); document.execCommand('insertText', false, text); }
    }, true);
  }

  window.StackTools = { extractUrls }; // for the test
})();
