# PiP for Embedded Players Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Give players embedded from other sites a live, always-on-top PiP mirror and a small-window mode, both without reloading the player.

**Architecture:** The frame's script captures the video and transfers `ImageBitmap`s over a private `MessagePort`; the top page's script shows them in the existing `PlayerSession`, driven by a stand-in video object. The small window moves the real tab with the UI helper while the `<iframe>` fills the page from the top layer.

**Tech Stack:** Plain JavaScript in the two existing mod files, Node 22 test script on the repo's harness.

**Spec:** `docs/superpowers/specs/2026-12-27-pip-embeds-design.md`

## Global Constraints

- Work on the current branch, `feat/containers`, in this checkout. Take nothing from `feat/frameless-pip`. Commit the spec and this plan first.
- Never patch or launch the user's real Vivaldi. Tests use a copied install and the hidden sandbox, one browser at a time, and stop it when done (`tools/harness/AGENTS.md`).
- `picture-in-picture.js` stays one file: Vivaldi loads only that file. No `innerHTML`. No new dependencies.
- No test clips, copies of Vivaldi or other binaries in git. No Claude attribution in commits. Don't push.
- `embedMode` values, exactly: `native`, `mirror`, `window`, `reload`, `reload-own`. Default `native`.
- Pictures are never scaled up, and are at most 1920 px wide.

## Review Focus

1. The embedded player is removed or navigates while mirrored: the PiP window closes instead of freezing (Task 3).
2. The video is paused when PiP opens, or is sought while paused: the right picture shows, not black (Task 3).
3. The host page forges the mod's messages: it gets no pictures (Task 2).
4. The player swaps its source (an ad, then the film): the mirror continues and the window takes the new shape (Task 3).
5. The original window was closed while the small window was open: the tab survives as a normal window (Task 5).

---

### Task 1: One setting, and a test that can run the mod

**Files:**
- Modify: `mods/js/pip-firefox-style/picture-in-picture.js` (`SCHEMA`, `normalize`, `Settings.open`, the Reset list in `renderSettings`, every use of `iframeReload` / `iframeNativePlayer`)
- Create: `mods/js/pip-firefox-style/test-embeds.mjs`

**Interfaces:**
- Produces: `S.embedMode`; `const embedReloads = () => S.embedMode === 'reload' || S.embedMode === 'reload-own'`
- Produces, in the test: `open(query) -> tabId`, `inFrame(tabId, fn, ...args)`, `inTop(tabId, fn, ...args)` (all via `chrome.scripting`), `setMode(mode)`, `pipWindow() -> chrome window | null` (the one with `alwaysOnTop`), `part(name, fn)`

- [ ] **Step 1: Prepare the copied install** (about 1 GB, on E:)

```powershell
robocopy "$env:LOCALAPPDATA\Vivaldi\Application" E:\vh\pip-vivaldi\Application /E /NFL /NDL /NJH
```

Make a mods folder `E:\vh\pip-mods` with `picture-in-picture\picture-in-picture.js` and `js\pip-window-helper.js` copied from this checkout, then run `python tools/patcher/vivaldi_patcher.py patch --vivaldi E:\vh\pip-vivaldi\Application --mods E:\vh\pip-mods --yes`. Before the first run, confirm from the patcher's output that the path is the copy. The test's own setup repeats the copy-files and patch steps on every run, and refuses to start when `VIVALDI_EXE` is unset or inside `%LOCALAPPDATA%\Vivaldi`.

- [ ] **Step 2: Write the test's fixture server and first checks**

Usage: `node mods/js/pip-firefox-style/test-embeds.mjs <clip.mp4> [parts]`, with the ffmpeg command for a 40 s 1080p24 clip with quiet sound in the header comment. Host page on `http://localhost:8765`, player on `http://127.0.0.1:8765/embed` with `window.born = Date.now()`. The clip route supports byte ranges.

```js
check('old "reload" setting carries over', await modeAfter({ iframeReload: true }) === 'reload');
check('old "own player" setting carries over', await modeAfter({ iframeReload: true, iframeNativePlayer: true }) === 'reload-own');
check('no old setting means native', await modeAfter({}) === 'native');
check('an unknown value means native', await modeAfter({ embedMode: 'x' }) === 'native');
check('the dialog offers five choices', (await dialogOptions()).length === 5);
```

`modeAfter` saves the raw settings, reloads the page, opens the settings dialog and returns the select's value. The dialog sits in a closed shadow root, so give `window.__vivaldiFpipState()` (isolated world only) the fields `{ embedMode, embedModes, dialogOpen }` next to its current report.

