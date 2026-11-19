# Contributing

Thanks for helping! A one-line tip and a whole new mod are equally welcome.

## Adding a mod

1. Copy [`_template/`](_template/) to the right place:
   - `mods/css/<mod-name>/` for CSS only (Custom UI Modifications)
   - `mods/js/<mod-name>/` for JS injected into `window.html`; its CSS goes in the same folder
   - `mods/bundle-patches/<mod-name>/` for scripts that patch `bundle.js`
   - `mods/command-chains/<chain-name>/` for exported Command Chains
2. Fill in its `README.md`. Every field matters, **Tested on** most of all, because private APIs change between Vivaldi versions.
3. Add a screenshot or GIF (`screenshot.png`, under 1 MB) for anything visual.
4. Add a row to the catalog in the root [README](README.md).

### Rules

- **One mod per folder.** The folder name is kebab-case and says what the mod does.
- **Self-contained.** A JS mod's CSS lives next to it. If it needs a library mod (VividAI, VividToast, …), list it under **Requires**.
- **Credit and license.** Many Vivaldi mods are community-made (forum, Awesome-Vivaldi). Name the authors, link the source, and keep their license.
- **Bundle patches match code shape, not minified names**, and must say clearly when a pattern isn't found instead of silently doing nothing.
- **No binaries.** No zips, exes or backups of your mods folder. Downloads go in GitHub Releases.
- **No personal data.** No absolute paths from your machine, API keys or passwords. AI mods read keys from settings, never from the source.

## Adding knowledge

| You have… | Put it in |
|---|---|
| A trick | `docs/tips/<what-you-get>.md` |
| A problem you solved | `docs/troubleshooting/<symptom>.md`, written as Symptom → Cause → Fix |
| Notes on internals (bundle.js, selectors, private APIs) | `docs/reference/` |
| A setup walkthrough | `docs/getting-started/` |

Keep it short, link to it from [docs/README.md](docs/README.md), and say which Vivaldi version you checked it on.

## Testing

Test on a fresh profile (`vivaldi.exe --user-data-dir=<empty folder>`) so other mods don't interfere. The [patcher](tools/patcher/README.md) can apply and revert mods quickly: `patch`, check, `unpatch`.
