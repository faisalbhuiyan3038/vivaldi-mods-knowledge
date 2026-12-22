# Tab Overview

Every tab in the current workspace as a live thumbnail card, with tab stacks shown as colored islands. Type to filter, arrows and Enter to jump, Delete to close, Esc to leave.

| | |
|---|---|
| **Type** | JS mod + CSS |
| **Category** | Tabs |
| **Tested on** | Vivaldi 8.3.4191.47, Windows 11 (live, through `tools/harness`) |
| **Author** | [faisalbhuiyan3038](https://github.com/faisalbhuiyan3038) |
| **Upstream** | Port of the Tab Overview from Lumen, the Firefox kit in faisalbhuiyan3038's own Firefox repo `firefox-mods-knowledge` |
| **Needs** | [mod-commands](../mod-commands/README.md) for the toolbar button and the Quick Commands entry (the shortcut works without it) |

![Tab Overview](screenshot.png)

## What it does

- **Open.** Press `Ctrl+Alt+O` (the `KEY` constant in `TabOverview.js`) from anywhere, a web page included, click the grid button in the address bar toolbar, or pick **Tab Overview** in Quick Commands (F2). Do it again to close. Other mods can call `window.tabOverview.toggle()` (or `.open()` / `.close()`).
- **Stacks.** Each tab stack is a tinted island with its name and tab count, in the stack's own color. Stacks without a color get a stable color of their own, so neighbours never match. Loose tabs sit on the same grid, outside any island.
- **Thumbnails.** Vivaldi's cached thumbnail shows at once, then every loaded tab is re-captured, so the cards are current. Cards take the window's shape, so nothing is cropped.
- **Keys.** Arrows move (up and down go to the nearest card in the next row, across stacks), Enter opens, Delete closes the tab (when the search box is empty), Esc leaves. Typing filters by title, URL or stack name.
- **Mouse.** Click a card to jump to it, the ✕ to close the tab, or the background to leave.
- **Theme.** All colors come from Vivaldi's theme variables, so it follows dark, light and custom themes. `prefers-reduced-motion` turns the animations off.

## Install

Switch on **Tab Overview** in the [Vivaldi Mods installer](../../../README.md#install-mods), press **Apply** and restart Vivaldi.

### By hand

1. Copy `TabOverview.js` and `ModCommands.js` (from `mods/js/mod-commands/`) into the patcher's `js/` folder and `TabOverview.css` into its `css/` folder.
2. Run `python tools/patcher/vivaldi_patcher.py patch`, then restart Vivaldi. Run it again after each Vivaldi update.

Manual install and mod managers: [docs/getting-started/js-mods.md](../../../docs/getting-started/js-mods.md).

## Options

| Where | Default | What it does |
|---|---|---|
| `BUTTON` in `TabOverview.js` | `true` | On first run, adds the Tab Overview button to the address bar toolbar, right after the address field. Move or remove it like any other button (right-click a toolbar → **Customize Toolbar**). `false` skips the button; Quick Commands and the shortcut still work. |
| `KEY` in `TabOverview.js` | `ctrl+alt+o` | Shortcut that toggles the overview. Use a combo that is free in **Settings → Keyboard** (`ctrl+shift+e`, for example, already opens Extensions). On layouts where Ctrl+Alt is AltGr, pick another. |

## How it works

- **Shortcut.** With a web page focused, key presses never reach Vivaldi's UI document. Vivaldi forwards them through `vivaldi.tabsPrivate.onKeyboardShortcut` instead, so the mod listens there (filtered to its own window) and to DOM `keydown` for when focus is in the UI.
- **Thumbnails.** `chrome.tabs.captureVisibleTab` is refused in the UI (no `activeTab` permission). `vivaldi.thumbnails.captureTab` works for background tabs too. It crops to fill the size you ask for, so the mod asks for the tab's own aspect ratio.
- **Stacks.** Read from each tab's `vivExtData` (`group`, `fixedGroupTitle`, `groupColor`). Islands use CSS subgrid, so their cards line up with the loose ones.

- **Button and Quick Command.** Through the [ModCommands](../mod-commands/README.md) library. It registers a **Tab Overview** command, which Vivaldi lists in Quick Commands, and on first run puts its button on the address bar toolbar. The button is a real toolbar item, so you can move or remove it in the toolbar editor.

## Known issues

- A keyboard shortcut or mouse gesture given to the **Tab Overview** chain in Settings doesn't open the overview (see [ModCommands known issues](../mod-commands/README.md#known-issues)). Use the `KEY` shortcut instead.

- Unloaded (discarded) tabs keep Vivaldi's cached thumbnail, which can be old, or show their favicon.
- The overview is a snapshot: tabs opened or closed elsewhere while it is open appear the next time you open it.
