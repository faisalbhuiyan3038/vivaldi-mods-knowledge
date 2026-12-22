# Interactive Main Bar Icons

Main bar and extension toolbar icons grow and glow when you point at them, and drop back to normal size while you press them.

| | |
|---|---|
| **Type** | CSS |
| **Category** | Look |
| **Compare** | [before](before.png), [after](after.png) |
| **Tested on** | Not recorded yet. Add your Vivaldi version in a PR. |
| **Author** | Unknown (please add) |

![Interactive Main Bar Icons](screenshot.png)

## Install

Switch on **Interactive Main Bar Icons** in the [Vivaldi Mods installer](../../../README.md#install-mods), press **Apply** and restart Vivaldi.

### By hand

1. Open `vivaldi://experiments` and turn on **Allow for using CSS modifications**.
2. Put `mod-interactive-mainbar-icons.css` in your CSS mods folder, then pick that folder in **Settings → Appearance → Custom UI Modifications**.
3. Restart Vivaldi.

The [patcher](../../../tools/patcher/README.md) can also bundle CSS: put the file in its `css/` folder.

## Set up

Halo and Prism restyle toolbar buttons themselves; turn this mod off with either of them. With *reduce motion* on in the OS, the animations are off.
