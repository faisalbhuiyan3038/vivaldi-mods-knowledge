# Tab Heat

Tabs fade gradually the longer you haven't looked at them, so the tabs you actually use stand out in a crowded tab bar. Hover a tab and it lights up, with how long ago you last used it (`2h`, `3d`) next to its close button.

| | |
|---|---|
| **Type** | JS mod |
| **Category** | Tabs |
| **Compare** | [before](before.png), [after](after.png) |
| **Tested on** | Vivaldi 8.3.4191.47, Windows 11 (live, `test-tab-heat.mjs` through `tools/harness`) |
| **Author** | [faisalbhuiyan3038](https://github.com/faisalbhuiyan3038) |

![Tab Heat](screenshot.png)

## What it does

| Last used | Icon and title |
|---|---|
| under 15 minutes | full |
| under 1 hour | 85% |
| under 6 hours | 72% |
| under 1 day | 60% |
| older | 48%, with the favicon desaturated |

- **Never faded:** the active tab, pinned tabs and tabs playing sound.
- **Counts as used:** a tab you just switched away from, or one that just stopped playing.
- **Pairs with** [tab-shelf](../tab-shelf/README.md): Tab Heat shows what's going cold, and tab-shelf archives it.

## Install

Switch on **Tab Heat** in the [Vivaldi Mods installer](../../../README.md#install-mods), press **Apply** and restart Vivaldi.

### By hand

1. Copy `TabHeat.js` into the patcher's `js/` folder.
2. Run `python tools/patcher/vivaldi_patcher.py patch`, then restart Vivaldi. Run it again after each Vivaldi update.

## Options

| Where | Default | What it does |
|---|---|---|
| `STEPS` in `TabHeat.js` | see table above | `[minutes, opacity]` pairs. |
| `REFRESH_MS` in `TabHeat.js` | `60000` | How often ages are updated. |

## How it works

- **Ages.** Each tab's `lastAccessed` is a Chrome field that is saved and restored with the session, so ages carry over restarts and the mod tracks nothing itself.
- **Drawing.** The level goes into `data-heat` and `--heat-opacity` on `.tab`, which only fades the favicon and title, never the tab's background. The hover label is `.tab-header::after`, ordered just before the close button.

## Test

```
node mods/js/tab-heat/test-tab-heat.mjs [screenshot.png]
```

The test ages four tabs to 10 minutes, 2 hours, 3 days and 3 weeks, then checks the levels, labels, hover and the active tab.
