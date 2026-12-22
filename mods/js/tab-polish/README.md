# Tab Polish

A volume slider for every tab that plays sound, notes you can pin to a tab, and hibernated tabs that finally look hibernated.

| | |
|---|---|
| **Type** | JS mod + CSS |
| **Category** | Tabs |
| **Tested on** | Vivaldi 8.3.4191.47, Windows 11 (`test-tab-polish.mjs`, 27 checks) |
| **Author** | [faisalbhuiyan3038](https://github.com/faisalbhuiyan3038) |
| **Requires** | [VividMenu](../vivid-menu/README.md) (its CSS styles the mixer frame) |
| **Optional** | [mod-config](../mod-config/README.md), for the options |

![Tab Polish](screenshot.png)

## What it does

| Feature | How |
|---|---|
| **Volume mixer** | **Alt+V**, or Alt+click a tab's speaker icon. Every tab that's playing (or muted) gets a row: favicon, title, a 0–100% slider and Mute/Unmute. The volume is remembered per site and applied again when the site plays. Dragging to 0 mutes the tab and keeps the volume it had; dragging back up or Unmute brings the sound back. Mute is Vivaldi's own, so the tab's speaker icon always follows. Vivaldi itself only has mute. |
| **Tab notes** | Tab menu → **Add note…** ("reply by Friday"). The tab gets a small dot after its title; hover the tab to read the note in Vivaldi's own hover card (stack cards too), or hover the dot. **Edit note…** / **Remove note** appear once there is one. Notes survive restarts and go away when you close the tab. |
| **Hibernated look** | Hibernated tabs get a faded title and a grey favicon, as in Edge and Chrome. Stock Vivaldi draws them exactly like loaded tabs. Hovering brings them back to full strength. |

## Install

Switch on **Tab Polish** in the [Vivaldi Mods installer](../../../README.md#install-mods), press **Apply** and restart Vivaldi.

### By hand

1. Install [VividMenu](../vivid-menu/README.md) first (both its files). Updating? Copy its `VividMenu.js` again too: an older one leaves notes out of the hover card.
2. Copy `TabPolish.js` into the patcher's `js/` folder (below `VividMenu.js` in `order.txt`) and `TabPolish.css` into `css/`.
3. Run `python tools/patcher/vivaldi_patcher.py patch` and restart Vivaldi.

The CSS alone gives nothing; the JS marks the tabs and builds the mixer.

## Options

In **Settings → Appearance → Mod Config**, panel *Tab Polish* (needs [mod-config](../mod-config/README.md); restart Vivaldi after a change): the volume mixer, tab notes and hibernated look on or off, and the mixer shortcut (`alt+v`).

## Testing

```
node tools/harness/vh.mjs launch
node mods/js/tab-polish/test-tab-polish.mjs
```

Sandbox only: it closes the window's tabs and resets Tab Polish's storage. It hibernates a real tab, adds a note through the tab menu, reloads the mod to check the note comes back from storage, removes it, then moves the mixer's slider and reads the volume back from an `<audio>` element in the page. It also hovers tabs with and without a note (and a stack) to read the hover card, and plays a faint 19 kHz tone to check the tab's icon after every mixer action.

## Known issues

- **No boost above 100%.** Boosting needs Web Audio, which silences media from other origins (most video sites), so the slider stops at 100%.
- At 1–2% very quiet audio can be too faint for Chromium to count as sound, so Vivaldi hides the icon until it gets louder.
- A long note is cut to 6 lines in a tab's hover card, 2 in a stack's. With hover cards turned off in Vivaldi's settings, only the dot shows the note.
- Pages that set their own volume (YouTube's slider, for example) can override the mixer until the next time playback starts.
- Store pages and `vivaldi://` pages don't allow scripts, so their sliders do nothing (Mute still works).
- Notes are stored by Vivaldi's tab `ext_id`; a tab closed and then reopened from the trash comes back without its note.
