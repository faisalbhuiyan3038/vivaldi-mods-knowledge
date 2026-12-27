# Contributing

Thanks for helping! A one-line tip and a whole new mod are equally welcome.

## Adding a mod

1. Copy [`_template/`](_template/) to the right place:
   - `mods/css/<mod-name>/` for CSS only (Custom UI Modifications)
   - `mods/js/<mod-name>/` for JS injected into `window.html`; its CSS goes in the same folder
   - `mods/bundle-patches/<mod-name>/` for scripts that patch `bundle.js`
   - `mods/command-chains/<chain-name>/` for exported Command Chains
2. Fill in its `README.md`. Every field matters, **Tested on** most of all, because private APIs change between Vivaldi versions.
3. Add a screenshot or GIF (`screenshot.png`, under 1 MB) for anything visual. The installer page shows it with the mod. [dev/screenshots](dev/screenshots/README.md) can take it for you in a sandbox Vivaldi.
4. Add a row to the [mod list](mods/README.md), under the same category as in your README. If you're bringing in someone else's mod, end the row with "By" and their name.
5. Run `python tools/patcher/lint_mods.py`. It must say *All READMEs follow the pattern*.

### How the installer reads your README

The [installer page](docs/getting-started/install-mods.md) has no list of mods to update: it reads every folder under `mods/js/` and `mods/css/`. Write the README like `_template/` and your mod appears there with the right name, description and helpers:

| Write | The installer uses it as |
|---|---|
| `# Tab Shelf` as the first heading | the mod's name. End it with `(library)` for a mod that only serves other mods, e.g. `# VividMenu (library)` |
| One plain paragraph right under the title | the description. Keep it to what changes for the user |
| `\| **Category** \| Tabs \|` | where the mod is listed: Tabs, Workspaces, Look, Pages and media, Bars and panels, or Tools. Required, except for a library, which always goes under Helpers |
| `\| **Requires** \| [VividMenu](../vivid-menu/README.md) \|` | mods switched on along with yours. Link them; a name without a link is ignored |
| `... ; [vivid-toast](../vivid-toast/README.md) for notes (optional)` | an optional extra: put "optional" before the link or "(optional)" after it, in the same `;`-separated part. Or use an `\| **Optional** \|` row |
| `\| **Conflicts** \| [prism](../prism/README.md): ... \|` | mods that can't be on with yours |
| `\| **Tested on** \| Vivaldi 8.3..., Windows 11 \|` | shown with the mod's facts |
| `![...](screenshot.png)` | the mod's picture (the first image in the README, else `screenshot.*`) |
| `\| **Compare** \| [before](before.png), [after](after.png) \|` | a before/after slider instead of the picture. Both images must be the same size |

Every `.js` and `.css` file directly in the folder is installed, so keep tests and tools out of it or give them another extension (`.mjs`). A CSS-only folder with several `.css` files is offered as a choice of styles. File names must be unique across all mods.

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

## Repo layout

```text
install.ps1, install.sh  one-line installers (download, find Python, open the page)
mods/                    README.md is the list of all mods
  css/<mod>/             CSS for the Vivaldi UI
  js/<mod>/              JS (+ its CSS) injected into window.html
  bundle-patches/<mod>/  scripts that patch bundle.js
  command-chains/<name>/ exported Command Chains
themes/<name>/           native Vivaldi themes (settings.json + art), built into importable zips
tools/patcher/           the patcher, the mod catalog reader and the local web page
tools/themes/            theme art generator, zip builder, sandbox preview
tools/harness/           drives a test Vivaldi for mod tests (Node 22+)
dev/install.ps1          runs the installer on this checkout or on a branch
dev/screenshots/         takes the installer's mod pictures in that test Vivaldi
dev/live-load/           loads every mod in that test Vivaldi and reports errors
docs/                    guides, tips, troubleshooting, reference
_template/               copy this to start a new mod
```

## Working without the installer

- **Mods:** the [patcher](tools/patcher/README.md) works from the command line, e.g. `python tools/patcher/vivaldi_patcher.py patch --select tab-shelf,tab-heat`. By hand: [CSS mods](docs/getting-started/css-mods.md), [JS mods](docs/getting-started/js-mods.md).
- **Themes:** `python tools/themes/build_themes.py` builds the zips into `themes/dist/`. See [themes](themes/README.md#making-and-changing-themes).

## Testing the installer before it's on main

On Windows, from the repo root:

```powershell
.\dev\install.ps1                  # this checkout, uncommitted changes included
.\dev\install.ps1 -Branch feat/x   # a branch pushed to GitHub, with its own install.ps1
```

It runs the real installer with its files and your picks in `%LOCALAPPDATA%\vivaldi-mods-dev`, so your normal Vivaldi Mods folder and shortcut stay as they are. **Apply still changes the Vivaldi you pick on the page**, and mod files you added by hand in the normal folder aren't carried over. Use a standalone Vivaldi for throwaway tests.

On macOS and Linux, from the repo root:

```sh
VIVALDI_MODS_SOURCE="$PWD" VIVALDI_MODS_HOME="$HOME/.vivaldi-mods-dev" VIVALDI_MODS_NO_SHORTCUT=1 sh install.sh
```

For a branch, check it out first.

## Testing

Test on a fresh profile (`vivaldi.exe --user-data-dir=<empty folder>`) so other mods don't interfere. The [patcher](tools/patcher/README.md) can apply and revert mods quickly: `patch`, check, `unpatch`.
