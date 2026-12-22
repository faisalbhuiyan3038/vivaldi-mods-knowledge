# Status Panel Under Cursor

Hovered links show just below the pointer instead of in the bottom-left corner. Loading status stays in the corner. Leave this mod out to keep links in the corner too.

| | |
|---|---|
| **Type** | JS mod |
| **Category** | Bars and panels |
| **Tested on** | Vivaldi 8.3.4191.52, Windows 11 (`test-status-panel-under-cursor.mjs`) |
| **Author** | [faisalbhuiyan3038](https://github.com/faisalbhuiyan3038) (idea: Lockframe's Firefox mod `status-panel-under-cursor`) |
| **Requires** | [firefox-status-panel](../firefox-status-panel/README.md) |

![Status Panel Under Cursor](screenshot.png)

## Install

Switch on **Status Panel Under Cursor** in the [Vivaldi Mods installer](../../../README.md#install-mods), press **Apply** and restart Vivaldi.

### By hand

1. Copy `StatusPanelUnderCursor.js` and `firefox-status-panel.js` into the [patcher](../../../tools/patcher/README.md)'s `js/` folder.
2. Run `python tools/patcher/vivaldi_patcher.py patch` and restart Vivaldi.

## Known issues

- Links inside frames and on internal pages stay in the corner, because the pointer position can't be read there.
