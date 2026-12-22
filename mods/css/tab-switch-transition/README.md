# Tab Switch Transition

An animated transition when you switch tabs.

| | |
|---|---|
| **Type** | CSS |
| **Category** | Tabs |
| **Tested on** | Not recorded yet. Add your Vivaldi version in a PR. |
| **Author** | [faisalbhuiyan3038](https://github.com/faisalbhuiyan3038) |

![Tab Switch Transition](screenshot.png)

## Versions

Use **one** file. The original is heavy on laptops: it blurs the whole page (`filter: blur`) for half a second, which redraws the page on the GPU every frame, and keeps a full-page `backdrop-filter` overlay that blurs whenever you click inside a page. The light versions animate only `opacity` and `transform`, which the compositor moves without redrawing anything.

| File | Look | Length |
|---|---|---|
| `mod-tab-switch-transition.css` | Original: zoom + blur in | 500 ms |
| `mod-tab-switch-transition-fade.css` | Quick fade, like switching windows. Lightest | 140 ms |
| `mod-tab-switch-transition-lift.css` | Rises 8 px into place and settles, like a sheet set down | 220 ms |
| `mod-tab-switch-transition-focus.css` | Comes forward from 98%, like Android/macOS window transitions | 200 ms |

Measured on Vivaldi 8.3.4191.47 (desktop GPU, 10 switches between two Wikipedia tabs, UI frame times): the original dropped 3 frames, Focus 1, Fade and Lift none. A weaker GPU widens the gap. With *reduce motion* on in the OS, the light versions only fade or do nothing.

## Install

Switch on **Tab Switch Transition** in the [Vivaldi Mods installer](../../../README.md#install-mods), press **Apply** and restart Vivaldi. Pick one of the styles under **Style**.

### By hand

1. Open `vivaldi://experiments` and turn on **Allow for using CSS modifications**.
2. Put one of the files above in your CSS mods folder, then pick that folder in **Settings → Appearance → Custom UI Modifications**.
3. Restart Vivaldi.

The [patcher](../../../tools/patcher/README.md) can also bundle CSS: put the file in its `css/` folder.
