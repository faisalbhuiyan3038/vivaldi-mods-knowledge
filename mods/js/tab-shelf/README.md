# Tab Shelf

Tabs you haven't used in 12 hours close into a searchable archive, Arc-style, so the tab bar stays short. **Snooze ▸** in the tab menu closes a tab until later. Both reopen in the tab's old workspace and stack. A **Tab Shelf** toolbar button shows the archive and lets you switch archiving off or change its time.

| | |
|---|---|
| **Type** | JS mod |
| **Category** | Tabs |
| **Tested on** | Vivaldi 8.3.4191.47, Windows 11 (`test-tab-shelf.mjs`, 22 checks) |
| **Author** | [faisalbhuiyan3038](https://github.com/faisalbhuiyan3038) |
| **Requires** | [VividMenu](../vivid-menu/README.md); [ModCommands](../mod-commands/README.md) for the toolbar button and the **Tab Shelf** Quick Command (optional); [vivid-toast](../vivid-toast/README.md) for the "archived N tabs" and "snoozed until…" notes (optional) |

![Tab Shelf](screenshot.png)

## What it does

**Auto-archive.** Every 10 minutes, tabs not used for 12 hours close into the archive. The clock runs from when you last left a tab, so time spent on a tab (or while it plays sound) never counts as idle. Pinned tabs, the active tab, tabs playing sound, web panels and internal pages (`vivaldi://…`) are never archived. Tabs that were open when you installed the mod start their clock then, so nothing closes at once. A toast says how many tabs went.

**The toolbar button.** Opens a menu under the button (or from **Tab Shelf** in Quick Commands):

- **Archive idle tabs** switch, and **Archive tabs not opened for … h** (1 to 720). Both are kept in the profile and apply to every window. Turning archiving back on, or shortening the time, starts every tab's clock from that moment, so nothing closes the second you change it. Raising the time takes effect at once.
- **Search** over titles and URLs.
- **Snoozed** tabs with when they wake, then **Archived** tabs with how long ago they went and their site.
- **Click** a tab to reopen it and go to it. **Ctrl+click** or **middle-click** reopens it in the background and keeps the menu open. **×** removes it without opening it (on a snoozed tab, that cancels the snooze and forgets the tab).
- **Reopen all** and **Clear** act on the archived tabs shown, so with a search they become **Reopen N** / **Remove N**. Clear always asks first (click again within 4 s). Reopen all asks first when it would open more than 10 tabs. Snoozed tabs are never cleared.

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

Switch on **Tab Shelf** in the [Vivaldi Mods installer](../../../README.md#install-mods), press **Apply** and restart Vivaldi.

### By hand

1. Install [VividMenu](../vivid-menu/README.md) first.
2. Copy `TabShelf.js` into the patcher's `js/` folder, below `VividMenu.js` in `order.txt`. For the toolbar button, copy `ModCommands.js` too.
3. Run `python tools/patcher/vivaldi_patcher.py patch` and restart Vivaldi.

## Options

At the top of `TabShelf.js`. `autoArchive` and `ARCHIVE_AFTER_H` are only the defaults: the toolbar menu overrides them.

| Constant | Default | What it does |
|---|---|---|
| `FEATURES` | both on | `autoArchive` (default of the menu's switch), `snooze` |
| `ARCHIVE_AFTER_H` | `12` | Default hours before an unopened tab is archived |
| `SHORTCUT` | `alt+shift+a` | Opens the shelf (Ctrl+Shift+A is Vivaldi's tab popout) |
| `MAX_ITEMS` | `500` | Archive size; the oldest go first. Snoozed tabs are never dropped. |

## Testing

```
node tools/harness/vh.mjs launch
node mods/js/tab-shelf/test-tab-shelf.mjs
```

Sandbox only: it closes the window's tabs and resets Tab Shelf's storage. It checks archiving (and what must stay open), what the archive remembers, *Reopen all* (workspace, rebuilt stack), the Snooze menu, waking a due snooze, and waking on workspace switch. It then drives the toolbar menu: search, ×, background reopen, an entry reopened twice, a deleted workspace, the switch and the time (off, back on, clamping, empty input), and Clear's confirmation. `pickStale`, `wakeTime` and `conf` also assert themselves when the file loads. Run it once per UI load (`launch --fresh` before a rerun): a second injection doubles the listeners.

## Known issues

- The archive stores the URL and title only, not the page's state (form input, scroll position). Vivaldi's own closed-tab trash (Ctrl+Shift+T) still has archived tabs for a while if you need the full state.
- The archive lives in `chrome.storage.local` of Vivaldi's UI and isn't synced between devices.
- Two windows sweeping in the same second could race on storage. Sweeps run minutes apart, so this hasn't shown up. Reopening is safe across windows: an entry another window already reopened is skipped, not opened twice.
- A tab whose workspace was deleted reopens in the current workspace. A snooze set to wake in a deleted workspace never wakes by itself; it shows as *wakes in a deleted workspace* in the menu, where you can reopen it.
