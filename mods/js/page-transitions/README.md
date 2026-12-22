# Page Transitions

WinUI 3 style page transitions: a new page rises into place, Back slides it in from the left and Forward from the right.

| | |
|---|---|
| **Type** | JS mod |
| **Category** | Pages and media |
| **Tested on** | Vivaldi 8.3.4191.52, Windows 11 (`test-page-transitions.mjs`) |
| **Author** | [faisalbhuiyan3038](https://github.com/faisalbhuiyan3038) |
| **Optional** | [mod-config](../mod-config/README.md), to pick the style |
| **Upstream** | Port of the Firefox mods `firefox-page-transitions` and `firefox-connected-page-transitions` in faisalbhuiyan3038's own Firefox repo `firefox-mods-knowledge` |

![Page Transitions](screenshot.png)

## Install

Switch on **Page Transitions** in the [Vivaldi Mods installer](../../../README.md#install-mods), press **Apply** and restart Vivaldi.

### By hand

1. Copy `PageTransitions.js` into the [patcher](../../../tools/patcher/README.md)'s `js/` folder.
2. Run `python tools/patcher/vivaldi_patcher.py patch` and restart Vivaldi.

## Options

*Style* in **Settings → Appearance → Mod Config**, panel *Page Transitions* (needs [mod-config](../mod-config/README.md); restart Vivaldi after a change): `entrance` (default) or `connected`, where a snapshot of the old page also slides out.

## Known issues

- Switching tabs isn't animated; use [tab-switch-transition](../../css/tab-switch-transition/README.md) for that.
- The animation starts when the navigation commits, so a slow page can finish sliding in before it has painted.
- `connected` skips the old page when its snapshot isn't ready within 120 ms. Its snapshot step is tested on its own, not through a real navigation.
- Does nothing with reduced motion on.
