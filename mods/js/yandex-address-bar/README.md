# Yandex-Style Address Bar

Shows the domain prominently and the page title in the center of the address bar, like Yandex Browser.

| | |
|---|---|
| **Type** | JS mod |
| **Category** | Bars and panels |
| **Compare** | [before](before.png), [after](after.png) |
| **Tested on** | Not recorded yet. Add your Vivaldi version in a PR. |
| **Author** | Unknown: found on the Vivaldi forum (please add a link to the original post) |

![Yandex-Style Address Bar](screenshot.png)

## Install

JS mods are injected into Vivaldi's `window.html`. The easiest way is the repo's [one-time patcher](../../../tools/patcher/README.md):

1. Copy `YbAddressBar.js` into the patcher's mods folder (`.js` into `tools/patcher/js/`).
2. Run `python tools/patcher/vivaldi_patcher.py patch`.
3. Restart Vivaldi. Run the patcher again after every Vivaldi update.

Doing it by hand or with a mod manager is covered in [docs/getting-started/js-mods.md](../../../docs/getting-started/js-mods.md).
