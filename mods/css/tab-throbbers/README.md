# Tab Throbbers

Swaps the tab loading spinner for a classic throbber. Pick **one** file: `Chrome`, `Blue`, `BlueFx56`, `Green`, `GreyClassic` or `OrangeUbuntu`.

| | |
|---|---|
| **Type** | CSS |
| **Category** | Tabs |
| **Compare** | [before](before.png), [after](after.png) |
| **Tested on** | Vivaldi 8.3.4191.52, Windows 11 (every file applied to a loading tab) |
| **Author** | [aris-t2/customcssforfx](https://github.com/aris-t2/customcssforfx) (throbber art, except `Chrome`); ported by [faisalbhuiyan3038](https://github.com/faisalbhuiyan3038) |
| **Upstream** | `mods/css/tab-throbbers` in faisalbhuiyan3038's own Firefox repo `firefox-mods-knowledge` |

![Tab Throbbers](screenshot.png)

## Install

Switch on **Tab Throbbers** in the [Vivaldi Mods installer](../../../README.md#install-mods), press **Apply** and restart Vivaldi. Pick one of the styles under **Style**.

### By hand

1. Open `vivaldi://experiments` and turn on **Allow for using CSS modifications**.
2. Put one `TabThrobber*.css` file in your CSS mods folder, then pick that folder in **Settings → Appearance → Custom UI Modifications**.
3. Restart Vivaldi.

The [patcher](../../../tools/patcher/README.md) can also bundle CSS: put the file in its `css/` folder.

## Set up

Set **Settings → Tabs → loading indicator** to **Spinner** (pref `vivaldi.tabs.page_load_info`). With the other indicators there is no spinner to replace.

## Known issues

- The image throbbers are animated PNGs, so they keep moving with reduced motion on.
