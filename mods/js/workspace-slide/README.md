# Workspace Slide

Switching workspace no longer swaps the whole tab bar in one jump. The tabs slide in from the side the new workspace sits on, by its place in your workspace list, and a short overlay names where you landed, for example “🏠 Home · 3 of 3”.

| | |
|---|---|
| **Type** | JS mod |
| **Tested on** | Vivaldi 8.3.4191.47, Windows 11 (live, `test-workspace-slide.mjs` through `tools/harness`) |
| **Author** | [faisalbhuiyan3038](https://github.com/faisalbhuiyan3038) |
| **Needs** | [vivid-menu](../vivid-menu/README.md) |

![Workspace Slide](screenshot.png)

## What it does

- **Slide.** A workspace later in the list comes in from the right, an earlier one from the left. With vertical tabs, the slide is up or down.
- **Overlay.** It shows for about a second, then fades.
- **Swipe (optional, off by default).** A sideways two-finger swipe over the tab bar switches to the next or previous workspace.
- **Reduced motion.** If your system asks for less motion (Windows: **Settings → Accessibility → Visual effects → Animation effects** off), there's no slide, just the overlay.

## Install

1. Copy `WorkspaceSlide.js` (and `VividMenu.js` if you don't have it) into the patcher's `js/` folder.
2. Run `python tools/patcher/vivaldi_patcher.py patch`, then restart Vivaldi. Run it again after each Vivaldi update.

## Options

| Where | Default | What it does |
|---|---|---|
| `SLIDE_MS` | `240` | Slide length. |
| `OVERLAY_MS` | `900` | How long the name stays before fading. |
| `SWIPE` | `false` | `true` turns on the swipe over the tab bar. |
| `SWIPE_DISTANCE` / `SWIPE_COOLDOWN_MS` | `140` / `700` | How far to swipe, and the pause before the next switch. |

## How it works

The mod notices the switch the way [workspace-tools](../workspace-tools/README.md) does: VividMenu's `activeWorkspace()`, checked when the active tab changes, plus a light 400 ms poll for empty workspaces. It then animates `.tab-strip` with the Web Animations API.

## Test

On a fresh harness profile:

```
node mods/js/workspace-slide/test-workspace-slide.mjs
```

The test creates two workspaces and switches with VividMenu. It checks the overlay text, that the overlay goes away, and the slide direction both ways. It emulates `prefers-reduced-motion: no-preference` over CDP.

## Known issues

- The swipe isn't covered by the test. Try it on your trackpad before relying on it. With many tabs, a horizontal swipe over the tab bar normally scrolls it, and the swipe option takes over that gesture.
