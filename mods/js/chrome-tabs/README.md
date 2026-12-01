# Chrome Tabs

Makes Vivaldi's tab bar look and behave like Chrome's: Chrome-shaped tabs, Chrome-style tab groups, tabs that keep their width while you close them, and **saved tab groups**. A closed stack stays as a chip on the bookmarks bar so you can reopen it.

| | |
|---|---|
| **Type** | JS mod + CSS |
| **Tested on** | Vivaldi 8.3.4191.47, Windows 11 (`test-chrome-tabs.mjs`, 10 checks) |
| **Author** | Faisal Bhuiyan |
| **Requires** | [VividMenu](../vivid-menu/README.md); tab bar at the top; for saved groups, the bookmarks bar shown |

## What it does

**Look** (`ChromeTabs.css`, tab bar at the top only):
- The active tab has Chrome's shape: rounded top and outward-curving bottom corners, filled with the toolbar colour so it runs into the address bar row. The toolbar and bookmarks bar get a lighter layer than the tab strip, as in Chrome. This works on any theme, background images included.
- Inactive tabs are flat, with thin separators that hide next to the active or hovered tab. Hovering draws Chrome's inset rounded highlight.
- Titles fade out instead of ending in "…". The close button is round, and it hides on narrow inactive tabs.
- Tab stacks look like Chrome tab groups (needs Accordion stacking, see below). Open groups get an underline in the group colour. Collapsed groups become a coloured title chip, and Vivaldi's frame around stacks is hidden.
- The + button is round. Vivaldi's own buttons (menu, Workspaces, the ˅ tab menu) stay as they are.

**Tabs keep their width while you close them.** When you close a tab with its × or a middle-click, the other tabs keep their width, so the next × lands under the pointer. Vivaldi lays out the tabs again once the pointer leaves the tab strip (or on any other click).

**Saved tab groups**, as in Chrome:
- Every stack is saved while it's open. It shows as a chip at the left of the bookmarks bar, in its colour, and clicking the chip goes to the group.
- When a stack's tabs close (Vivaldi's *Close tab stack*, closing its tabs one by one, or closing the window), the group stays as an outlined chip. Clicking it reopens the tabs as a stack with the same name, colour and order, at the end of the tab bar.
- **Close group** and **Delete group** are added to the menu of a stack and of any tab in a stack. *Close group* keeps the save; *Delete group* closes the tabs and forgets the group. Right-clicking a chip offers *Open/Go to group* and *Delete group*.
- Ungrouping a stack forgets it, because its tabs are still open.

### Why this is needed: what closing a stack does in stock Vivaldi

Checked on 8.3 with the `chrome.tabGroups` API, which Vivaldi now maps to stacks: **closing a stack deletes it.** Its tabs go to Closed Tabs one at a time, and `tabGroups.query()` no longer lists the group. The last tab even loses its stack, because Vivaldi dissolves a stack once only one tab is left. Chromium's saved-tab-groups service is in the profile, but Vivaldi has no UI for it and the extension API has no way to save a group. This mod keeps its own copy in `chrome.storage.local` (key `chromeTabs`).

## Install

1. Install [VividMenu](../vivid-menu/README.md) first.
2. Copy `ChromeTabs.js` into the patcher's `js/` folder and `ChromeTabs.css` into `css/`, below VividMenu's files in each `order.txt`.
3. Run `python tools/patcher/vivaldi_patcher.py patch` and restart Vivaldi.
4. Change the settings below.

## Settings for Chrome behaviour (change these by hand)

The mod doesn't change your settings. These Vivaldi settings match Chrome (*Settings → Tabs* unless noted):

| Setting | Chrome-like value | Pref |
|---|---|---|
| Tab Stacking | **Accordion**, and turn off stacking by drag and drop (Chrome never groups a tab you drag over another) | `vivaldi.tabs.stacking.mode = accordion`, `stacking.allow_dnd = false` |
| Tab Cycling (Ctrl+Tab) | Tab order, not recently used order; turn off the visual tab switcher | `vivaldi.tabs.cycle_by_recent_order = false`, `visual_switch.enable = false` |
| New Tab Position | Next to the related tab | `vivaldi.tabs.new_placement = rightofcurrent` |
| When closing a tab | **Activate Right in Tab Order**, with *Activate tabs related by origin first* on (Chrome goes back to the opener) | `vivaldi.tabs.activation.on_close = right`, `activation.prefer_related = true` |
| Double-click on a tab | Nothing (not rename or close) | `vivaldi.tabs.double_click = ignore` |
| Click the active tab | Off (*Minimize Active Tab*) | `vivaldi.tabs.minimize = false` |
| Switch Tabs by Scrolling | Off | *Settings → Tabs* |
| Page Load Progress | Spinner on the favicon | `vivaldi.tabs.page_load_info = spinner` |
| Show Unread Tabs | Off | `vivaldi.tabs.unread = false` |
| Confirm When Closing N or More Tabs | Off | `vivaldi.tabs.confirm_closing_tabs = false` |
| Tooltips / thumbnails | Tooltip on, *Show Popup Thumbnails* off. Vivaldi's hover card already shows title, site and memory like Chrome's | `vivaldi.tabs.tooltip = true`, `tabs.thumbnails = false` |
| Bookmarks bar | Shown, for the saved-group chips (*Settings → Bookmarks*) | |

## Conflicts

- [tab-hover-effects](../../css/tab-hover-effects/README.md) draws its own outline on hovered tabs and zooms favicons. Turn it off to get Chrome's hover.
- Themes or mods that restyle `.tab` backgrounds (Prism, Halo) fight this one. Use only one of them.

## Known limits

- **Tab width.** Vivaldi computes tab positions and widths in its own code, so this mod can't change them. Tabs top out at Vivaldi's 180 px (Chrome: about 240 px). The patcher's `--stretch-tabs` raises that limit.
- **Open groups have no title chip** in front of their tabs. Vivaldi's accordion leaves no room for one, so an open group shows the underline and a small arrow in its colour, and its name shows on the bookmarks-bar chip. Collapsed groups do show the chip.
- **One-tab groups can't be saved.** Vivaldi dissolves a stack with one tab left, so the mod reads that as an ungroup.
- *Close group / Delete group* aren't added to menus opened from the keyboard, a VividMenu limit.
- If the pointer leaves the tab strip by jumping straight into the page without crossing the toolbar, tabs stay frozen until your next click.

## Test

`node test-chrome-tabs.mjs` against the sandbox Vivaldi (`tools/harness/vh.mjs launch`). **Sandbox only:** it closes the window's tabs and resets the mod's storage. It covers saving, closing, reopening (title, colour, order), ungrouping, and the two menu items. `ChromeTabs.js` also checks its save/close/ungroup rules with `console.assert` when it loads.
