# Command Chains

Vivaldi **Command Chains** (Settings → Quick Commands → Command Chains) exported as JSON. One folder per chain.

| Chain | What it does |
|---|---|
| [restart-browser](restart-browser/restart-browser.json) | Restarts Vivaldi by opening `chrome://restart`. Bind it to a shortcut or gesture. |

## Import

Vivaldi has no built-in import, so install the [Import/Export Command Chains](../js/import-export-command-chains/README.md) mod first. Or recreate the chain by hand from the JSON: each `chain` entry is one command with its `param`.

## Contributing a chain

Export it with the mod above, then put it in `mods/command-chains/<chain-name>/<chain-name>.json` and add a row here.
