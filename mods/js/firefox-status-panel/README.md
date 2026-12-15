# Firefox-Style Status Panel

A Firefox-style status panel in the bottom-left corner. While the tab you're looking at loads, it walks through every host the page talks to (redirects, CDNs, APIs): *Connecting to* / *Waiting for* / *Transferring data from* each one, read from `chrome.webRequest`. Hovering a link shows its URL. Add [status-panel-under-cursor](../status-panel-under-cursor/README.md) to show it under the pointer instead.

| | |
|---|---|
| **Type** | JS mod |
| **Category** | Bars and panels |
| **Tested on** | Vivaldi 8.3.4191.47, Windows 11 (live in the harness: per-host request phases through a redirect chain, hover link, failed load, background tabs ignored) |
| **Author** | [faisalbhuiyan3038](https://github.com/faisalbhuiyan3038) |

![Firefox-Style Status Panel](screenshot.png)

## Install

JS mods are injected into Vivaldi's `window.html`. The easiest way is the repo's [one-time patcher](../../../tools/patcher/README.md):

1. Copy `firefox-status-panel.js` into the patcher's mods folder (`.js` into `tools/patcher/js/`).
2. Run `python tools/patcher/vivaldi_patcher.py patch`.
3. Restart Vivaldi. Run the patcher again after every Vivaldi update.

Doing it by hand or with a mod manager is covered in [docs/getting-started/js-mods.md](../../../docs/getting-started/js-mods.md).

## Changes

- **2026-12:** the mod listened for Electron event names (`did-start-loading`, `update-target-url`, …) that Vivaldi's Chromium `<webview>` never fires, so it showed nothing. It now uses `loadstart` / `loadcommit` / `loadstop` / `loadabort` and `targeturlchanged`.

## Known issues

- Vivaldi's own status bar or status overlay still shows hovered links too; hide it (**Settings → Appearance → Status bar**) if you see both.
