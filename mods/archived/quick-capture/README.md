# Quick Capture

Capture the hovered element to the clipboard or a file, or use Vivaldi's screenshot selection. `VividQC.css` styles it Arc-like.

| | |
|---|---|
| **Type** | JS mod + CSS |
| **Tested on** | Not recorded yet. Add your Vivaldi version in a PR. |
| **Author** | Tam710562, maubg, PaRr0tBoY |
| **Upstream** | [PaRr0tBoY/Awesome-Vivaldi](https://github.com/PaRr0tBoY/Awesome-Vivaldi) |
| **Requires** | [vivid-toast](../../js/vivid-toast/README.md); [mod-config](../../js/mod-config/README.md) for its options (mode, format, quality, save path) |

## Install

JS mods are injected into Vivaldi's `window.html`. The easiest way is the repo's [one-time patcher](../../../tools/patcher/README.md):

1. Copy `QuickCapture.js` and `VividQC.css` into the patcher's mods folder (`.js` into `tools/patcher/js/`, `.css` into `tools/patcher/css/`).
2. Run `python tools/patcher/vivaldi_patcher.py patch`.
3. Restart Vivaldi. Run the patcher again after every Vivaldi update.

Doing it by hand or with a mod manager is covered in [docs/getting-started/js-mods.md](../../../docs/getting-started/js-mods.md).
