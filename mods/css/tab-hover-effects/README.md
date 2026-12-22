# Tab Hover Effects

A hovered tab gets a soft white outline and its icon zooms in. Works with the tab bar in any position.

| | |
|---|---|
| **Type** | CSS |
| **Category** | Tabs |
| **Compare** | [before](before.png), [after](after.png) |
| **Tested on** | Not recorded yet. Add your Vivaldi version in a PR. |
| **Author** | Unknown (please add) |

![Tab Hover Effects](screenshot.png)

## Install

Switch on **Tab Hover Effects** in the [Vivaldi Mods installer](../../../README.md#install-mods), press **Apply** and restart Vivaldi.

### By hand

1. Open `vivaldi://experiments` and turn on **Allow for using CSS modifications**.
2. Put `mod-tab-hover-effects.css` in your CSS mods folder, then pick that folder in **Settings → Appearance → Custom UI Modifications**.
3. Restart Vivaldi.

The [patcher](../../../tools/patcher/README.md) can also bundle CSS: put the file in its `css/` folder.

## Set up

Halo and Prism restyle tabs themselves; turn this mod off with either of them. With *reduce motion* on in the OS, the zoom is off.
