# AGENTS.md: Vivaldi harness

Rules for agents that use or change this harness. `README.md` has the full reference: tools, modes, profiles and gotchas.

## The person at the keyboard comes first

- **Never put a browser in front of the user.** Launch in `hidden` mode (the default). Use `offscreen` only if hidden fails; it takes focus once at launch. Use `visible` only when the user asks, for example to sign in to a site in the persistent profile.
- **Never use OS-level input.** Don't fake key presses, `SetForegroundWindow` or `SendInput`, and don't capture the screen. Use these instead:
  - Vivaldi shortcuts: `vivaldi_command` / `runCommand`.
  - Clicks, keys and typing: `vivaldi_input` / `input` (CDP through the UI target; no focus needed).
  - Seeing the window: `vivaldi_screenshot` / `screenshot`.
- **Never touch the user's everyday Vivaldi.** Only the process with `--remote-debugging-port=9333` and a harness `--user-data-dir` belongs to the harness. Don't kill `vivaldi.exe` by name.
- **Clean up when done.** Run `vivaldi_stop` / `node tools/harness/vh.mjs stop` as soon as the work is finished. The backstops are:
  - the MCP server stops the harness when it exits;
  - the idle reaper stops it after `VH_IDLE_MIN` minutes (default 10).

  The backstops don't replace stopping it yourself. After any test or experiment, check that no harness process is left running.
- **Memory is limited (12 GB machine).** Run one harness and one big suite (Halo, Prism) at a time. Don't start parallel browsers.

## Using it

- **Prefer the MCP tools** (`vivaldi_*`). From scripts, import `vh.mjs`. The CLI is `node tools/harness/vh.mjs <cmd>`.
- **Profiles.**
  - `sandbox` is for mod testing. `launch fresh:true` wipes it; Vivaldi restores the previous session's tabs otherwise.
  - `persistent` is for sites that need a login or detect automation. Never wipe it.
- **Inject a mod's JS once per UI load.** A repeat is refused because two copies double every listener. For a clean slate, use `launch restart:true`, not `location.reload()`.
- **Read `vivaldi_logs` after injecting code** or reproducing a bug. It holds console errors and exceptions from `window.html` and `main.html`.
- **Web pages:**
  - Use `vivaldi_page_eval` with the default `world: "isolated"`. It works through the tab's `<webview>`, so no debugger attaches to the page.
  - Use `world: "main"` only when you need page globals, and not on sites that may detect automation.
  - Never add `--enable-automation`, and never send `Runtime.enable` to page targets.
- **Two documents.** The UI DOM is `window.html` (target `ui`). Vivaldi's React app and the real `vivaldi.*` calls live in `main.html` (target `main`).
- **Screenshot pixels are CSS px**, so they can be passed straight to `vivaldi_input` as x/y. Native context menus are OS windows and never appear in screenshots.

## Changing the harness

- **Layering:**
  - `vh.mjs` is the one core: library and CLI.
  - `mcp.mjs` is thin tool wrappers plus the log buffer. It holds no browser logic.
  - `vhdesk.ps1` holds the Win32 pieces: the hidden desktop, window titles, parking the window off-screen.
  - Put new behavior in `vh.mjs` and expose it from both front ends.
- **Zero dependencies.** Node 22+ built-ins only (global `fetch` and `WebSocket`), plus PowerShell `Add-Type` for Win32. No `package.json`.
- **Keep existing exports working** (`connect`, `evaluate`, `injectCss`, `list` and the rest). About 20 `mods/js/*/test-*.mjs` scripts import them.
- **Find Vivaldi internals by content, not minified ids.** Example: the command table is found through webpack in `main.html` by the string `name:"COMMAND_SHOW_QUICK_COMMANDS",action`.
- **The launcher is fragile.** `vhdesk.ps1 -Launch` copies the normal desktop's DACL and waits for input idle. Without either, Vivaldi dies at startup on the hidden desktop.
- **Prove a change** with `node tools/harness/test-harness.mjs`. It drives every MCP tool end to end, checks `detect.html` for automation signals, and confirms the harness closes afterwards. If you touched commands or input, also run the affected mod suites, for example `mods/js/halo/test-halo.mjs`.
- **Known flake:** `fullscreen_autohide` in the Halo and Prism suites sometimes fails in full 33-scenario runs but passes alone. It's test timing, not the harness.
- Update `README.md` when tools, modes or gotchas change.
