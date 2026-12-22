# Prism

The browser takes on each site's colour: the frame glows in it, tabs become glass pills, the navigation buttons become round bubbles, and the page floats with rounded corners.

| | |
|---|---|
| **Type** | JS mod + CSS (the CSS works on its own) |
| **Category** | Look |
| **Tested on** | Vivaldi 8.3.4191.47, Windows 11 (33-scenario matrix, see *Testing*) |
| **Author** | [faisalbhuiyan3038](https://github.com/faisalbhuiyan3038) |
| **Upstream** | Port of the Prism look from Lumen, the Firefox kit in faisalbhuiyan3038's own Firefox repo `firefox-mods-knowledge` (`mods/kits/lumen`) |
| **Conflicts** | [halo](../halo/README.md): it restyles the same surfaces, use one or the other |

![Prism on Vivaldi](screenshot.png)

![Lumen Prism on Firefox (left) and Prism on Vivaldi (right)](compare-prism.png)

## What it changes

The values are Lumen's Prism spec (`lumen/docs/05-concept-spec.md`), 1:1.

| Element | Prism |
|---|---|
| Frame | radial gradient from the top left: site colour → `#151030` → `#0b0b10`. The site colour is clamped in OKLCH (L 0.46–0.62, C 0.08–0.17) so white text stays readable. Greys fall back to the accent |
| Tabs | 34 px glass pills, `/ .08` fill, hover `/ .14`, active `/ .22` with an inset top highlight, round favicons. Horizontal and vertical |
| Navigation buttons | 40 px round `/ .12` bubbles (panel toggle, back, forward, reload, home, rewind, fast forward) |
| Address bar | 42 px pill, `/ .12` fill, inset top highlight. On focus: a tinted surface with a 3 px ring in the site colour |
| Page | inset 10 px, radius 16, soft shadow |
| Side islands | the panel bar and vertical tabs sit in glass islands (`/ .07` fill, 1 px `/ .1` line, radius 16), like Lumen's sidebar. They're painted behind, so Vivaldi's widths and resizing are untouched |
| Popups | address dropdown, toolbar menus and Quick Commands: radius 18, a surface tinted with the site colour, 9 px rows |
| Settings | page tinted with the site colour, groups as rounded cards, pill navigation |
| Fonts | Sora for the interface, DM Mono for shortcuts (optional, see *Install*). `Prism-fonts.css` also works alone, as a UI-font-only mod |
| Light theme | Lumen's light variant: a pale tinted frame, white glass, dark text |
| Auto-hide | Vivaldi's own floating bars get the same gradient, so they match the frame |

**Where the site colour comes from.** It's the page's `theme-color` if that has colour, as Vivaldi's *Accent from page* reports it. Otherwise (Spotify and GitHub, for example, declare a grey) `Prism.js` takes the favicon's main colour, as Lumen does. Private windows use purple.

## Install

Switch on **Prism** in the [Vivaldi Mods installer](../../../README.md#install-mods), press **Apply** and restart Vivaldi.

### By hand

1. Copy `Prism.css` and `Prism-fonts.css` into the patcher's `css/` folder and `Prism.js` into `js/`. `Prism-fonts.css` (185 KB, the fonts embedded) is optional. Without it, Prism uses Vivaldi's font.
2. Run `python tools/patcher/vivaldi_patcher.py patch`, then restart Vivaldi. Run it again after each Vivaldi update.

### Just the font

To get only Prism's interface font (Sora, with DM Mono for shortcuts) on your own theme, copy `Prism-fonts.css` alone into the patcher's `css/` folder (or your Custom UI Modifications folder), without `Prism.css` and `Prism.js`. The installer page always installs all three. It embeds the fonts and applies them to the browser UI; web pages are untouched. Both fonts are under the SIL Open Font License (`OFL-Sora.txt`, `OFL-DMMono.txt`).

Manual install and mod managers: [docs/getting-started/js-mods.md](../../../docs/getting-started/js-mods.md).

## Set up

Turn on **Settings → Themes → Editor → Accent from page** so the frame follows each site. Without it, Prism uses your theme's accent.

## Don't combine with Halo

[Halo](../halo/README.md) restyles the same surfaces. Use one or the other: disable `Halo.css` and `Halo.js` in the patcher's `order.txt` (prefix them with `#`). Also turn off these visual-only CSS mods to avoid conflicts: [tab-hover-effects](../../css/tab-hover-effects/README.md), [tab-switch-transition](../../css/tab-switch-transition/README.md) and [interactive-mainbar-icons](../../css/interactive-mainbar-icons/README.md). Functional mods can stay. The [yandex-address-bar](../yandex-address-bar/README.md) domain chip is blended into the pill.

## Options

Override these on `#browser` in a CSS file loaded after Prism:

| Variable | Default | What it does |
|---|---|---|
| `--prism-accent` | `#8b7bff` | Frame colour when the site's colour is grey (and with no favicon) |
| `--prism-gap` | `10px` | Space around the page |
| `--prism-r` | `14px` | Corner radius; the page uses this + 2 |
| `--prism-tab-h` | `34px` | Horizontal tab height (Lumen's density: 30 compact, 38 roomy) |
| `--prism-btn` | `40px` | Navigation bubble size |
| `--prism-url-h` | `42px` | Address bar height |

With tabs not on top and auto-hide off, the address bar shares Vivaldi's fixed 34 px title row, so Prism uses a 32 px field and 30 px bubbles there.

## Why it survives updates

- **Selectors.** Prism only uses long-standing ids and classes (`#browser`, `#webpage-stack`, `.tab-position .tab`, `.UrlBar-AddressField`, `.OmniDropdown`, `.vivaldi-settings`) and the buttons' `data-name` (`Back`, `Reload`, …), which isn't translated. It avoids hashed class names.
- **Layout.** Nothing moves. Tabs grow inside Vivaldi's own slots, auto-hide bars keep Vivaldi's geometry and show/hide, and the test checks this in every scenario.
- **Colours.** The site colour comes from Vivaldi's own `--colorAccentBg`, and `light-dark()` follows Vivaldi's theme class, so light/dark, scheduled themes and private windows all work.
- **Popups.** Following the harness notes, no `filter`, `backdrop-filter`, `transform` or `overflow` goes on popup containers, so Quick Commands and menus stay anchored.
- **Fallbacks.** Fullscreen and popup windows drop the frame and the inset page. `forced-colors` and `prefers-reduced-motion` are respected.

## Testing

`test-prism.mjs` runs Halo's 33-scenario matrix against a sandbox Vivaldi (start it with `node tools/harness/vh.mjs launch`). It injects Prism live and changes no files.

**Scenarios:** tabs top, bottom, left and right, each with auto-hide on and off; address bar at the bottom; panels on the right, as an overlay, hidden with F4, revealed with F4, and open; tab bar hidden; status bar off or in overlay mode; bookmark bar; tab stacks (substrip, accordion, dotted); light theme; Settings; fullscreen.

**Checks in every scenario:**
- each bar sits inside the window
- **parity with stock:** every bar keeps Vivaldi's own position and width. The scenario is measured with Prism's sheet on and off.
- the page area, tabs and address field are visible and usable
- Prism's measurements: 34 px pill tabs, 40 px round bubbles, a 42 px pill address bar, a 16 px page radius and the radial frame
- active-tab label contrast ≥ 4.5 wherever the fill is opaque (Lumen's rule)
- the Sora font loads
- Quick Commands opens and is visible, run through its F2 command (`runCommand`, no real key press)
- no blur or filter wraps fixed-position popups
- in Settings, the open section is highlighted and groups are cards

```
node mods/js/prism/test-prism.mjs <outDir> [--no-qc] [--only scenario,scenario] [--stock]
```

`--stock` runs the same scenarios without Prism, as a baseline. Start the sandbox with `vh.mjs launch`: it keeps Vivaldi drawing while other windows cover it, which the checks need.

## Changes

- **2026-12** (Vivaldi 8.3.4191.47):
  - **Tabs:** inactive tabs were capped at Vivaldi's `--Height`, so only the active pill reached 34 px and looked padded at the bottom. All tabs are 34 px again.
  - **Address bar:** the suggestions dropdown opens over the field and needs the field's height as top padding. Prism's `padding: 8px` removed it, so suggestions drew over what you typed.
  - **Quick Commands:** the inline-completion hint is positioned over the input at `top: 0; left: 0`. Container padding moved the input but not the hint, so the two didn't line up. The list is padded instead.
  - **Title row:** with tabs not on top and auto-hide off, the 42 px field and 40 px bubbles were clipped by the window's top edge. They're smaller in that layout.
  - **Fonts:** the font rules moved into `Prism-fonts.css` (usable alone) and are now truly more specific than Vivaldi's, whatever the load order.
  - No longer marked deprecated.

## Known issues

- **Context menu tiles.** Lumen's Prism adds Peek / Split / Copy / Save tiles to the link context menu and styles native menus. Vivaldi's context menus and main menu are native Chromium menus, which CSS and JS can't reach (see `tools/harness/README.md`). They follow your Vivaldi theme colours only.
- **Label contrast in dark mode.** As in Lumen, a white label on a translucent pill over a bright site colour (Spotify green) measures about 2.6:1 at the frame's brightest point. Lumen clamps the colour's lightness to 0.62 for this reason. It reads well in practice, but it's below 4.5:1.
- **Tab strip height.** Vivaldi sizes the tab bar, so the 34 px pills sit closer to the window's top edge than in Lumen's taller Firefox strip.
- **Site colour lag.** The colour is whatever Vivaldi's *Accent from page* reports. On some tab switches (seen with GitHub and MDN), Vivaldi keeps the previous page's colour, and Prism follows it.
- **Grey sites with grey favicons** (GitHub) and internal pages use `--prism-accent` (purple), as Lumen does.
- **Layout option.** Lumen's tabs top/left/right option isn't ported. Use Vivaldi's own *Tab bar position*, which Prism supports in every position.
