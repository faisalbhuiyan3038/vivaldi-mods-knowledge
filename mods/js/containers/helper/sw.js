// Containers Helper: holds the per-tab header rules, which Vivaldi's own UI isn't allowed to set, and the page
// menu. Everything is decided by the Containers mod; without it this does nothing.
const VIVALDI = 'mpognobbkildjkofajifpdfhcoklimli';
const dnr = chrome.declarativeNetRequest;

// Session rules die with the browser, so at the next start restored container tabs would load as ordinary tabs until
// the mod is up. This rule outlives the browser and stops their sites until then; the mod's session rules lift it.
const setGuard = hosts => dnr.updateDynamicRules({ removeRuleIds: [1], addRules: hosts.length
  ? [{ id: 1, priority: 1, condition: { requestDomains: hosts, resourceTypes: ['main_frame'] }, action: { type: 'block' } }] : [] });
// No mod after 15 s (a Vivaldi update removes mods): never leave sites blocked.
chrome.runtime.onStartup.addListener(() => setTimeout(async () => { if (!(await dnr.getSessionRules()).length) setGuard([]); }, 15000));

let menuDone = Promise.resolve();
const calls = {
  // {reset} drops every old rule first. Resolves only once Vivaldi enforces the new ones.
  async rules({ reset, remove = [], add = [], guard }) {
    const removeRuleIds = reset ? (await dnr.getSessionRules()).map(r => r.id) : remove;
    await dnr.updateSessionRules({ removeRuleIds, addRules: add });
    if (guard) await setGuard(guard);
  },
  // Rules live until the browser closes, so none means the browser has just started.
  hello: async () => ({ version: chrome.runtime.getManifest().version, rules: (await dnr.getSessionRules()).length,
    guard: (await dnr.getDynamicRules())[0]?.condition.requestDomains || [] }),
  // One at a time: two at once would both clear the menu, then both add the same items.
  menu: m => (menuDone = menuDone.catch(() => {}).then(() => buildMenu(m))),
};
async function buildMenu({ title, items }) {
  await chrome.contextMenus.removeAll();
  if (!items.length) return;
  chrome.contextMenus.create({ id: 'root', title, contexts: ['link'], targetUrlPatterns: ['http://*/*', 'https://*/*'] });
  for (const i of items) chrome.contextMenus.create({ id: 'c:' + i.id, parentId: 'root', title: i.title.replace(/&/g, '&&'), contexts: ['link'], targetUrlPatterns: ['http://*/*', 'https://*/*'] });
}
chrome.runtime.onMessageExternal.addListener((m, sender, reply) => {
  if (sender.id !== VIVALDI || !Object.hasOwn(calls, m?.call)) return;
  Promise.resolve(calls[m.call](m)).then(value => reply({ ok: true, value }), e => reply({ ok: false, error: String(e?.message || e) }));
  return true;
});
chrome.contextMenus.onClicked.addListener((info, tab) => {
  chrome.runtime.sendMessage(VIVALDI, { from: 'menu', id: String(info.menuItemId).slice(2), url: info.linkUrl, tabId: tab?.id, windowId: tab?.windowId }).catch(() => {});
});
