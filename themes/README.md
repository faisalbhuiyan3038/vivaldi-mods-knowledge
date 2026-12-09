# Themes

Twelve native Vivaldi themes: six painted from original art with see-through tabs and glass, and six clean solid-colour themes. Nothing is patched; they're ordinary theme files.

| | |
|---|---|
| **Type** | Native Vivaldi themes (.zip) |
| **Tested on** | Vivaldi 8.3.4191.47, Windows 11 (every theme imported and screenshotted by `preview-themes.mjs`) |
| **Author** | [faisalbhuiyan3038](https://github.com/faisalbhuiyan3038) |

## Install

1. Get a theme's zip. Either:
   - open the [Vivaldi Mods installer](../docs/getting-started/install-mods.md), go to its **Themes** tab and press **Download** under the theme, or
   - run `python tools/themes/build_themes.py` (Python 3, no packages); the zips land in `themes/dist/`.
2. In Vivaldi: **Settings → Themes → Import** (the button below the theme list) and pick the zip.
3. Vivaldi shows a short preview; click **Install**.

If your Vivaldi follows the system's light/dark mode (**Settings → Themes → Schedule**), set the new theme for the mode you're in, or turn the schedule off.

## Art themes

The art fills the Start Page behind Vivaldi's own glass widgets. On websites it shows through the see-through tab bar, address row and bookmark bar.

| | |
|---|---|
| **Aurora** · dark. Northern lights over dark hills; green and violet light streams through the tab bar.<br>![Aurora](aurora/startpage.jpg) | **Ember** · dark. Dark silk with molten orange and rose light in its creases.<br>![Ember](ember/startpage.jpg) |
| **Iris** · light. A pearly pastel mesh behind frosted glass.<br>![Iris](iris/startpage.jpg) | **Lagoon** · dark. Deep teal water with neon light moving through it.<br>![Lagoon](lagoon/startpage.jpg) |
| **Dusk** · dark. Layered ridges under a peach-to-plum sunset.<br>![Dusk](dusk/startpage.jpg) | **Obsidian** · dark. Black liquid metal caught in a cobalt light.<br>![Obsidian](obsidian/startpage.jpg) |

Each folder also has `screenshot.jpg`, the same theme with a website open.

## Solid themes

Calm and fast: no image, no blur, a 10 px radius, and an active tab that sits just above the bar instead of Vivaldi Dark's pale grey pill.

| | |
|---|---|
| **Graphite** · neutral dark<br>![Graphite](graphite/screenshot.jpg) | **Ink** · near-black for OLED screens<br>![Ink](ink/screenshot.jpg) |
| **Fjord** · cool blue-grey dark<br>![Fjord](fjord/screenshot.jpg) | **Paper** · clean light, white tab on grey<br>![Paper](paper/screenshot.jpg) |
| **Dune** · warm light, sand and clay<br>![Dune](dune/screenshot.jpg) | **Mist** · light; the active tab takes the site's colour (*Accent from page*)<br>![Mist](mist/screenshot.jpg) |

## Making and changing themes

```
node tools/harness/vh.mjs launch                 # sandbox Vivaldi; your own profile is untouched
node tools/themes/make-art.mjs [name ...]        # re-render backgrounds (2560×1440) from tools/themes/art.html
python tools/themes/build_themes.py              # check every theme and write themes/dist/<name>.zip
node tools/themes/preview-themes.mjs [name ...]  # import, install and screenshot each in the sandbox
```

- **Art.** Each background is a WebGL shader in [`tools/themes/art.html`](../tools/themes/art.html) (domain-warped noise, glow lines, film grain), so it's ours to ship and can be re-rendered at any size. Open `art.html?style=aurora&w=1600&h=900` in a browser to iterate on a style.
- **A theme folder** is `settings.json` plus, for art themes, `background.jpg`. The zip is just those files at its root.
- **What the build checks:** every key Vivaldi's own themes carry, `id` is a UUID, `blur` is 0–10 and `alpha` 0–1 (Vivaldi's importer rejects the whole theme otherwise, with `badSettings`), the background file exists, and foreground text is at least 4.5:1 against both Background and Window colour.

What the theme settings do in 8.3, as measured in the sandbox:

| Setting | Effect |
|---|---|
| `colorWindowBg` | the frame: tab bar, panel bar, status bar |
| `colorAccentBg` | the active tab (text turns black or white automatically) |
| `colorBg` | panels and internal pages; the address field is a darker shade of it in dark themes, white in light ones |
| `colorHighlightBg` | focus, selection, sliders |
| `backgroundImage` + `transparencyTabBar` / `transparencyTabs` | the image shows behind the tab bar, tabs and toolbars |
| `alpha` | how strongly the window colour tints the image (art themes: 0.3, Iris 0.55) |
| `blur` | blur of the image behind the frame (art themes: 2 so the detail shows, Iris 10 for frosted glass) |

## Known issues

- On websites, only the frame shows the art, so the artwork keeps its brightest part at the top.
- `accentSaturationLimit` below 1 shifts hues in 8.3 (Spotify green turned brown at 0.6), so every theme keeps it at 1.
- Vivaldi's own *Accent from page* (Mist) sometimes keeps the previous site's colour, and `accentOnWindow` only recolours the tab bar. The [adaptive-accent](../mods/js/adaptive-accent/README.md) mod fixes the picking and paints the whole top frame.
