# Web Panel Enhancements (bundle.js)

Makes web panels behave more like Edge's sidebar:

- Panels can be dragged to 88% of the window width, instead of Vivaldi's 61.8% limit.
- The native close (X) button works even with Floating & Auto-Close enabled. Closing really unloads the panel (`edge-panel-mod.js`), and reopening starts fresh at the panel's home page.
- Ctrl/Meta/Alt+Enter and Shift variants reach web apps (X, ChatGPT, Claude, Discord, Slack, GitHub) instead of being swallowed by Vivaldi.
- Typing inside a web panel is no longer treated as an unfocused background tab.

| | |
|---|---|
| **Type** | bundle.js patch + JS mod |
| **Tested on** | Vivaldi 8.2 |
| **Author** | [faisalbhuiyan3038](https://github.com/faisalbhuiyan3038) |

## Install

The [Vivaldi Mods installer](../../../README.md#install-mods) can't add this one, because it needs a script that changes Vivaldi's `bundle.js`. You need Python 3.

1. Close Vivaldi.
2. Run `python3 patch-bundle.py` (`python` on Windows). It finds `bundle.js` on Windows, Linux and macOS automatically; pass a path for portable installs: `python3 patch-bundle.py "<path to bundle.js>"`. Before the first change it saves the stock file as `bundle.js.orig`.
3. Install `edge-panel-mod.js` as a JS mod, e.g. copy it into `tools/patcher/js/` and run the [patcher](../../../tools/patcher/README.md).
4. Start Vivaldi.

## Known issues

- It patches minified code, including a minified component name (`Rge`), so a Vivaldi update can change what it looks for. **The script does not report a pattern it can't find:** each step prints a `->` line only when it patched or found its change. If a step's line is missing, or it ends with *No modifications needed or already up to date* on a fresh install, that part didn't apply and the patch needs updating for that version.
- The width step replaces every `0.618` in `bundle.js` when it can't find the exact panel expression, which can change unrelated code.
- **Uninstall:** close Vivaldi, copy `bundle.js.orig` back over `bundle.js`, and remove `edge-panel-mod.js` from your JS mods.
- Re-run after every Vivaldi update.
