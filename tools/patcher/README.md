# Vivaldi mod patcher (Python)

Stdlib-only Python (3.8+) that patches Vivaldi with your CSS/JS mods **once, when you run it**. It installs no hook and runs nothing in the background, so other apps launching Vivaldi are unaffected. After a Vivaldi update, run it again.

It runs on Windows, macOS and Linux, and finds Vivaldi by itself: normal installs, Snapshot, standalone copies and custom folders. Most people use it through the [one-line installer](../../docs/getting-started/install-mods.md), which runs `vivaldi_patcher.py ui`. This page is for using it directly.

| File | What it is |
|---|---|
| `vivaldi_patcher.py` | the patcher: command line, menu, bundling, backups |
| `locate.py` | finds Vivaldi installs on each system |
| `catalog.py` | reads the repo's mods from their folders and READMEs (no manifest) |
| `webui.py`, `ui/` | the local web page (`ui` command). `ui/rules.js` works out what a choice brings along and changes; `ui/app.js` draws the page |
| `lint_mods.py` | checks that every mod README follows the pattern `catalog.py` reads |
| `test_catalog.py`, `test_webui.py`, `test_rules.mjs`, `smoke_test.py` | tests. None of them touch a real Vivaldi, unless you pass `smoke_test.py --roundtrip` |

## Usage

```
python vivaldi_patcher.py            interactive menu
python vivaldi_patcher.py ui         browse and install mods in your web browser
python vivaldi_patcher.py list       list the repo's mods and what they need
python vivaldi_patcher.py patch      apply mods (re-run any time to rebuild)
python vivaldi_patcher.py unpatch    revert to stock
python vivaldi_patcher.py order      reorder / enable / disable mods
python vivaldi_patcher.py status     show patch state per version folder
```

| Option | Meaning |
|---|---|
| `--vivaldi PATH` (or `--install`) | Which Vivaldi: `vivaldi.exe`, its `Application` folder, a standalone folder, `Vivaldi.app` or `/opt/vivaldi`. Default: found automatically; if there are several, it asks |
| `--mods PATH` | Folder holding `css/`, `js/` and `picture-in-picture/` (default: next to the script) |
| `--select a,b` | With `patch`: copy these repo mods, plus the libraries they need, into the mods folder first. Pick a style of a multi-style CSS mod with `id:file`, e.g. `tab-throbbers:TabThrobberGreen.css` |
| `--version 7.5.2.3` | Which version folder, when an update is pending and two exist |
| `--yes` | Never ask: first Vivaldi found, newest version folder |
| `--tab-width PX` | Built-in: Vivaldi's maximum tab width in px (100–9999; Vivaldi's own is 180). Changing it later starts again from Vivaldi's own `bundle.js` |
| `--stretch-tabs` / `--no-stretch-tabs` | Same, as a switch: `--stretch-tabs` is 5200 px (tabs fill the tab bar), `--no-stretch-tabs` puts back Vivaldi's 180 px |
| `--no-browser` | With `ui`: print the page's address instead of opening it |
| `--profile FOLDER` | With `patch --select`: the selected mods go to this Vivaldi profile only (its folder, e.g. `...\User Data\Profile 1`). Other profiles keep theirs. `--select ""` gives it no mods |
| `--profile-default FOLDER` | With `patch`: this profile goes back to the shared mods |
| `--profiles` | With `list`: list the profiles of the Vivaldi and which have mods of their own |
| `--profile-wait MS` | With `patch`: how long a window waits for Vivaldi to say which profile it is before it loads the shared mods (500–60000 ms, default 5000; `0` puts the default back). Saved in `profiles.json`, so later patches keep it |

Examples:

```
python vivaldi_patcher.py patch --select tab-shelf,diabar --yes
python vivaldi_patcher.py status --vivaldi "D:\VivaldiPortable"
python vivaldi_patcher.py unpatch --vivaldi /opt/vivaldi-snapshot
```

