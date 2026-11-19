# Colorful Loading Bar

An animated, colorful progress bar at the top of the window while pages load.

| | |
|---|---|
| **Type** | JS mod |
| **Tested on** | Not recorded yet. Add your Vivaldi version in a PR. |
| **Author** | Unknown (please add) |

## Install

JS mods are injected into Vivaldi's `window.html`. The easiest way is the repo's [one-time patcher](../../../tools/patcher/README.md):

1. Copy `colorful-loading-bar.js` into the patcher's mods folder (`.js` into `tools/patcher/js/`).
2. Run `python tools/patcher/vivaldi_patcher.py patch`.
3. Restart Vivaldi. Run the patcher again after every Vivaldi update.

Doing it by hand or with a mod manager is covered in [docs/getting-started/js-mods.md](../../../docs/getting-started/js-mods.md).
