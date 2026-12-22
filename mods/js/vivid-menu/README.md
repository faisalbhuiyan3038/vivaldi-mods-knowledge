# VividMenu (library)

Lets mods add items to Vivaldi's **native** right-click menus and work with stacks and workspaces. Needed by [stack-tools](../stack-tools/README.md), [tab-shelf](../tab-shelf/README.md), [tab-polish](../tab-polish/README.md), [workspace-tools](../workspace-tools/README.md), [workspace-slide](../workspace-slide/README.md) and [workspace-themes](../workspace-themes/README.md); [undo-toast](../undo-toast/README.md) uses it when present.

| | |
|---|---|
| **Type** | JS library + CSS |
| **Tested on** | Vivaldi 8.3.4191.47, Windows 11 |
| **Author** | [faisalbhuiyan3038](https://github.com/faisalbhuiyan3038) |
| **Optional** | [vivid-toast](../vivid-toast/README.md), for `toast()` and error messages |

![VividMenu](screenshot.png)

## Install

The [Vivaldi Mods installer](../../../README.md#install-mods) adds VividMenu when a mod you switch on needs it. You can also switch it on yourself under **Helpers**.

### By hand

Copy `VividMenu.js` into the patcher's `js/` folder and `VividMenu.css` into `css/`, **above** the mods that use it in `order.txt`. Then run `python tools/patcher/vivaldi_patcher.py patch` and restart Vivaldi. See [docs/getting-started/js-mods.md](../../../docs/getting-started/js-mods.md).

## API

| Call | What it does |
|---|---|
| `VividMenu.add(kind, build)` | Adds items to the native menu for `'tab'`, `'stack'` or `'bookmark-folder'`. `build(ctx)` returns items `{label, run}`, `{label, items}` (submenu), `{label, header: true}` or `{separator: true}`. `ctx.tabIds` is the Ctrl/Shift selection if the clicked tab is part of it, else the clicked tab. |
| `VividMenu.pick({placeholder, items, freeText, text})` | A type-to-filter picker styled like Quick Commands. `freeText(t)` adds a row for whatever was typed; `text` pre-fills the input. Resolves with the chosen item's `value`, or `null`. |
| `VividMenu.shortcut('alt+v', fn)` | Fires whether focus is in a page or in Vivaldi's UI. |
| `stacks()` | Every stack in the window, in every workspace: `{id, title, workspaceId, tabIds}`. |
| `moveToStack(tabIds, {stackId} \| {title})` | Into an existing stack (in any workspace, moving the tabs there), or a new stack with that title. |
| `unstack(tabIds)`, `moveToWorkspace(tabIds, id)` | Vivaldi's own calls for these. |
| `workspaces()`, `activeWorkspace()`, `switchWorkspace(id)` | Workspace list (`id: 0` is the default), the active one, and switching. |
| `ext(tabId)` | The tab's parsed `vivExtData` (stable `ext_id`, stack, workspace). |
| `toast(msg)` | A short message through [vivid-toast](../vivid-toast/README.md), if it's installed; otherwise nothing. |
| `windowId` | The id of the window this copy runs in. |

## How it works

Found while building this on 8.3; worth knowing for any mod:

- **Vivaldi's UI runs in `main.html`, not `window.html`.** The React app lives in an invisible `main.html` and draws into each `window.html`, where mods run. Patching `vivaldi.*` in `window.html` changes nothing Vivaldi itself calls. `chrome.extension.getViews()` returns `main.html`'s window.
- **Context menus are built in JS.** Vivaldi turns its menu definitions into `{item: {id, name, type}, children}` nodes and calls `vivaldi.contextMenu.show(params)`. VividMenu wraps that function in `main.html` once (shared by all windows, dispatched by `params.windowId`) and appends its items with ids from 1,000,000 up. Clicks come back on `vivaldi.menubarMenu.onAction`, which every window receives. Vivaldi ignores ids it didn't create.
- **Stacks:** `vivaldi.tabsPrivate.move({tabIds, target, tweaks})`. `create-new-group` makes a stack, `into` with a stack tab as `target` joins one, and `ungroup` leaves. Titles are set with `tabsPrivate.setGroupProperties({groupExtId, groupTitle})`. Writing `vivExtData.group` directly (older mods do this) no longer sticks on 8.3.
- **Stacks follow the active workspace.** Creating a stack pulls its tabs into the active workspace, so stack first, then move the stack.
- **Empty workspaces refuse tabs.** On 8.3, `move` into a workspace with no tabs fails with `invalid workspaceId (A)`, and Vivaldi's own *Move to workspace* silently does nothing there. `moveToWorkspace` works around it like Vivaldi does when you open an empty workspace: a placeholder `chrome.tabs.create({workspaceId})` tab for the move, closed right after.
- **Workspaces:** `tabsPrivate.notifyActiveWorkspace` alone leaves the tab bar on the old workspace. VividMenu calls Vivaldi's own `PageActions.setActiveWorkspace`, found through webpack's runtime (`webpackChunkgapp_browser_react` in `main.html`) by a string in the module's source and the shape of its export, never by a minified id.

## Known issues

- Only bookmark-bar folders get the folder menu; folders in the Bookmarks panel don't yet.
- Menus opened with the keyboard (Shift+F10, the context-menu key) don't get extra items, because the mod learns what was clicked from the mouse event.
- If a Vivaldi update renames `PageActions.moveToWorkspace` or `isSelecting`, workspace switching and selection fall back (a console warning names the missing piece); menus keep working.
