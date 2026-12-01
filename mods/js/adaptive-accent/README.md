# Adaptive Accent

A better *Accent from page*. It picks the colour the page actually shows at its top, the way Firefox's Adaptive Tab Bar Color does, and never lags a tab behind. It paints the tab bar, address row and bookmark bar with that colour, so the browser frame runs straight into the site.

| | |
|---|---|
| **Type** | JS mod |
| **Tested on** | Vivaldi 8.3.4191.47, Windows 11 (`test-adaptive-accent.mjs`, 27 checks) |
| **Author** | Faisal Bhuiyan |

## Why

Vivaldi's own *Accent from page* is hit or miss. Measured on six test pages with known top colours and four real sites:

| | Stock Vivaldi | Adaptive Accent |
|---|---|---|
| Test pages matched | 2 / 6 | 6 / 6 |
| Page with a grey `theme-color` but a blue header | light grey | the blue header |
| Page with no `theme-color` (dark, or a coloured header) | light grey | the page's colour |
| Switching to a new tab | often keeps the **previous** page's colour (all four real sites showed the last test page's purple) | the current page, every time |
| GitHub · Wikipedia · Hacker News · MDN | stale purple on all four | black · white · orange · white |

Stock Vivaldi only uses a page's `theme-color`, which often isn't what the page shows, and it updates late.

## How it picks

Inside the page, on every tab switch, load and URL change (and once more after a second, for apps that recolour after load):

1. **What's painted at the top.** Ten points along the top edge (y = 2 and 14 px, so a thin body margin doesn't win) are traced through to the first opaque background, including inside web components' shadow DOM. The colour most points agree on wins.
2. **`theme-color`**, matching the current light/dark scheme, when only the bare page background showed at the top (a hero image, a transparent nav).
3. **The page background**, then the browser's default canvas colour.

Pages scripts can't reach (`vivaldi://` pages, the extension store) keep Vivaldi's own accent. Frame text turns black or white, whichever reads better on the colour.

## Install

1. Copy `AdaptiveAccent.js` into the patcher's `js/` folder.
2. Run `python tools/patcher/vivaldi_patcher.py patch` and restart Vivaldi.
3. Turn on **Settings → Themes → Editor → Accent from page** for your theme. The mod only acts while it's on, so themes that keep their own colours (the [art themes](../../../themes/README.md#art-themes)) are left alone. The [Mist](../../../themes/README.md#solid-themes) theme has it on already.

## Options

`MODE` at the top of `AdaptiveAccent.js`:

- `'frame'` (default): tab bar, address row and bookmark bar take the page colour; the active tab and address field lift slightly from it.
- `'tab'`: only the active tab takes the colour, as stock Vivaldi does, but picked better and never stale.

## Testing

```
node tools/harness/vh.mjs launch
node mods/js/adaptive-accent/test-adaptive-accent.mjs [--no-web]
```

Runs against the sandbox only: it switches the theme (and restores it) and opens the fixture pages in `fixtures/`. It measures stock Vivaldi first, then the mod. For each fixture it checks the picked colour, that the address row is painted with it, frame text reaches 4.5:1 and tab-bar buttons 3:1 (on a transparent tab bar). On the white page it opens the address-bar suggestions and checks their text reaches 4.5:1. It also checks that a fast switch between two tabs ends on the current page's colour, and prints the real sites for comparison.

## Known issues

- Cross-origin iframes (some ad slots) can't be read; the colour behind them is used.
- The colour is picked on load and navigation, not while scrolling, so a header that changes colour on scroll keeps the first one.
- With tabs on the left or right, only the address row and bookmark bar are painted; the vertical tab bar keeps the theme's colour.
