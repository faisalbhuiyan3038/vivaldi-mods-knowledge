# Monochrome Icons

Web panel icons turn monochrome to match the theme colors.

| | |
|---|---|
| **Type** | JS mod |
| **Category** | Look |
| **Tested on** | Not recorded yet. Add your Vivaldi version in a PR. |
| **Author** | luetage, AltCode |
| **Upstream** | [PaRr0tBoY/Awesome-Vivaldi](https://github.com/PaRr0tBoY/Awesome-Vivaldi) |

![Monochrome Icons](screenshot.png)

## Install

JS mods are injected into Vivaldi's `window.html`. The easiest way is the repo's [one-time patcher](../../../tools/patcher/README.md):

1. Copy `MonochromeIcons.js` into the patcher's mods folder (`.js` into `tools/patcher/js/`).
2. Run `python tools/patcher/vivaldi_patcher.py patch`.
3. Restart Vivaldi. Run the patcher again after every Vivaldi update.

Doing it by hand or with a mod manager is covered in [docs/getting-started/js-mods.md](../../../docs/getting-started/js-mods.md).
