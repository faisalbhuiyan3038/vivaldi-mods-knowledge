# Search Engine Selector

A row of your favorite search engines in the address bar, so you can pick which one a search goes to before pressing Enter.

| | |
|---|---|
| **Type** | JS mod + CSS |
| **Category** | Bars and panels |
| **Tested on** | Not recorded yet. Add your Vivaldi version in a PR. |
| **Author** | wyrtensi |

![Search Engine Selector](screenshot.png)

## Install

Switch on **Search Engine Selector** in the [Vivaldi Mods installer](../../../README.md#install-mods), press **Apply** and restart Vivaldi.

### By hand

With the [patcher](../../../tools/patcher/README.md):

1. Copy `SearchEngineSelector.js` and `SearchEngineSelector.css` into the patcher's mods folder (`.js` into `tools/patcher/js/`, `.css` into `tools/patcher/css/`).
2. Run `python tools/patcher/vivaldi_patcher.py patch`.
3. Restart Vivaldi. Run the patcher again after every Vivaldi update.

Doing it by hand or with a mod manager is covered in [docs/getting-started/js-mods.md](../../../docs/getting-started/js-mods.md).

## Use

- Type in the address bar: your favorite engines show as icons. Click one, or press **Tab** (Shift+Tab backwards) to cycle through them, then Enter.
- **Choose favorites** with the selector's gear button (*Select Favorite Engines*), or in **Settings → Search → Favorite Search Engines (Address Bar Selector)**. Drag to reorder.

## Options

In the same settings dialog. They're saved in the profile (`chrome.storage.local`, keys `SES_*`).

| Option | Default | What it does |
|---|---|---|
| Show Badge Prefix | on | Shows a *Search ‹engine›* badge with the engine's icon at the left of the address field while one is picked |
| Force Restore URL | on | If you clear the address field and click away, puts the page's address back instead of leaving the field empty |
| Cycle Engine Key | Tab | The key that moves to the next engine |

## Known issues

- Picking an engine makes it Vivaldi's **default search engine** (the mod sets it through `vivaldi.searchEngines.setDefault`), and it stays the default afterwards. Set your usual default again in **Settings → Search** if needed.
