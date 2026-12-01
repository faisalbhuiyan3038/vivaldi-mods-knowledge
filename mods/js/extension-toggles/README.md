# Extension Toggles

Adds a **Manage extensions** section to the bottom of Vivaldi's extensions dropdown (the puzzle button), like the extensions menu in Chrome and Edge:

- **A switch per extension**, on or off, including ones already turned off (Vivaldi's own list above only shows enabled ones). Same as the toggle on `vivaldi://extensions`: off everywhere.
- **Site access** (globe button): opens that extension's details page at Chromium's own **Site access** setting: *On click*, *On specific sites* (add or remove sites) or *On all sites*.
- **Turn all off / Turn back on**: switches off every extension that's on and remembers which ones, so *Turn back on* restores exactly those.
- **Manage extensions** opens `vivaldi://extensions`.

| | |
|---|---|
| **Type** | JS mod |
| **Tested on** | Vivaldi 8.3.4191.47, Windows 11 (live in the harness with real clicks: switch, Turn all off / back on, Site access) |
| **Author** | Faisal Bhuiyan |
| **Requires** | Vivaldi's extensions dropdown (**Settings → Address Bar → Extensions**: show the toggle button). Optional: [ModCommands](../mod-commands/README.md) for the **Toggle All Extensions** Quick Command, [vivid-toast](../vivid-toast/README.md) for error toasts. Pairs with [vertical-extension-menu](../../css/vertical-extension-menu/README.md) |

## Install

1. Copy `ExtensionToggles.js` (and `ModCommands.js` if you want the Quick Command) into the patcher's `js/` folder.
2. Run `python tools/patcher/vivaldi_patcher.py patch` and restart Vivaldi.

## Why per-site goes through the details page

Chromium's per-site extension controls (site access, "block all extensions on this site") live in the private `chrome.developerPrivate` API, which only the `chrome://extensions` page has. Vivaldi's UI, where mods run, has `chrome.management` (on/off) but not that API, and scripts injected into the extensions page run in an isolated world without it. So the switch is one click, and site access opens Chromium's own page for that extension, where the setting is real and persists. Chrome's *Restricted sites* page (`chrome://extensions/sites`, all extensions off on a site) isn't available in Vivaldi 8.3: it redirects to the extensions list.

## Known issues

- With every extension off, Vivaldi removes the puzzle button, so the menu can't turn them back on. Use **Toggle All Extensions** in Quick Commands (needs ModCommands), or `vivaldi://extensions`.
- Turning an extension back on doesn't put its content scripts back into tabs that are already open; reload those tabs (Chromium behaviour).
- Extensions installed by policy show a disabled switch.
