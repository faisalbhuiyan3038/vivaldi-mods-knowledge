# AI Tab Stack

AI-organized tab stacks in a panel. Works with OpenAI-compatible providers and Ollama, has three grouping prompts (Simple, Smart, Context-Aware), and can group per workspace.

| | |
|---|---|
| **Type** | JS mod |
| **Tested on** | Not recorded yet. Add your Vivaldi version in a PR. |
| **Author** | [faisalbhuiyan3038](https://github.com/faisalbhuiyan3038) (panel adapted from Tam710562's Global Media Controls) |

## Install

JS mods are injected into Vivaldi's `window.html`. The easiest way is the repo's [one-time patcher](../../../tools/patcher/README.md):

1. Copy `ai-tab-stack.js` into the patcher's mods folder (`.js` into `tools/patcher/js/`).
2. Run `python tools/patcher/vivaldi_patcher.py patch`.
3. Restart Vivaldi. Run the patcher again after every Vivaldi update.

Doing it by hand or with a mod manager is covered in [docs/getting-started/js-mods.md](../../../docs/getting-started/js-mods.md).

## Known issues

- **Vivaldi 8.3:** stacks made by writing `vivExtData.group` no longer stick. Vivaldi now stacks tabs through `vivaldi.tabsPrivate.move` (see [VividMenu](../../js/vivid-menu/README.md#how-it-works)), so this mod needs updating before it groups anything on 8.3.
