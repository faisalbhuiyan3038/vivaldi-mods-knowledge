# AGENTS.md

Mods for the Vivaldi browser's UI (JS, CSS, bundle.js patches, command chains), native themes, a Python patcher and one-line installer that apply them, and docs. `README.md` is the front page for Vivaldi users, `mods/README.md` lists every mod, and `CONTRIBUTING.md` holds the full mod rules. Read the last two before adding a mod.

Machine-specific setup, such as running commands on another host, lives in `CLAUDE.md` when it exists. Follow it alongside this file.

## Repository map

| Path | What it is |
|---|---|
| `mods/js/<id>/` | JS injected into Vivaldi's `window.html`, with its CSS next to it. Libraries (`vivid-*`, `mod-config`, `mod-commands`) serve other mods |
| `mods/css/<id>/` | CSS-only UI mods. Several `.css` files in one folder are offered as alternative styles |
| `mods/bundle-patches/<id>/` | scripts that rewrite Vivaldi's `bundle.js` |
| `mods/command-chains/<name>/` | exported Command Chains (`.json`) |
| `themes/<name>/` | native themes: `settings.json`, plus `background.jpg` for art themes. `themes/dist/` is build output and git-ignored |
| `tools/patcher/` | stdlib-only Python patcher, catalog reader, local web UI (`webui.py`, `ui/`), lint and smoke test. See its `README.md` |
| `tools/themes/` | theme art renderer, zip builder and sandbox previewer |
| `tools/harness/` | Node tool that drives a sandboxed Vivaldi for live mod tests. Has its own `AGENTS.md`. Read it before you launch or change the harness |
| `install.ps1`, `install.sh` | one-line installers: download the repo, find or fetch Python, then run `vivaldi_patcher.py ui` |
| `docs/` | getting-started, tips, troubleshooting, reference. `docs/README.md` indexes them |
| `dev/install.ps1` | runs `install.ps1` on this checkout, or on a pushed branch with `-Branch`, in its own data folder |
| `dev/screenshots/` | takes the installer's card screenshots in the harness sandbox. See its `README.md` |
| `dev/live-load/` | bundles every mod with its helpers and loads them in the harness sandbox to catch load errors |
| `_template/README.md` | starting point for a new mod's README |

## How mods are discovered (no manifest)

`tools/patcher/catalog.py` builds the mod list from each folder under `mods/js/` and `mods/css/` and its `README.md`. The README format is the mod's metadata, so changing it can change install behaviour:

- `# Name` is the mod's name. `# Name (library)` marks a library.
- The first paragraph under the title is the description.
- `| **Category** |` says where the page lists the mod: Tabs, Workspaces, Look, Pages and media, Bars and panels, or Tools. Lint fails without it, except for libraries.
- `| **Requires** |`, `| **Optional** |` and `| **Conflicts** |` rows must **link** `../<id>/README.md`. A plain name is ignored, and lint flags it.
- Every `.js` and `.css` directly in the folder is shipped into Vivaldi. Tests and helpers must use another extension, such as `.mjs` (`test-<id>.mjs`, `vivid-menu/test-helpers.mjs`).
- File names must be unique across all mods.

The full table is in `CONTRIBUTING.md` ("How the installer reads your README") and `tools/patcher/README.md` ("How mods are found").

## Checks

Run these from the repo root. They are the CI `lint` job (`.github/workflows/test-installer.yml`), they need no Vivaldi, and they don't modify the repo:

```sh
python tools/patcher/lint_mods.py        # must print "All READMEs follow the pattern."
python -m py_compile tools/patcher/*.py tools/themes/build_themes.py
python tools/patcher/test_catalog.py     # what the catalog reads from a README
python tools/patcher/test_webui.py       # the page server, on a made-up Vivaldi in a temp folder
node --test tools/patcher/test_rules.mjs # the page's selection rules (Node 22+)
python tools/patcher/smoke_test.py       # starts the ui server, checks its API and token, stops it
shellcheck -s sh install.sh              # when install.sh changed and shellcheck is available
```

The PowerShell `py_compile` command does not expand `*.py`. List the files instead.

- **After any mod README change, or after adding or renaming a mod:** run `lint_mods.py`.
- **After patcher or installer changes:** run all of the above. The patcher must stay **Python 3.8 compatible and stdlib-only**, because CI compiles it on 3.8.
- **After theme changes:** run `python tools/themes/build_themes.py`. It validates keys, ranges and text contrast (WCAG 4.5:1), then writes `themes/dist/*.zip`.
- **Live JS mod tests:** run `node mods/js/<id>/test-<id>.mjs`, which needs Node 22+ and a running sandbox from `node tools/harness/vh.mjs launch`. Follow `tools/harness/AGENTS.md`: use only the sandbox, run one harness at a time, and stop it when done (`node tools/harness/vh.mjs stop`). Some suites wipe the sandbox's tabs and storage.

## Do not run without the user's explicit OK

These change the user's real Vivaldi install, not the repo:

- `vivaldi_patcher.py patch`, `unpatch`, or `ui` with Apply
- `smoke_test.py --roundtrip ...` or `--expect-install`. CI runs these on throwaway runners. Locally they patch whatever Vivaldi is found
- `install.ps1`, `install.sh` or `dev/install.ps1`
- any `mods/bundle-patches/*` script pointed at a real `bundle.js`

Never kill `vivaldi.exe` by name, and never touch the user's everyday Vivaldi profile.

## Change rules

- **New mod:**
  1. Copy `_template/` to the right `mods/<kind>/<kebab-case-id>/`.
  2. Fill in every README field, **Tested on** most of all (Vivaldi version and OS).
  3. Add a row to `mods/README.md`, under the same category as in the mod's README. Lint fails without it.
  4. Add `screenshot.png` (under 1 MB) for visual mods.
- **Changing a mod:** update its **Tested on** line if you verified it on a new version. Keep credit and license for community-made mods: name the authors and link the upstream.
- **Private Vivaldi APIs and minified code change between versions.**
  - Find internals by content or code shape, not by minified identifiers.
  - Bundle patches must report clearly when their pattern isn't found, instead of silently doing nothing.
  - Use `docs/tips/inspect-vivaldi-ui.md` and `docs/reference/` for this.
- **JS mods share one bundle.** Each mod runs in its own try/catch. Libraries load before the mods that require them. Don't rely on load order you didn't declare under **Requires**.
- **Never commit:** binaries, zips, exes, backups, `themes/dist/`, `__pycache__/`, `tools/patcher/{css,js,picture-in-picture}/`, absolute paths from your machine, API keys or passwords. AI mods read keys from settings at runtime.
- **Docs:**
  - One topic per page. Troubleshooting pages follow Symptom → Cause → Fix.
  - Say which Vivaldi version you checked the page on.
  - Link every new page from `docs/README.md`.
- **PRs:** follow the checklist in `.github/PULL_REQUEST_TEMPLATE.md`. Commits use short conventional prefixes, for example `feat:`, `fix(<mod>):` and `docs:`.
