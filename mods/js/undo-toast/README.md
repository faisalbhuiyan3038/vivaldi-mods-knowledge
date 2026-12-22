# Undo Toast

Closing a tab, a tab stack or a window shows a toast with an **Undo** button and a countdown bar. Undo brings back what you closed: a stack comes back as the same stack, with its tabs in their old order.

| | |
|---|---|
| **Type** | JS mod |
| **Category** | Tabs |
| **Tested on** | Vivaldi 8.3.4191.47, Windows 11 (live, `test-undo-toast.mjs` through `tools/harness`) |
| **Author** | [faisalbhuiyan3038](https://github.com/faisalbhuiyan3038) |
| **Needs** | [vivid-toast](../vivid-toast/README.md). Optional: [vivid-menu](../vivid-menu/README.md), so an undone stack is a stack again |

![Undo Toast](screenshot.png)

## What it does

- **One tab:** “Example Domain”, then Undo.
- **A stack, or several tabs closed at once** (close stack, close tabs to the right): one toast, “Stack “Research” (5 tabs)” or “5 tabs”. Undo reopens them all in their old order and, with VividMenu loaded, puts them back into a stack with the same name.
- **A window:** the toast appears in the window you're left in, as “Window (12 tabs)”. Undo reopens the whole window.
- **Countdown:** the toast stays 6 seconds, with a bar that runs down. Hovering the toast pauses it.

## Install

Switch on **Undo Toast** in the [Vivaldi Mods installer](../../../README.md#install-mods), press **Apply** and restart Vivaldi.

### By hand

1. Copy `UndoToast.js` into the patcher's `js/` folder, along with `VividToast.js` and `VividToast.css` (and `VividMenu.js` for stacks) if you don't have them yet.
2. Run `python tools/patcher/vivaldi_patcher.py patch`, then restart Vivaldi. Run it again after each Vivaldi update.

Manual install and mod managers: [docs/getting-started/js-mods.md](../../../docs/getting-started/js-mods.md).

## Options

| Where | Default | What it does |
|---|---|---|
| `TIMEOUT_MS` in `UndoToast.js` | `6000` | How long the toast, and the chance to undo, stays. |
| `BURST_MS` in `UndoToast.js` | `350` | Closes this close together count as one toast. |

## How it works

- **Remembering.** The mod remembers every tab's title and stack while it's open, so the toast can name what closed.
- **Restoring.** Undo uses `chrome.sessions`, the same store as Ctrl+Shift+T. It reopens the newest entries, left to right by their old index, so each tab lands back where it was.
- **Stacks.** Two Vivaldi details matter here:
  - When a stack shrinks to one tab, Vivaldi unstacks that tab just before closing it, so the mod treats a stack cleared less than a second ago as still there.
  - `chrome.sessions` restores tabs without their stack, so the mod rebuilds it with `VividMenu.moveToStack`.

- **Tabs that aren't yours.** Some mods open hidden tabs for their own use, such as the two behind every [Vivid Peek](../vivid-peek/README.md) panel. Closing those shows no toast. If your mod opens such tabs, add their ids to the shared set: `(window.VModInternalTabs ||= new Set()).add(tab.id)`. Delete the id again if the tab becomes a normal one.

## Test

With the harness Vivaldi running (`node tools/harness/vh.mjs launch`):

```
node mods/js/undo-toast/test-undo-toast.mjs
```

The test covers a single tab, a three-tab stack (order and stack restored), tabs other mods opened for themselves, and a whole window. The test window opens minimized and unfocused, so it never takes focus from whoever is at the keyboard.

## Known issues

- Tabs closed by other mods (tab-shelf archiving idle tabs, for example) also get a toast.
- If you close more tabs in another window during the 6 seconds, Undo can reopen those instead, because it takes the newest entries in `chrome.sessions`.
