// Halo: resting pill that names the current page while the island is tucked away.
// Styling lives in Halo.css; without this file Halo still works, just without the pill.
(() => {
  const label = url => {
    try {
      const u = new URL(url);
      if (u.protocol === 'chrome-extension:' || u.protocol === 'vivaldi:' || u.protocol === 'chrome:') return null;
      return u.hostname.replace(/^www\./, '') || null;
    } catch { return null; }
  };

  const pill = document.createElement('div');
  pill.id = 'halo-pill';
  pill.setAttribute('aria-hidden', 'true'); // decorative: the real tab title is in the tab bar
  const text = pill.appendChild(document.createElement('span'));

  // Lives inside #browser to inherit Vivaldi's theme variables; re-attached if a re-render drops it.
  const attach = () => {
    const browser = document.getElementById('browser');
    if (browser && pill.parentNode !== browser) browser.append(pill);
    return !!browser;
  };
  if (!attach()) {
    const wait = new MutationObserver(() => attach() && wait.disconnect());
    wait.observe(document.body, { childList: true, subtree: true });
  }

  const refresh = () => chrome.tabs.query({ active: true, currentWindow: true }, ([tab]) => {
    attach();
    if (chrome.runtime.lastError || !tab) return;
    text.textContent = label(tab.url || tab.pendingUrl || '') || tab.title || 'New Tab';
  });

  chrome.tabs.onActivated.addListener(refresh);
  chrome.tabs.onUpdated.addListener((id, info, tab) => {
    if (tab.active && (info.url || info.title || info.status)) refresh();
  });
  chrome.windows.onFocusChanged.addListener(refresh);
  refresh();
})();
