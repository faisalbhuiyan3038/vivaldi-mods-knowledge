# vh: live Vivaldi UI harness

Drives a real Vivaldi over the Chrome DevTools Protocol so you (or an agent) can inspect the UI, inject CSS and JS live, and take screenshots, all without patching any files. Zero dependencies; needs Node 22+ for the global `WebSocket`.

```
node vh.mjs launch [profileDir]      # sandboxed Vivaldi on :9333 (separate profile, your real one is untouched)
node vh.mjs targets                  # window.html (browser UI) is an "app" target
node vh.mjs eval "<js>" [target]     # run JS in the UI, prints JSON
node vh.mjs css  my.css [target]     # inject/replace <style id="vh-live"> live
node vh.mjs js   my.js  [target]     # run a JS file
node vh.mjs shot out.png [target]    # PNG of the UI (web content shows blank)
node vh.mjs mouse <x> <y> [move|left|right]
node vh.mjs key <Key> <vkCode>       # renderer-level only; Vivaldi's global shortcuts (F2…) are not triggered
powershell -File winshot.ps1 out.png # the harness Vivaldi window *with* web content, even when covered or minimized
powershell -File winkey.ps1 113      # REAL key press (F2) through Vivaldi's native shortcut path; 27 = Esc, 115 = F4
```

`vh.mjs` also exports `connect`, `evaluate`, `injectCss` and `list` for scripts (see `mods/js/halo/test-halo.mjs`).

Gotchas:
- **Which window.** `winshot.ps1` and `winkey.ps1` only touch the Vivaldi started with `--remote-debugging-port` (the harness one), never your everyday window. They fail if it isn't running.
- **Non-default install.** Set `VIVALDI_EXE` (for example `M:/Vivaldi/Application/vivaldi.exe`); `launch` otherwise looks in `%LOCALAPPDATA%`.
- **Two documents.** Vivaldi's React UI runs in an invisible `main.html` (its own target here) and draws into each `window.html`. Patching `vivaldi.*` in `window.html` doesn't change what Vivaldi calls; reach `main.html` with `chrome.extension.getViews()` (see `mods/js/vivid-menu/README.md`).
- **Covered window.** Windows reports a fully covered window as hidden, and Vivaldi then stops rendering tabs and auto-hide bars, so checks fail at random. `launch` turns occlusion tracking off. If you start Vivaldi yourself, add `--disable-features=CalculateNativeWinOcclusion --disable-backgrounding-occluded-windows`.
- **Shortcuts.** Vivaldi's keyboard shortcuts arrive from the browser process (`tabsPrivate.onKeyboardShortcut`), so CDP and DOM key events never trigger them. `winkey.ps1` gets around this with real OS key presses, but read the warning below first.
- **⚠ `winkey.ps1` interrupts whoever is at the keyboard.** It pulls the harness window to the front and fakes a real key press, so it takes focus away from the person working on the machine. In the past, when Windows refused the focus handoff, the key went into the user's **everyday Vivaldi window** instead. The script now checks the foreground window and throws rather than type into the wrong window, but it still steals focus every time it runs. Agents:
  - Don't run `winkey.ps1` (or `winshot.ps1` in a loop) while the user may be working. Ask first, and never retry it in a loop.
  - Prefer a way that needs no key press. Call the mod's own function through `vh.mjs eval` (for example `window.tabOverview.toggle()`), or check the DOM a shortcut would produce.
  - If a real shortcut is unavoidable, hand that step to the user. They press the key, then you inspect the result with `vh.mjs eval`.
- **Running any Vivaldi command without a key press.** Every command has a `guid` in `bundle.js` (for example `COMMAND_SHOW_QUICK_COMMANDS` is `f8d653f3-1371-4cf2-ab83-b8c62ad98add`). Use it like this:
  1. Add a temporary Command Chain with that guid as its only step to `vivaldi.chained_commands.command_list`.
  2. Put `COMMAND_<chainKey>` in `vivaldi.toolbars.navigation`.
  3. Click the button that appears with `vh.mjs mouse x y left`. That is a CDP click, so it doesn't take focus from the user.

  Remove the chain and the toolbar entry afterwards. `vivaldi.prefs.get` returns either the value or `{value, …}`, so handle both. To type into Quick Commands, set the input through the native `value` setter and dispatch an `input` event; then `vh.mjs key Enter 13` picks the selected entry.
- **`localStorage` is `null` in `window.html`.** Use `chrome.storage.local` for a mod's own flags.
- **Inject a mod only once per UI load.** Each `vh.mjs js` run adds another copy, with its own listeners. Two copies answer every click (for example, two overviews open). `location.reload()` from `eval` doesn't always take. To get a clean state, stop the harness Vivaldi (only the processes with `remote-debugging-port=9333` in their command line) and run `launch` again.
- **Panels.** They only open on trusted input. Use a CDP `Input.dispatchMouseEvent` click, not `element.click()`.
- **Popups.** A `backdrop-filter`, `filter` or `transform` on any ancestor re-anchors Vivaldi's `position:fixed` popups. Quick Commands, for example, sits inside a 0×0 `#modal-bg`, so such a rule makes it vanish.

Tips: synthetic input does not trigger auto-hide's edge reveal, so force states with `classList.add('show')` on `.auto-hide-wrapper.*` before a screenshot. Prefs: `vivaldi.prefs.set({path, value})` (for example `vivaldi.auto_hide.enabled`, `vivaldi.theme.schedule.o_s` to force a light or dark theme).

`target` is a substring of the target URL and defaults to `window.html`. Env: `VH_PORT`, `VIVALDI_EXE`.

## What it can and can't reach (verified on 8.3.4191.47)

| Surface | Where it lives | Stylable |
|---|---|---|
| Tabs, toolbars, address bar, panels, status bar | `window.html` DOM | CSS/JS |
| Settings (`vivaldi://settings`) | also `window.html`, `.vivaldi-settings` | CSS/JS |
| Context menus, main menu | **native Chromium views menus** (separate OS windows), but built in JS | Look: only theme colors and the `vivaldi.menu.compact` / `vivaldi.menu.icon_type` prefs. Items: JS can add its own by wrapping `vivaldi.contextMenu.show` in `main.html` (see VividMenu) |
| Web page content | separate renderer surface (blank in `shot`) | No (out of scope) |

To capture a native menu, take an OS-level screenshot instead (`System.Drawing` `CopyFromScreen`). `winshot.ps1` won't show it, because menus are separate windows.

The sandbox still loads whatever the patcher has injected into the install's `window.html`, so new mods are tested alongside your existing ones.
