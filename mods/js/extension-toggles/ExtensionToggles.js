// Extension Toggles: its own toolbar button, next to Vivaldi's extensions button and independent of it. It opens a
// small menu where every extension, on or off, gets a switch (on/off everywhere) and a "Site access" button that
// opens its Chromium details page (On click / On specific sites / On all sites).
// "Turn all off" remembers what it switched off, so "Turn back on" restores just those.
// Requires ModCommands (mods/js/mod-commands). Optional: VividToast (error toast), FindProblemExtension.js (its button).
(() => {
  'use strict';

  if (window.ExtensionToggles) return;
  const SAVED = 'extensionTogglesSaved';
  const BUTTON = '.ToolbarButton-Button[data-name="COMMAND_mod_extensionToggles"]';
  const WINDOW_ID = window.vivaldiWindowId;

  const style = document.createElement('style');
  style.id = 'extension-toggles';
  style.textContent = `
    .et-menu { position: fixed; inset: auto; box-sizing: border-box; width: 300px; max-height: min(60vh, 480px); margin: 0; padding: 4px 0; overflow: hidden;
      color: var(--colorFg, CanvasText); background-color: var(--colorBg, Canvas); border: 1px solid var(--colorBorder, rgba(128,128,128,.3));
      border-radius: var(--radius, 8px); box-shadow: 0 4px 16px rgba(0,0,0,.3); font-size: 13px; outline: 0; }
    .et-menu:popover-open { display: flex; flex-direction: column; }
    .et-head { display: flex; align-items: center; gap: 6px; padding: 4px 10px; }
    .et-head > button, .et-site { background: none; border: 0; color: inherit; font: inherit; cursor: pointer; border-radius: var(--radiusHalf, 4px); }
    .et-head > button { padding: 3px 6px; color: var(--colorFgFaded, inherit); font-size: 12px; }
    .et-head > .et-manage { margin-right: auto; padding-left: 0; font-weight: 600; color: inherit; }
    .et-list { flex: 1; min-height: 0; overflow-y: auto; scrollbar-width: thin; }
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
    .sort((a, b) => a.name.localeCompare(b.name)); // by name only, so a row stays put when switched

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

  const menu = el('div', { className: 'et-menu', popover: 'auto', tabIndex: -1 });
  menu.setAttribute('role', 'dialog');
  menu.setAttribute('aria-label', 'Extension Toggles');
  (document.getElementById('browser') || document.body).append(menu); // theme colors live on #browser

  async function render() {
    const [all, saved] = [await extensions(), (await chrome.storage.local.get(SAVED))[SAVED] || []];
    const anyOn = all.some(e => e.enabled && e.mayDisable);
    const head = el('div', { className: 'et-head' },
      el('button', { className: 'et-manage', textContent: 'Manage extensions', title: 'Open the extensions page', onclick: act(() => { menu.hidePopover(); return openTab('chrome://extensions/'); }) }));
    if (saved.length && !anyOn) head.append(el('button', { textContent: 'Turn back on', title: `Turn on the ${saved.length} you turned off`, onclick: act(turnBackOn) }));
    else if (anyOn) head.append(el('button', { textContent: 'Turn all off', onclick: act(turnAllOff) }));

    if (anyOn && window.FindProblemExtension) head.append(el('button', { textContent: 'Find problem', title: 'Find the extension that breaks this site',
      onclick: act(() => { menu.hidePopover(); return window.FindProblemExtension.start(); }) }));

    const rows = all.map(x => {
      const icon = (x.icons || []).find(i => i.size >= 16) || x.icons?.at(-1);
      const sw = el('input', { type: 'checkbox', className: 'et-switch', role: 'switch', checked: x.enabled, disabled: !x.mayDisable,
        title: x.mayDisable ? (x.enabled ? `Turn off ${x.name}` : `Turn on ${x.name}`) : 'Managed by your organization' });
      sw.setAttribute('aria-label', x.name);
      sw.onclick = e => e.stopPropagation();
      sw.onchange = act(() => chrome.management.setEnabled(x.id, sw.checked));
      const site = el('button', { className: 'et-site', title: `Site access for ${x.name}…`, innerHTML: SITE_ICON,
        onclick: act(() => { menu.hidePopover(); return openTab(`chrome://extensions/?id=${x.id}`); }) });
      site.setAttribute('aria-label', `Site access for ${x.name}`);
      return el('div', { className: 'et-row' + (x.enabled ? '' : ' off') },
        icon ? el('img', { src: icon.url, alt: '' }) : el('span', { style: 'width:16px' }),
        el('span', { className: 'et-name', textContent: x.name, title: x.name }), site, sw);
    });
    // Rebuilt on every change: keep the scroll position and keyboard focus.
    const scroll = menu.querySelector('.et-list')?.scrollTop || 0;
    const focusables = () => [...menu.querySelectorAll('button, input')];
    const had = menu.contains(document.activeElement) ? focusables().indexOf(document.activeElement) : -1;
    const list = el('div', { className: 'et-list' }, ...rows);
    menu.replaceChildren(head, list);
    list.scrollTop = scroll;
    if (had >= 0) (focusables()[had] || menu).focus({ preventScroll: true });
  }

  const isOpen = () => menu.matches(':popover-open');
  const refresh = () => { if (isOpen()) return render().catch(err => console.error('[ExtensionToggles]', err)); };

  // Under (or above) the toolbar button; near the top middle when opened from Quick Commands without one.
  function place() {
    const b = document.querySelector(BUTTON)?.getBoundingClientRect();
    const r = b?.width ? b : { left: 0, right: (innerWidth + menu.offsetWidth) / 2, top: 0, bottom: 60 };
    const left = Math.max(8, Math.min(r.right - menu.offsetWidth, innerWidth - menu.offsetWidth - 8));
    const up = r.top > innerHeight / 2;
    Object.assign(menu.style, { left: left + 'px', top: up ? 'auto' : r.bottom + 4 + 'px', bottom: up ? innerHeight - r.top + 4 + 'px' : 'auto' });
  }
  // Pressing the button while open first dismisses the popover, then clicks: don't reopen on that click.
  let pressedOpen = false;
  addEventListener('pointerdown', e => { pressedOpen = isOpen() && !!e.target.closest?.(BUTTON); }, true);
  async function toggle() {
    if (isOpen()) return menu.hidePopover();
    if (pressedOpen) { pressedOpen = false; return; }
    await render();
    menu.showPopover();
    place();
    menu.focus();
  }
  // Clicks on the web page don't reach this document, but the window loses focus. Focus moving elsewhere in the UI (Tab) closes it too.
  addEventListener('blur', () => { if (isOpen()) menu.hidePopover(); });
  document.addEventListener('focusin', e => { if (isOpen() && !menu.contains(e.target)) menu.hidePopover(); });
  addEventListener('resize', () => { if (isOpen()) place(); });
  for (const ev of ['onEnabled', 'onDisabled', 'onInstalled', 'onUninstalled']) chrome.management[ev].addListener(refresh);

  (window.ModCommandsQueue ||= []).push({
    id: 'extensionToggles', label: 'Extension Toggles', toolbar: true,
    run: () => toggle().catch(err => console.error('[ExtensionToggles]', err)),
    icon: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 28 28" fill="none" stroke="currentColor" stroke-width="1.5">'
      + '<rect x="6.75" y="7.75" width="14.5" height="5.5" rx="2.75"/><rect x="6.75" y="15.25" width="14.5" height="5.5" rx="2.75"/>'
      + '<circle cx="18.25" cy="10.5" r="1.5" fill="currentColor"/><circle cx="9.75" cy="18" r="1.5" fill="currentColor"/></svg>',
  }, {
    id: 'toggleAllExtensions', label: 'Toggle All Extensions',
    run: async () => {
      try { (await extensions()).some(e => e.enabled && e.mayDisable) ? await turnAllOff() : await turnBackOn(); }
      catch (err) { console.error('[ExtensionToggles]', err); }
    },
  });

  (window.ModDoctorQueue ||= []).push({ mod: 'ExtensionToggles', apis: ['chrome.management.getAll', 'chrome.management.setEnabled'] });
  window.ExtensionToggles = { toggle, refresh, turnAllOff, turnBackOn };
})();
