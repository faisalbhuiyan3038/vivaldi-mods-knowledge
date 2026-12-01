// Extension Toggles: a "Manage" section at the bottom of Vivaldi's extensions dropdown (the puzzle button), like
// Chrome's and Edge's extensions menu. Every extension, on or off, gets a switch (on/off everywhere) and a
// "Site access" button that opens its Chromium details page (On click / On specific sites / On all sites).
// "Turn all off" remembers what it switched off, so "Turn back on" restores just those.
// Needs the dropdown: Settings → Address Bar → Extensions → show the toggle button. Works with or without the
// vertical-extension-menu CSS mod.
(() => {
  'use strict';

  if (window.ExtensionToggles) return;
  const SAVED = 'extensionTogglesSaved';
  const WINDOW_ID = window.vivaldiWindowId;

  const style = document.createElement('style');
  style.id = 'extension-toggles';
  style.textContent = `
    .et-section { width: 100%; box-sizing: border-box; padding: 4px 0 6px; border-top: 1px solid var(--colorBorder, rgba(128,128,128,.3)); margin-top: 4px; }
    .et-head { display: flex; align-items: center; gap: 6px; padding: 4px 10px; }
    .et-head > button, .et-site { background: none; border: 0; color: inherit; font: inherit; cursor: pointer; border-radius: var(--radiusHalf, 4px); }
    .et-head > button { padding: 3px 6px; color: var(--colorFgFaded, inherit); font-size: 12px; }
    .et-head > .et-manage { margin-right: auto; padding-left: 0; font-weight: 600; color: inherit; }
    .et-list { max-height: 40vh; overflow-y: auto; scrollbar-width: thin; }
    .et-row { display: flex; align-items: center; gap: 8px; padding: 3px 10px; min-height: 28px; }
    .et-row:hover, .et-head > button:hover, .et-site:hover { background-color: var(--colorBgDark, rgba(128,128,128,.12)); }
    .et-row img { width: 16px; height: 16px; flex: none; }
    .et-name { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .et-row.off img, .et-row.off .et-name { opacity: .5; filter: grayscale(1); }
    .et-site { display: grid; place-items: center; width: 24px; height: 24px; flex: none; opacity: .7; }
    .et-site svg { width: 16px; height: 16px; }
    /* Beats Vivaldi's own input[type=checkbox] styling (size, border, check mark). */
    .et-row input[type="checkbox"].et-switch { appearance: none; flex: none; width: 28px; height: 16px; min-width: 28px; min-height: 16px; margin: 0;
      border: 0; border-radius: 8px; box-shadow: none; cursor: pointer; position: relative;
      background: var(--colorFgFadedMost, rgba(128,128,128,.45)); background-image: none; transition: background-color .12s; }
    .et-row input[type="checkbox"].et-switch::before { content: none; display: none; }
    .et-row input[type="checkbox"].et-switch::after { content: ""; position: absolute; top: 2px; left: 2px; width: 12px; height: 12px; border-radius: 50%;
      background: #fff; box-shadow: 0 1px 2px rgba(0,0,0,.3); transition: transform .12s ease-out; }
    .et-row input[type="checkbox"].et-switch:checked { background-color: var(--colorHighlightBg, #3874d8); }
    .et-row input[type="checkbox"].et-switch:checked::after { transform: translateX(12px); }
    .et-row input[type="checkbox"].et-switch:disabled { opacity: .4; cursor: default; }
    .et-switch:focus-visible, .et-site:focus-visible, .et-head > button:focus-visible { outline: 2px solid var(--colorHighlightBg, #3874d8); outline-offset: 1px; }
    @media (prefers-reduced-motion: reduce) { .et-row .et-switch, .et-row .et-switch::after { transition: none !important; } }
  `;
  document.head.append(style);

  const SITE_ICON = '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.2"><circle cx="8" cy="8" r="6.2"/>'
    + '<path d="M1.8 8h12.4M8 1.8c1.8 1.7 2.6 3.8 2.6 6.2S9.8 12.5 8 14.2C6.2 12.5 5.4 10.4 5.4 8S6.2 3.5 8 1.8z"/></svg>';
  const el = (tag, props = {}, ...kids) => {
    const n = Object.assign(document.createElement(tag), props);
    n.append(...kids);
    return n;
  };
  const openTab = url => chrome.tabs.create({ url, windowId: WINDOW_ID });

  const extensions = async () => (await chrome.management.getAll())
    .filter(e => e.type === 'extension')
    .sort((a, b) => b.enabled - a.enabled || a.name.localeCompare(b.name));

  async function turnAllOff() {
    const ids = (await extensions()).filter(e => e.enabled && e.mayDisable).map(e => e.id);
    await chrome.storage.local.set({ [SAVED]: ids });
    for (const id of ids) await chrome.management.setEnabled(id, false);
  }
  async function turnBackOn() {
    const saved = (await chrome.storage.local.get(SAVED))[SAVED] || [];
    const present = new Set((await extensions()).map(e => e.id));
    for (const id of saved) if (present.has(id)) await chrome.management.setEnabled(id, true);
    await chrome.storage.local.remove(SAVED);
  }
  const act = fn => async e => {
    e.stopPropagation();
    try { await fn(); } catch (err) { console.error('[ExtensionToggles]', err); window.VModToast?.show('Extension Toggles: ' + err.message, { module: 'ExtensionToggles' }); }
    refresh();
  };

  async function render(section) {
    const [all, saved] = [await extensions(), (await chrome.storage.local.get(SAVED))[SAVED] || []];
    const anyOn = all.some(e => e.enabled && e.mayDisable);
    const head = el('div', { className: 'et-head' },
      el('button', { className: 'et-manage', textContent: 'Manage extensions', title: 'Open the extensions page', onclick: act(() => openTab('chrome://extensions/')) }));
    if (saved.length && !anyOn) head.append(el('button', { textContent: 'Turn back on', title: `Turn on the ${saved.length} you turned off`, onclick: act(turnBackOn) }));
    else if (anyOn) head.append(el('button', { textContent: 'Turn all off', onclick: act(turnAllOff) }));

    const rows = all.map(x => {
      const icon = (x.icons || []).find(i => i.size >= 16) || x.icons?.at(-1);
      const sw = el('input', { type: 'checkbox', className: 'et-switch', role: 'switch', checked: x.enabled, disabled: !x.mayDisable,
        title: x.mayDisable ? (x.enabled ? `Turn off ${x.name}` : `Turn on ${x.name}`) : 'Managed by your organization' });
      sw.setAttribute('aria-label', x.name);
      sw.onclick = e => e.stopPropagation();
      sw.onchange = act(() => chrome.management.setEnabled(x.id, sw.checked));
      const site = el('button', { className: 'et-site', title: `Site access for ${x.name}…`, innerHTML: SITE_ICON,
        onclick: act(() => openTab(`chrome://extensions/?id=${x.id}`)) });
      site.setAttribute('aria-label', `Site access for ${x.name}`);
      return el('div', { className: 'et-row' + (x.enabled ? '' : ' off') },
        icon ? el('img', { src: icon.url, alt: '' }) : el('span', { style: 'width:16px' }),
        el('span', { className: 'et-name', textContent: x.name, title: x.name }), site, sw);
    });
    section.replaceChildren(head, el('div', { className: 'et-list' }, ...rows));
  }

  // The dropdown is created and destroyed by Vivaldi each time; add the section whenever one appears.
  const refresh = () => document.querySelectorAll('.extensionIconPopupMenu').forEach(popup => {
    const section = popup.querySelector(':scope > .et-section') || popup.appendChild(el('div', { className: 'et-section' }));
    render(section);
  });
  new MutationObserver(muts => {
    for (const m of muts) for (const n of m.addedNodes) if (n.classList?.contains('extensionIconPopupMenu')) return refresh();
  }).observe(document.body, { childList: true, subtree: true });
  for (const ev of ['onEnabled', 'onDisabled', 'onInstalled', 'onUninstalled']) chrome.management[ev].addListener(refresh);

  // With every extension off Vivaldi removes the puzzle button, so the way back is a Quick Command (needs ModCommands).
  (window.ModCommandsQueue ||= []).push({
    id: 'toggleAllExtensions', label: 'Toggle All Extensions',
    run: async () => {
      try { (await extensions()).some(e => e.enabled && e.mayDisable) ? await turnAllOff() : await turnBackOn(); }
      catch (err) { console.error('[ExtensionToggles]', err); }
    },
  });

  (window.ModDoctorQueue ||= []).push({ mod: 'ExtensionToggles', apis: ['chrome.management.getAll', 'chrome.management.setEnabled'] });
  window.ExtensionToggles = { refresh, turnAllOff, turnBackOn };
})();
