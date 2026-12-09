// Workspace Slide: switching workspace slides the tab bar in from the side the new workspace sits on (by
// its place in the workspace list), and a short overlay names the workspace you landed in.
// Optional: a sideways two-finger swipe over the tab bar switches to the next or previous workspace.
// Needs VividMenu (mods/js/vivid-menu) for workspace names and switching.
(() => {
  'use strict';

  const SLIDE_MS = 240;
  const OVERLAY_MS = 900;   // how long the name stays before fading
  const SWIPE = false;      // true: a horizontal swipe over the tab bar switches workspace
  const SWIPE_DISTANCE = 140; // wheel deltaX needed for one switch
  const SWIPE_COOLDOWN_MS = 700;

  const VM = window.VividMenu;
  if (!VM) return console.warn('[WorkspaceSlide] needs VividMenu loaded first');
  const calm = matchMedia('(prefers-reduced-motion: reduce)');

  let current = VM.activeWorkspace();
  let list = [];
  const refreshList = async () => { list = await VM.workspaces(); };
  refreshList();
  // Vivaldi passes the changed pref's path as a string (older builds: { path }); accept both.
  vivaldi.prefs.onChanged.addListener(c => { if ((typeof c === 'string' ? c : c?.path) === 'vivaldi.workspaces.list') refreshList(); });
  const indexOf = id => list.findIndex(w => w.id === (id || 0));
  const nameOf = id => list.find(w => w.id === (id || 0))?.name || 'Workspace';

  const style = document.createElement('style');
  style.id = 'workspace-slide-style';
  style.textContent = `
    #workspace-slide-overlay {
      position: fixed; left: 50%; top: 22%; translate: -50% 0; z-index: 2147483000; pointer-events: none;
      padding: 10px 20px; border-radius: 999px; font-size: 15px; font-weight: 600; letter-spacing: .01em; white-space: nowrap;
      background: color-mix(in srgb, var(--colorBgIntense, Canvas) 88%, transparent); color: var(--colorFg, CanvasText);
      border: 1px solid color-mix(in srgb, var(--colorFg, CanvasText) 14%, transparent);
      box-shadow: 0 10px 30px rgb(0 0 0 / .25); backdrop-filter: blur(16px);
    }
    #workspace-slide-overlay small { display: block; text-align: center; font-size: 10.5px; font-weight: 500; opacity: .6; margin-top: 2px; }`;
  document.head.append(style);

  const animate = (node, frames, opts) => (calm.matches || !node ? null : node.animate(frames, opts));

  const showOverlay = (id, dir) => {
    document.getElementById('workspace-slide-overlay')?.remove();
    const el = document.createElement('div');
    el.id = 'workspace-slide-overlay';
    el.setAttribute('role', 'status');
    el.textContent = nameOf(id);
    const i = indexOf(id);
    if (list.length > 1 && i >= 0) {
      const small = document.createElement('small');
      small.textContent = `${i + 1} of ${list.length}`;
      el.append(small);
    }
    document.getElementById('browser')?.append(el);
    animate(el, [{ opacity: 0, transform: `translateX(${dir * 24}px)` }, { opacity: 1, transform: 'none' }], { duration: 160, easing: 'ease-out' });
    // A timer, not an animation's onfinish: a hidden window runs no animation frames.
    setTimeout(() => {
      const out = animate(el, [{ opacity: 1 }, { opacity: 0 }], { duration: 220, fill: 'forwards' });
      setTimeout(() => el.remove(), out ? 230 : 0);
    }, OVERLAY_MS);
  };

  const slide = dir => {
    const strip = document.querySelector('#tabs-container .tab-strip');
    const vertical = document.getElementById('tabs-container')?.matches('.left, .right');
    const from = vertical ? `translateY(${dir * 28}px)` : `translateX(${dir * 48}px)`;
    animate(strip, [{ opacity: 0, transform: from }, { opacity: 1, transform: 'none' }], { duration: SLIDE_MS, easing: 'cubic-bezier(.2,.8,.2,1)' });
  };

  const onMaybeSwitched = async () => {
    const now = VM.activeWorkspace();
    if (now === current) return;
    const prev = current;
    current = now; // before the await, so the poll can't report the same switch twice
    if (indexOf(now) < 0 || indexOf(prev) < 0) await refreshList(); // a workspace the list doesn't know yet (the pref event can lag the switch)
    const dir = Math.sign(indexOf(now) - indexOf(prev)) || 1; // later in the list: comes in from the right
    slide(dir);
    showOverlay(now, dir);
  };
  chrome.tabs.onActivated.addListener(({ windowId }) => { if (windowId === VM.windowId) setTimeout(onMaybeSwitched, 30); });
  // A workspace with no tabs yet doesn't change the active tab, so poll lightly as a fallback.
  setInterval(onMaybeSwitched, 400);

  if (SWIPE) {
    let acc = 0, lastSwitch = 0, resetTimer = 0;
    document.addEventListener('wheel', e => {
      if (!e.target.closest?.('#tabs-container') || Math.abs(e.deltaX) <= Math.abs(e.deltaY)) return;
      acc += e.deltaX;
      clearTimeout(resetTimer);
      resetTimer = setTimeout(() => (acc = 0), 250);
      if (Math.abs(acc) < SWIPE_DISTANCE || Date.now() - lastSwitch < SWIPE_COOLDOWN_MS) return;
      const i = indexOf(current), next = list[i + Math.sign(acc)];
      acc = 0;
      if (!next) return;
      lastSwitch = Date.now();
      e.preventDefault();
      VM.switchWorkspace(next.id);
    }, { passive: false, capture: true });
  }

  (window.ModDoctorQueue ||= []).push({ mod: 'WorkspaceSlide', globals: ['VividMenu'], selectors: ['#tabs-container .tab-strip'] });
  window.WorkspaceSlide = { current: () => current };
})();
