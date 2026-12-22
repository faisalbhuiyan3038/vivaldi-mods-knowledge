# Auto Hide Panel

Opens Vivaldi panels on mouse-over and can close them when focus returns to the page.

| | |
|---|---|
| **Type** | JS mod |
| **Category** | Bars and panels |
| **Tested on** | Not recorded yet. Add your Vivaldi version in a PR. |
| **Author** | MasterLeo29, mbuch, nafumofu, PaRr0tBoY |
| **Upstream** | [PaRr0tBoY/Awesome-Vivaldi](https://github.com/PaRr0tBoY/Awesome-Vivaldi) · [forum](https://forum.vivaldi.net/topic/28413/open-panels-on-mouse-over/22) |
| **Optional** | [mod-config](../mod-config/README.md), to change the options in Settings |

![Auto Hide Panel](screenshot.png)

## Install

Switch on **Auto Hide Panel** in the [Vivaldi Mods installer](../../../README.md#install-mods), press **Apply** and restart Vivaldi.

### By hand

With the [patcher](../../../tools/patcher/README.md):

1. Copy `AutoHidePanel.js` into the patcher's mods folder (`.js` into `tools/patcher/js/`).
2. Run `python tools/patcher/vivaldi_patcher.py patch`.
3. Restart Vivaldi. Run the patcher again after every Vivaldi update.

Doing it by hand or with a mod manager is covered in [docs/getting-started/js-mods.md](../../../docs/getting-started/js-mods.md).

## Options

Set them in **Settings → Appearance → Mod Config**, panel *Auto Hide Panel* (with [ModConfig](../mod-config/README.md)), or in `config` at the top of `AutoHidePanel.js`:

| Option | Default | What it does |
|---|---|---|
| `auto_close` | `true` | Close the panel when the pointer or focus goes back to the page |
| `close_fixed` | `true` | Also auto-close panels in fixed (docked) mode |
| `open_delay` | `280` ms | Hover time before a panel opens |
| `switch_delay` | `40` ms | Hover time before switching to another panel's button |
| `close_delay` | `280` ms | Delay before an overlay panel closes |
| `close_delay_fixed` | `3000` ms | Delay before a fixed panel closes |
