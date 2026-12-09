# AskOnPage

Press Ctrl+F to ask the page anything. AI-powered page search with inline citations.

| | |
|---|---|
| **Type** | JS mod + CSS |
| **Tested on** | Not recorded yet. Add your Vivaldi version in a PR. |
| **Author** | Ryan (Acid) |
| **Upstream** | [PaRr0tBoY/Awesome-Vivaldi](https://github.com/PaRr0tBoY/Awesome-Vivaldi) |
| **Requires** | [vivid-ai](../../js/vivid-ai/README.md), [vivid-markdown](../../js/vivid-markdown/README.md), an OpenAI-compatible endpoint or Ollama, configured in Settings through [mod-config](../../js/mod-config/README.md) |

## Install

JS mods are injected into Vivaldi's `window.html`. The easiest way is the repo's [one-time patcher](../../../tools/patcher/README.md):

1. Copy `AskOnPage.js` and `AskOnPage.css` into the patcher's mods folder (`.js` into `tools/patcher/js/`, `.css` into `tools/patcher/css/`).
2. Run `python tools/patcher/vivaldi_patcher.py patch`.
3. Restart Vivaldi. Run the patcher again after every Vivaldi update.

Doing it by hand or with a mod manager is covered in [docs/getting-started/js-mods.md](../../../docs/getting-started/js-mods.md).
