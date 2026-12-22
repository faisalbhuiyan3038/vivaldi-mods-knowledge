# VividMarkdown (library)

Shared Markdown-to-HTML renderer with LaTeX and code highlighting, used by the AI mods.

| | |
|---|---|
| **Type** | JS mod |
| **Tested on** | Not recorded yet. Add your Vivaldi version in a PR. |
| **Author** | PaRr0tBoY |
| **Upstream** | [PaRr0tBoY/Awesome-Vivaldi](https://github.com/PaRr0tBoY/Awesome-Vivaldi) |

## Install

The [Vivaldi Mods installer](../../../README.md#install-mods) adds VividMarkdown when a mod you switch on needs it. You can also switch it on yourself under **Helpers**.

### By hand

With the [patcher](../../../tools/patcher/README.md):

1. Copy `VividMarkdown.js` into the patcher's mods folder (`.js` into `tools/patcher/js/`).
2. Run `python tools/patcher/vivaldi_patcher.py patch`.
3. Restart Vivaldi. Run the patcher again after every Vivaldi update.

Doing it by hand or with a mod manager is covered in [docs/getting-started/js-mods.md](../../../docs/getting-started/js-mods.md).