If Vivaldi's folder belongs to the system (Program Files, `/opt`, a root-owned `Vivaldi.app`), run the command from an Administrator terminal or with `sudo`. The `ui` page asks for permission by itself (UAC, the macOS password prompt or pkexec) and never runs as admin itself.

### Where Vivaldi's files are

| System | UI folder the patcher changes |
|---|---|
| Windows | `<Application>\<version>\resources\vivaldi\` |
| macOS | `Vivaldi.app/Contents/Frameworks/Vivaldi Framework.framework/Versions/<version>/Resources/vivaldi/` |
| Linux | `/opt/vivaldi/resources/vivaldi/` (the version comes from `vivaldi --version`) |

Snap and Flatpak installs are read-only and reported as unsupported.

## Mods per profile

Every Vivaldi profile loads the same `window.html`, so files alone can't tell profiles apart. When any profile has mods of its own, `vivaldi-mods.js` becomes a small loader instead: it asks Vivaldi which profile its window belongs to (`vivaldi.runtimePrivate.getUserProfiles`, whose `active` entry is the calling window's profile) and loads that profile's bundle, `vivaldi-mods-<set>.js` (which loads `vivaldi-mods-<set>.css`). Profiles without mods of their own load `vivaldi-mods-all.js`, built from the main mods folder. If Vivaldi doesn't answer within 5 s, the window loads `all`. Change the wait with `--profile-wait` or **More → Profile wait** on the `ui` page.

```
python vivaldi_patcher.py list --profiles
python vivaldi_patcher.py patch --select tab-heat,steady-close                       # every profile
python vivaldi_patcher.py patch --profile "C:\...\User Data\Profile 1" --select tab-shelf  # only Profile 1
python vivaldi_patcher.py patch --profile-default "C:\...\User Data\Profile 1"            # Profile 1 shares again
```

In the mods folder, `profiles.json` lists the sets and `profiles/<set>/` holds each set's `css/`, `js/` and `order.txt`, the same layout as the main folder (your own files can go there too). Profiles are matched by their full folder path, so a profile in another `--user-data-dir` is a different profile. Two things can't be per profile, because they replace Vivaldi's own files that every profile shares: the tab width and the picture-in-picture replacement.

The `ui` page lists the profiles it finds in Vivaldi's `Local State` under **Mods for**. Pick one and flip a switch to give it mods of its own; **Use the shared mods again** undoes that.

## Picking mods by hand

Instead of `--select`, copy files from this repo's [`mods/`](../../mods/) into `css/` and `js/` inside the mods folder (by default `tools/patcher/css/` and `tools/patcher/js/`, which git ignores). Libraries must load before the mods that use them (see *Load order*). To replace Vivaldi's built-in picture-in-picture script, put your version at `picture-in-picture/picture-in-picture.js` in the mods folder; delete it and run `patch` again to go back to stock.

`--select` keeps files you added by hand: it records the files it copied in `managed.json` and only ever removes those. Your own files load after the selected mods.

## The `ui` page

`python vivaldi_patcher.py ui` serves a page on `127.0.0.1` at a random port. The address carries a random token that every API call must send, and requests with another `Host` are refused, so other websites can't drive it. The server stops a few seconds after the page is closed.

It keeps its state in a per-user folder (`%LOCALAPPDATA%\vivaldi-mods`, `~/Library/Application Support/vivaldi-mods` or `~/.local/share/vivaldi-mods`; `VIVALDI_MODS_HOME` overrides it):

- `config.json`: Vivaldi folders you added, and your picks per Vivaldi
- `installs/<id>/css|js`: the mods folder for each Vivaldi, filled by the page and passed to `patch`

The installers download GitHub's archive of the project, which leaves out pictures and other files the page doesn't need (see `.gitattributes`, `export-ignore`): about 1 MB instead of 15. The page loads a picture that isn't on disk from `raw.githubusercontent.com` at the same branch or tag, and a theme download fetches its background picture the first time. Before downloading, the installers ask GitHub which commit the branch or tag points at and skip the download if it's the one they have (`repo/.vivaldi-mods-sha`).

When it opens a Vivaldi that is already patched, it reads the bundle's `mod:` markers to switch on the mods you already have. When the newest version folder isn't patched but your picks are saved, it offers **Re-apply**.

## How mods are found

There's no manifest. `catalog.py` reads each `mods/js/<id>/` and `mods/css/<id>/` folder (`mods/archived` is skipped):

| From | It takes |
|---|---|
| `# Title` | the name; `# Name (library)` marks a library, shown under *Helpers* |
| the first paragraph under the title | the description |
| `\| **Requires** \|` or `\| **Needs** \|` row | links to `../<id>/README.md` are required mods; a link after the word "optional", or followed by "(optional)", is optional |
| `\| **Optional** \|` row | optional mods |
| `\| **Conflicts** \|` row | mods that can't be on together (both ways) |
| `\| **Tested on** \|` row | shown with the mod's facts |
| `\| **Category** \|` row | where the page lists the mod. Libraries always go under Helpers |
| `\| **Compare** \|` row | links to `before.png` and `after.png`, shown as a slider instead of the picture |
| the first image in the README, else `screenshot.*` | the mod's picture |
| every `.js` / `.css` directly in the folder | the files to install; `picture-in-picture.js` replaces Vivaldi's own PiP script |

