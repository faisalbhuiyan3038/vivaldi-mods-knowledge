# VividAI (library)

Shared AI config loader and OpenAI-compatible API client (streaming and JSON). On its own it does nothing; the AI mods need it. It reads the provider and key that [ModConfig](../mod-config/README.md) saves, so install that too.

| | |
|---|---|
| **Type** | JS mod |
| **Tested on** | Not recorded yet. Add your Vivaldi version in a PR. |
| **Author** | PaRr0tBoY |
| **Upstream** | [PaRr0tBoY/Awesome-Vivaldi](https://github.com/PaRr0tBoY/Awesome-Vivaldi) |

## Install

The [Vivaldi Mods installer](../../../README.md#install-mods) adds VividAI when a mod you switch on needs it. You can also switch it on yourself under **Helpers**.

### By hand

With the [patcher](../../../tools/patcher/README.md):

1. Copy `VividAI.js` into the patcher's mods folder (`.js` into `tools/patcher/js/`).
2. Run `python tools/patcher/vivaldi_patcher.py patch`.
3. Restart Vivaldi. Run the patcher again after every Vivaldi update.

Doing it by hand or with a mod manager is covered in [docs/getting-started/js-mods.md](../../../docs/getting-started/js-mods.md).

## For mod authors

`window.VividAI` provides:

| Call | What it does |
|---|---|
| `loadConfig({ modKey })` | Reads ModConfig's `.askonpage/config.json` and picks the provider assigned to `modKey` (else the default) |
| `applyConfig(detail)` | Applies a config pushed by ModConfig's `vivaldi-mod-ai-config-updated` event |
| `streamChat({ messages, signal, onDelta })` | Chat completion over SSE; `onDelta(chunk, full)` gets each piece |
| `fetchJSON(...)` | Non-streaming request that returns parsed JSON |
| `buildHeaders()`, `buildBody()`, `streamSSE()`, `config` | Lower-level pieces |

See the comment at the top of `VividAI.js` for a full example.
