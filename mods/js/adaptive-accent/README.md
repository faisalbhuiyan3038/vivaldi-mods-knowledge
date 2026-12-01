# Adaptive Accent

A better *Accent from page*. It picks the page's `theme-color` or the colour it actually shows at its top (your choice), the way Firefox's Adaptive Tab Bar Color does, and never lags a tab behind. It paints the tab bar, address row and bookmark bar with that colour, so the browser frame runs straight into the site.

| | |
|---|---|
| **Type** | JS mod |
| **Tested on** | Vivaldi 8.3.4191.47, Windows 11 (`test-adaptive-accent.mjs`, 38 checks) |
| **Author** | Faisal Bhuiyan |

## Why

Vivaldi's own *Accent from page* is hit or miss. Measured on eight test pages with known top colours and four real sites:

| | Stock Vivaldi | Adaptive Accent |
|---|---|---|
| Test pages matched | 2 / 8 | 8 / 8 |
| Page with a grey `theme-color` but a blue header | light grey | the grey `theme-color` by default; the blue header with *Prefer top colour* |
| Page with no `theme-color` (dark, or a coloured header) | light grey | the page's colour |
| Switching to a new tab | often keeps the **previous** page's colour (all four real sites showed the last test page's purple) | the current page, every time |
| GitHub · Wikipedia · Hacker News · MDN | stale purple on all four | black · white · orange · white |

Stock Vivaldi only uses a page's `theme-color`, which often isn't what the page shows, and it updates late.

## How it picks

Inside the page, on every tab switch, load and URL change (and once more after a second, for apps that recolour after load):

By default the page's own **`theme-color`** (matching the current light/dark scheme) comes first, as in Firefox's Adaptive Tab Bar Colour. With *Prefer top colour* (see [Options](#options)) the painted colour comes first and `theme-color` is only used when step 1 finds nothing but the bare page background.

1. **What's painted at the top.** Ten points along the top edge (y = 2 and 14 px, so a thin body margin doesn't win) are traced through to the background, including inside web components' shadow DOM, blending see-through layers. As in Firefox's Adaptive Tab Bar Colour, only bars count: elements narrower than half the window or shorter than 20 px (buttons, logos, a thin accent stripe along the top) are looked through. The colour most points agree on wins.
2. **`theme-color`** (under *Prefer top colour*), when only the bare page background showed at the top (a hero image, a transparent nav).
3. **The page background**, then the browser's default canvas colour.

Pages scripts can't reach (`vivaldi://` pages, the extension store) keep Vivaldi's own accent. Frame text is white at 4.5:1 or black at 7:1 (WCAG rates black on saturated reds far better than it reads). A colour that fits neither is darkened or lightened just enough, whichever changes it less: a mid red like `#e53935` becomes `#dc3733` with white text. Inactive tabs on solid-tab themes are shaded away from the text colour, so titles stay readable on light themes too.

## Install

1. Copy `AdaptiveAccent.js` into the patcher's `js/` folder, and [`ModCommands.js`](../mod-commands/README.md) for the Quick Commands entries (optional).
2. Run `python tools/patcher/vivaldi_patcher.py patch` and restart Vivaldi.
3. Turn on **Settings → Themes → Editor → Accent from page** for your theme. The mod only acts while it's on, so themes that keep their own colours (the [art themes](../../../themes/README.md#art-themes)) are left alone. The [Mist](../../../themes/README.md#solid-themes) theme has it on already.

## Options

**Which colour comes first.** Two Quick Commands entries (F2), through the [ModCommands](../mod-commands/README.md) library. The choice is saved in the profile and applies at once:

- **Adaptive Accent: Prefer theme-color** (default): the page's `theme-color`, else what's painted at the top.
- **Adaptive Accent: Prefer top colour**: what's painted at the top, else `theme-color`. Better on sites whose `theme-color` doesn't match their header.

**Frame or tab.** `MODE` at the top of `AdaptiveAccent.js`:

- `'frame'` (default): tab bar, address row and bookmark bar take the page colour; the active tab and address field lift slightly from it.
- `'tab'`: only the active tab takes the colour, as stock Vivaldi does, but picked better and never stale.

## Testing

```
node tools/harness/vh.mjs launch
node mods/js/adaptive-accent/test-adaptive-accent.mjs [--no-web]
```

Runs against the sandbox only: it switches the theme (and restores it) and opens the fixture pages in `fixtures/`. It measures stock Vivaldi first, then the mod. For each fixture it checks the picked colour, that the address row is painted with it, frame text reaches 4.5:1 (7:1 for black text) and tab-bar buttons 3:1 (on a transparent tab bar). On the white page it opens the address-bar suggestions and checks their text reaches 4.5:1. It checks both Quick Commands entries are registered and that *Prefer top colour* switches the grey-`theme-color` page to its blue header and back. It also checks that a fast switch between two tabs ends on the current page's colour, and prints the real sites for comparison.

## Known issues

- Cross-origin iframes (some ad slots) can't be read; the colour behind them is used.
- The colour is picked on load and navigation, not while scrolling, so a header that changes colour on scroll keeps the first one.
- With tabs on the left or right, only the address row and bookmark bar are painted; the vertical tab bar keeps the theme's colour.
