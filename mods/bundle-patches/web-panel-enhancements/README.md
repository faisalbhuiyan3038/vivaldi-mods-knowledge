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

1. Close Vivaldi.
2. Run `python3 patch-bundle.py`. It finds `bundle.js` on Windows, Linux and macOS automatically; pass a path for portable installs: `python3 patch-bundle.py "<path to bundle.js>"`.
3. Install `edge-panel-mod.js` as a JS mod, e.g. copy it into `tools/patcher/js/` and run the [patcher](../../../tools/patcher/README.md).
4. Start Vivaldi.

## Known issues

- It patches minified code, so a Vivaldi update can change the names it looks for. If the script reports a pattern wasn't found, the patch needs updating for that version.
- Re-run after every Vivaldi update.
