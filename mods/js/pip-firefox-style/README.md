# Firefox-style Picture-in-Picture for Vivaldi

Firefox / Yandex-style picture-in-picture: videos keep playing in PiP when you switch tabs, with captions, a full player, fullscreen on any monitor, and a window that opens where you last left it.

| | |
|---|---|
| **Type** | Replacement for Vivaldi's own PiP script (`picture-in-picture.js`) + JS mod (`pip-window-helper.js`, the UI helper) |
| **Category** | Pages and media |
| **Tested on** | Vivaldi 8.3.4191.64 (Chromium 156), Windows 11 (see *Tested*) |
| **Author** | [faisalbhuiyan3038](https://github.com/faisalbhuiyan3038) |
| **Upstream** | PiP Plus player ported from the Firefox mod `firefox-pip-fix` in faisalbhuiyan3038's own Firefox repo `firefox-mods-knowledge` |
| **Optional** | [vivid-menu](../vivid-menu/README.md), so **Back to tab** from fullscreen switches to the video's workspace |

## What it does

- **Keeps videos playing in PiP when you switch tabs**, and closes PiP when you come back. This is on by default, like in Yandex.
- **No stuck title.** Vivaldi's native video PiP shows the video title at the top until you hover over it and move away. This mod opens a *Document Picture-in-Picture* window instead, so that overlay is gone.
- **Captions toggle (CC)** inside the PiP window:
  - The video's own subtitle tracks (WebVTT `<track>`, HLS subtitles) are shown and hidden directly. This covers kisskh, Vimeo and most HTML5 players. If a site keeps empty placeholder tracks, the mod picks a track that actually has subtitles, in your browser's language when there is one. When PiP closes, the tracks go back to how the site had them.
  - Sites that draw captions as page text and have no subtitle tracks get that text mirrored into the PiP window, the way Firefox does it: YouTube, Netflix, Prime Video and Disney+. On YouTube, CC also turns YouTube's own captions on, and turns them off again when PiP closes.
- **Fullscreen on the PiP's monitor** (button, `F` or double-click), like Firefox and Yandex. Move the PiP window to your second monitor, press F, and the video goes fullscreen *on that monitor*; your browsing window on the other monitor isn't touched. You get the same controls and captions as in PiP.
  - Chromium can't make a PiP window fullscreen, so the UI helper (`pip-window-helper.js`, see Install) moves the video's tab into its own fullscreen window on that monitor.
  - **F**, **Esc** or a double-click puts the tab back in its original place, workspace and stack, and the video drops back into PiP.
  - While the fullscreen window is open, Vivaldi's **Always use Auto-hide in Fullscreen** setting is switched off and then switched back on. Vivaldi applies that setting to every window whenever the active window is fullscreen, so your other windows would otherwise go into auto-hide too, and clicking one could crash Vivaldi. The fullscreen window hides Vivaldi's interface either way. If Vivaldi closes in the meantime, the setting is restored on the next start.
  - **Back to tab** returns the tab and switches to it, and to its workspace if [vivid-menu](../vivid-menu/README.md) is installed. **X** returns it and pauses the video.
  - Without the helper, F only maximizes the PiP window, which Chromium caps at about half the screen.
- **Opens where you last left it, on any monitor**, like Firefox. Drag a PiP window to your second monitor once, and every later PiP opens there, on every site. This includes automatic ones on tab switch and the one that comes back after fullscreen. The helper remembers the monitor, the nearest corner and the size. If that monitor isn't connected, PiP stays on a screen that is. Chromium itself always opens PiP bottom-right on the primary monitor, so the window shows up there for a moment and then jumps to its place. Needs the UI helper; it can be turned off in the settings.
- **No black bars.** The PiP window takes the video's own shape: 16:9, 4:3, 21:9 or vertical 9:16. Its size is the size you last left a PiP window at, measured by area, so a vertical video gets a tall window of about the same size instead of a huge one.
  - If the video changes shape while playing (an ad, then the film), the window follows.
  - Resize the window to another shape and it snaps back a moment after you let go, keeping the side you dragged most. The window stays in its corner.
  - Bars that are part of the picture itself (a 21:9 film inside a 16:9 file) can be cropped with **Z** (zoom to fill).
- **A modern player UI**:
  - The same layout as PiP Plus in Firefox: title and gear / back to tab / close at the top, and one frosted-glass floating bar with the timeline over time · back, play, forward · volume, speed, loop, snapshot, captions, fullscreen.
  - Seek bar that grows on hover, with buffered ranges, a knob and a time bubble under the pointer. Drag it, or scroll the wheel over it to seek ±5 s.
  - Title at the top, shown only with the controls.
  - Tooltips with their keyboard shortcut.
  - Volume slider that slides out of the mute button.
  - Feedback:
    - On-screen readout for volume, speed, zoom and captions.
    - Play/pause flash.
    - ±seek ripples that add up (+10s, +20s…).
    - Buffering spinner.
    - Replay button at the end.
    - Slight dim while paused.
  - A thin progress line along the bottom edge is the only thing left on screen while the controls are hidden.
  - Click the time to switch between elapsed and remaining.
  - Live streams show a pulsing LIVE badge. When you're behind the live edge it turns into "Go live".
  - The layout adapts to tiny windows.
  - The browser's own video controls are switched off while the video is in the player, so they don't show through.
- **The PiP Plus player** (ported from the Firefox mod in `firefox-pip-fix`). It has the same look and options:
  - Accent-colored play button, round glass buttons, compact mode, and an accent color you pick.
  - **Speed panel:** click the `1×` button for a 0.25–3× slider and presets. Use `[` `]` to step and `\` to reset.
  - **A-B loop:** `L` sets A, then B, then clears. The loop region shows on the timeline.
  - **Snapshot:** `S` copies the current frame to the clipboard and saves a PNG. It isn't available for cross-origin or DRM video.
  - **Double-click the left or right 30 %** of the window to skip. Shift+wheel seeks 5 s.
  - **Window:** snap to corners with the panel or Ctrl+Arrows, and size presets S/M/L/XL, both through the UI helper.
  - **Video:** Fit, Fill (crop) or Stretch, and zoom up to 200 %.
  - **Subtitles:** size, background, raise (or Shift+↑/↓), font and color.
  - **Page subtitles in PiP:** sites with no subtitle tracks and no built-in rule get PiP Plus's subtitle core. It finds captions the player draws in HTML (JW Player, Playerjs, Kodik, custom players) or the `.vtt`/`.srt`/`.ass` files the page downloaded. A sync offset is available when the file could be read. Real subtitle tracks and the YouTube/Netflix/Prime/Disney+ rules still come first.
    - Subtitles show up as soon as PiP opens. A caption element whose class or id says so (`subtitle`, `caption`, `cue`, e.g. movy's `span.vp-cue`) is used right away. If the page shows nothing in HTML, the downloaded subtitle file takes over after 1.5 s.
    - Subtitle files are read without cookies first, so CDNs that allow any origin work. Seek-preview sprites (`thumbs.vtt`) are skipped.
- **Players embedded from another site** (a YouTube or Vimeo player on a blog, or arrowtv.net playing inside `player.cinezo.live`): Chromium only lets the top-level page open the enhanced window. Right-click the hover button **on the player** and choose what **Players embedded from other sites** should do:

  | Choice | Reloads the player | Always on top | |
  |---|---|---|---|
  | **Native PiP** (default) | no | yes | Chromium's plain PiP window. |
  | **Live mirror in the enhanced window** | no | yes | The enhanced window shows a live copy of the picture. Nothing moves or reloads, and all controls and captions work except fullscreen. |
  | **Small window** | no | **no** | The tab moves into a small window that shows only the player, with the site's own controls. |
  | **Reload into the enhanced window** | yes | yes | The player moves into the enhanced window. |
  | **Reload, keep the site's player** | yes | yes | The same, without the enhanced controls on top. |

  - **Live mirror:** the sound keeps coming from the tab, so the volume and mute buttons change the player there. The picture is at most 1920 pixels wide. If Chromium doesn't let the mod read the video (DRM, or a video file from another server that doesn't allow it), the same click opens native PiP instead. Needs the UI helper.
  - **Small window:** Vivaldi's interface is hidden, with a slim bar that names the site and has room to drag the window, **Back to tab** and **Close** (which also pauses). `Alt+P` goes back too, as long as the tab is still on that page. The tab returns to its window, place, workspace and stack. The window opens where you last left it. Tabs that the player opens (ads) go to your main window in the background. Vivaldi doesn't make windows much smaller than about 660 × 400. Needs the UI helper.
  - **Reload:** the mod waits for the same film to load (skipping pre-roll ads by their length), seeks back to where you were, resumes, and puts the enhanced controls over it. Closing the window does the same in reverse.
    - Volume, mute and subtitles carry over. Players that draw their own subtitles (arrowtv's) turn them off when they reload, so the enhanced window shows the same subtitle file itself. If you keep the site's player, pick them again there.
    - The reloaded player has no click to start it with sound, so Chromium may only let it play muted. The first click or key press in the window then brings the sound back; that click only unmutes.
    - Expect a few seconds of rebuffering each way. The player may also forget the server or subtitle language you picked.
- A hover button on videos, like stock Vivaldi. **Right-click it for settings.** `Alt+P` toggles PiP for the best video on the page.
- **⚙ settings panel** inside the PiP window. Changes apply right away and reach other tabs' PiP windows (see *Settings*).
- **Works in extension pages too.** Some extensions play video in their own tab (a `chrome-extension://` page). Vivaldi never injects its PiP component there, so those videos normally get no PiP at all. The UI helper injects the mod into those pages itself, once a page has a video, so you get the same button, auto-PiP on tab switch, captions and fullscreen. Needs the UI helper.

## Install

Switch on **Firefox-style Picture-in-Picture for Vivaldi** in the [Vivaldi Mods installer](../../../README.md#install-mods), press **Apply** and restart Vivaldi.

### By hand

**With the [patcher](../../../tools/patcher/README.md):** copy `picture-in-picture.js` to `tools/patcher/picture-in-picture/picture-in-picture.js` and `pip-window-helper.js` into `tools/patcher/js/`, then run `python tools/patcher/vivaldi_patcher.py patch`. It backs up the stock file, and `unpatch` restores it. Re-run after every Vivaldi update.

**Without the patcher:**

1. Close Vivaldi.
2. Go to `<Vivaldi>\Application\<version>\resources\vivaldi\components\picture-in-picture\`
   (for example `%LOCALAPPDATA%\Vivaldi\Application\7.x.xxxx.xx\resources\vivaldi\components\picture-in-picture\`).
3. **Back up** the original `picture-in-picture.js`.
4. Replace it with `picture-in-picture.js` from this folder.
5. **UI helper, needed for fullscreen on another monitor and for remembering the PiP position:** add `pip-window-helper.js` to Vivaldi's UI like your other `window.html` mods. Copy it next to your other custom JS mods (e.g. `resources\vivaldi\custom-js\`), then add `<script src="custom-js/pip-window-helper.js"></script>` before `</body>` in `window.html`. You can also add it with your mod manager.
6. Start Vivaldi.

Vivaldi updates overwrite both files, so copy them in again after each update.

## Flags for automatic PiP on tab switch

The automatic part uses Chromium's auto-PiP media-session hook, the same one *Better Auto PiP* needs. Open `vivaldi://flags`, search for **picture-in-picture**, and enable:

- **Auto picture-in-picture for video playback** (`#auto-picture-in-picture-for-video-playback`)
- **Document Picture-in-Picture API** (`#document-picture-in-picture-api`), if it is listed and not already on

Leave **browser-initiated automatic picture-in-picture** **disabled**. Otherwise Chromium may open its own native PiP window, which has the title bug.

If a site asks about "Automatic picture-in-picture", allow it. You can also set it in the site's settings.

Without the flag, the mod falls back to trying PiP on `visibilitychange`. That only works if you interacted with the page within the last few seconds, which is a browser restriction.

Chromium only offers auto-PiP when a tab **stops being the active tab**. If the video's tab gets hidden some other way, Chromium stays silent. One example is the tab coming back from the fullscreen window as a background tab. The UI helper covers this:
- It makes the video tab active for a split second, then hands the active spot back to the tab you're on.
- Chromium sees a normal tab switch and offers PiP. You may notice a brief flash of the video tab.
- It happens at most once every 10 seconds.
- If it doesn't help on a page, for example because auto-PiP is blocked for that site, the mod stops trying there.

The page's DevTools console, with Verbose shown, logs which route was used: `browser asked`, `visibilitychange fallback` or `tab flip`.

## Keys inside the PiP window

| Key | Action |
| --- | --- |
| Space / K / click | Play / pause |
| ← / → | Seek back / forward (step set in settings) |
| ↑ / ↓ / mouse wheel | Volume (the wheel over the seek bar, or Shift+wheel, seeks ±5 s) |
| M | Mute |
| C | Captions on/off |
| Shift+↑ / Shift+↓ | Raise / lower subtitles |
| [ / ] or < / > | Slower / faster (0.25×–3×) |
| \ | Speed back to 1× |
| L | A-B loop: set A, set B, clear |
| S | Snapshot (clipboard + PNG) |
| Ctrl+Arrows | Snap the PiP window to a screen edge (needs the UI helper) |
| Double-click left / right 30 % | Skip back / forward |
| , / . (while paused) | Previous / next frame |
| 0–9 | Jump to 0 %–90 % |
| Home / End | Start / end |
| Z | Zoom to fill / fit |
| F / double-click | Fullscreen on the monitor the PiP window is on; press again to go back to PiP |
| Esc | Close an open panel; in fullscreen, back to PiP |

## Settings

There are two places, and both save to the same settings.

**⚙ in the PiP window** (player options, as in PiP Plus):
- Subtitles: page subtitles on/off, size, background, raise, sync offset, font, color
- Video: fit, zoom
- Controls: skip step (5/10/15/30 s), wheel volume, double-click to skip, compact, page title, and the speed, loop and snapshot buttons
- Window: snap to a corner, size presets
- Look: accent color
- Reset restores these player options. It doesn't touch the right-click settings.

**Right-click the hover button** (page and behaviour options):
- Auto-PiP on tab switch, close on return, only for videos with sound, fallback delay
- Enhanced window on/off. Off means native PiP, as before.
- Players embedded from other sites: native PiP (default), live mirror, small window, or one of the two reload modes (see above). Set it from the hover button on the player itself, since settings can be per site. The old reload checkboxes carry over.
- Open PiP where you last left it (on by default; needs the UI helper)
- Pause when the PiP window is closed, captions on by default, seek step
- Minimum video duration and size for the button and auto-PiP
- Button position (grid), opacity and toggle shortcut
- Blacklist: one entry per line, matched against the domain and path, e.g. `youtube.com/shorts`

Settings are stored in `chrome.storage` when this script can use it, which shares them across all sites. Otherwise they go in each site's `localStorage`, so they are per site. The settings dialog tells you which one is in use. In extension pages the mod runs as part of Vivaldi's UI, so those pages share one set of settings of their own, separate from the websites' settings.

## Tested

Tested on Vivaldi 8.3.4191.35 (Chromium 156), November 2026:

| Site | Manual PiP | Auto-PiP on tab switch / close on return | Captions in PiP | Fullscreen |
| --- | --- | --- | --- | --- |
| kisskh.co | ✅ | ✅ | ✅ native subtitles | ✅ fullscreen on monitor 2 from a PiP placed there; keys, captions and all four exits (F, Esc, Back to tab, X) |
| Vimeo | ✅ | ✅ | ✅ picks the real `<track>` subtitles | ✅ |
| Twitch (live) | ✅ shows LIVE, no progress bar | ✅ | – stream had no captions | ✅ |
| Plain HTML5 + WebVTT `<track>` | ✅ | ✅ | ✅ | ✅ |
| Dailymotion | not tested: the player is behind a sign-up wall in a fresh profile | | | |

Remembered position, tested on two monitors with different scaling: after the PiP was dragged to monitor 2 (a real OS-level window move), it opened there again when reopened manually, from auto-PiP on tab switch, on a different site, and when coming back from fullscreen. Four open/close cycles in a row didn't shift it. A saved position on a monitor that doesn't exist left the PiP on a visible screen.

Player UI and window shape, tested in an extension page with generated 16:9, 4:3, 21:9 and 9:16 videos and one that switches from 4:3 to 16:9 mid-play. The window matched each video's shape within 1 % when opened, followed the switch, and snapped back after being resized to another shape. Screenshots checked the controls shown and hidden, paused, ended, small and vertical windows, tooltips, seek bubble, volume, speed, zoom, captions and the fullscreen overlay.

Extension pages, tested with an unpacked extension that plays a video in its own tab: the mod is injected once the video appears; auto-PiP on tab switch, close on return, Alt+P, remembered position, and fullscreen with Esc back to PiP all work. In the test, Chromium didn't offer auto-PiP by itself (in that fresh profile it didn't for web pages either), so PiP opened through the tab-flip route described above.

Vivaldi only injects this script into a page once the page creates a `<video>`. On sites like archive.org, which create the player after you click play, the hover button and Alt+P appear after playback starts.

PiP Plus port, tested November 2026 on Vivaldi 8.3.4191.45 in a separate test profile, driven over DevTools with the `firefox-pip-fix` fixture pages:
- Playerjs-style DOM captions (dom) and an SRT drawn on a canvas (file) both reached the PiP window.
- A hidden native track still went the native-track route.
- Checked: speed panel and keys, A-B loop (playback stayed inside the region), skip step, double-click to skip, Shift+wheel, every kind of gear-panel control, persistence, Reset, outside-click closing, and snapshot to the clipboard.
- Not checked under automation: the snapshot PNG file (Vivaldi saves no downloads under DevTools control, not even from a normal page), and corner snapping and size presets (they need the UI helper).

Streaming sites, tested 26 November 2026 on Vivaldi 8.3.4191.47 (a separate copy and profile driven over DevTools) with Inception and English subtitles:

| Site | Player | Result |
| --- | --- | --- |
| movy.sx | top-level page | Alt+P opens the enhanced window. Subtitles (`span.vp-cue`) on the first check, under 1 s; before this they needed three caption lines. Its `eng.vtt` loads and matches. Auto-PiP on tab switch works when Chromium offers it. |
| vivarium.st | top-level page | The site's own PiP button and auto-PiP (the fallback, after an ad popup hid the tab) open the enhanced window. That source had no subtitles to check. |
| arrowtv.net | `player.cinezo.live` frame | Default: native PiP. With the reload option on: the enhanced window, resumed at 5:13 after starting at 5:00, and moved back to the page at the right time when closed. Auto-PiP: see the limitation below. |
| rivestream.app | — | Not testable under automation: it uses `disable-devtool`, which closes the tab as soon as DevTools is attached. |

Fixtures (the `firefox-pip-fix` pages with LF line endings): Playerjs DOM captions and the canvas SRT reach PiP in about 1.9 s, including about 1 s of measuring overhead (before: 6 s). Note: the fixtures' `subs.vtt` checked out with CRLF line endings breaks the fixture's own parser, so those pages then show no captions at all.

Embedded players without a reload, tested 27 December 2026 on Vivaldi 8.3.4191.64 (a separate copy and profile, hidden, driven over DevTools):

| Player | Live mirror | Small window |
| --- | --- | --- |
| YouTube embed (720p, 24 fps) | ✅ 24 pictures a second, also with the tab in the background; captions, seeking, closing | ✅ there and back without a reload |
| Vimeo embed, unprotected (720p, 24 fps) | ✅ the same; that video has no captions | ✅ there and back without a reload |
| Vimeo embed, DRM | not tested: Vimeo refused to play it in that run. A local player set up for DRM falls back to native PiP | ✅ there and back without a reload |
| arrowtv.net | not tested: its player didn't start in the test profile | not tested |

Processor load of the whole browser, with the video's tab in the background, as a share of one core of a laptop with Intel UHD 620 graphics (one 12-second measurement each, so only a rough guide):

| Video | Native PiP | Live mirror |
| --- | --- | --- |
| 1080p, 24 fps | 67 % | 59 % |
| 1080p, 60 fps | 58 % | 163 % |

`test-embeds.mjs` repeats the checks that need no real site; how to run it is at the top of the file. It needs a copy of Vivaldi and refuses the installed one.

## Notes and limitations

- Chromium always draws a thin title bar on document PiP windows, showing the site's origin and Chromium's own back-to-tab button. It sits above the video and doesn't cover it.
- The mod's own "Back to tab" button puts the video back, switches to its tab and closes PiP.
- While a video is fullscreen on another monitor, its tab lives in that fullscreen window. Leave with F, Esc or the buttons. Closing that window with Alt+F4 closes the tab, just like closing any window.
- Caption mirroring depends on each site's markup. YouTube is the most reliable. The other sites are best effort and may break when a site changes its player. Crunchyroll draws subtitles on a canvas, so they can't be mirrored.
- Videos inside closed shadow DOMs or cross-origin iframes are only handled when the script runs in that frame.
- **Small window:** it can't stay on top of other windows. Chromium has no such option for ordinary windows, only for PiP, so that would need a separate app. If you close your main window meanwhile, **Back to tab** turns the small window into a normal one. Closing it with Alt+F4 closes the tab.
- **Live mirror:** if the player swaps its whole video element (some do for the next episode), the PiP window closes; open it again. 60 fps video costs clearly more processor time than native PiP (see *Tested*). Opening by itself on a tab switch has the limit described next. With **Small window** chosen, auto-PiP uses native PiP.
- **Live mirror and small window** don't work for players in a fully sandboxed frame (one without an address of its own). Those get native PiP.
- **Auto-PiP for players embedded from another site (arrowtv):** Chromium never offers auto-PiP to a player inside a cross-origin frame. It didn't ask either the frame's handler or the top page's, even with the site allowed and `#browser-initiated-automatic-picture-in-picture` on. So auto-PiP there only works through the `visibilitychange` fallback, within a few seconds of clicking in the player. Native PiP has the same limit.
- The site's own PiP button opens the enhanced window: the mod catches the page's `requestPictureInPicture()` calls. A page whose CSP blocks inline scripts keeps its native PiP.
- Uninstall: with the patcher, run `python tools/patcher/vivaldi_patcher.py unpatch` (or switch the mod off on the installer page and press Apply). By hand, put your backed-up original `picture-in-picture.js` back and remove the `pip-window-helper.js` line from `window.html`.