- [ ] **Step 3: Run it.** Expected: the five checks FAIL.
- [ ] **Step 4: Implement.** `embedMode` enum in `SCHEMA`; the old keys leave `SCHEMA` and are read only in `normalize` when `embedMode` is missing. In the dialog, one labelled `<select>` replaces both checkboxes, with the spec's wording. `patchPagePip` lets the site's own PiP call through when the mode is `native`; its subtitle-file sniffing stays limited to `embedReloads()`.
- [ ] **Step 5: Run it.** Expected: 5 PASS. Then check by hand in the sandbox that `reload` still opens the enhanced window and resumes.
- [ ] **Step 6: Commit** `feat(pip): one setting for embedded players`

### Task 2: Private channel and picture capture

**Files:** Modify `picture-in-picture.js` (new `Mirror` object after `Frame`), `pip-window-helper.js` (`handle`), `test-embeds.mjs`

**Interfaces:**
- Consumes: `S.embedMode`, `Helper.ask`, `Frame.post`, `Frame.iframeFor`, `Frame.state`
- Produces, helper requests: `{ fpip: 'mirrorOffer', code }` and `{ fpip: 'mirrorTake' } -> { ok, code }`, one per tab, single use, valid for 10 s
- Produces, frame side: `Mirror.canCapture(video) -> boolean`; `Mirror.request(video, auto) -> Promise<boolean>`; `Mirror.active -> boolean`
- Produces, window messages: `{ type: 'open', mode: 'mirror', auto, state }` up, `{ type: 'mirror', code }` plus one port down
- Produces, port messages, frame to top: `{ b: ImageBitmap }`, `{ ev: string, s: State }`, `{ cap: string[] }`, `{ cc: { on, available } }`, `{ toast: string }`; top to frame: `{ ack: 1 }`, `{ set: { currentTime | volume | muted | playbackRate } }`, `{ do: 'play' | 'pause' | 'stop' }`, `{ cc: { on, user } }`, `{ subOffset: number }`, `{ subsBridge: true }`
- `State`: `{ t, d, paused, ended, muted, vol, rate, w, h, ready, buffered: [[a,b]], seekable: [[a,b]] }`

- [ ] **Step 1: Write the failing tests**

```js
check('a click in the player opens an always-on-top window', (await pipWindow())?.alwaysOnTop === true);
check('pictures arrive at the clip\'s rate', rate >= 20);            // 1080p24, over 3 s
check('they keep coming in a hidden tab', hiddenRate >= 20);         // 15 s after switching away
check('the player did not reload', bornAfter === bornBefore);
check('unreadable video opens native PiP', nativePip === true && (await pipWindow()) === null); // clip from the other host, no CORS
check('forged "mirror" message with a port gets nothing', forgedMessages === 0);   // from the page's own world
check('forged "toggle" leaks no picture to page listeners', pageSawBitmap === false);
```

Click with `vh.input({ action: 'click' })` on the PiP button inside the frame, so the click is real. Native PiP is `document.pictureInPictureElement` in the frame. Rates come from a counter in `__vivaldiFpipState().mirror`.

- [ ] **Step 2: Run part 2.** Expected: FAIL.
- [ ] **Step 3: Implement.**
  - `canCapture`: false when `video.mediaKeys` is set, `captureStream()` throws, or it returns no video track. Checked before anything opens, so `openPip` can fall through to native PiP with the same click.
  - `request`: make a code with `crypto.randomUUID()`, await `mirrorOffer`, then post `open`. Resolve false after 1500 ms or without a helper.
  - Top side: await `mirrorTake`, open the window through the shared opener (see Task 3), create the `MessageChannel`, send the port to the frame with the code. Ignore a second `open` while a session exists, except from the same frame, which closes it.
  - Frame side: accept a port only when `code` equals its own pending one, then clear it.
  - Capture loop: at most two unacknowledged pictures, otherwise drop. Resize the `OffscreenCanvas` when the picture's size changes. Stop unused audio tracks of the captured stream.
  - `Auto.onVisibility` in a frame does nothing while `Mirror.active`.
- [ ] **Step 4: Run part 2.** Expected: PASS.
- [ ] **Step 5: Commit** `feat(pip): mirror embedded players without a reload`

### Task 3: The full player on the mirror

**Files:** Modify `picture-in-picture.js` (new `class RemoteVideo extends EventTarget`; `PlayerSession.open`, `mount`, `restore`, `snapshot`, `PIP_CSS`), `test-embeds.mjs`

