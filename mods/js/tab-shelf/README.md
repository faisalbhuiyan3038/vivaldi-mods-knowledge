# Tab Shelf

Tabs you haven't opened in 12 hours close into a searchable archive, Arc-style, so the tab bar stays short. **Snooze ▸** in the tab menu closes a tab until later. Both reopen in the tab's old workspace and stack.

| | |
|---|---|
| **Type** | JS mod |
| **Tested on** | Vivaldi 8.3.4191.47, Windows 11 (`test-tab-shelf.mjs`, 10 checks) |
| **Author** | Faisal Bhuiyan |
| **Requires** | [VividMenu](../vivid-menu/README.md); [vivid-toast](../vivid-toast/README.md) for the "archived N tabs" and "snoozed until…" notes (optional) |

## What it does

**Auto-archive.** Every 10 minutes, tabs not opened for 12 hours close into the archive. Pinned tabs, the active tab, tabs playing sound, web panels and internal pages (`vivaldi://…`) are never archived. Tabs that were open when you installed the mod start their clock then, so nothing closes at once. A toast says how many tabs went.

**The shelf: Alt+Shift+A.** A Quick-Commands-style list of snoozed tabs (with when they wake) and archived tabs (site · how long ago). Type to filter, Enter to reopen. *Reopen all from the last 24 h* is at the top. Reopened tabs go back to their workspace (which comes to the front) and rejoin their stack. If the stack is gone, tabs from it are stacked again under its old name.

**Snooze ▸** (tab menu, works on a selection):

| Item | Wakes |
|---|---|
| Later today | in 3 hours |
| Tomorrow | 9:00 tomorrow |
| Next week | 9:00 next Monday |
| Next time I open ▸ *workspace* | when you switch to that workspace |

Due snoozes are checked every minute and at startup, so a snooze that came due while Vivaldi was closed opens the next time you start it.

## Install

1. Install [VividMenu](../vivid-menu/README.md) first.
2. Copy `TabShelf.js` into the patcher's `js/` folder, below `VividMenu.js` in `order.txt`.
3. Run `python tools/patcher/vivaldi_patcher.py patch` and restart Vivaldi.

## Options

At the top of `TabShelf.js`:

| Constant | Default | What it does |
|---|---|---|
| `FEATURES` | both on | `autoArchive`, `snooze` |
| `ARCHIVE_AFTER_H` | `12` | Hours before an unopened tab is archived |
| `SHORTCUT` | `alt+shift+a` | Opens the shelf (Ctrl+Shift+A is Vivaldi's tab popout) |
| `MAX_ITEMS` | `500` | Archive size; the oldest go first. Snoozed tabs are never dropped. |

## Testing

```
node tools/harness/vh.mjs launch
node mods/js/tab-shelf/test-tab-shelf.mjs
```

Sandbox only: it closes the window's tabs and resets Tab Shelf's storage. It checks archiving (and what must stay open), what the archive remembers, *Reopen all* (workspace, rebuilt stack), the Snooze menu, waking a due snooze, and waking on workspace switch. `pickStale` and `wakeTime` also assert themselves when the file loads.

## Known issues

- The archive stores the URL and title only, not the page's state (form input, scroll position). Vivaldi's own closed-tab trash (Ctrl+Shift+T) still has archived tabs for a while if you need the full state.
- The archive lives in `chrome.storage.local` of Vivaldi's UI and isn't synced between devices.
- Two windows sweeping in the same second could race on storage. Sweeps run minutes apart, so this hasn't shown up.
