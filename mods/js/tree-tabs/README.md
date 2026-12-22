# Tree Tabs

In a vertical tab bar, tabs you open from another tab (a link opened in a new tab, say) are indented under it, Tree Style Tab fashion. Hover a parent to get an arrow over its icon, and click it to collapse the branch. A collapsed parent shows how many tabs it hides.

| | |
|---|---|
| **Type** | JS mod |
| **Category** | Tabs |
| **Tested on** | Vivaldi 8.3.4191.47, Windows 11 (live, `test-tree-tabs.mjs` through `tools/harness`, including a browser restart) |
| **Author** | [faisalbhuiyan3038](https://github.com/faisalbhuiyan3038) |

![Tree Tabs](screenshot.png)

## What it does

- **Indents** each child under its parent, 14px per level, up to 6 levels.
- **Follows what you see:** a tab counts as a child only while it sits inside its parent's run of tabs. Drag it elsewhere and it goes back to the left edge, and drag it back and it's indented again.
- **Collapse/expand:** click the arrow, which shows over the icon when you hover a parent. Collapsing doesn't switch tabs. The tabs below move up into the space. Switching to a hidden tab (from Quick Commands, say) opens its branch.
- **Closing a parent** moves its children up a level, so the rest of the tree keeps its shape.
- **Survives restarts:** the tree and what's collapsed are saved by each tab's stable `ext_id`.
- **Only vertical tab bars.** With the tab bar at the top or bottom, nothing changes. Pinned tabs and tabs in a stack aren't part of a tree.

## Install

Switch on **Tree Tabs** in the [Vivaldi Mods installer](../../../README.md#install-mods), press **Apply** and restart Vivaldi.

### By hand

1. Copy `TreeTabs.js` into the patcher's `js/` folder.
2. Run `python tools/patcher/vivaldi_patcher.py patch`, then restart Vivaldi. Run it again after each Vivaldi update.

## Set up

For the tree to form, links have to open next to the tab they came from. That's Vivaldi's default (**Settings → Tabs → New Tab Position → Next to Related Tab**).

## Options

| Where | Default | What it does |
|---|---|---|
| `INDENT_PX` in `TreeTabs.js` | `14` | Indent per level. |
| `MAX_DEPTH` in `TreeTabs.js` | `6` | Deeper levels stay at this indent. |

## How it works

- **Parents.** Vivaldi's `onCreated` event has no `openerTabId`, so the mod reads it with `chrome.tabs.get`.
- **Saving.** Parent links are kept by `ext_id` (from `vivExtData`) in `chrome.storage.local`, because tab ids change on restart.
- **Depth.** The mod walks the tabs in the order they're shown, keeping the list of ancestors of the previous tab. A tab is indented only if its parent is on that list.
- **Drawing.** Indent and the collapse shift go into `--tree-depth` and `--tree-y`, applied over Vivaldi's `--PositionX/Y` and `--Width` with `!important`. A collapsed branch is `visibility: hidden`.

## Test

With the harness Vivaldi running (`node tools/harness/vh.mjs launch <fresh folder>`):

```
node mods/js/tree-tabs/test-tree-tabs.mjs
```

That builds a parent with a child, grandchild and second child, then checks indents, collapsing (by clicking the arrow), revealing, moving a tab out and closing the parent. Then restart the harness Vivaldi on the same folder (`node tools/harness/vh.mjs launch <same folder> --restart`) and run:

```
node mods/js/tree-tabs/test-tree-tabs.mjs --after-restart
```

## Known issues

- Collapsing leaves empty space at the bottom of the tab list, above the New Tab button, because Vivaldi still reserves room for the hidden tabs (two hidden tabs: about 80px).
- Only the tab that opened a tab makes it a child. Dragging a tab into a branch doesn't put it in the tree, so it isn't indented or hidden with the branch.
