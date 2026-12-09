// Steady Close: close tabs one after another without chasing the close button (Firefox's behaviour).
// When you close a tab with the mouse, the other tabs keep their width and the ones to the right slide
// left by exactly one tab, so the next tab's close button lands under the cursor. When the pointer
// leaves the tab bar, the tabs ease into Vivaldi's normal layout.
(() => {
  'use strict';

  const RELEASE_MS = 200; // how long the tabs take to re-flow once the pointer leaves the tab bar

  // Vivaldi places each tab with transform: translateX(var(--PositionX)) and width: var(--Width), set
  // inline by React. React leaves custom properties it doesn't own alone, so the frozen layout lives in
  // our own --steady-x / --steady-w and a class turns them on.
  const style = document.createElement('style');
  style.id = 'steady-close-style';
  style.textContent = `
    #tabs-container.steady-close .tab-position[style*="--steady-x"] {
      transform: translateX(var(--steady-x)) translateY(var(--PositionY)) !important;
      width: var(--steady-w) !important;
    }
    #tabs-container.steady-release .tab-position {
      transition: transform ${RELEASE_MS}ms ease, width ${RELEASE_MS}ms ease !important;
    }
    @media (prefers-reduced-motion: reduce) {
      #tabs-container.steady-release .tab-position { transition: none !important; }
    }`;

  const horizontal = c => c.classList.contains('top') || c.classList.contains('bottom');
  const positions = () => [...document.querySelectorAll('#tabs-container .tab-strip > span > .tab-position')];
  const idOf = pos => Number(pos.querySelector('.tab-wrapper')?.dataset.id?.slice(4)); // data-id="tab-123"
  const px = (pos, name) => parseFloat(pos.style.getPropertyValue(name)) || 0;
  // Where a tab is drawn right now: our frozen values while they're on, Vivaldi's otherwise.
  const layout = pos => (pos.style.getPropertyValue('--steady-x')
    ? { x: px(pos, '--steady-x'), w: px(pos, '--steady-w') }
    : { x: px(pos, '--PositionX'), w: px(pos, '--Width') });

  let pending = null; // { id, x, w, frame: Map(tabId -> {x, w}) }: the close the user just started
  let releaseTimer = 0;

  const container = () => document.getElementById('tabs-container');

  const freeze = pos => {
    const c = container();
    if (!c || !horizontal(c) || pos.classList.contains('is-pinned')) return;
    clearTimeout(releaseTimer);
    c.classList.remove('steady-release');
    const frame = new Map(positions().map(p => [idOf(p), layout(p)]));
    const me = frame.get(idOf(pos));
    if (!me) return;
    pending = { id: idOf(pos), ...me, frame };
    if (!document.getElementById(style.id)) document.head.append(style);
    c.classList.add('steady-close');
    attachLeave(c);
  };

  // The tab is gone: keep everyone's width, slide the tabs to its right left by its width.
  chrome.tabs.onRemoved.addListener(tabId => {
    if (!pending || tabId !== pending.id) return;
    const { x, w, frame } = pending;
    pending = null;
    for (const pos of positions()) {
      const f = frame.get(idOf(pos));
      if (!f) continue; // a tab that appeared meanwhile keeps Vivaldi's layout
      pos.style.setProperty('--steady-x', `${f.x > x ? f.x - w : f.x}px`);
      pos.style.setProperty('--steady-w', `${f.w}px`);
    }
  });

  const release = () => {
    const c = container();
    pending = null;
    if (!c?.classList.contains('steady-close')) return;
    c.classList.add('steady-release'); // transition from the frozen layout to Vivaldi's
    c.classList.remove('steady-close');
    for (const pos of positions()) {
      pos.style.removeProperty('--steady-x');
      pos.style.removeProperty('--steady-w');
    }
    releaseTimer = setTimeout(() => c.classList.remove('steady-release'), RELEASE_MS + 50);
  };

  // #tabs-container is re-created when the tab bar moves, so (re)attach the leave listener as needed.
  const attached = new WeakSet();
  const attachLeave = c => {
    if (attached.has(c)) return;
    attached.add(c);
    c.addEventListener('mouseleave', release);
  };

  // Close by mouse: the ✕ button (left button) or a middle click on the tab.
  document.addEventListener('pointerdown', e => {
    const pos = e.target.closest?.('#tabs-container .tab-strip .tab-position');
    if (!pos) return;
    if ((e.button === 0 && e.target.closest('button.close')) || e.button === 1) freeze(pos);
  }, true);

  // What this mod needs from Vivaldi, for Mod Doctor (mods/js/mod-doctor) to check after an update.
  (window.ModDoctorQueue ||= []).push({ mod: 'SteadyClose', selectors: ['#tabs-container .tab-strip'],
    test: () => {
      const c = container();
      if (!c || !horizontal(c)) return true; // vertical tab bar: nothing to check
      return positions().some(p => p.style.getPropertyValue('--PositionX')) || 'Tabs no longer use --PositionX for their position';
    } });

  // A drag, or switching to a vertical tab bar, starts from Vivaldi's own layout.
  document.addEventListener('dragstart', release, true);
  // Vivaldi passes the changed pref's path as a string (older builds: { path }); accept both.
  vivaldi.prefs.onChanged.addListener(c => { if ((typeof c === 'string' ? c : c?.path) === 'vivaldi.tabs.bar.position') release(); });
})();
