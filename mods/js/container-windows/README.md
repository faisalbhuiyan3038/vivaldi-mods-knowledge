# Container Windows

A separate window for each account, with its own logins, history, bookmarks and extensions. Move tabs to it from the tab menu. For several accounts in the same window, use Containers instead.

| | |
|---|---|
| **Type** | JS mod |
| **Category** | Tabs |
| **Tested on** | Vivaldi 8.3.4191.64, Windows 11 (`test-container-windows.mjs`, 9 checks) |
| **Author** | [faisalbhuiyan3038](https://github.com/faisalbhuiyan3038) |
| **Requires** | [VividMenu](../vivid-menu/README.md); [ModCommands](../mod-commands/README.md) for the toolbar button and Quick Command (optional); [vivid-toast](../vivid-toast/README.md) for error notes (optional) |

## What it does

- **Right-click a tab ▸ Move to Container Window** opens its page in that window and closes it here. Works on a selection.
- **New container window…** asks for a name and opens it.
- **Container windows** (toolbar button or Quick Command) opens, creates or deletes them. Deleting asks first and can't be undone.

Each one is a Vivaldi profile, so its separation is as strong as Vivaldi's own. See [Containers](../containers/README.md) for logins side by side in one window.

## Install

Switch on **Container Windows** in the [Vivaldi Mods installer](../../../README.md#install-mods), press **Apply** and restart Vivaldi. If you use different mods per profile, switch it on for every profile.

### By hand

1. Install [VividMenu](../vivid-menu/README.md) first.
2. Copy `ContainerWindows.js` into the patcher's `js/` folder, below `VividMenu.js` in `order.txt`.
3. Run `python tools/patcher/vivaldi_patcher.py patch` and restart Vivaldi.

## Testing

```
node tools/harness/vh.mjs launch <new empty folder>
node mods/js/container-windows/test-container-windows.mjs
```

## Known issues

- A moved tab reloads in its new window and is signed out there until you sign in.
- Only profiles made with this mod are listed. It adds invisible characters to their names, which carry the window's id.
- A new container window starts with Vivaldi's default settings and no extensions.
- If a container window was already in front, moving a tab to it can take about 6 seconds.
