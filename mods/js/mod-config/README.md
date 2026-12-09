# ModConfig (library)

Adds a **Mod Config** section to **Settings → Appearance**: the AI providers and keys the AI mods use, and the options of several other mods. Without it the AI mods have no way to get a key.

| | |
|---|---|
| **Type** | JS mod |
| **Tested on** | Not recorded yet. Add your Vivaldi version in a PR. |
| **Author** | PaRr0tBoY |
| **Upstream** | [PaRr0tBoY/Awesome-Vivaldi](https://github.com/PaRr0tBoY/Awesome-Vivaldi) |
| **Requires** | [vivid-toast](../vivid-toast/README.md) |

![ModConfig](screenshot.png)

## Install

JS mods are injected into Vivaldi's `window.html`. The easiest way is the repo's [one-time patcher](../../../tools/patcher/README.md):

1. Copy `ModConfig.js` into the patcher's mods folder (`.js` into `tools/patcher/js/`).
2. Run `python tools/patcher/vivaldi_patcher.py patch`.
3. Restart Vivaldi. Run the patcher again after every Vivaldi update.

Doing it by hand or with a mod manager is covered in [docs/getting-started/js-mods.md](../../../docs/getting-started/js-mods.md).

## What's in the section

A menu next to the *Mod Config* heading picks the panel: *AI Config* (providers and keys) or one mod's options.


- **AI providers.** Add one or more providers from presets (OpenRouter, DeepSeek, Groq, Z.ai, Mimo) or a custom OpenAI-compatible endpoint, with key and model. A *Get API key* link opens the provider's key page. The first default is OpenRouter's `openrouter/free` model with a placeholder key, so add your own key before using any AI mod.
- **Module Assignment.** Pick which provider each AI mod uses (Diabar, Arc Peek, and the archived Tidy and Ask on Page mods), or leave it on the default.
- **Mod panels.** Options for [Arc Peek](../vivid-peek/README.md), [Auto Hide Panel](../auto-hide-panel/README.md), and the archived Quick Capture, Tidy Series and Workspace Theme mods.
- **Import / Export** the whole configuration as a JSON file.

Everything is saved in one file, `.askonpage/config.json`, in the profile's private file storage (OPFS), with a `.bak` copy that is restored if the file is damaged. Changes reach the mods at once through a `vivaldi-mod-config-updated` event.

## Known issues

- A few labels are still in Chinese from upstream: the *Apply to all modules* button (一键统一) and the "saved" toast (配置已保存).
