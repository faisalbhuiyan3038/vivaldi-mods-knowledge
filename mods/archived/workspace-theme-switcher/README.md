# Workspace Theme Switcher

Applies a different theme for each workspace.

> **Deprecated:** while Vivaldi's theme schedule is on (the default: follow the OS light/dark mode) the theme it sets never shows, and its settings live in the shared ModConfig file (edited in the *Workspace Theme* panel of [mod-config](../../js/mod-config/README.md)). Use [workspace-themes](../../js/workspace-themes/README.md) instead.

| | |
|---|---|
| **Type** | JS mod |
| **Tested on** | Not recorded yet. Add your Vivaldi version in a PR. |
| **Author** | PaRr0tBoY |
| **Upstream** | [PaRr0tBoY/Awesome-Vivaldi](https://github.com/PaRr0tBoY/Awesome-Vivaldi) |
| **Requires** | [vivid-toast](../../js/vivid-toast/README.md); [mod-config](../../js/mod-config/README.md) to set the workspace → theme map |

## Install

JS mods are injected into Vivaldi's `window.html`. The easiest way is the repo's [one-time patcher](../../../tools/patcher/README.md):

1. Copy `WorkspaceThemeSwitcher.js` into the patcher's mods folder (`.js` into `tools/patcher/js/`).
2. Run `python tools/patcher/vivaldi_patcher.py patch`.
3. Restart Vivaldi. Run the patcher again after every Vivaldi update.

Doing it by hand or with a mod manager is covered in [docs/getting-started/js-mods.md](../../../docs/getting-started/js-mods.md).
