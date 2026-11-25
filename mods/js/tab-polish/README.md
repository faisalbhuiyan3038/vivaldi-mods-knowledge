# Tab Polish

A volume slider for every tab that plays sound, notes you can pin to a tab, and hibernated tabs that finally look hibernated.

| | |
|---|---|
| **Type** | JS mod + CSS |
| **Tested on** | Vivaldi 8.3.4191.47, Windows 11 (`test-tab-polish.mjs`, 11 checks) |
| **Author** | Faisal Bhuiyan |
| **Requires** | [VividMenu](../vivid-menu/README.md) (its CSS styles the mixer frame) |

## What it does

| Feature | How |
|---|---|
| **Volume mixer** | **Alt+V**, or Alt+click a tab's speaker icon. Every tab that's playing (or muted) gets a row: favicon, title, a 0–100% slider and Mute/Unmute. The volume is remembered per site and applied again when the site plays. Vivaldi itself only has mute. |
| **Tab notes** | Tab menu → **Add note…** ("reply by Friday"). The tab gets a small dot after its title; hover the dot to read the note. **Edit note…** / **Remove note** appear once there is one. Notes survive restarts and go away when you close the tab. |
| **Hibernated look** | Hibernated tabs get a faded title and a grey favicon, as in Edge and Chrome. Stock Vivaldi draws them exactly like loaded tabs. Hovering brings them back to full strength. |

## Install

1. Install [VividMenu](../vivid-menu/README.md) first (both its files).
2. Copy `TabPolish.js` into the patcher's `js/` folder (below `VividMenu.js` in `order.txt`) and `TabPolish.css` into `css/`.
3. Run `python tools/patcher/vivaldi_patcher.py patch` and restart Vivaldi.

The CSS alone gives nothing; the JS marks the tabs and builds the mixer.

## Options

At the top of `TabPolish.js`: `FEATURES` (`mixer`, `notes`, `hibernatedLook`) and `MIXER_KEY` (`alt+v`).

## Testing

```
node tools/harness/vh.mjs launch
node mods/js/tab-polish/test-tab-polish.mjs
```

Sandbox only: it closes the window's tabs and resets Tab Polish's storage. It hibernates a real tab, adds a note through the tab menu, reloads the mod to check the note comes back from storage, removes it, then moves the mixer's slider and reads the volume back from an `<audio>` element in the page.

## Known issues

- **No boost above 100%.** Boosting needs Web Audio, which silences media from other origins (most video sites), so the slider stops at 100%.
- Pages that set their own volume (YouTube's slider, for example) can override the mixer until the next time playback starts.
- Store pages and `vivaldi://` pages don't allow scripts, so their sliders do nothing (Mute still works).
- Notes are stored by Vivaldi's tab `ext_id`; a tab closed and then reopened from the trash comes back without its note.
