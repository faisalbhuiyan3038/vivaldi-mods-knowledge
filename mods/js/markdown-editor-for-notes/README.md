# Markdown Editor for Notes

A Markdown formatting toolbar for the Vivaldi Notes editor.

| | |
|---|---|
| **Type** | JS mod |
| **Category** | Tools |
| **Tested on** | Not recorded yet. Add your Vivaldi version in a PR. |
| **Author** | Tam710562, sjudenim |
| **License** | GPL-3.0 |

![Markdown Editor for Notes](screenshot.png)

## Install

Switch on **Markdown Editor for Notes** in the [Vivaldi Mods installer](../../../README.md#install-mods), press **Apply** and restart Vivaldi.

### By hand

With the [patcher](../../../tools/patcher/README.md):

1. Copy `markdown-editor-for-notes.js` into the patcher's mods folder (`.js` into `tools/patcher/js/`).
2. Run `python tools/patcher/vivaldi_patcher.py patch`.
3. Restart Vivaldi. Run the patcher again after every Vivaldi update.

Doing it by hand or with a mod manager is covered in [docs/getting-started/js-mods.md](../../../docs/getting-started/js-mods.md).

## Use

Open a note in the Notes panel. The mod adds buttons to the note editor's toolbar, next to the attachment button: Bold, Italic, Strikethrough, Underline, Highlight, Headings 1–3, Blockquote, ordered and unordered lists, Code, Link and Image. Each button wraps the selected text in the Markdown for it, or inserts sample text when nothing is selected.
