# Stack Tools

Put any tab into any stack from its right-click menu, open a bookmark folder as a stack, and paste a list of links into the address bar to open them as a stack.

| | |
|---|---|
| **Type** | JS mod |
| **Category** | Tabs |
| **Tested on** | Vivaldi 8.3.4191.47, Windows 11 (`test-stack-tools.mjs`, 14 checks) |
| **Author** | [faisalbhuiyan3038](https://github.com/faisalbhuiyan3038) |
| **Requires** | [VividMenu](../vivid-menu/README.md) (and optionally [vivid-toast](../vivid-toast/README.md) for error toasts, [mod-config](../mod-config/README.md) for the options) |

![Stack Tools](screenshot.png)

## What it adds

All items go into Vivaldi's own native menus, so they follow your theme and menu settings.

| Where | Item | What it does |
|---|---|---|
| Tab menu | **Move to stack ▸** | Lists every stack in the window, in every workspace, under workspace headings. Picking one in another workspace moves the tab there. Works on a Ctrl/Shift selection too. |
| Tab menu, 2+ tabs selected | **Move to stack ▸ New stack from N tabs…** | Asks for a name and stacks the selection. (Vivaldi has no one-tab stacks, so it doesn't appear for a single tab.) |
| Tab menu, stacked tab | **Move to stack ▸ Remove from stack** | Takes the tab out of its stack. |
| Stack menu | **Move to stack ▸** | Merges the whole stack into another one. |
| Bookmark bar folder menu | **Open folder as stack (N)** | Opens the folder's links as one stack named after the folder. Asks first above 25 links. |
| Address bar | paste 2+ links | Text with several links (a list from chat, email or notes, markdown links, or bare `example.com` lines) offers **Open N links as a stack** or **Paste as text**. A single link pastes as usual. |

## Install

Switch on **Stack Tools** in the [Vivaldi Mods installer](../../../README.md#install-mods), press **Apply** and restart Vivaldi.

### By hand

1. Install [VividMenu](../vivid-menu/README.md) first.
2. Copy `StackTools.js` into the patcher's `js/` folder, below `VividMenu.js` in `order.txt`.
3. Run `python tools/patcher/vivaldi_patcher.py patch` and restart Vivaldi.

## Options

In **Settings → Appearance → Mod Config**, panel *Stack Tools* (needs [mod-config](../mod-config/README.md); restart Vivaldi after a change): each of the three features on or off, and *Ask above* (25), how many tabs open without asking.

## Testing

```
node tools/harness/vh.mjs launch
node mods/js/stack-tools/test-stack-tools.mjs
```

Runs against the sandbox Vivaldi only: it starts by closing the window's tabs. It injects VividMenu and Stack Tools live, builds two workspaces, stacks and a bookmark folder, then checks each feature through Vivaldi's own tab data: menu contents and headings, joining another workspace's stack, new stack from a real Ctrl+click selection, remove from stack, folder → stack, and paste → stack. Native clicks can't be scripted, so the test runs items through the same handler a click reaches.

## Known issues

- Bare domains in pasted text count only with a path, `www.` or a common TLD (so `README.md` isn't a link). Add TLDs to `BARE_TLDS` if you need more.
- Bookmark folders in the Bookmarks panel don't get the menu item yet (bookmark bar only).
- "Move stack to workspace" was planned and dropped: Vivaldi's own *Move → Move to workspace* already keeps a stack together.
