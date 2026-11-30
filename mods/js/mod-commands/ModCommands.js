// ModCommands (library): mods add their own commands to Vivaldi's Quick Commands, and optionally a toolbar
// button you can move like any other.
//
// Each command becomes a Command Chain with one 0 ms Delay step, so running the chain does nothing by itself.
// Vivaldi then lists it in Quick Commands and can put it on any toolbar. This library runs the mod's
// function when that toolbar button is clicked or that Quick Commands entry is chosen (click or Enter).
//
// Use from any mod, in any load order:
//   (window.ModCommandsQueue ||= []).push({ id: 'tabOverview', label: 'Tab Overview', run: () => …,
//     toolbar: true,              // first run only: put a button on the address bar toolbar
//     icon: '<svg …>…</svg>' });  // optional: a 28×28 icon for that button (drawn in the text color)
(() => {
  'use strict';

  if (window.ModCommands) return;
  const DELAY = '2eb81004-6703-46db-9933-6afcfde924e4'; // Vivaldi's "Delay" chain command
  const CHAINS = 'vivaldi.chained_commands.command_list', TOOLBAR = 'vivaldi.toolbars.navigation';
  const commands = new Map(); // chain key -> { label, run }
  const byName = key => `COMMAND_${key}`;
  const keyOf = id => `mod_${String(id).replace(/[^\w]/g, '_')}`;
  const getPref = path => new Promise(res => vivaldi.prefs.get(path, v => res(Array.isArray(v) ? v : v?.value ?? [])));

  // Prefs writes are read-modify-write, so run them one at a time.
  let chain = Promise.resolve();
  const serial = fn => (chain = chain.then(fn, fn));

  const style = document.createElement('style');
  style.id = 'mod-commands-icons';
  document.head.append(style);
  const iconRule = (key, svg) => {
    const url = `url("data:image/svg+xml,${encodeURIComponent(svg.replace(/currentColor/g, 'black'))}")`;
    return `.ToolbarButton-Button[data-name="${byName(key)}"] .button-icon svg { display: none; }
      .ToolbarButton-Button[data-name="${byName(key)}"] .button-icon::before { content: ""; display: block; width: 28px; height: 28px;
        background: currentColor; -webkit-mask: ${url} center / 28px no-repeat; }`;
  };

  const register = cmd => {
    const key = keyOf(cmd.id);
    commands.set(key, { label: cmd.label, run: cmd.run });
    if (cmd.icon) style.textContent += iconRule(key, cmd.icon);
    return serial(async () => {
      const chains = await getPref(CHAINS);
      let changed = false;
      const mine = chains.find(c => c.key === key);
      if (!mine) {
        chains.push({ category: 'CATEGORY_COMMAND_CHAIN', key, name: byName(key), label: cmd.label, chain: [{ key: DELAY, defaultValue: 1000, param: 0 }] });
        changed = true;
      }
      if (changed) vivaldi.prefs.set({ path: CHAINS, value: chains });
      // The toolbar button is added once per profile: if you remove it later, it stays removed.
      if (!cmd.toolbar) return;
      const flag = `modCommandsToolbar_${key}`;
      if ((await chrome.storage.local.get(flag))[flag]) return;
      const bar = await getPref(TOOLBAR);
      if (!bar.includes(byName(key))) {
        const at = bar.indexOf('AddressField');
        bar.splice(at < 0 ? bar.length : at + 1, 0, byName(key));
        vivaldi.prefs.set({ path: TOOLBAR, value: bar });
      }
      await chrome.storage.local.set({ [flag]: true });
    });
  };

  // Quick Commands closes and hands focus back to the page after running the chain, so run just after.
  const runSoon = c => setTimeout(() => { try { c.run(); } catch (e) { console.error('[ModCommands]', e); } }, 120);
  const fromItem = item => {
    if (!item || item.querySelector('.quick-command-url, img.quick-command-favicon')) return null; // a page or bookmark
    const text = item.querySelector('.quick-command-title')?.textContent.trim();
    return [...commands.values()].find(c => c.label === text) || null;
  };
  document.addEventListener('click', e => {
    const btn = e.target.closest?.('.ToolbarButton-Button[data-name^="COMMAND_mod_"]');
    if (btn) {
      const c = commands.get(btn.dataset.name.slice('COMMAND_'.length));
      if (c) c.run();
      return;
    }
    const c = fromItem(e.target.closest?.('.quick-command-container .quick-command'));
    if (c) runSoon(c);
  }, true);
  document.addEventListener('keydown', e => {
    if (e.key !== 'Enter' || e.altKey || e.ctrlKey || e.shiftKey) return;
    const c = fromItem(document.querySelector('.quick-command-container .quick-command[data-selected]'));
    if (c) runSoon(c);
  }, true);

  // What this library needs, for Mod Doctor (mods/js/mod-doctor) to check after an update.
  (window.ModDoctorQueue ||= []).push({ mod: 'ModCommands', apis: ['vivaldi.prefs.get', 'vivaldi.prefs.set'] });

  // Commands queued by mods that loaded first, then anything pushed later.
  const queue = window.ModCommandsQueue || [];
  window.ModCommands = { register, list: () => [...commands].map(([key, c]) => ({ key, label: c.label })) };
  window.ModCommandsQueue = { push: (...cmds) => cmds.forEach(register) };
  queue.forEach(register);
})();
