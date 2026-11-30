// Tab Overview: every tab in this workspace as a card, tab stacks as colored islands (port of Lumen's overview).
// Thumbnails: Vivaldi's cached one shows at once, then vivaldi.thumbnails.captureTab refreshes it on every open.
(() => {
  'use strict';

  const KEY = 'ctrl+alt+o'; // Vivaldi binds ctrl+shift+e to Extensions; pick any combo free in Settings → Keyboard
  const BUTTON = true; // first run adds a Tab Overview button to the address bar toolbar (needs ModCommands); false: no button
  const thumbs = new Map(); // tabId -> data URL of the last capture
  const calm = matchMedia('(prefers-reduced-motion: reduce)');
  let ui = null, opening = false;

  const q = opts => new Promise(res => chrome.tabs.query(opts, res));
  const meta = tab => { try { return JSON.parse(tab.vivExtData || '{}'); } catch { return {}; } };
  const norm = combo => combo.toLowerCase().split('+').sort().join('+');
  const animate = (node, frames, opts) => (calm.matches ? null : node.animate(frames, opts));
  const focusPage = () => document.querySelector('.webpageview.active webview')?.focus();
  const el = (tag, attrs = {}, kids = []) => {
    const n = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs)) {
      if (k === 'text') n.textContent = v;
      else if (k === 'onclick') n.addEventListener('click', v);
      else if (v != null) n.setAttribute(k, v);
    }
    n.append(...kids.filter(k => k != null));
    return n;
  };

  // captureTab crops to fill width×height, so ask for the page's own shape.
  const capture = (tab, ratio) => new Promise(res => {
    try {
      vivaldi.thumbnails.captureTab(tab.id, { width: 480, height: Math.round(480 / ratio), encodeFormat: 'jpg', encodeQuality: 70 },
        url => res(!chrome.runtime.lastError && url?.startsWith('data:') ? url : null));
    } catch { res(null); }
  });

  // Stacks without a color of their own get a stable hue from their id, so neighbours differ.
  const hue = id => [...id].reduce((h, c) => (h * 31 + c.charCodeAt(0)) % 360, 7);
  const stackColor = m => m.groupColor || `oklch(72% .14 ${hue(m.group)})`;
  const titleOf = tab => (tab.url.startsWith('chrome://vivaldi-webui/startpage') ? 'Start Page' : tab.title || tab.url);
  const hostOf = tab => { try { return new URL(tab.url).hostname.replace(/^www\./, ''); } catch { return ''; } };

  const close = chosen => {
    if (!ui) return;
    const { root, cards, resize } = ui;
    ui = null;
    resize.disconnect();
    const card = chosen && cards.find(c => c.tab.id === chosen.id)?.el;
    if (card) {
      // The chosen card zooms toward you as the overview fades.
      const r = card.getBoundingClientRect();
      const s = Math.min(innerWidth / r.width, 4), tx = innerWidth / 2 - (r.left + r.width / 2), ty = innerHeight / 2 - (r.top + r.height / 2);
      animate(card, [{ transform: 'none' }, { transform: `translate(${tx}px, ${ty}px) scale(${s})`, opacity: 0.2 }], { duration: 260, easing: 'cubic-bezier(.3,0,.2,1)', fill: 'forwards' });
    }
    const ms = card ? 260 : 160;
    const a = animate(root, [{ opacity: 1 }, { opacity: 0 }], { duration: ms, fill: 'forwards' });
    root.style.pointerEvents = 'none';
    // A timer, not onfinish: a hidden window runs no animation frames, so onfinish would never fire.
    setTimeout(() => root.remove(), a ? ms : 0);
    if (chosen) chrome.tabs.update(chosen.id, { active: true }, () => setTimeout(focusPage, 50));
    else focusPage();
  };

  const build = async () => {
    const browser = document.getElementById('browser');
    if (!browser) return;
    const [active] = await q({ active: true, currentWindow: true });
    const ws = active && meta(active).workspaceId; // only the workspace you're in, like the tab bar
    let tabs = (await q({ currentWindow: true }))
      .map(t => ({ ...t, m: meta(t) }))
      .filter(t => !t.m.panelId && t.m.workspaceId === ws);
    const ratio = Math.min(2.2, Math.max(1.2, active?.width / active?.height || 1.6)); // cards take the window's shape

    const input = el('input', { class: 'tov-filter', type: 'search', placeholder: 'Search tabs', 'aria-label': 'Search tabs', spellcheck: 'false' });
    const count = el('span', { class: 'tov-count' });
    const grid = el('div', { class: 'tov-grid', role: 'listbox', 'aria-label': 'Tabs' });
    const body = el('div', { class: 'tov-body' }, [grid]);
    const hint = [['←↑↓→', 'move'], ['Enter', 'open'], ['Del', 'close tab'], ['Esc', 'exit']]
      .map(([k, what]) => el('span', {}, [el('kbd', { text: k }), what]));
    const root = el('div', { id: 'tab-overview', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Tab overview', style: `--tov-ratio: ${ratio}` }, [
      el('header', { class: 'tov-head' }, [el('label', { class: 'tov-search' }, [input]), count, el('div', { class: 'tov-hint' }, hint)]),
      body,
    ]);
    browser.append(root); // inside #browser so the theme variables apply
    ui = { root, cards: [], stacks: [], sel: 0, resize: new ResizeObserver(() => fit()) };

    const card = tab => {
      const cached = thumbs.get(tab.id) || tab.m.thumbnail;
      const shot = el('img', { class: 'tov-shot', alt: '', src: cached, hidden: cached ? null : '' });
      shot.onerror = () => (shot.hidden = true);
      const icon = tab.favIconUrl;
      const node = el('div', { class: 'tov-card', role: 'option', 'aria-selected': 'false', 'aria-current': tab.active ? 'page' : null, title: `${titleOf(tab)}\n${hostOf(tab)}`, onclick: () => close(tab) }, [
        el('div', { class: 'tov-frame' }, [
          el('div', { class: 'tov-placeholder' }, [icon ? el('img', { src: icon, alt: '' }) : el('span', { text: (hostOf(tab) || titleOf(tab) || '?')[0].toUpperCase() })]),
          shot,
          el('button', { class: 'tov-close', 'aria-label': `Close ${titleOf(tab)}`, title: 'Close tab', onclick: e => { e.stopPropagation(); removeTab(tab); } }),
        ]),
        el('div', { class: 'tov-label' }, [icon ? el('img', { class: 'tov-icon', src: icon, alt: '' }) : null, el('span', { class: 'tov-title', text: titleOf(tab) })]),
      ]);
      ui.cards.push({ tab, el: node, shot });
      return node;
    };

    const render = () => {
      const f = input.value.trim().toLowerCase();
      const shown = tabs.filter(t => !f || `${titleOf(t)} ${t.url} ${t.m.fixedGroupTitle || ''}`.toLowerCase().includes(f));
      grid.replaceChildren();
      ui.cards = [];
      ui.stacks = [];
      let stack = null;
      for (const tab of shown) {
        const g = tab.m.group || null;
        if (!g) stack = null;
        else if (stack?.g !== g) {
          const name = tab.m.fixedGroupTitle || 'Tab stack', num = el('span', { class: 'tov-stack-count' });
          stack = { g, n: 0, num, el: el('div', { class: 'tov-stack', role: 'group', 'aria-label': name, style: `--g: ${stackColor(tab.m)}` },
            [el('div', { class: 'tov-stack-head' }, [el('span', { class: 'tov-stack-name', text: name }), num])]) };
          ui.stacks.push(stack);
          grid.append(stack.el);
        }
        (stack ? stack.el : grid).append(card(tab));
        if (stack) stack.num.textContent = ++stack.n;
      }
      count.textContent = f ? `${shown.length} of ${tabs.length} tabs` : `${tabs.length} tabs`;
      if (!shown.length) grid.append(el('p', { class: 'tov-empty', text: 'No tabs match' }));
      ui.sel = Math.max(0, Math.min(ui.sel, ui.cards.length - 1));
      fit();
      mark();
    };
    // A stack spans as many columns as it has tabs, up to the row width; its cards sit on the shared grid.
    const fit = () => {
      if (!ui) return;
      const cols = getComputedStyle(grid).gridTemplateColumns.split(' ').length;
      ui.stacks.forEach(s => (s.el.style.gridColumn = `span ${Math.min(s.n, cols)}`));
    };
    const mark = () => ui.cards.forEach((c, i) => {
      c.el.setAttribute('aria-selected', String(i === ui.sel));
      if (i === ui.sel) c.el.scrollIntoView({ block: 'nearest' });
    });
    // Up/down go to the nearest card in the next row, so it works across stacks of any width.
    const vertical = dir => {
      const r0 = ui.cards[ui.sel].el.getBoundingClientRect(), x0 = r0.left + r0.width / 2;
      let best = null;
      ui.cards.forEach((c, i) => {
        const r = c.el.getBoundingClientRect(), dy = Math.round(((r.top - r0.top) * dir) / 8);
        const dx = Math.abs(r.left + r.width / 2 - x0);
        if (dy > 0 && (!best || dy < best.dy || (dy === best.dy && dx < best.dx))) best = { dy, dx, i };
      });
      return best ? best.i : ui.sel;
    };
    const removeTab = tab => chrome.tabs.remove(tab.id, () => {
      if (!ui) return;
      tabs = tabs.filter(t => t.id !== tab.id);
      render();
    });

    input.addEventListener('input', () => { ui.sel = 0; render(); });
    root.addEventListener('keydown', e => {
      const n = ui?.cards.length, typing = e.target === input && input.value;
      let next = null;
      if (e.key === 'Escape') close();
      else if (!n) return;
      else if (e.key === 'ArrowRight' && !typing) next = Math.min(n - 1, ui.sel + 1);
      else if (e.key === 'ArrowLeft' && !typing) next = Math.max(0, ui.sel - 1);
      else if (e.key === 'ArrowDown') next = vertical(1);
      else if (e.key === 'ArrowUp') next = vertical(-1);
      else if (e.key === 'Enter') close(ui.cards[ui.sel].tab);
      else if (e.key === 'Delete' && !input.value) removeTab(ui.cards[ui.sel].tab);
      else return;
      e.preventDefault();
      if (next !== null) { ui.sel = next; mark(); }
    });
    root.addEventListener('click', e => { if ([root, body, grid].includes(e.target)) close(); });

    ui.sel = Math.max(0, tabs.findIndex(t => t.active));
    render();
    ui.resize.observe(grid);
    input.focus();
    animate(root, [{ opacity: 0 }, { opacity: 1 }], { duration: 180 });
    ui.cards.forEach((c, i) => animate(c.el, [{ opacity: 0, transform: 'translateY(14px) scale(.96)' }, { opacity: 1, transform: 'none' }],
      { duration: 280, delay: Math.min(i * 16, 280), easing: 'cubic-bezier(.2,.8,.2,1)', fill: 'backwards' }));

    // Fresh thumbnails, current tab first, one at a time so a big window doesn't stall.
    const mine = ui;
    for (const tab of [...tabs].sort((a, b) => b.active - a.active)) {
      if (tab.discarded) continue; // nothing to render; Vivaldi's cached thumbnail stays
      const url = await capture(tab, ratio);
      if (ui !== mine) return;
      if (!url) continue;
      thumbs.set(tab.id, url);
      const c = ui.cards.find(c => c.tab.id === tab.id);
      if (c) { c.shot.src = url; c.shot.hidden = false; }
    }
  };

  const open = async () => {
    if (opening) return;
    opening = true;
    try { await build(); } finally { opening = false; }
  };
  const toggle = () => (ui ? close() : open());
  const want = norm(KEY);
  window.tabOverview = { open, close: () => close(), toggle }; // for the button, Quick Commands and other mods

  // Launcher: a "Tab Overview" entry in Quick Commands and a toolbar button you can move like any other,
  // through the ModCommands library (mods/js/mod-commands). Queued, so load order doesn't matter.
  (window.ModCommandsQueue ||= []).push({
    id: 'tabOverview', label: 'Tab Overview', run: toggle, toolbar: BUTTON,
    icon: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 28 28" fill="none" stroke="currentColor" stroke-width="1.5">'
      + '<rect x="7.75" y="8.75" width="5.5" height="4.5" rx="1.25"/><rect x="14.75" y="8.75" width="5.5" height="4.5" rx="1.25"/>'
      + '<rect x="7.75" y="14.75" width="5.5" height="4.5" rx="1.25"/><rect x="14.75" y="14.75" width="5.5" height="4.5" rx="1.25"/></svg>',
  });

  // What this mod needs from Vivaldi, for Mod Doctor (mods/js/mod-doctor) to check after an update.
  (window.ModDoctorQueue ||= []).push({ mod: 'TabOverview', selectors: ['#browser'],
    apis: ['vivaldi.thumbnails.captureTab', 'vivaldi.tabsPrivate.onKeyboardShortcut'], globals: ['ModCommands'] });

  chrome.tabs.onRemoved.addListener(id => thumbs.delete(id));
  // Focus in Vivaldi's UI (address bar, Settings): the key arrives as a DOM event.
  document.addEventListener('keydown', e => {
    const combo = [e.ctrlKey && 'ctrl', e.shiftKey && 'shift', e.altKey && 'alt', e.metaKey && 'meta', e.key].filter(Boolean).join('+');
    if (norm(combo) !== want) return;
    e.preventDefault();
    e.stopPropagation();
    toggle();
  }, true);
  // Focus in a web page: the DOM never sees the key, Vivaldi forwards it to every window instead.
  vivaldi.tabsPrivate?.onKeyboardShortcut?.addListener((windowId, combo) => {
    if (windowId === window.vivaldiWindowId && norm(combo) === want) toggle();
  });
})();
