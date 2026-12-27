// Container Windows: a separate window for each login, each one a Vivaldi profile of its own, opened from the tab
// menu and able to take tabs over from other windows. For containers inside one window see the Containers mod.
//
// Profiles can't message each other, but every profile can read all profile names. So a container window writes its
// window id, in zero-width characters, at the end of its own profile's name, and others hand it a page through that.
(() => {
  'use strict';
  const VM = window.VividMenu, R = vivaldi.runtimePrivate;
  if (!VM) return console.warn('[ContainerWindows] VividMenu must load first');
  if (chrome.extension.inIncognitoContext || window.ContainerWindows) return;

  // name + one or two word joiners (switched on every update, so a reader sees that it is current) + window id in bits
  const NAME = /^(.*?)(\u2060{1,2})([\u200b\u200c]*)$/s;
  const call = (fn, ...args) => new Promise((ok, bad) => R[fn](...args, v => (chrome.runtime.lastError ? bad(new Error(chrome.runtime.lastError.message)) : ok(v))));
  const wait = ms => new Promise(r => setTimeout(r, ms));
  const urlOf = t => t.pendingUrl || t.url || '';
  const parse = p => { const m = NAME.exec(p.name); return m && { path: p.path, active: p.active, raw: p.name, name: m[1], flip: m[2].length, avatar: p.imageIndex, windowId: parseInt(m[3].replace(/\u200b/g, '0').replace(/\u200c/g, '1'), 2) || 0 }; };
  const all = async () => (await call('getUserProfiles')).map(parse).filter(Boolean);

  async function publish() {
    const me = (await all()).find(c => c.active);
    if (!me) return;
    const bits = VM.windowId.toString(2).replace(/0/g, '\u200b').replace(/1/g, '\u200c');
    await call('updateActiveProfile', me.name + '\u2060'.repeat(3 - me.flip) + bits, me.avatar);
  }

  // Opens or focuses a container's window and resolves with the window id it reports.
  async function show(path) {
    const before = (await all()).find(c => c.path === path);
    if (!before) throw new Error('that container is gone');
    await call('openNamedProfile', path);
    for (let i = 0; i < 40; i++) {
      await wait(150);
      const now = (await all()).find(c => c.path === path);
      if (now?.windowId && now.raw !== before.raw) return now.windowId;
    }
    return before.windowId; // was open and already in front, so it had nothing new to say
  }
  // Opens web pages in that window. The hidden <webview windowId> must be short-lived: Vivaldi crashes if the other
  // window closes while its page is shown here.
  async function hand(urls, windowId) {
    const w = Object.assign(document.createElement('webview'), { src: 'about:blank' });
    w.setAttribute('windowId', windowId);
    w.style.cssText = 'position:fixed;left:-9px;top:0;width:1px;height:1px';
    const loaded = new Promise(r => w.addEventListener('loadstop', r, { once: true }));
    document.body.append(w);
    try {
      await Promise.race([loaded, wait(3000)]);
      await new Promise((ok, bad) => w.executeScript({ code: `for (const u of ${JSON.stringify(urls)}) window.open(u, '_blank', 'noopener'); 1` }, r => (r ? ok() : bad(new Error('the container window did not take the page')))));
      await wait(150);
    } finally { w.remove(); }
  }
  async function create() {
    const name = await VM.pick({ placeholder: 'Name of the new container window', items: [], freeText: t => ({ label: `Create “${t}”`, value: t }) });
    if (!name) return null;
    const had = new Set((await call('getUserProfiles')).map(p => p.path));
    await call('createProfile', name.replace(/[\u2060\u200b\u200c]/g, '') + '\u2060', Math.floor(Math.random() * 26), false);
    for (let i = 0; i < 60; i++) { await wait(200); const c = (await all()).find(x => !had.has(x.path)); if (c?.windowId) return c; }
    throw new Error('the new window did not report back. Is this mod on for every profile?');
  }
  const run = fn => async () => { try { await fn(); } catch (e) { console.error('[ContainerWindows]', e); VM.toast('Container Windows: ' + e.message); } };
  // Tabs move only once the other window has taken their pages.
  const send = (tabs, path) => run(async () => {
    const id = path ? await show(path) : (await create())?.windowId;
    if (!id) return;
    await hand(tabs.map(urlOf), id);
    await chrome.tabs.remove(tabs.map(t => t.id));
  });

  VM.add('tab', async ctx => {
    const ids = ctx.tabIds || [];
    const tabs = (await chrome.tabs.query({ windowId: VM.windowId })).filter(t => ids.includes(t.id) && /^https?:/.test(urlOf(t)));
    if (!tabs.length) return [];
    return [{ label: 'Move to Container Window', items: [
      ...(await all()).filter(c => !c.active).map(c => ({ label: c.name, run: send(tabs, c.path) })),
      { label: 'New container window…', run: send(tabs) }] }];
  });
  const menu = run(async () => {
    const list = (await all()).filter(c => !c.active);
    const v = await VM.pick({ placeholder: 'Open a container window', items: [
      ...list.map(c => ({ label: c.name, value: ['open', c] })), { label: 'New container window…', value: ['new'] },
      ...(list.length ? [{ label: 'Delete', header: true }, ...list.map(c => ({ label: `Delete ${c.name}…`, value: ['delete', c] }))] : [])] });
    if (v?.[0] === 'open') await call('openNamedProfile', v[1].path);
    if (v?.[0] === 'new') await create();
    if (v?.[0] !== 'delete') return;
    const yes = await VM.pick({ placeholder: `Delete ${v[1].name} with its tabs, logins, bookmarks and history? This can't be undone`, items: [{ label: 'Cancel', value: null }, { label: 'Delete everything in it', value: 'yes' }] });
    if (yes) await call('deleteProfile', v[1].path);
  });
  (window.ModCommandsQueue ||= []).push({ id: 'container-windows', label: 'Container windows', toolbar: true, run: menu,
    icon: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 28 28" fill="none" stroke="currentColor" stroke-width="1.6"><path d="M10.5 10V7.5h11v9H18"/><rect x="6.5" y="11.5" width="11" height="9" rx="1"/><path d="M6.5 14.2h11"/></svg>' });
  (window.ModDoctorQueue ||= []).push({ mod: 'Container Windows', apis: ['getUserProfiles', 'createProfile', 'openNamedProfile', 'updateActiveProfile', 'deleteProfile'].map(a => 'vivaldi.runtimePrivate.' + a) });

  chrome.windows.onFocusChanged.addListener(id => { if (id === VM.windowId) publish().catch(console.error); });
  publish().catch(e => console.error('[ContainerWindows]', e));
  window.ContainerWindows = { all, show, menu };
})();
