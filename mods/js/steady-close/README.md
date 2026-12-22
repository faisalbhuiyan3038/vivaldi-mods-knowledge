# Steady Close

Close tabs one after another without chasing the close button. When you close a tab with the mouse, the other tabs keep their width and the ones to its right slide left by exactly one tab, so the next tab's ✕ lands right under your cursor. Move the pointer off the tab bar and the tabs ease back into Vivaldi's normal layout. This is how Firefox behaves.

| | |
|---|---|
| **Type** | JS mod |
| **Category** | Tabs |
| **Tested on** | Vivaldi 8.3.4191.47, Windows 11 (live, `test-steady-close.mjs` through `tools/harness`) |
| **Author** | [faisalbhuiyan3038](https://github.com/faisalbhuiyan3038) |

## What it does

- **Works on** the ✕ button and on middle-clicking a tab, in a horizontal tab bar (top or bottom).
- **Doesn't touch** Ctrl+W, the context menu or pinned tabs. Nothing there moves under your cursor, so the layout is left alone.
- **Release:** the frozen layout lets go when the pointer leaves the tab bar, when a drag starts, or when the tab bar moves.

## Install

Switch on **Steady Close** in the [Vivaldi Mods installer](../../../README.md#install-mods), press **Apply** and restart Vivaldi.

### By hand

1. Copy `SteadyClose.js` into the patcher's `js/` folder.
2. Run `python tools/patcher/vivaldi_patcher.py patch`, then restart Vivaldi. Run it again after each Vivaldi update.

Manual install and mod managers: [docs/getting-started/js-mods.md](../../../docs/getting-started/js-mods.md).

## Options

| Where | Default | What it does |
|---|---|---|
| `RELEASE_MS` in `SteadyClose.js` | `200` | How long the tabs take to re-flow after the pointer leaves the tab bar. `prefers-reduced-motion` makes it instant. |

## How it works

- **Where Vivaldi puts tabs.** It places each tab with `transform: translateX(var(--PositionX))` and `width: var(--Width)`, set inline by React.
- **Freezing.** On `pointerdown` on a close button (or a middle click), the mod records every tab's position and width. When `chrome.tabs.onRemoved` reports that tab gone, it writes its own `--steady-x` / `--steady-w` on each remaining tab: tabs to the right move left by the closed tab's width. A class on `#tabs-container` applies them with `!important`. React leaves custom properties it didn't set alone, so the frozen layout survives Vivaldi's re-render.
- **Letting go.** On `mouseleave` of the tab bar, the mod removes the overrides under a short transition.

## Test

With the harness Vivaldi running (`node tools/harness/vh.mjs launch`):

```
node mods/js/steady-close/test-steady-close.mjs
```

The test closes two tabs in a row at the same spot. It checks the widths, that the next close button sits under the cursor, and that the layout is released when the pointer leaves. All mouse input goes over one DevTools connection, because closing a connection makes Chrome fire `mouseleave`.

## Known issues

- Not tested yet with two-level or accordion tab stacks.

## Changes

- **2026-12:** moving the tab bar (to the side, or top ↔ bottom) now releases a frozen layout right away, as intended. Vivaldi reports a changed pref as a plain string, and the mod expected `{ path }`, so that part never ran.
