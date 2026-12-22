# Arc Peek

Open links in a peek panel by holding the middle or right mouse button, or by modifier-clicking.

| | |
|---|---|
| **Type** | JS mod + CSS |
| **Category** | Pages and media |
| **Tested on** | Vivaldi 8.3.4191.57, Windows 11 (live in the harness: opening and closing peeks, opening one as a tab, a Chrome Web Store page) |
| **Author** | biruktes, Tam710562, oudstand, PaRr0tBoY |
| **Upstream** | [PaRr0tBoY/Awesome-Vivaldi](https://github.com/PaRr0tBoY/Awesome-Vivaldi) · [forum](https://forum.vivaldi.net/post/897615) |
| **Requires** | [VividAI](../vivid-ai/README.md) (the mod fails to load without it), [VividMarkdown](../vivid-markdown/README.md) for AI summaries, [ModConfig](../mod-config/README.md) for the options and the AI provider |

![Arc Peek](screenshot.png)

## Install

Switch on **Arc Peek** in the [Vivaldi Mods installer](../../../README.md#install-mods), press **Apply** and restart Vivaldi.

### By hand

With the [patcher](../../../tools/patcher/README.md):

1. Copy `VividPeek.js`, `VividAI.js`, `VividMarkdown.js` and `ModConfig.js` into `tools/patcher/js/`, and `VividPeek.css` into `tools/patcher/css/`.
2. Run `python tools/patcher/vivaldi_patcher.py patch`.
3. Restart Vivaldi. Run the patcher again after every Vivaldi update.

Doing it by hand or with a mod manager is covered in [docs/getting-started/js-mods.md](../../../docs/getting-started/js-mods.md).

## Use

| Opens a link in Peek | Default |
|---|---|
| Click with a modifier | Alt+click |
| Hold a mouse button on a link | middle button, held 400 ms (the hold animation starts after 200 ms) |
| Plain click, on matching pages | links clicked in **pinned tabs** and on **`*.google.com`** always open in Peek |

The page behind Peek scales back while it's open. In Peek:

- **Esc** or **Ctrl+W** closes it, **Ctrl+R** reloads it, **Ctrl+F** finds in it.
- The toolbar has **Close**, **Split View** (opens the link as a tiled tab), **Copy Link** and **AI Summarize**, which summarizes the page with the provider set for *Arc Peek* in ModConfig.

## How it works

Each open peek uses two hidden tabs: one for the page in the panel, and a preloaded copy, so opening the peek as a tab is instant. Both close with the peek. They don't trigger [Undo Toast](../undo-toast/README.md) and don't stay in Vivaldi's closed tabs. Once you open a peek as a tab, it's a normal tab and can be undone like any other.

**The "Restored workspace".** If you open Vivaldi's workspace menu while a peek is open, a workspace with this name appears. Vivaldi makes it for the preloaded copy. It isn't meant for your tabs, and it goes away when the peek closes.

An older version of this mod may have left one behind. If it's empty, it's removed the next time Vivaldi starts or a peek closes. If it still has tabs, the mod leaves it and its tabs alone: move or close the tabs, and it goes away the same way.

## Changes

- **2026-12:** Chrome Web Store pages flashed for several seconds in a peek. The store rewrites its URL whenever it gets focus, and Peek took each rewrite for a finished load and focused the page again. It now does that only after a real page load.

## Options

**Settings → Appearance → Mod Config**, panel *Arc Peek* (from [ModConfig](../mod-config/README.md)): click modifiers, long-press buttons, hold time and delay, the auto-open list (`pin` for pinned tabs, or domain patterns such as `*.example.com`), and background scaling. The same defaults are in `ICON_CONFIG` and `PEEK_BACKGROUND_CONFIG` at the top of `VividPeek.js`.

## Test

With the harness Vivaldi running (`node tools/harness/vh.mjs launch`):

```
node mods/js/vivid-peek/test-vivid-peek.mjs
```

The test covers what a closed peek leaves behind: no toast, no closed-tab entries and no workspace, also after a restart. It also checks that a page that rewrites its URL on focus isn't focused in a loop. It closes tabs and restarts the harness browser, so run it in the sandbox only.
