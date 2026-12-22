# Mod Doctor

Tells you when a mod broke (usually after a Vivaldi update) instead of letting it fail silently. If anything's wrong you get a toast like “2 mods have problems: TabOverview: API missing: vivaldi.thumbnails.captureTab” and a red dot in the status bar. Click the dot for the full list and a **Copy report** button for bug reports.

| | |
|---|---|
| **Type** | JS mod |
| **Category** | Tools |
| **Tested on** | Vivaldi 8.3.4191.47, Windows 11 (live, `test-mod-doctor.mjs` through `tools/harness`) |
| **Author** | [faisalbhuiyan3038](https://github.com/faisalbhuiyan3038) |
| **Optional** | [vivid-toast](../vivid-toast/README.md) for the toast (without it you still get the dot) |

![Mod Doctor](screenshot.png)

## What it checks

1. **Mods that failed to load.** The [patcher](../../../tools/patcher/README.md) records how each mod loaded in `window.__vivaldiMods`.
2. **What each mod needs.** Mods can declare the UI elements, APIs and libraries they need. Mod Doctor checks them 5 seconds after start, once Vivaldi has built its UI.
3. **Errors a mod throws later.** These are matched to the mod through the patcher's line map (`window.__vivaldiModLines`).

When nothing is wrong, it stays out of sight. There's just a line in the console.

## Install

Switch on **Mod Doctor** in the [Vivaldi Mods installer](../../../README.md#install-mods), press **Apply** and restart Vivaldi.

### By hand

Copy `ModDoctor.js` into the patcher's `js/` folder and run `python tools/patcher/vivaldi_patcher.py patch`. Checks 1 and 3 need a bundle built by this version of the patcher, so run `patch` again if you patched before.

## For mod authors

Declare what your mod needs. Any load order works:

```js
(window.ModDoctorQueue ||= []).push({
  mod: 'TabOverview',                                  // name shown to the user
  selectors: ['#browser'],                             // must exist in Vivaldi's UI
  apis: ['vivaldi.thumbnails.captureTab'],             // must exist (dotted path from window)
  globals: ['ModCommands'],                            // library mods it needs
  test: () => somethingStillWorks() || 'what broke',   // optional: true is fine, a string is the problem
});
```

Only declare what is always there when the mod should work. For example, don't list a vertical-tab element for a mod that also supports horizontal tabs, or use `test` to check only in the right state. These mods in this repo already declare theirs: auto-stack, extension-toggles, mod-commands, page-transitions, smart-throbber, status-panel-under-cursor, steady-close, tab-heat, tab-overview, tree-tabs, undo-toast, workspace-slide and workspace-themes.

`window.ModDoctor.problems()` returns what was found. `.recheck()` runs the checks again, and `.open()` opens the panel.

## Options

| Where | Default | What it does |
|---|---|---|
| `CHECK_AFTER_MS` in `ModDoctor.js` | `5000` | How long after start the checks run. |
| `TOAST` in `ModDoctor.js` | `true` | `false`: only the status bar dot, no toast. |

## Test

On a fresh harness profile (`node tools/harness/vh.mjs launch <new folder>`):

```
node mods/js/mod-doctor/test-mod-doctor.mjs
```

The test builds a real bundle with the patcher's `build_js`, from the new mods plus three broken ones: one throws while loading, one needs a missing element and API, and one throws 7 seconds later. It checks that exactly those three are reported, with the dot, the toast and the panel.
