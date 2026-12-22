# Interaction Feedback

Briefly shows an auto-hidden tab bar when you open, close or switch tabs. Mouse-gesture trails, tiled-tab indicators with a Zen-style merge and drag-to-split avoidance are included too, but off until you turn them on.

| | |
|---|---|
| **Type** | JS mod + CSS |
| **Category** | Tabs |
| **Compare** | [before](before.png), [after](after.png) |
| **Tested on** | Not recorded yet. Add your Vivaldi version in a PR. |
| **Author** | PaRr0tBoY |
| **Upstream** | [PaRr0tBoY/Awesome-Vivaldi](https://github.com/PaRr0tBoY/Awesome-Vivaldi) |
| **Optional** | [mod-config](../mod-config/README.md), to turn the features on or off |

![Interaction Feedback](screenshot.png)

## Install

Switch on **Interaction Feedback** in the [Vivaldi Mods installer](../../../README.md#install-mods), press **Apply** and restart Vivaldi.

### By hand

With the [patcher](../../../tools/patcher/README.md):

1. Copy `InteractionFeedback.js` and `InteractionFeedback.css` into the patcher's mods folder (`.js` into `tools/patcher/js/`, `.css` into `tools/patcher/css/`).
2. Run `python tools/patcher/vivaldi_patcher.py patch`.
3. Restart Vivaldi. Run the patcher again after every Vivaldi update.

Doing it by hand or with a mod manager is covered in [docs/getting-started/js-mods.md](../../../docs/getting-started/js-mods.md).

## Options

Turn each feature on or off in **Settings → Appearance → Mod Config**, panel *Interaction Feedback* (needs [mod-config](../mod-config/README.md); restart Vivaldi after a change). Without Mod Config, the defaults below apply. Timings and colours stay in `CONFIG` at the top of `InteractionFeedback.js`:

| Feature | Default | What it does |
|---|---|---|
| `autoHidePulse` | **on** | With the tab bar auto-hidden, it shows the bar for 600 ms when a tab opens, closes or is switched to (at most every 800 ms) |
| `gestureTrail` | off | Draws a trail while you make a mouse gesture (right-drag) |
| `tiledTabIndicator` | off | Tiled (split-view) tabs are drawn as one merged tab, Zen-style. With `autoPinMixedGroups` (on), if one tab of a tiled group is pinned, the others get pinned too |
| `dragAvoidance` | off | Animates the page out of the way while you drag a tab to split the view |

Set `enabled: true` on a feature, then run `patch` again.
