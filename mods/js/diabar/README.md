# Diabar

AI chat in a web panel: ask about the page you're on, summarize, rewrite or translate it, and pull in other tabs, files, notes or your history as context.

| | |
|---|---|
| **Type** | JS mod |
| **Category** | Pages and media |
| **Tested on** | Not recorded yet. Add your Vivaldi version in a PR. |
| **Author** | PaRr0tBoY |
| **Upstream** | [PaRr0tBoY/Awesome-Vivaldi](https://github.com/PaRr0tBoY/Awesome-Vivaldi) |
| **Requires** | [vivid-ai](../vivid-ai/README.md), [vivid-markdown](../vivid-markdown/README.md), [vivid-toast](../vivid-toast/README.md), [mod-config](../mod-config/README.md). Also an OpenAI-compatible AI endpoint or Ollama, set in its settings |

![Diabar](screenshot.png)

## Install

Switch on **Diabar** in the [Vivaldi Mods installer](../../../README.md#install-mods), press **Apply** and restart Vivaldi.

### By hand

With the [patcher](../../../tools/patcher/README.md):

1. Copy `Diabar.js`, `VividAI.js`, `VividMarkdown.js`, `ModConfig.js` and `VividToast.js` into `tools/patcher/js/`, and `VividToast.css` into `tools/patcher/css/`.
2. Run `python tools/patcher/vivaldi_patcher.py patch`.
3. Restart Vivaldi. Run the patcher again after every Vivaldi update.

Doing it by hand or with a mod manager is covered in [docs/getting-started/js-mods.md](../../../docs/getting-started/js-mods.md).

## Set up

Set an AI provider and key in **Settings → Appearance → Mod Config**, panel *AI Config* (from [ModConfig](../mod-config/README.md)). Diabar uses the *Diabar* module's provider, or the default one.

## Use

- **Open it** from its web panel (a lightning icon in the panel bar, titled *Ask in Page*), from the page's right-click menu (**Ask About Page**, or **Ask About Selection** on selected text), or with the **Ask** button that appears next to selected text.
- **@ adds context:** the current page, other open tabs (one, all tabs of a site, a stack, a workspace or every tab), downloaded or local files, Vivaldi notes, the last 24 hours of history, or local memory.
- **/ runs a command:** Analyze, Summarize, Explain, Rewrite, Shorter, Translate, Make table, Extract action items.
- **Replies** can be copied, retried, edited (later replies are redone) or saved to a new or existing Vivaldi note.
- **History:** conversations are saved per page and listed under *History*. Open one in a tab, or import and export them. They're stored in the browser profile's private file storage (`.askonpage`).
- The interface follows your browser language (English, Chinese, Japanese, Korean, Spanish, French, German, Portuguese, Russian and more).
