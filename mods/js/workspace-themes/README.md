# Workspace Themes

Each workspace can have its own theme, like Edge's workspace themes. Switch workspace and the theme switches with it. Several workspaces can share a theme, and workspaces without one keep your normal theme.

| | |
|---|---|
| **Type** | JS mod |
| **Category** | Workspaces |
| **Tested on** | Vivaldi 8.3.4191.47, Windows 11 (live, `test-workspace-themes.mjs` through `tools/harness`, 9 checks) |
| **Author** | [faisalbhuiyan3038](https://github.com/faisalbhuiyan3038) |
| **Needs** | [vivid-menu](../vivid-menu/README.md) |

## Use

Go to the workspace, right-click any tab, and open **Workspace theme**. Pick a theme (your own themes and Vivaldi's), or **Your normal theme** to give the workspace none. The current choice is ticked.

## How it works

- Choices are saved per workspace in `chrome.storage.local`, shared by every window.
- Vivaldi's theme schedule (**Settings → Themes → Schedule**: follow the OS light/dark mode, or by time of day) would override any theme a mod sets. So while a workspace theme is showing, the schedule is paused. Switch to a workspace without a theme and your theme and schedule come back as they were.
- Themes are browser-wide, but workspaces belong to a window. With several windows open, the window you focus decides the theme.

## Install

Switch on **Workspace Themes** in the [Vivaldi Mods installer](../../../README.md#install-mods), press **Apply** and restart Vivaldi.

### By hand

1. Copy `WorkspaceThemes.js` (and `VividMenu.js` if you don't have it) into the patcher's `js/` folder.
2. Run `python tools/patcher/vivaldi_patcher.py patch`, then restart Vivaldi. Run it again after each Vivaldi update.

## Testing

```
node tools/harness/vh.mjs launch
node mods/js/workspace-themes/test-workspace-themes.mjs
```

Sandbox only. It adds three workspaces (two share a theme), switches between them with the schedule on and off, and checks the tab menu, the theme shown and that your setup comes back. It restores your workspaces, theme and schedule at the end.

## Known issues

- While a workspace theme shows, **Settings → Themes** shows the schedule as off. Changing the theme or schedule there while in such a workspace is undone when you switch back to a workspace without a theme.
- If Vivaldi closes while a workspace theme is showing, the schedule stays paused until you next switch to a workspace without a theme.
