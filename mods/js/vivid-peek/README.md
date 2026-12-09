# Arc Peek

Open links in a peek panel by holding the middle or right mouse button, or by modifier-clicking.

| | |
|---|---|
| **Type** | JS mod + CSS |
| **Tested on** | Not recorded yet. Add your Vivaldi version in a PR. |
| **Author** | biruktes, Tam710562, oudstand, PaRr0tBoY |
| **Upstream** | [PaRr0tBoY/Awesome-Vivaldi](https://github.com/PaRr0tBoY/Awesome-Vivaldi) · [forum](https://forum.vivaldi.net/post/897615) |
| **Requires** | [VividAI](../vivid-ai/README.md) (the mod fails to load without it), [VividMarkdown](../vivid-markdown/README.md) for AI summaries, [ModConfig](../mod-config/README.md) for the options and the AI provider |

![Arc Peek](screenshot.png)

## Install

JS mods are injected into Vivaldi's `window.html`. The easiest way is the repo's [one-time patcher](../../../tools/patcher/README.md):

1. Copy `VividPeek.js`, `VividAI.js`, `VividMarkdown.js` and `ModConfig.js` into `tools/patcher/js/`, and `VividPeek.css` into `tools/patcher/css/`. The installer page adds the libraries by itself.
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

## Options

**Settings → Appearance → Mod Config**, panel *Arc Peek* (from [ModConfig](../mod-config/README.md)): click modifiers, long-press buttons, hold time and delay, the auto-open list (`pin` for pinned tabs, or domain patterns such as `*.example.com`), and background scaling. The same defaults are in `ICON_CONFIG` and `PEEK_BACKGROUND_CONFIG` at the top of `VividPeek.js`.
