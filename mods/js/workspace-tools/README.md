# Workspace Tools

The workspace's name in the window title, so the taskbar and Alt+Tab tell your windows apart. One shortcut flips between your last two workspaces, and workspaces you haven't opened for a while go to sleep to free memory.

| | |
|---|---|
| **Type** | JS mod |
| **Category** | Workspaces |
| **Tested on** | Vivaldi 8.3.4191.47, Windows 11 (`test-workspace-tools.mjs`, 7 checks) |
| **Author** | [faisalbhuiyan3038](https://github.com/faisalbhuiyan3038) |
| **Requires** | [VividMenu](../vivid-menu/README.md) |
| **Optional** | [mod-config](../mod-config/README.md), for the options |

## What it does

| Feature | What you get |
|---|---|
| **Name in the title** | The OS window title reads `🏠 Home · Page title - Vivaldi`. The default workspace has no prefix. (Forum request "Names for Windows", 205 votes.) |
| **Last-workspace toggle** | **Alt+\`** switches to the workspace you were in before, and again to come back. Like Alt+Tab, for workspaces. |
| **Sleep idle workspaces** | Every 10 minutes, the tabs of workspaces you haven't opened for 4 hours are hibernated. Tabs playing sound, pinned tabs and the active tab are skipped. Vivaldi reloads a tab when you open it, so nothing needs waking. Extensions can't do this, because they don't know about workspaces. |

## Install

Switch on **Workspace Tools** in the [Vivaldi Mods installer](../../../README.md#install-mods), press **Apply** and restart Vivaldi.

### By hand

1. Install [VividMenu](../vivid-menu/README.md) first.
2. Copy `WorkspaceTools.js` into the patcher's `js/` folder, below `VividMenu.js` in `order.txt`.
3. Run `python tools/patcher/vivaldi_patcher.py patch` and restart Vivaldi.

## Options

In **Settings → Appearance → Mod Config**, panel *Workspace Tools* (needs [mod-config](../mod-config/README.md); restart Vivaldi after a change): the name in the window title, the last-workspace shortcut and its key (`alt+\``), and sleeping idle workspaces and after how many hours (4).

## How the title works

Vivaldi sets `window.html`'s `document.title` on every page change, and that becomes the OS title. The mod redefines `document.title` on that document: Vivaldi still reads and writes its own text, and the mod shows `Workspace · text` to the OS. Vivaldi's checks keep seeing the title they set, so they never loop.

## Testing

```
node tools/harness/vh.mjs launch
node mods/js/workspace-tools/test-workspace-tools.mjs
```

Sandbox only: it closes the window's tabs. It reads the real OS window title, presses Alt+\` twice, and hibernates a workspace with a back-dated clock, checking the other workspace is untouched.

## Known issues

- Hibernating gives a tab a new tab id in Vivaldi 8.3. Mods that remember tabs by `tab.id` lose track of hibernated ones (mods in this repo key by Vivaldi's `ext_id`).
- Workspaces seen for the first time start their clock then, so nothing sleeps for 4 hours after installing.
