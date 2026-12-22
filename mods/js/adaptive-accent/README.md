# Adaptive Accent

A better *Accent from page*. It picks the colour the page actually shows at its top, the way Firefox's Adaptive Tab Bar Colour does, and never lags a tab behind. It paints the tab bar, address row and bookmark bar with that colour, so the browser frame runs straight into the site.

| | |
|---|---|
| **Type** | JS mod |
| **Category** | Look |
| **Tested on** | Vivaldi 8.3.4191.47, Windows 11 (`test-adaptive-accent.mjs`, 52 checks) |
| **Author** | [faisalbhuiyan3038](https://github.com/faisalbhuiyan3038) |
| **Optional** | [ModCommands](../mod-commands/README.md), for the two Quick Commands entries; [mod-config](../mod-config/README.md), to pick frame or tab |

![Adaptive Accent](screenshot.png)

## Why

Vivaldi's own *Accent from page* is hit or miss. Measured on eleven test pages with known top colours and four real sites:

| | Stock Vivaldi | Adaptive Accent |
|---|---|---|
| Test pages matched | 1 / 11 | 11 / 11 |
| Page with a grey `theme-color` but a blue header | light grey | the blue header |
| Page with only a gradient and a red `theme-color` (like vivaldi.com) | red | the browser theme's colour |
| Page with no `theme-color` (dark, or a coloured header) | light grey | the page's colour |
| Switching to a new tab | often keeps the **previous** page's colour (all four real sites showed the last test page's purple) | the current page, every time |
| GitHub · Wikipedia · Hacker News · MDN | stale purple on all four | black · white · orange (darkened on a dark theme) · dark blue |

Stock Vivaldi only uses a page's `theme-color`, which often isn't what the page shows, and it updates late.

## How it picks

It follows Firefox's [Adaptive Tab Bar Colour](https://github.com/easonwong-de/Adaptive-Tab-Bar-Colour) and its default settings. Inside the page, on every tab switch, load and URL change, and whenever the page may have changed colour (see *Live updates* below):

1. **What's painted at the top.** Ten points along the top edge (y = 2 and 14 px, so a thin body margin doesn't win) are traced through every element painted there, top to bottom (as the extension does with `elementsFromPoint`), including inside web components' shadow DOM, blending see-through layers. So a fixed, see-through nav shows the section scrolled under it, not the page body. Only bars count: elements narrower than half the window or shorter than 20 px (buttons, logos, a thin accent stripe along the top) are looked through. The colour most points agree on wins; an element painted at the top beats the bare page background.
2. **The browser theme's colour**, when the page paints no solid colour there (only a gradient or an image, or nothing at all). vivaldi.com, for example, has a grey gradient and a red `theme-color`: the frame takes your theme's colour, not the red.

The page's `theme-color` is **ignored** by default, as in the Firefox extension, because it often isn't what the page shows. *Prefer theme-color* (see [Options](#options)) puts it first.

Pages scripts can't reach (`vivaldi://` pages, the extension store) keep Vivaldi's own accent.

**Readable text.** Frame text is black when it reaches 9:1 on the colour, else white when it reaches 4.5:1 (the Firefox extension's defaults). A colour that fits neither is nudged just enough: darker, for white text, on a dark browser theme; lighter, for black text, on a light one. On a dark theme, Hacker News's orange `#ff6600` becomes `#c75000`, and a mid red like `#e53935` becomes `#dc3733`.

**Live updates.** Like the extension's dynamic mode, the mod leaves a small watcher in each page it reads. It reports clicks, scrolling, resizing, finished transitions and animations, a tab being shown, and changes to the page root's class or style, to `theme-color` or to stylesheets. The mod then reads the colour again, at most every 250 ms, for the tab you're looking at. So a loading screen that fades out (chandebootcamp.com), a dark-mode toggle or a header that recolours on scroll show up in the frame within a fraction of a second, without switching tabs.

**Inactive and hovered tabs.** Vivaldi colours these from the theme's own background colours, laid over the frame. On a dark theme that put a dark hover under black text (a white page). The mod replaces those colours with the frame colour moved slightly towards the text colour, so titles stay readable on any theme.

## Install

Switch on **Adaptive Accent** in the [Vivaldi Mods installer](../../../README.md#install-mods), press **Apply** and restart Vivaldi.

### By hand

1. Copy `AdaptiveAccent.js` into the patcher's `js/` folder, and [`ModCommands.js`](../mod-commands/README.md) for the Quick Commands entries (optional).
2. Run `python tools/patcher/vivaldi_patcher.py patch` and restart Vivaldi.

## Set up

Turn on **Settings → Themes → Editor → Accent from page** for your theme. The mod only acts while it's on, so themes that keep their own colours (the [art themes](../../../themes/README.md#art-themes)) are left alone. The [Mist](../../../themes/README.md#solid-themes) theme has it on already.

## Options

**Which colour comes first.** Two Quick Commands entries (F2), through the [ModCommands](../mod-commands/README.md) library. The choice is saved in the profile and applies at once:

- **Adaptive Accent: Prefer top colour** (default, as in the Firefox extension): what's painted at the top, else the browser theme's colour. `theme-color` is ignored.
- **Adaptive Accent: Prefer theme-color**: the page's `theme-color` (matching the current light/dark scheme) first, else what's painted at the top.

**Frame or tab.** *Paint* in **Settings → Appearance → Mod Config**, panel *Adaptive Accent* (needs [mod-config](../mod-config/README.md); restart Vivaldi after a change):

- `'frame'` (default): tab bar, address row and bookmark bar take the page colour; the active tab and address field lift slightly from it.
- `'tab'`: only the active tab takes the colour, as stock Vivaldi does, but picked better and never stale.

## Testing

```
node tools/harness/vh.mjs launch
node mods/js/adaptive-accent/test-adaptive-accent.mjs [--no-web]
```

Runs against the sandbox only: it switches the theme (and restores it) and opens the fixture pages in `fixtures/`. It measures stock Vivaldi first, then the mod. For each fixture it checks the picked colour, that the address row is painted with it, frame text reaches 4.5:1 (9:1 for black text) and tab-bar buttons 3:1 (on a transparent tab bar). On the white page it opens the address-bar suggestions and checks their text reaches 4.5:1. It checks both Quick Commands entries are registered and that *Prefer theme-color* switches the grey-`theme-color` page from its blue header to the grey and back. A page whose dark loading screen fades out 1.5 s after the tab is shown must end with its light colour, which only the live watcher catches. A fixed see-through nav must turn the frame dark when a dark section is scrolled under it, and light again at the top. On the white page over the dark test theme it hovers an inactive tab and checks its title reaches 4.5:1. It also checks that a fast switch between two tabs ends on the current page's colour, and prints the real sites for comparison.

## Known issues

- **Tab colours depend on your theme.** Inactive and hovered tabs, and the direction colours are nudged for readable text, come from your Vivaldi theme. The mod overrides the hover colours it knows about, but another mod or theme that sets its own tab hover colour can still put a dark hover under black text on a dark theme. If you see that, a light theme (such as [Mist](../../../themes/README.md#solid-themes)) is the safer choice: its hover colours are light, and it nudges mid colours lighter rather than darker.

- Cross-origin iframes (some ad slots) can't be read; the colour behind them is used.
- With tabs on the left or right, only the address row and bookmark bar are painted; the vertical tab bar keeps the theme's colour.
