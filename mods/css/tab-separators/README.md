# Tab Separators

Thin vertical lines between tabs in a horizontal tab bar, like Microsoft Edge, so a row of tabs is easy to tell apart. A line disappears next to the active, hovered or selected tab, so that tab reads as one clean shape.

| | |
|---|---|
| **Type** | CSS |
| **Category** | Tabs |
| **Compare** | [before](before.png), [after](after.png) |
| **Tested on** | Vivaldi 8.3.4191.47, Windows 11 (dark and light themes, live through `tools/harness`) |
| **Author** | [faisalbhuiyan3038](https://github.com/faisalbhuiyan3038) |

![Tab Separators](screenshot.png)

## Install

Switch on **Tab Separators** in the [Vivaldi Mods installer](../../../README.md#install-mods), press **Apply** and restart Vivaldi.

### By hand

1. Open `vivaldi://experiments` and turn on **Allow for using CSS modifications**.
2. Put `TabSeparators.css` in your CSS mods folder, then pick that folder in **Settings → Appearance → Custom UI Modifications**.
3. Restart Vivaldi.

The [patcher](../../../tools/patcher/README.md) can also bundle CSS: put the file in its `css/` folder.

## Options

CSS variables at the top of `TabSeparators.css`:

| Variable | Default | What it does |
|---|---|---|
| `--tab-sep-color` | theme text color at 28% | Line color. It follows the theme, so it works in dark and light themes. |
| `--tab-sep-height` | `50%` | Line height, as a share of the tab's height. |
| `--tab-sep-width` | `1px` | Line thickness. |

## How it works

Vivaldi positions tabs absolutely, but renders them in visual order, each in its own `<span>` inside `.tab-strip`. Each tab after the first draws its line on its left edge (`.tab-position::before`). `:has()` hides the line on both sides of a tab that is active, hovered, selected or being dragged. There are no lines between pinned tabs, which sit together as icons.

## Known issues

- Only the horizontal tab bar (top or bottom). Vertical tab bars are left alone.
