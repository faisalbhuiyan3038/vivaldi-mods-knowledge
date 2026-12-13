// Tab Polish: a per-tab volume mixer (Alt+V, or Alt+click a tab's speaker), notes on tabs, and hibernated
// tabs that look hibernated. Styling in TabPolish.css. Requires VividMenu, loaded first.
(async () => {
  'use strict';

  // Options: Settings → Appearance → Mod Config, panel "Tab Polish" (with ModConfig); without it, the defaults below.
  const modSettings = async p => { await new Promise(r => setTimeout(r)); // ModConfig may load after this mod
    return window.ModConfig ? window.ModConfig.settings(p) : Object.fromEntries(p.fields.map(f => [f.key, f.defaultValue])); };
  const opts = await modSettings({ key: 'tabPolish', label: 'Tab Polish', hint: 'Restart Vivaldi after changing these.', fields: [
    { key: 'mixer', label: 'Volume mixer', type: 'boolean', defaultValue: true, help: 'Per-tab volume: the shortcut below, or Alt+click a tab\'s speaker.' },
    { key: 'mixerKey', label: 'Mixer shortcut', type: 'text', defaultValue: 'alt+v', placeholder: 'alt+v', help: 'Modifiers and a key joined with +, e.g. alt+v or ctrl+shift+m.' },
    { key: 'notes', label: 'Tab notes', type: 'boolean', defaultValue: true, help: 'Notes on tabs, from the tab menu.' },
    { key: 'hibernatedLook', label: 'Hibernated look', type: 'boolean', defaultValue: true, help: 'Hibernated tabs look hibernated.' },
  ] });
  const FEATURES = opts;
  const MIXER_KEY = opts.mixerKey.trim() || 'alt+v';
  const VOL_KEY = 'tabPolish.volume', NOTES_KEY = 'tabPolish.notes';

  const VM = window.VividMenu;
  if (!VM) return console.warn('[TabPolish] needs VividMenu loaded first');

  const store = { get: async k => (await chrome.storage.local.get(k))[k] || {}, set: (k, v) => chrome.storage.local.set({ [k]: v }) };
  const host = url => { try { return new URL(url).hostname; } catch { return ''; } };

  // ---- volume mixer ------------------------------------------------------------------------------
  // Runs in the page (every frame). The isolated world keeps __tpVol between calls; a capture 'play'
  // listener applies it to media that start later.
  function pageSetVolume(v) {
    window.__tpVol = v;
    document.querySelectorAll('video, audio').forEach(m => { m.volume = v; });
    if (!window.__tpHooked) {
      window.__tpHooked = true;
      document.addEventListener('play', e => { if (e.target instanceof HTMLMediaElement && window.__tpVol != null) e.target.volume = window.__tpVol; }, true);
    }
    return [...document.querySelectorAll('video, audio')].map(m => m.volume);
  }
  const setVolume = (tabId, v) => chrome.scripting.executeScript({ target: { tabId, allFrames: true }, func: pageSetVolume, args: [v] })
    .then(r => r.flatMap(f => f.result || []), () => []); // pages scripts can't reach (store, vivaldi://) are skipped
  // Vivaldi's own mute. chrome.tabs.update({ muted }) skips the tab's vivaldi_tab_muted flag, which Vivaldi
  // re-applies on navigation: an unmuted tab came back muted.
  const setMuted = (tabId, muted) => vivaldi.tabsPrivate.update(tabId, { muteTab: muted });
  // Silent media isn't "audible", so Vivaldi drops the tab's icon: volume 0 is a mute instead (older versions saved 0).
  const saved = v => Math.max(v ?? 1, 0.01);

  let mixer = null;
  async function openMixer() {
    if (mixer) return closeMixer();
    const vols = await store.get(VOL_KEY);
    const tabs = (await chrome.tabs.query({})).filter(t => t.audible || t.mutedInfo?.muted);
    if (!tabs.length) return VM.toast('No tab is playing sound');
    mixer = document.createElement('div');
    mixer.className = 'vm-pick tp-mixer';
    mixer.setAttribute('role', 'dialog');
    mixer.setAttribute('aria-label', 'Tab volume');
    for (const t of tabs) {
      const h = host(t.url);
      const row = document.createElement('div');
      row.className = 'tp-mix-row';
      const icon = Object.assign(document.createElement('img'), { src: 'chrome://favicon2/?size=16&iconUrl=' + encodeURIComponent(t.favIconUrl || ''), width: 16, height: 16, alt: '' });
      const name = Object.assign(document.createElement('span'), { className: 'tp-mix-title', textContent: t.title || h });
      const slider = Object.assign(document.createElement('input'), { type: 'range', min: 0, max: 100, value: Math.round(saved(vols[h]) * 100) });
      slider.setAttribute('aria-label', `Volume of ${t.title || h}`);
      const pct = Object.assign(document.createElement('span'), { className: 'tp-mix-pct', textContent: slider.value + '%' });
      const mute = Object.assign(document.createElement('button'), { className: 'tp-mix-mute', textContent: t.mutedInfo?.muted ? 'Unmute' : 'Mute' });
      let level = slider.value / 100; // where the slider was last left above 0, for unmuting
      let atZero = false;
      let muting = Promise.resolve();
      const applyMute = muted => { mute.textContent = muted ? 'Unmute' : 'Mute'; return muting = setMuted(t.id, muted); };
      const apply = v => {
        setVolume(t.id, v);
        vols[h] = v;
        clearTimeout(slider.saveTimer);
        slider.saveTimer = setTimeout(() => store.set(VOL_KEY, vols), 400);
      };
      slider.addEventListener('input', () => {
        const v = slider.value / 100;
        pct.textContent = slider.value + '%';
        if (v) apply(v);
        if (atZero !== !v) applyMute(atZero = !v);
      });
      slider.addEventListener('change', async () => { // let go at 0: muted, with the volume kept for unmuting
        if (!atZero) { level = slider.value / 100; return; }
        await muting;
        if (atZero) apply(level);
      });
      mute.addEventListener('click', async () => {
        const muted = !(await chrome.tabs.get(t.id)).mutedInfo?.muted;
        await applyMute(muted);
        if (muted || !atZero) return;
        atZero = false;
        slider.value = level * 100;
        pct.textContent = slider.value + '%';
      });
      row.append(icon, name, slider, pct, mute);
      mixer.append(row);
    }
    (document.getElementById('browser') || document.body).append(mixer);
    mixer.querySelector('input')?.focus();
    document.addEventListener('mousedown', outside, true);
    document.addEventListener('keydown', escape, true);
  }
  const outside = e => { if (mixer && !mixer.contains(e.target)) closeMixer(); };
  const escape = e => { if (e.key === 'Escape' && mixer) { e.preventDefault(); closeMixer(); } };
  function closeMixer() {
    mixer?.remove();
    mixer = null;
    document.removeEventListener('mousedown', outside, true);
    document.removeEventListener('keydown', escape, true);
  }

  if (FEATURES.mixer) {
    VM.shortcut(MIXER_KEY, openMixer);
    // Alt+click the tab's speaker opens the mixer instead of toggling mute.
    document.addEventListener('click', e => {
      if (!e.altKey || !e.target.closest?.('.tab-wrapper .tab-audio')) return;
      e.preventDefault();
      e.stopPropagation();
      openMixer();
    }, true);
    // Re-apply a site's remembered volume when its tab loads or starts playing.
    chrome.tabs.onUpdated.addListener(async (id, info, tab) => {
      if (tab.windowId !== VM.windowId || !(info.status === 'complete' || info.audible)) return;
      const v = (await store.get(VOL_KEY))[host(tab.url)];
      if (v != null && v !== 1) setVolume(id, saved(v));
    });
  }

  // ---- notes and hibernated look: one render pass over the tab strip ------------------------------
  let notes = {};
  const extIds = new Map(); // tab id -> ext_id, so a closed tab's note can be dropped
  async function render() {
    const tabs = await chrome.tabs.query({ windowId: VM.windowId });
    const byId = new Map(tabs.map(t => [t.id, t]));
    tabs.forEach(t => extIds.set(t.id, VM.ext(t).ext_id));
    for (const w of document.querySelectorAll('.tab-wrapper[data-id^="tab-"]')) {
      const tab = byId.get(Number(w.dataset.id.slice(4)));
      if (!tab) continue;
      if (FEATURES.hibernatedLook) w.toggleAttribute('data-tp-discarded', !!tab.discarded);
      if (!FEATURES.notes) continue;
      const note = notes[VM.ext(tab).ext_id];
      let dot = w.querySelector('.tp-note');
      if (!note) { dot?.remove(); continue; }
      if (!dot) {
        dot = Object.assign(document.createElement('span'), { className: 'tp-note' });
        dot.setAttribute('role', 'img');
        w.querySelector('.tab-header .title')?.after(dot);
      }
      dot.title = note;
      dot.setAttribute('aria-label', 'Note: ' + note);
    }
  }
  // The note inside Vivaldi's hover card (one tab, or each tab of a stack). Vivaldi reuses the card's DOM from
  // tab to tab, so every change to the card checks it again.
  const cardStore = FEATURES.notes && VM._internal?.('"TOOLTIP_SET"', v => typeof v.getShowTooltip === 'function');
  function renderCard() {
    const card = document.querySelector('#vivaldi-tooltip .tooltip');
    if (!card) return;
    for (const item of card.querySelectorAll('.tooltip-item')) {
      const text = item.querySelector('.thumbnail-text');
      if (!text) continue;
      // A stack's items are keyed by tab id; a single tab's card is the one the store shows.
      const fiber = item[Object.keys(item).find(k => k.startsWith('__reactFiber$'))];
      const id = item.closest('.tab-group') ? Number(fiber?.key) : cardStore.getState();
      const note = notes[extIds.get(id)];
      let el = text.querySelector('.tp-card-note');
      if (!note) { el?.remove(); continue; }
      if (!el) text.append(el = Object.assign(document.createElement('span'), { className: 'tp-card-note' }));
      if (el.textContent !== note) el.textContent = note;
    }
    // Vertical tabs: Vivaldi placed the card by its usual height, so lift a taller one back into the window.
    const solo = card.querySelector('.tab-solo');
    if (!solo) return;
    const over = card.style.height === 'auto' ? Math.max(0, parseFloat(card.style.top) + solo.offsetHeight + 4 - innerHeight) : 0;
    const shift = over ? `0 -${over}px` : '';
    if (solo.style.translate !== shift) solo.style.translate = shift;
  }
  const cardWatch = new MutationObserver(renderCard);
  // Vivaldi creates the card's holder on the first hover; observing it again is a no-op.
  function watchCard() {
    const holder = document.getElementById('vivaldi-tooltip');
    if (holder) { cardWatch.observe(holder, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ['style'] }); renderCard(); }
  }

  let queued = 0;
  const schedule = () => { clearTimeout(queued); queued = setTimeout(render, 80); };

  if (FEATURES.notes) VM.add('tab', async ctx => {
    if (ctx.tabIds.length !== 1) return [];
    const tab = await chrome.tabs.get(ctx.tabId);
    const id = VM.ext(tab).ext_id;
    const current = notes[id];
    const edit = async () => {
      const text = await VM.pick({ placeholder: 'Note for this tab', text: current || '', freeText: t => ({ label: `Save note “${t}”`, value: t }) });
      if (text == null) return;
      notes[id] = text;
      await store.set(NOTES_KEY, notes);
      schedule();
    };
    const items = [{ label: current ? 'Edit note…' : 'Add note…', run: edit }];
    if (current) items.push({ label: 'Remove note', run: async () => { delete notes[id]; await store.set(NOTES_KEY, notes); schedule(); } });
    return items;
  });

  if (FEATURES.notes || FEATURES.hibernatedLook) {
    store.get(NOTES_KEY).then(n => { notes = n; schedule(); });
    chrome.tabs.onUpdated.addListener((id, info) => { if ('discarded' in info || info.status) schedule(); });
    chrome.tabs.onReplaced?.addListener(schedule); // hibernating gives the tab a new id
    chrome.tabs.onActivated.addListener(schedule);
    chrome.tabs.onRemoved.addListener((id, { isWindowClosing }) => {
      const ext = extIds.get(id);
      extIds.delete(id);
      // A tab closed by hand takes its note with it; a window closing (or quitting) keeps notes for restore.
      if (!isWindowClosing && ext && notes[ext]) { delete notes[ext]; store.set(NOTES_KEY, notes); }
    });
    const strip = () => document.getElementById('tabs-tabbar-container') || document.getElementById('browser');
    const watch = () => { const s = strip(); if (!s) return false; new MutationObserver(schedule).observe(s, { childList: true, subtree: true }); if (cardStore) { new MutationObserver(watchCard).observe(document.getElementById('browser'), { childList: true }); watchCard(); } return true; };
    if (!watch()) { const w = new MutationObserver(() => watch() && w.disconnect()); w.observe(document.body, { childList: true, subtree: true }); }
  }

  window.TabPolish = { openMixer, closeMixer, setVolume, render, NOTES_KEY, VOL_KEY }; // for the test
})();
