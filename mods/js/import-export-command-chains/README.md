# Import/Export Command Chains

Adds Import, Export and Copy to **Settings → Quick Commands → Command Chains**, so chains can be shared as JSON. Pairs with the chains in [mods/command-chains](../../command-chains/).

| | |
|---|---|
| **Type** | JS mod |
| **Tested on** | Not recorded yet. Add your Vivaldi version in a PR. |
| **Author** | Tam710562 |

## Install

JS mods are injected into Vivaldi's `window.html`. The easiest way is the repo's [one-time patcher](../../../tools/patcher/README.md):

1. Copy `import-export-command-chains.js` into the patcher's mods folder (`.js` into `tools/patcher/js/`).
2. Run `python tools/patcher/vivaldi_patcher.py patch`.
3. Restart Vivaldi. Run the patcher again after every Vivaldi update.

Doing it by hand or with a mod manager is covered in [docs/getting-started/js-mods.md](../../../docs/getting-started/js-mods.md).

## Use

- **Import:** paste a chain's JSON or pick a `.json` file, check it in **Preview**, then **Install** (or **Update**, if you already have that chain).
- **Export / Copy:** pick chains (with *Check all* / *Uncheck all*) and save them as a file or copy the JSON.
