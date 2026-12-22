# ModCommands (library)

Lets mods add their own commands to Vivaldi's **Quick Commands** (F2), and optionally a toolbar button you can move, hide or put on another toolbar like any built-in one.

| | |
|---|---|
| **Type** | JS mod (library) |
| **Tested on** | Vivaldi 8.3.4191.47, Windows 11 (live, `test-mod-commands.mjs` through `tools/harness`) |
| **Author** | [faisalbhuiyan3038](https://github.com/faisalbhuiyan3038) |
| **Used by** | [tab-overview](../tab-overview/README.md), [adaptive-accent](../adaptive-accent/README.md), [auto-stack](../auto-stack/README.md), [extension-toggles](../extension-toggles/README.md), [tab-shelf](../tab-shelf/README.md) |

![ModCommands](screenshot.png)

## Install

The [Vivaldi Mods installer](../../../README.md#install-mods) adds ModCommands when a mod you switch on needs it. You can also switch it on yourself under **Helpers**.

### By hand

Copy `ModCommands.js` into the patcher's `js/` folder with the mods that use it, run `python tools/patcher/vivaldi_patcher.py patch`, and restart Vivaldi.

## For mod authors

Push a command onto the queue. It works whether your mod loads before or after this library:

```js
(window.ModCommandsQueue ||= []).push({
  id: 'tabOverview',          // stable id; becomes the chain key mod_tabOverview
  label: 'Tab Overview',      // shown in Quick Commands and as the button's tooltip
  run: () => toggle(),        // what to do
  toolbar: true,              // optional: on first run, add a button to the address bar toolbar
  icon: '<svg …>…</svg>',     // optional: 28×28 icon for that button, drawn in the toolbar's text color
});
```

`window.ModCommands.list()` returns what's registered.

## How it works

- **The chain.** Each command becomes a **Command Chain** with a single 0 ms Delay step, so running the chain does nothing by itself. Because it's a real chain:
  - Vivaldi lists it in Quick Commands.
  - It shows up in the toolbar editor (right-click a toolbar → **Customize Toolbar**), so you can put it anywhere.
- **Running the mod's function.** The library listens for a click on that toolbar button (`data-name="COMMAND_mod_<id>"`), and for a click or Enter on its Quick Commands entry. When Quick Commands closes, Vivaldi hands focus back to the page, so the function runs about 120 ms later.
- **Icon.** It's set in CSS, as a mask on the button. That survives Vivaldi re-rendering the toolbar.
- **Once per profile.** The toolbar button is added only once (a flag in `chrome.storage.local`). If you remove it, it stays removed. The chain itself is re-created if missing, so the Quick Commands entry is always there while the mod is installed.

## Test

With the harness Vivaldi running (`node tools/harness/vh.mjs launch`):

```
node mods/js/mod-commands/test-mod-commands.mjs
```

The test loads Tab Overview *before* the library, to check the queue. It then checks the chain and the button, that the button opens the overview, and both Quick Commands paths (click and Enter). Quick Commands is opened with a temporary toolbar chain clicked over CDP, so there are no OS key presses.

## Known issues

- A keyboard shortcut or mouse gesture assigned to one of these chains in Settings runs only the no-op chain, not the mod's function. Vivaldi gives the UI no event for a chain running.
- Uninstalling a mod leaves its chain behind. It does nothing; delete it in **Settings → Quick Commands → Command Chains**.
- If you rename the chain, its Quick Commands entry stops working, because the entry is matched by its label. The toolbar button keeps working.
