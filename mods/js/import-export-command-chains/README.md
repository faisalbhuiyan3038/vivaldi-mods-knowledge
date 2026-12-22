# Import/Export Command Chains

Adds Import, Export and Copy to **Settings → Quick Commands → Command Chains**, so chains can be shared as JSON. Pairs with the chains in [mods/command-chains](../../command-chains/).

| | |
|---|---|
| **Type** | JS mod |
| **Category** | Tools |
| **Tested on** | Vivaldi 8.3.4191.52, Windows 11 (live in the harness: buttons appear, also after leaving Command Chains and coming back; importing `restart-browser.json` adds the chain) |
| **Author** | Tam710562 |

![Import/Export Command Chains](screenshot.png)

## Install

Switch on **Import/Export Command Chains** in the [Vivaldi Mods installer](../../../README.md#install-mods), press **Apply** and restart Vivaldi.

### By hand

With the [patcher](../../../tools/patcher/README.md):

1. Copy `import-export-command-chains.js` into the patcher's mods folder (`.js` into `tools/patcher/js/`).
2. Run `python tools/patcher/vivaldi_patcher.py patch`.
3. Restart Vivaldi. Run the patcher again after every Vivaldi update.

Doing it by hand or with a mod manager is covered in [docs/getting-started/js-mods.md](../../../docs/getting-started/js-mods.md).

## Use

The **Import** and **Export** buttons sit in the toolbar under the chain list, next to + and −.

- **Import:** paste a chain's JSON or pick a `.json` file, check it with **Preview**, then press **Import**. The chain shows up in the list at once.
- **Export / Copy:** pick chains (with *Check all* / *Uncheck all*) and save them as a file or copy the JSON.

## Changes

- **2026-12:** the buttons never appeared on Vivaldi 8.3. The mod looked for Settings by its old address (`chrome-extension://…/settings.html?path=qc`), but 8.3 opens it as `vivaldi://settings/qc` and draws it inside the browser window, and the start-up code then failed on a Settings menu item that didn't exist yet. It now watches for the Command Chains editor itself, so the buttons appear however and whenever Settings is opened.
