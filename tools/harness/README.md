# vh: Vivaldi test harness and MCP server

Drives a real Vivaldi over the Chrome DevTools Protocol so you (or an agent) can inspect the UI, inject CSS and JS live, take screenshots, run Vivaldi commands, and drive web pages. No files are patched.

By default the harness Vivaldi runs on a **hidden Windows desktop**. No window appears and there is no taskbar icon. It can't take focus from whoever is at the keyboard; the agent sees it through screenshots.

Zero dependencies. Needs Node 22+.

## MCP server (for Claude Code)

`.mcp.json` at the repo root (gitignored, so it stays local):

```json
{ "mcpServers": { "vivaldi": { "command": "node", "args": ["tools/harness/mcp.mjs"] } } }
```

| Tool | What it does |
|---|---|
| `vivaldi_launch` | Starts or reuses the harness. Takes a mode (`hidden` (default) / `offscreen` / `visible`) and a profile (`sandbox` (default) / `persistent` / a path). `restart` gives a clean UI; `fresh` wipes the sandbox. |
| `vivaldi_stop`, `vivaldi_status` | A clean shutdown of the harness only. Status shows the mode, profile, version and tabs. |
| `vivaldi_eval` | JS in the UI (`window.html`, or `main` for `main.html`). |
| `vivaldi_inject` | CSS or JS, from a file or as text. CSS replaces itself. JS runs only once per UI load. |
| `vivaldi_screenshot` | The window (UI and page content) or only the page, returned as an image. Its pixels are CSS px, so they are the click coordinates. |
| `vivaldi_input` | Trusted click, move, wheel, key and type: at x,y, at a UI selector, or at a selector inside the page. |
| `vivaldi_command` | Runs any Vivaldi command the way its shortcut does, or lists commands. |
| `vivaldi_prefs` | Gets or sets Vivaldi prefs. |
| `vivaldi_tabs` | list / open / navigate / reload / activate / close. Waits for the page to load. |
| `vivaldi_page_eval` | JS in a web page. Isolated world by default; `main` when asked. |
| `vivaldi_logs` | Console messages, exceptions and log entries from `window.html` and `main.html`, collected while the server runs. |

Any tool except `vivaldi_launch` starts the harness on demand, hidden with the sandbox profile.

## CLI and library

```
node vh.mjs launch [sandbox|persistent|<dir>] [--mode=hidden|offscreen|visible] [--fresh] [--restart]
node vh.mjs stop | status | targets
node vh.mjs eval "<js>" [target]     # target: ui (default) | main | URL substring
node vh.mjs css my.css | js my.js    # live inject (JS refused a second time per UI load; --force)
node vh.mjs shot out.png [page]      # .jpg works too; --full for device pixels
node vh.mjs mouse <x> <y> [move|left|right]
node vh.mjs key Escape | Ctrl+a      # into the focused UI element or page
node vh.mjs cmd SHOW_QUICK_COMMANDS  # any Vivaldi command, no key press
node vh.mjs cmds panel               # search commands
node test-harness.mjs                # end-to-end test of every MCP tool
```

`vh.mjs` exports `connect`, `attach`, `evaluate`, `injectCss`, `list`, `launch`, `stop`, `status`, `running`, `windowTitle`, `screenshot`, `input`, `runCommand`, `listCommands`, `getPrefs`, `setPrefs`, `inject`, `tabs`, `activeTab` and `pageEval` for test scripts. See `mods/js/halo/test-halo.mjs` for an example.

## Modes and profiles

| Mode | What you see | Use for |
|---|---|---|
| `hidden` (default) | Nothing. It runs on its own desktop (`vhdesk.ps1`). | Everything an agent does |
| `offscreen` | A taskbar entry. The window is parked off every monitor (Win32, `vhdesk.ps1 -Park`), but it takes focus once at launch. | When hidden misbehaves |
| `visible` | A normal window | Signing in to a site, looking at native menus, watching along |

| Profile | Path | Notes |
|---|---|---|
| `sandbox` (default) | `%LOCALAPPDATA%\vh\sandbox` | Throwaway. `fresh` wipes it. |
| `persistent` | `%LOCALAPPDATA%\vh\persistent` | Keeps logins and cookies. Sign in once with `launch persistent --mode=visible`, then use it hidden. Never wiped. |

**Cleanup.** The harness never outlives its use:
- When the MCP session ends (Claude Code exits or restarts the server), the server closes the harness.
- Every `launch` also starts a small detached reaper (`vh.mjs reaper <pid>`). Each CDP call refreshes a lease (`%LOCALAPPDATA%\vh\lease`). After `VH_IDLE_MIN` minutes without one (default 10), the reaper closes the harness, however its caller ended (CLI, a test script, a crashed or killed server).
- `visible` mode is exempt from both, because that window is yours to close.
- `node vh.mjs stop` closes it right away.

