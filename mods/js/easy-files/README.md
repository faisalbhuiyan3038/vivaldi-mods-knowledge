# Easy Files

When a web page asks you to upload a file, pick it straight from your clipboard or your recent downloads instead of browsing for it.

| | |
|---|---|
| **Type** | JS mod |
| **Category** | Pages and media |
| **Tested on** | Vivaldi 8.3.4191.52, Windows 11 (live in the harness: the dialog with clipboard and download previews) |
| **Author** | Tam710562 |
| **Upstream** | [PaRr0tBoY/Awesome-Vivaldi](https://github.com/PaRr0tBoY/Awesome-Vivaldi) |

![Easy Files](screenshot.png)

## Install

Switch on **Easy Files** in the [Vivaldi Mods installer](../../../README.md#install-mods), press **Apply** and restart Vivaldi.

### By hand

With the [patcher](../../../tools/patcher/README.md):

1. Copy `EasyFiles.js` into the patcher's mods folder (`.js` into `tools/patcher/js/`).
2. Run `python tools/patcher/vivaldi_patcher.py patch`.
3. Restart Vivaldi. Run the patcher again after every Vivaldi update.

Doing it by hand or with a mod manager is covered in [docs/getting-started/js-mods.md](../../../docs/getting-started/js-mods.md).

## Use

Click a page's upload button (any `<input type="file">`, except folder uploads). Instead of the system file dialog, a small Vivaldi dialog opens with:

- **Clipboard:** copied images and files, up to 5 MB each.
- **Downloads:** your finished downloads, newest first, with a preview for images, filtered to the file types the page accepts. Programs (`.exe`) are left out.
- **Choose a File...:** opens the normal system dialog.

Pasting a file into the page works as before.

## Changes

- **2026-12:** downloaded images never got a preview: the mod compared file types against `Image/png`, `Image/jpeg` and so on, but browsers report them in lower case (`image/png`). It now compares in lower case, so downloaded images show a thumbnail instead of a generic file icon.
