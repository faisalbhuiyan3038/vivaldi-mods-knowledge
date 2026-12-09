# Easy Files

When a web page asks you to upload a file, pick it straight from your clipboard or your recent downloads instead of browsing for it.

| | |
|---|---|
| **Type** | JS mod |
| **Tested on** | Not recorded yet. Add your Vivaldi version in a PR. |
| **Author** | Tam710562 |
| **Upstream** | [PaRr0tBoY/Awesome-Vivaldi](https://github.com/PaRr0tBoY/Awesome-Vivaldi) |

![Easy Files](screenshot.png)

## Install

JS mods are injected into Vivaldi's `window.html`. The easiest way is the repo's [one-time patcher](../../../tools/patcher/README.md):

1. Copy `EasyFiles.js` into the patcher's mods folder (`.js` into `tools/patcher/js/`).
2. Run `python tools/patcher/vivaldi_patcher.py patch`.
3. Restart Vivaldi. Run the patcher again after every Vivaldi update.

Doing it by hand or with a mod manager is covered in [docs/getting-started/js-mods.md](../../../docs/getting-started/js-mods.md).

## Use

Click a page's upload button (any `<input type="file">`, except folder uploads). Instead of the system file dialog, a small Vivaldi dialog opens with:

- **Clipboard:** copied images and files, up to 5 MB each.
- **Downloads:** your finished downloads, newest first, filtered to the file types the page accepts. Programs (`.exe`) are left out.
- **Choose a File...:** opens the normal system dialog.

Pasting a file into the page works as before.
