# Embedded players in PiP: live mirror and small window

**Status:** approved 27 December 2026. **Mod:** `mods/js/pip-firefox-style/`. **Branch:** `feat/containers`. Nothing from `feat/frameless-pip`, which is being dropped.

## Why

A player embedded from another site can only reach the enhanced PiP window by being moved into it, which reloads it: seconds of buffering, a lost server or subtitle choice, sometimes sound that needs a click. We want PiP for these players without a reload and without a separate app.

## What the user gets

One setting replaces the two embed checkboxes. Right-click the PiP button, **Players embedded from other sites**:

| Choice | Value | What happens |
|---|---|---|
| Native PiP (default) | `native` | As today |
| Live mirror | `mirror` | The player stays in its tab. Its picture appears in the enhanced PiP window, always on top, with the mod's controls and captions |
| Small window | `window` | The tab moves into a small window that the player fills, with the site's own controls. Not always on top |
| Reload into the enhanced window | `reload` | As today |
| Reload, keep the site's player | `reload-own` | As today |

Saved settings carry over: `iframeReload` off becomes `native`; on becomes `reload`, or `reload-own` when `iframeNativePlayer` was on.

**Live mirror**
- Play, seek, volume, speed, A-B loop, snapshot, captions, title, size, position and shape work as they do for normal videos. The sound comes from the tab.
- Closing never reloads anything. X pauses, Back to tab keeps playing, returning to the tab closes an automatic PiP: the existing settings decide.
- Video that can't be read (DRM, or a file from a site that doesn't allow it) opens native PiP instead, from the same click.
- No fullscreen button in this version, as with today's reloaded players.

**Small window**
- A 28 px bar on top: drag it, **Back to tab**, and close (goes back and pauses). The rest is the player.
- It opens where it was last left, or bottom right on the tab's screen. Vivaldi's own minimum is about 500 × 400, so the first size is 664 × 400, which fits 16:9 without black bars.
- Back to tab returns the tab to its window, place, workspace and stack. Alt+P does the same.
- Only on request. An automatic PiP on tab switch uses native PiP in this mode.

## Approaches

Measured on 27 December 2026, Vivaldi 8.3.4191.64 (Chromium 156), Intel UHD 620, hidden sandbox.

| Approach | Result |
|---|---|
| Small window that stays on top | Not possible without an app. `window.open(…, 'alwaysOnTop')` is ignored, `chrome.app.window.create` and a PiP window opened by Vivaldi's UI both crash the browser, and a tab can't be moved into a PiP window |
| Mirror over WebRTC | Works at 720p, but a common privacy setting (`disable_non_proxied_udp`) stops it completely |
| Mirror with WebCodecs | 15 to 21 fps at 1080p, about 0.2 s late |
| **Mirror with transferred `ImageBitmap`s (chosen)** | 1080p24: 24 fps, 4 ms late. 1080p60: 59 fps, 54 in a hidden tab. No encoding, no quality loss |
| **Small window by moving the tab (chosen as second option)** | No reload either way: the page's start time stayed the same after moving out and back |

## How it works

**Mirror.** The frame's script reads the video with `captureStream()` and `MediaStreamTrackProcessor`, draws each picture to an `OffscreenCanvas` and transfers it as an `ImageBitmap`. The top page's script opens the PiP window and shows the pictures on a canvas. `RemoteVideo` stands in for the video element, so the player code keeps using `this.video`. Captions are read in the frame and sent as text.

**Small window.** The top page's script puts the `<iframe>` in the browser's top layer (`popover="manual"`), where it fills the page without being moved in the document, so it doesn't reload. The UI helper moves the tab to a new window, hides Vivaldi's interface there and adds the bar.

## Rules the code must keep

1. **The host page never gets the player's picture.** Pictures and controls travel only over a `MessagePort` that the top script creates and sends into the frame. The frame accepts it only with a one-time code passed through the UI helper, which page scripts can't reach. No helper means no mirror: native PiP instead.
2. Neither new mode ever moves the `<iframe>` in the document.
3. At most two pictures are on their way at a time. Newer ones are dropped, so a slow PC gets fewer frames, not a growing delay.
4. Closing stops the capture. Nothing keeps running in the frame.
5. The page gets back every attribute and style that was changed.

## Not goals

Fullscreen from the mirror, an always-on-top small window, automatic small windows, protected video in the mirror, players nested more than one frame deep filling the small window.

## Known limits

- Automatic PiP for embedded players keeps today's limit: Chromium only allows it within a few seconds of a click in the player.
- Real streaming sites are untested so far; the last task checks them.
