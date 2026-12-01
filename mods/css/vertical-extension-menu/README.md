# Vertical Extension Menu

The extensions dropdown becomes a clean vertical list.

| | |
|---|---|
| **Type** | CSS |
| **Tested on** | Vivaldi 8.3.4191.47, Windows 11 |
| **Author** | PaRr0tBoY |
| **Upstream** | [PaRr0tBoY/Awesome-Vivaldi](https://github.com/PaRr0tBoY/Awesome-Vivaldi) |

Pairs with [extension-toggles](../../js/extension-toggles/README.md), which adds on/off switches and site access to the same list.

## Changes since upstream

- The popup lines its right edge up with the button. Vivaldi places it for its own narrow icon grid, so the 280 px list used to stick out past the right edge of the window.
- The badge position rule only touches extension buttons in the popup. It used to move every toolbar button's badge.

## Install

1. Open `vivaldi://experiments` and turn on **Allow for using CSS modifications**.
2. Put `Extensions.css` in your CSS mods folder, then pick that folder in **Settings → Appearance → Custom UI Modifications**.
3. Restart Vivaldi.

The [patcher](../../../tools/patcher/README.md) can also bundle CSS: put the file in its `css/` folder.
