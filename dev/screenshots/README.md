# Mod screenshots

Takes the pictures the installer page shows for each mod. Each mod is shown in the harness's sandbox Vivaldi (a fresh, throwaway profile per mod), with its libraries and optional extras loaded, and cropped to one shape: 16:9 for mods, 4:1 for libraries, 1280 px wide.

## Run

```
node dev/screenshots/capture.mjs                          # every mod that has a scene
node dev/screenshots/capture.mjs tab-heat,vivid-peek      # just these
node dev/screenshots/capture.mjs tab-heat --install       # also copy to mods/js/tab-heat/screenshot.png
```

Needs Node 22+ and Python (the file list comes from the patcher's own catalog). Vivaldi comes from the harness: set `VIVALDI_EXE` to use a copy other than the default install. The harness runs it on a hidden desktop and the script stops it at the end. Read [tools/harness/AGENTS.md](../../tools/harness/AGENTS.md) first. The script needs an interactive Windows session: it can't start Vivaldi from an SSH session or a service.

Pictures land in `dev/screenshots/out/` (git-ignored). Look at every one before `--install`: a scene can fail quietly and still produce a picture. The installer uses `screenshot.png` from the mod folder; add `![Name](screenshot.png)` under the README's info table to show it there too.

## How a scene is built

Every scene in `capture.mjs` is one of:

| Kind | For | Example |
|---|---|---|
| `run` | mods with something to show: a panel, a dialog, a menu | `tab-overview`, `vivid-peek`, `easy-files` |
| `compare` | mods that change a thin strip of the window. Stock Vivaldi above, the same strip with the mod below, both enlarged | `tab-separators`, `tab-heat`, `yandex-address-bar` |
| `film` | animations: three frames of one transition | `tab-switch-transition`, `workspace-slide` |

A `compare` scene also saves its two strips as `<id>-before.png` and `<id>-after.png`, and `--install` copies them to the mod's folder as `before.png` and `after.png`. Add `| **Compare** | [before](before.png), [after](after.png) |` to the README's info table, and the installer page shows a slider instead of the screenshot. Both strips must show the same tabs at the same size: `colorful-loading-bar` has no Compare row because its two strips don't.

Libraries use `run` with a 4:1 crop. A mod with no scene (`null`) keeps the installer's placeholder: `steady-close` (looks the same as stock in a still), `workspace-themes` (native menu), `workspace-tools` (OS window title), `vertical-extension-menu` (the sandbox has no extensions), `pip-firefox-style` (replaces a file in the Vivaldi install), `vivid-ai` and `vivid-markdown` (nothing visible).

## Rules

- **No personal data.** Scenes use public sites with no location-based content. Never the start page (its weather widget shows the town) or Wikipedia (location-based banners).
- **No real clipboard or Downloads.** `easy-files` replaces the clipboard and download list inside the sandbox and draws its demo images into a temp folder. Settings shots hide the storage quota (it shows the disk size).
- **Sound:** `tab-polish` plays a quiet 19 kHz tone, which most people can't hear, so its tabs count as playing.
