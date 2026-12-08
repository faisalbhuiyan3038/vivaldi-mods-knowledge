// Status Panel Under Cursor: hovered links show just below the pointer instead of in the corner.
// Add-on for firefox-status-panel (loading status stays in the corner). Idea: Lockframe's Firefox mod.
(() => {
  'use strict';

  if (window.StatusPanelUnderCursor) return;
  window.StatusPanelUnderCursor = true;
  let bar = null;
  let pointer = null; // { tabId, x, y, zoom, at } in page CSS px

  const style = document.createElement('style');
  style.id = 'status-panel-under-cursor';
  style.textContent = `
    #viv-status-bar.at-cursor { bottom: auto; transform: none; transition: opacity .08s ease;
      border: 1px solid var(--colorBgDark, #444); border-radius: 4px; }`;
  document.head.append(style);

  function place() {
    if (!bar) return;
    const wv = bar.classList.contains('hover') && pointer && Date.now() - pointer.at < 1500 &&
      document.querySelector(`webview[tab_id="${pointer.tabId}"]`);
    // Only touch the class when it changes: the observer below watches it.
    if (bar.classList.contains('at-cursor') !== !!wv) bar.classList.toggle('at-cursor', !!wv);
    if (!wv) { bar.style.left = bar.style.top = ''; return; }
    const r = wv.getBoundingClientRect();
    const scale = pointer.zoom / (parseFloat(getComputedStyle(document.getElementById('browser')).getPropertyValue('--uiZoomLevel')) || 1);
    const x = r.x + pointer.x * scale, y = r.y + pointer.y * scale;
    const w = bar.offsetWidth, h = bar.offsetHeight;
    bar.style.left = `${Math.max(4, Math.min(x - w / 2, innerWidth - w - 4))}px`;
    bar.style.top = `${y + 22 + h > innerHeight ? y - h - 10 : y + 22}px`;
  }

  // The status panel may load after this mod.
  const attach = () => {
    bar = document.getElementById('viv-status-bar');
    if (bar) new MutationObserver(place).observe(bar, { attributes: true, attributeFilter: ['class'], childList: true, subtree: true });
    return !!bar;
  };
  if (!attach()) {
    const wait = new MutationObserver(() => { if (attach()) wait.disconnect(); });
    wait.observe(document.body, { childList: true });
  }

  // The UI never sees the mouse over a page, so a tiny script in the page reports it while it is over a link.
  // Top frame only: coordinates inside a frame would be relative to the frame.
  function reportPointer() {
    if (window.__vivStatusPointer) return;
    window.__vivStatusPointer = true;
    let last = 0;
    const send = e => {
      if (!e.target.closest?.('a[href], area[href]') || (e.type === 'mousemove' && e.timeStamp - last < 50)) return;
      last = e.timeStamp;
      chrome.runtime.sendMessage({ vivStatusPointer: [e.clientX, e.clientY] }).catch(() => {});
    };
    addEventListener('mouseover', send, true);
    addEventListener('mousemove', send, true);
  }

  const inject = tabId => chrome.scripting.executeScript({ target: { tabId }, func: reportPointer }).catch(() => {}); // internal pages refuse
  chrome.webNavigation.onCommitted.addListener(d => { if (d.frameId === 0) inject(d.tabId); });
  chrome.tabs.query({ windowId: window.vivaldiWindowId }, tabs => tabs.forEach(t => inject(t.id)));
  chrome.runtime.onMessage.addListener((msg, sender) => {
    if (!msg?.vivStatusPointer || sender.tab?.windowId !== window.vivaldiWindowId) return;
    const [x, y] = msg.vivStatusPointer, tabId = sender.tab.id;
    chrome.tabs.getZoom(tabId, zoom => {
      pointer = { tabId, x, y, zoom: zoom || 1, at: Date.now() };
      place();
    });
  });

  (window.ModDoctorQueue ||= []).push({ mod: 'StatusPanelUnderCursor', selectors: ['#viv-status-bar'], apis: ['chrome.scripting.executeScript'] });
})();