**Interfaces:**
- Consumes: the port messages of Task 2
- Produces: `new RemoteVideo(port, state)` with the video members `PlayerSession` uses: `currentTime`, `duration`, `paused`, `ended`, `muted`, `volume`, `playbackRate`, `videoWidth`, `videoHeight`, `readyState`, `buffered`, `seekable`, `textTracks` (`null`), `play()`, `pause()`, `getAttribute()`; plus `view: HTMLCanvasElement` and `stop()`
- Produces: `PlayerSession.open(video, auto, { state } = {})`; `session.remote: boolean`

- [ ] **Step 1: Write the failing tests** (real keys and clicks sent to the PiP window's target)

```js
check('Space pauses the real video', framePaused === true);
check('right arrow seeks the real video', Math.abs(after - before - 10) < 1.5);
check('volume, mute and speed reach the real video', vol === 0.5 && muted === true && rate === 1.25);
check('a change on the site\'s own player shows in PiP', pipShowsPaused === true);
check('opened while paused: a picture, not black', brightness > 10);
check('sought while paused: the picture changes', hashAfter !== hashBefore);
check('new source: pictures continue and the window takes its shape', Math.abs(w / h - 4 / 3) < 0.03);
check('X pauses, Back to tab keeps playing', xPaused === true && backPaused === false);
check('returning to the tab closes an automatic PiP', (await pipWindow()) === null);
check('removing the player closes the PiP window', (await pipWindow()) === null);
check('nothing is captured after closing', countLater === countAtClose);
check('the page is unchanged', htmlAfter === htmlBefore);
```

- [ ] **Step 2: Run part 3.** Expected: FAIL.
- [ ] **Step 3: Implement.**
  - `currentTime` runs on between updates: last `t` plus elapsed time × `rate` while playing. Setters update the local value at once, then send.
  - The frame sends `{ ev, s }` for every event `PlayerSession.bindEvents` listens to.
  - `PlayerSession.open` keeps the size logic. With `state` it builds the session around a `RemoteVideo`; skip placeholder, `patchPageContains`, `controls` and re-insertion when `remote`. Hide the fullscreen button and ignore F and double-click fullscreen.
  - The stage CSS covers `video` and `canvas`. `snapshot` draws `view`.
  - The frame sends one picture on start and on `seeked` while paused (`createImageBitmap(video)`), and captures again on `loadeddata` after a source change.
  - Port `close` event, or `pagehide` in the frame: the session closes with reason `navigate`.
  - `restore` sends `stop` at once and keeps the port 1 s, so the delayed pause for the window's own X still arrives.
- [ ] **Step 4: Run parts 2 and 3.** Expected: PASS. Then open a normal, non-embedded video: PiP, F, Esc and close behave as before.
- [ ] **Step 5: Commit** `feat(pip): full controls for mirrored players`

### Task 4: Captions in the mirror

**Files:** Modify `picture-in-picture.js` (`class FrameCaptions extends Captions`, `class RemoteCaptions`), `test-embeds.mjs`

**Interfaces:**
- Produces, frame: `new FrameCaptions(video, port)`; overrides `showLines(lines)` to send `{ cap: lines }` and shows native tracks by reading `activeCues` on `cuechange`
- Produces, top: `RemoteCaptions` with the members `PlayerSession` calls: `on`, `core`, `available()`, `initialState()`, `set(on, { user })`, `setOffset(ms)`, `refresh()`, `teardown()`

- [ ] **Step 1: Write the failing tests**, with three embed fixtures: a WebVTT `<track>`, captions drawn in a `span.vp-cue`, and none

```js
check('track captions show in PiP', trackText === 'Cue at two seconds');
check('captions the player draws show in PiP', domText === 'Drawn line');
check('they keep updating in a hidden tab', hiddenText === 'Second line');
check('C hides them', offText === '');
check('no captions: the button says so', ccTip === 'No captions found');
check('track modes are restored', JSON.stringify(modesAfter) === JSON.stringify(modesBefore));
```

- [ ] **Step 2: Run part 4.** Expected: FAIL.
- [ ] **Step 3: Implement.** Give `FrameCaptions` a small session object: `win.requestAnimationFrame` is `queueMicrotask`, because animation frames stop in a hidden tab; `placeholder` is `null`, so the subtitle core uses the video itself; `updateCC` and `toast` send messages. A disabled native track is set to `hidden` so its cues load, and restored by the existing `savedModes`.
- [ ] **Step 4: Run parts 2 to 4.** Expected: PASS.
- [ ] **Step 5: Commit** `feat(pip): captions for mirrored players`

### Task 5: Small window

**Files:** Modify `picture-in-picture.js` (new `SmallWindow` object), `pip-window-helper.js`, `test-embeds.mjs`

**Interfaces:**
- Consumes: the helper's `homes`, `homeOf`, `goHome`, `targetBounds`, and its `activateTab` steps
- Produces, helper requests: `{ fpip: 'openSmall', remember, screen } -> { ok, windowId }`, `{ fpip: 'closeSmall', pause: boolean } -> { ok, stayed? }`
- Produces, helper storage: `fpip.small` = `{ [windowId]: { tabId, origWindowId, origIndex } }`, `fpip.smallPlacement` = `{ screen, bounds }`
- Produces, page event: `vivaldi-fpip-collapse` on `document`, `detail` `'pause'` or `'keep'`, sent by the helper with `chrome.scripting.executeScript`
- Produces, frame message: `{ type: 'pause' }` from the top page

- [ ] **Step 1: Write the failing tests**

```js
check('the tab moved to its own window', win.id !== origId && win.width <= 700);
check('the player did not reload', born1 === born0);
check('the player fills the page', rect.width === innerWidth && rect.height === innerHeight);
check('only the bar is left of Vivaldi\'s interface', outerContentHeight - innerHeight === 28);
check('Back to tab: same window, index, workspace and stack', JSON.stringify(place1) === JSON.stringify(place0));
check('still not reloaded, and still playing', born2 === born0 && paused === false);
check('the page is unchanged', htmlAfter === htmlBefore);
check('close goes back and pauses', closedPaused === true && tabStillThere === true);
check('Alt+P in the player goes back', backByShortcut === true);
check('a moved small window reopens there', Math.abs(left2 - left1) <= 12 && Math.abs(top2 - top1) <= 12);
check('original window gone: the tab stays, with Vivaldi\'s interface back', stayed === true && headerVisible === true);
check('an automatic PiP uses native PiP', (await smallWindow()) === null);
```

- [ ] **Step 2: Run part 5.** Expected: FAIL.
- [ ] **Step 3: Implement the page side.** Save the iframe's `style` and `popover` attributes and the root's `overflow`, set `popover="manual"`, call `showPopover()`, then fill the viewport with inline `!important` styles. Reverse it on `vivaldi-fpip-collapse` and when `openSmall` fails.
- [ ] **Step 4: Implement the helper side.** `openSmall` creates the window with `chrome.windows.create({ tabId })` and records it in `fpip.small`. The new window's own helper sees its id there, at start or through `storage.onChanged`, hides `#header`, `.mainbar`, `#panels-container`, `#tabs-container`, `.bookmark-bar` and `#footer`, and adds the 28 px bar (`-webkit-app-region: drag`, buttons `no-drag`, labels "Back to tab" and "Close"). Going back: save the placement when `remember`, collapse the page, move the tab, then activate it. If the original window is gone, remove the bar and styles and leave the tab. Drop entries for windows that no longer exist at start.
- [ ] **Step 5: Run part 5.** Expected: PASS. Take a sandbox screenshot of the small window and look at it.
- [ ] **Step 6: Commit** `feat(pip): small window for embedded players`

### Task 6: Real sites, README, full check

**Files:** Modify `mods/js/pip-firefox-style/README.md`, `mods/README.md` (only if its row mentions embeds), the header comments and `VERSION` (`1.2.0`; helper `VERSION` 3)

- [ ] **Step 1: Try real players** in the sandbox, 60 s each in `mirror` and `window`: a YouTube embed, a Vimeo embed, and `arrowtv.net` (listed in the README). Record picture rate, captions, sound sync by ear only if the user watches, and what failed. Report a site that can't be tested as untested.
- [ ] **Step 2: Measure load.** CPU of the copied Vivaldi over 30 s for native PiP and the mirror at 1080p24 and 1080p60. Put the numbers in the README.
- [ ] **Step 3: Rewrite the README's embedded-player bullet, settings, *Tested* and limitations** to match the spec: five modes, sound from the tab, protected video falls back, small window's minimum size and that it isn't always on top.
- [ ] **Step 4: Run everything.** `node mods/js/pip-firefox-style/test-embeds.mjs <clip>`: "all checks passed". `python tools/patcher/lint_mods.py`: "All READMEs follow the pattern." `python tools/patcher/test_catalog.py`: OK. Then `node tools/harness/vh.mjs status` shows `running: false`.
- [ ] **Step 5: Commit** `docs(pip): embedded player modes`
- [ ] **Step 6: Ask before** installing it in the real Vivaldi or deleting `E:\vh\pip-vivaldi`.
