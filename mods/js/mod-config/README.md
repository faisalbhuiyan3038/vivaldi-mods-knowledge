# ModConfig (library)

Adds a **Mod Config** section to **Settings → Appearance**: the AI providers and keys the AI mods use, and the options of several other mods. Without it the AI mods have no way to get a key.

| | |
|---|---|
| **Type** | JS mod |
| **Tested on** | Not recorded yet. Add your Vivaldi version in a PR. |
| **Author** | PaRr0tBoY; [faisalbhuiyan3038](https://github.com/faisalbhuiyan3038) (settings panels that mods bring with them) |
| **Upstream** | [PaRr0tBoY/Awesome-Vivaldi](https://github.com/PaRr0tBoY/Awesome-Vivaldi) |
| **Requires** | [vivid-toast](../vivid-toast/README.md) |

![ModConfig](screenshot.png)

## Install

The [Vivaldi Mods installer](../../../README.md#install-mods) adds ModConfig when a mod you switch on needs it. You can also switch it on yourself under **Helpers**.

### By hand

With the [patcher](../../../tools/patcher/README.md):

1. Copy `ModConfig.js` into the patcher's mods folder (`.js` into `tools/patcher/js/`).
2. Run `python tools/patcher/vivaldi_patcher.py patch`.
3. Restart Vivaldi. Run the patcher again after every Vivaldi update.

Doing it by hand or with a mod manager is covered in [docs/getting-started/js-mods.md](../../../docs/getting-started/js-mods.md).

## What's in the section

A menu next to the *Mod Config* heading picks the panel: *AI Config* (providers and keys) or one mod's options.


- **AI providers.** Add one or more providers from presets (OpenRouter, DeepSeek, Groq, Z.ai, Mimo) or a custom OpenAI-compatible endpoint, with key and model. A *Get API key* link opens the provider's key page. The first default is OpenRouter's `openrouter/free` model with a placeholder key, so add your own key before using any AI mod.
- **Module Assignment.** Pick which provider each AI mod uses (Diabar, Arc Peek, [Auto Stack](../auto-stack/README.md)), or leave it on the default.
- **Mod panels.** Options for [Arc Peek](../vivid-peek/README.md) and [Auto Hide Panel](../auto-hide-panel/README.md). Mods that bring their own panel add it to the menu when they're installed: [Adaptive Accent](../adaptive-accent/README.md), [Interaction Feedback](../interaction-feedback/README.md), [Page Transitions](../page-transitions/README.md), [Stack Tools](../stack-tools/README.md), [Tab Polish](../tab-polish/README.md), [Workspace Tools](../workspace-tools/README.md) and [Vivid Toast](../vivid-toast/README.md). Their options apply after a Vivaldi restart.
- **Import / Export** the whole configuration as a JSON file.

Everything is saved in one file, `.askonpage/config.json`, in the profile's private file storage (OPFS), with a `.bak` copy that is restored if the file is damaged. Changes reach the mods at once through a `vivaldi-mod-config-updated` event.

## For mod authors

A mod describes its options and gets their saved values in one call. That adds its panel to the menu and returns the saved values merged over the defaults:

```js
const panel = { key: 'myMod', label: 'My Mod', hint: 'Restart Vivaldi after changing these.', fields: [
  { key: 'enabled', label: 'Enabled', type: 'boolean', defaultValue: true, help: 'Shown in the info tooltip.' },
  { key: 'style', label: 'Style', type: 'select', options: ['a', 'b'], defaultValue: 'a' },
  { key: 'limit', label: 'Limit', type: 'number', min: 1, step: 1, defaultValue: 25, unit: 'tabs' },
  { key: 'shortcut', label: 'Shortcut', type: 'text', defaultValue: 'alt+v' },
] };
await new Promise(r => setTimeout(r)); // ModConfig may load after your mod
const opts = window.ModConfig ? await window.ModConfig.settings(panel)
  : Object.fromEntries(panel.fields.map(f => [f.key, f.defaultValue])); // without ModConfig: the defaults
```

Field types: `boolean`, `select`, `multiSelect`, `number`, `list`, `text`. List ModConfig as **Optional** in your README so the installer loads it first. The values are read once, at start-up.

## Known issues

- A few labels are still in Chinese from upstream: the *Apply to all modules* button (一键统一) and the "saved" toast (配置已保存).
