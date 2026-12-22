# Extension Toggles

Adds its own **Extension Toggles** toolbar button that opens a small menu for managing extensions. Vivaldi's extensions dropdown (the puzzle button) is left alone.

- **A switch per extension**, on or off, including ones already turned off (Vivaldi's own dropdown only shows enabled ones). Same as the toggle on `vivaldi://extensions`: off everywhere.
- **Site access** (globe button): opens that extension's details page at Chromium's own **Site access** setting: *On click*, *On specific sites* (add or remove sites) or *On all sites*.
- **Turn all off / Turn back on**: switches off every extension that's on and remembers which ones, so *Turn back on* restores exactly those.
- **Find problem** (needs `FindProblemExtension.js`, also the **Find Problem Extension** Quick Command): when a site is broken, it turns extensions off in halves, reloads the tab and asks *Does the site work now?* until it names the culprit. They go off **everywhere** while you search and come back when it ends, or at the next start if the browser closed mid-search. Ported from VivaldiFox (MPL-2.0); tested with `test-find-problem-extension.mjs` against stand-in extensions.
- **Manage extensions** opens `vivaldi://extensions`.

| | |
|---|---|
| **Type** | JS mod |
| **Category** | Bars and panels |
| **Tested on** | Vivaldi 8.3.4191.47, Windows 11 (live in the harness with real clicks: switch, Turn all off / back on, Site access) |
| **Author** | [faisalbhuiyan3038](https://github.com/faisalbhuiyan3038) |
| **Requires** | [ModCommands](../mod-commands/README.md) (toolbar button, plus the **Extension Toggles** and **Toggle All Extensions** Quick Commands). Optional: [vivid-toast](../vivid-toast/README.md) for error toasts |

![Extension Toggles](screenshot.png)

## Install

Switch on **Extension Toggles** in the [Vivaldi Mods installer](../../../README.md#install-mods), press **Apply** and restart Vivaldi.

### By hand

1. Copy `ExtensionToggles.js`, `ModCommands.js` and (optional) `FindProblemExtension.js` into the patcher's `js/` folder.
2. Run `python tools/patcher/vivaldi_patcher.py patch` and restart Vivaldi.

## Set up

The button is added to the address bar toolbar on first run. Move or remove it like any other (right-click the toolbar → **Customize Toolbar**); once removed it stays removed, and **Extension Toggles** in Quick Commands still opens the menu.

## Why per-site goes through the details page

Chromium's per-site extension controls (site access, "block all extensions on this site") live in the private `chrome.developerPrivate` API, which only the `chrome://extensions` page has. Vivaldi's UI, where mods run, has `chrome.management` (on/off) but not that API, and scripts injected into the extensions page run in an isolated world without it. So the switch is one click, and site access opens Chromium's own page for that extension, where the setting is real and persists. Chrome's *Restricted sites* page (`chrome://extensions/sites`, all extensions off on a site) isn't available in Vivaldi 8.3: it redirects to the extensions list.

## Known issues

- Turning an extension back on doesn't put its content scripts back into tabs that are already open; reload those tabs (Chromium behaviour).
- Extensions installed by policy show a disabled switch.
