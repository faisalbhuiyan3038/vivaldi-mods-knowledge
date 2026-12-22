# Remove Clutter

Hides scrollbars in the vertical tab bar and the workspace list, the tab bar's lock button, and the main bar's *update available* button.

| | |
|---|---|
| **Type** | CSS |
| **Category** | Look |
| **Compare** | [before](before.png), [after](after.png) |
| **Tested on** | Not recorded yet. Add your Vivaldi version in a PR. |
| **Author** | PaRr0tBoY |
| **Upstream** | [PaRr0tBoY/Awesome-Vivaldi](https://github.com/PaRr0tBoY/Awesome-Vivaldi) |

![Remove Clutter](screenshot.png)

## Install

Switch on **Remove Clutter** in the [Vivaldi Mods installer](../../../README.md#install-mods), press **Apply** and restart Vivaldi.

### By hand

1. Open `vivaldi://experiments` and turn on **Allow for using CSS modifications**.
2. Put `RemoveClutter.css` in your CSS mods folder, then pick that folder in **Settings → Appearance → Custom UI Modifications**.
3. Restart Vivaldi.

The [patcher](../../../tools/patcher/README.md) can also bundle CSS: put the file in its `css/` folder.

## Known issues

- With this mod on, Vivaldi's *update available* button in the main bar never shows, so you won't see that an update is ready. Check **Help → Check for Updates** now and then, or remove the `.toolbar.toolbar-mainbar.toolbar-required.update` rule from the file.
