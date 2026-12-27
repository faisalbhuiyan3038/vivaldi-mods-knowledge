// Between the page script and the Containers mod, which knows the tab a message came from.
const MOD = 'mpognobbkildjkofajifpdfhcoklimli';
document.addEventListener('__vct_cookie', e => {
  if (self.origin === 'null') return; // sandboxed frames have no cookies
  chrome.runtime.sendMessage(MOD, { from: 'page', cookie: String(e.detail) }).catch(() => {});
});
document.addEventListener('__vct_settle', async ({ detail }) => {
  try { await chrome.runtime.sendMessage(MOD, { from: 'settle' }); } catch {}
  document.dispatchEvent(new CustomEvent('__vct_settled', { detail }));
});