A CSS-only folder with several `.css` files offers them as styles; you pick one. The default is the first style the README names in backticks, else the file without a suffix.

Load order: a mod's requirements (and optional extras that are on) load before it; otherwise libraries first, then by id. Run `python lint_mods.py` after changing a README.

## Load order

Each mods folder has an `order.txt` that the script maintains:

```
BaseTheme.css
Tabs.css
# Experimental.css
```

- The top line loads first. CSS and JS are ordered separately.
- A line starting with `#` is a disabled mod.
- New files are appended automatically. Entries for deleted files are dropped.

You can edit `order.txt` by hand or use `python vivaldi_patcher.py order` (`m 3 1` moves mod 3 to position 1, `t 2` toggles mod 2, `s` saves). Then run `patch` again to apply the new order. `--select` rewrites the order of the files it manages.

## What it changes

In Vivaldi's UI folder (see the table above):

| File | Change | Reverted by `unpatch` |
| --- | --- | --- |
| `window.html` | one `<script src="vivaldi-mods.js">` line between `vivaldi-patcher` markers, with a backup in `window.html.vmp-orig` | marker block removed, backup deleted |
| `vivaldi-mods.css` / `vivaldi-mods.js` | compiled bundles (each JS mod runs in its own try/catch). The JS also records how each mod loaded (`window.__vivaldiMods`) and which bundle lines belong to which mod (`window.__vivaldiModLines`), so [mod-doctor](../../mods/js/mod-doctor/README.md) can name a broken mod. Mod files are joined with LF line endings to keep that line map exact. With [mods per profile](#mods-per-profile), `vivaldi-mods.js` is the loader and the bundles are `vivaldi-mods-<set>.css` / `.js` | deleted |
| `bundle.js` (only with a tab width) | `=180` → `=<px>` max tab width (5200 with `--stretch-tabs`), with a backup in `bundle.js.vmp-orig` | restored from backup |
| `components/picture-in-picture/picture-in-picture.js` (only if `picture-in-picture/picture-in-picture.js` is in the mods folder) | replaced by your file, with a backup in `picture-in-picture.js.vmp-orig` | restored from backup |

## Migrating from the Rust interceptor

The old IFEO hook is what interfered with other launchers and re-patched new installs. Remove it once:

```
interceptor uninstall-hook
interceptor unpatch
```

`status`, `patch` and the menu warn if the hook or `vivaldi_real.exe` is still present.
