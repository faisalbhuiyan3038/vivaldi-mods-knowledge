# Compact Tabs

Shorter tabs with less space between them: 30px tabs become 24px in a horizontal bar, and vertical rows shrink to 80%.

| | |
|---|---|
| **Type** | CSS |
| **Category** | Tabs |
| **Compare** | [before](before.png), [after](after.png) |
| **Tested on** | Vivaldi 8.3.4191.52, Windows 11 (top and left tab bars, injected live) |
| **Author** | [faisalbhuiyan3038](https://github.com/faisalbhuiyan3038) |
| **Upstream** | Idea from the Firefox mod `compact-tabs` (aris-t2); the CSS is new |

![Compact Tabs](screenshot.png)

## Install

Switch on **Compact Tabs** in the [Vivaldi Mods installer](../../../README.md#install-mods), press **Apply** and restart Vivaldi.

### By hand

1. Open `vivaldi://experiments` and turn on **Allow for using CSS modifications**.
2. Put `CompactTabs.css` in your CSS mods folder, then pick that folder in **Settings → Appearance → Custom UI Modifications**.
3. Restart Vivaldi.

The [patcher](../../../tools/patcher/README.md) can also bundle CSS: put the file in its `css/` folder.

## Options

The `24px` and `0.8` values in the CSS.

## Known issues

- Not checked with tab stacks (two-level or accordion), pinned tabs, or a bottom or right tab bar.
- Together with Halo or Prism (which restyle tabs) it is untested.