Your everyday Vivaldi profile is never used or touched. Only one harness instance runs at a time (port 9333), and launching with other settings restarts it. Mods installed by the patcher load in every profile, so new mods are tested alongside your existing ones.

## Sites that detect automation

The harness avoids every signal that page code can see, as far as we know:

- **No `--enable-automation`.** `navigator.webdriver` is `false`, and the "controlled by automated software" bar never shows.
- **Nothing attaches to the page by default.** Every tool works through the browser UI target:
  - `vivaldi_page_eval` runs in an isolated world through the tab's `<webview>`, like an extension content script. Page scripts can't see its globals.
  - `vivaldi_input` is browser-level input, so `isTrusted` is `true`.
  - The `page` screenshot uses `captureVisibleTab`.
- **`world: "main"` is the one exception.** It attaches CDP to the page, but still never sends `Runtime.enable`.
- **The persistent profile looks lived in.** It has real history and cookies. The UA is Vivaldi's own.
- **The debugging port isn't reachable from websites.** Chromium's Local Network Access blocks public sites from calling localhost.

`test-harness.mjs` loads `detect.html` and checks it against the common bot checks:

- webdriver
- driver globals
- leaked globals
- headless UA
- plugins
- visibility
- trusted clicks

This proves the harness itself leaks nothing. It does not guarantee that behaviour-based detectors (mouse paths, timing) are satisfied.

The classic console-serialization probe for `Runtime.enable` no longer fires on Vivaldi 8.3 / Chromium 156, even with Runtime enabled, so `detect.html` can't check for it.

## Gotchas

- **Two documents.** Vivaldi's React UI runs in an invisible `main.html` (its own target) and draws into each `window.html`. Patching `vivaldi.*` in `window.html` doesn't change what Vivaldi calls. Reach `main.html` with target `main` or `chrome.extension.getViews()` (see `mods/js/vivid-menu/README.md`).
- **Shortcuts.** Vivaldi's keyboard shortcuts come from the browser process, so CDP and DOM key events never trigger them. Use `runCommand` / `vivaldi_command` instead:
  - It calls the same action the shortcut does, through Vivaldi's command table in `main.html`.
  - It needs no focus and no OS key press.
  - Keys sent with `input` still reach focused fields. For example, Escape closes Quick Commands.
- **Inject a mod only once per UI load.** A second copy adds its own listeners, so every click is answered twice. `inject` refuses a repeat. `location.reload()` doesn't always take; use `launch --restart` for a clean state.
- **Panels** only open on trusted input. Use `input` clicks, not `element.click()`.
- **Popups.** A `backdrop-filter`, `filter` or `transform` on any ancestor re-anchors Vivaldi's `position:fixed` popups. Quick Commands sits inside a 0×0 `#modal-bg`, so such a rule makes it vanish.
- **Auto-hide.** Synthetic input does not trigger auto-hide's edge reveal. Force it with `classList.add('show')` on `.auto-hide-wrapper.*` before a screenshot.
- **`localStorage` is `null` in `window.html`.** Use `chrome.storage.local` for a mod's own flags.
- **Prefs.** `vivaldi.prefs.get` returns either the value or `{value, …}`; `getPrefs` handles both. Examples: `vivaldi.auto_hide.enabled`, and `vivaldi.theme.schedule.o_s` to force a light or dark theme.
- **Covered windows.** `launch` turns off occlusion tracking. Otherwise a covered or hidden window counts as invisible and Vivaldi stops rendering tabs. If you start Vivaldi yourself, add `--disable-features=CalculateNativeWinOcclusion --disable-backgrounding-occluded-windows`.
- **Non-default install.** Set `VIVALDI_EXE` (for example `M:/Vivaldi/Application/vivaldi.exe`).
- **Mods with a helper extension.** Set `VH_EXT` to its folder; `launch` loads it.
- **Hidden desktop internals.** `vhdesk.ps1` creates the desktop with the normal desktop's DACL, so Chromium's sandboxed processes can open it. It holds the desktop until Vivaldi's first window is up; otherwise the empty desktop is destroyed and Vivaldi dies at startup.

## What it can and can't reach (verified on 8.3.4191.52)

| Surface | Where it lives | Reach |
|---|---|---|
| Tabs, toolbars, address bar, panels, status bar | `window.html` DOM | CSS/JS, screenshots |
| Settings (`vivaldi://settings`) | also `window.html`, `.vivaldi-settings` | CSS/JS |
| Web page content | Separate renderer, in a `<webview>` | Screenshots, trusted input, isolated or main-world JS |
| Context menus, main menu | **Native Chromium menus** (separate OS windows), built in JS | Look: only theme colors and the `vivaldi.menu.compact` / `vivaldi.menu.icon_type` prefs. Items: wrap `vivaldi.contextMenu.show` in `main.html` (see VividMenu). Screenshots: no; use `visible` mode and an OS-level capture. |
