/* MPL-2.0. Find Problem Extension (from VivaldiFox): when a site is broken, turns extensions off in halves and asks
 * "does it work now?" until one is left. Chromium has no per-site off switch, so they go off everywhere while you
 * search, and all come back when it ends (or at the next start, if the browser closed mid-search).
 * Needs ModCommands (the Quick Command). */
(() => {
  'use strict';

  if (window.FindProblemExtension) return;
  const SAVED = 'findProblemExtensionSaved'; // local: ids to turn back on
  const OWNER = 'findProblemExtensionOwner'; // session: the window running the search

  // The binary search. blocked = what is off at this step.
  const narrow = candidates => candidates.length === 1
    ? { phase: 'verify', candidates, blocked: candidates }
    : { phase: 'search', candidates, blocked: candidates.slice(0, Math.ceil(candidates.length / 2)) };
  const begin = ids => ({ phase: 'confirm', candidates: ids, blocked: ids }); // everything off: is an extension involved at all?
  function advance({ phase, candidates, blocked }, works) {
    if (phase === 'confirm') return !works ? { done: 'outside' } : candidates.length === 1 ? { done: 'found', id: candidates[0] } : narrow(candidates);
    if (phase === 'verify') return works ? { done: 'found', id: candidates[0] } : { done: 'multiple' };
    return narrow(works ? blocked : candidates.filter(id => !blocked.includes(id)));
  }

  const style = document.createElement('style');
  style.id = 'find-problem-extension';
  style.textContent = `
    .fpe-bar { position: fixed; inset: auto auto 40px 50%; translate: -50% 0; margin: 0; max-width: min(640px, 90vw); gap: 10px; align-items: center; padding: 10px 14px;
      color: var(--colorFg, CanvasText); background: var(--colorBg, Canvas); border: 1px solid var(--colorBorder, rgba(128,128,128,.4));
      border-radius: var(--radius, 8px); box-shadow: 0 4px 16px rgba(0,0,0,.3); font-size: 13px; }
    .fpe-bar:popover-open { display: flex; }
    .fpe-bar button { flex: none; padding: 4px 12px; color: inherit; font: inherit; cursor: pointer; background: var(--colorBgDark, rgba(128,128,128,.15));
      border: 1px solid var(--colorBorder, rgba(128,128,128,.4)); border-radius: var(--radiusHalf, 4px); }
    .fpe-bar button:focus-visible { outline: 2px solid var(--colorHighlightBg, #3874d8); outline-offset: 1px; }`;
  document.head.append(style);

  const bar = Object.assign(document.createElement('div'), { className: 'fpe-bar', popover: 'manual' });
  bar.setAttribute('role', 'alertdialog');
  (document.getElementById('browser') || document.body).append(bar); // theme colors live on #browser

  function ask(text, buttons) {
    bar.setAttribute('aria-label', text);
    bar.replaceChildren(Object.assign(document.createElement('span'), { textContent: text }), ...buttons.map(([label, run]) =>
      Object.assign(document.createElement('button'), { type: 'button', textContent: label, onclick: () => guard(run) })));
    if (!bar.matches(':popover-open')) bar.showPopover();
  }
  const close = () => { if (bar.matches(':popover-open')) bar.hidePopover(); };

  async function restore() {
    const saved = (await chrome.storage.local.get(SAVED))[SAVED] || [];
    for (const id of saved) await chrome.management.setEnabled(id, true).catch(() => {}); // uninstalled meanwhile
    await chrome.storage.local.remove(SAVED);
    await chrome.storage.session.remove(OWNER);
  }
  const guard = async fn => {
    try { await fn(); } catch (err) {
      console.error('[FindProblemExtension]', err);
      await restore();
      ask(`Search stopped: ${err.message}. Your extensions are back on.`, [['Close', close]]);
    }
  };

  async function apply(state, tabId, ids) {
    for (const id of ids) await chrome.management.setEnabled(id, !state.blocked.includes(id));
    await chrome.tabs.reload(tabId);
    const answer = works => async () => {
      const next = advance(state, works);
      next.done ? await finish(next, tabId) : await apply(next, tabId, ids);
    };
    ask(`${state.blocked.length} of ${ids.length} extensions are off. Does the site work now?`,
      [['Yes', answer(true)], ['No', answer(false)], ['Cancel', async () => { await restore(); await chrome.tabs.reload(tabId); close(); }]]);
  }

  async function finish({ done, id }, tabId) {
    await restore();
    if (done !== 'found') {
      await chrome.tabs.reload(tabId);
      return ask(done === 'outside' ? 'Still broken with every extension off, so the cause is something else.'
        : 'It takes more than one extension to break this site.', [['Close', close]]);
    }
    const { name } = await chrome.management.get(id);
    await chrome.tabs.reload(tabId);
    ask(`${name} is breaking this site.`, [
      ['Turn it off', async () => { await chrome.management.setEnabled(id, false); await chrome.tabs.reload(tabId); close(); }],
      ['Site access…', async () => { await chrome.tabs.create({ url: `chrome://extensions/?id=${id}`, windowId: window.vivaldiWindowId }); close(); }],
      ['Close', close],
    ]);
  }

  const start = () => guard(async () => {
    if ((await chrome.storage.local.get(SAVED))[SAVED]) return; // a search is already running
    const [tab] = await chrome.tabs.query({ active: true, windowId: window.vivaldiWindowId });
    const ids = (await chrome.management.getAll()).filter(e => e.type === 'extension' && e.enabled && e.mayDisable).map(e => e.id);
    if (!ids.length) return ask('No extensions are on, so none of them can be the cause.', [['Close', close]]);
    await chrome.storage.session.set({ [OWNER]: window.vivaldiWindowId });
    await chrome.storage.local.set({ [SAVED]: ids }); // before anything is switched off
    await apply(begin(ids), tab.id, ids);
  });

  // A search whose window is gone (closed, or the browser restarted) can't be answered: turn everything back on.
  guard(async () => {
    const owner = (await chrome.storage.session.get(OWNER))[OWNER];
    const windows = await chrome.windows.getAll();
    if (owner === window.vivaldiWindowId || !windows.some(w => w.id === owner)) await restore();
  });
  chrome.windows.onRemoved.addListener(async id => { if ((await chrome.storage.session.get(OWNER))[OWNER] === id) guard(restore); });

  (window.ModCommandsQueue ||= []).push({ id: 'findProblemExtension', label: 'Find Problem Extension', run: start });
  (window.ModDoctorQueue ||= []).push({ mod: 'FindProblemExtension', apis: ['chrome.management.setEnabled', 'chrome.storage.session.get'] });
  window.FindProblemExtension = { start, begin, advance };
})();
