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
- **Shortcuts.** Vivaldi's keyboard shortcuts arrive from the browser process (`tabsPrivate.onKeyboardShortcut`), so CDP and DOM key events never trigger them. Use `winkey.ps1`. Windows sometimes refuses the focus handoff, so retry.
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
