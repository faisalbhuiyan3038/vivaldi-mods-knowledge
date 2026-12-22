# Firefox-Style Status Panel

A Firefox-style status panel in the bottom-left corner. While the tab you're looking at loads, it walks through every host the page talks to (redirects, CDNs, APIs): *Connecting to* / *Waiting for* / *Transferring data from* each one, read from `chrome.webRequest`. Hovering a link shows its URL. Add [status-panel-under-cursor](../status-panel-under-cursor/README.md) to show it under the pointer instead.

| | |
|---|---|
| **Type** | JS mod |
| **Category** | Bars and panels |
| **Tested on** | Vivaldi 8.3.4191.57, Windows 11 (live in the harness: load and hover text, switching away from and back to loading tabs, waking hibernated tabs) |
| **Author** | [faisalbhuiyan3038](https://github.com/faisalbhuiyan3038) |

![Firefox-Style Status Panel](screenshot.png)

## Install

Switch on **Firefox-Style Status Panel** in the [Vivaldi Mods installer](../../../README.md#install-mods), press **Apply** and restart Vivaldi.

### By hand

With the [patcher](../../../tools/patcher/README.md):

1. Copy `firefox-status-panel.js` into the patcher's mods folder (`.js` into `tools/patcher/js/`).
2. Run `python tools/patcher/vivaldi_patcher.py patch`.
3. Restart Vivaldi. Run the patcher again after every Vivaldi update.

Doing it by hand or with a mod manager is covered in [docs/getting-started/js-mods.md](../../../docs/getting-started/js-mods.md).

## Changes

- **2026-12:** the panel stayed on "Transferring data from…" or a hovered link after you switched away from a tab that was still loading, often one waking from hibernation. It now follows the tab you switch to. Waking tabs also show their progress from the first request.
- **2026-12:** the mod listened for Electron event names (`did-start-loading`, `update-target-url`, …) that Vivaldi's Chromium `<webview>` never fires, so it showed nothing. It now uses `loadstart` / `loadcommit` / `loadstop` / `loadabort` and `targeturlchanged`.

## Test

With the harness Vivaldi running (`node tools/harness/vh.mjs launch`):

```
node mods/js/firefox-status-panel/test-firefox-status-panel.mjs
```

## Known issues

- Vivaldi's own status bar or status overlay still shows hovered links too; hide it (**Settings → Appearance → Status bar**) if you see both.
