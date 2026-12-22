# VModToast (library)

Lightweight toast notifications shared by other mods: small pills at the bottom center of the page, in Vivaldi's popup colors, out of the way of what you're reading. Other mods call it as `window.VModToast`.

| | |
|---|---|
| **Type** | JS mod + CSS |
| **Tested on** | Vivaldi 8.3.4191.47, Windows 11 (live, `test-vivid-toast.mjs` through `tools/harness`) |
| **Author** | PaRr0tBoY |
| **Upstream** | [PaRr0tBoY/Awesome-Vivaldi](https://github.com/PaRr0tBoY/Awesome-Vivaldi) |

![VModToast](screenshot.png)

## Install

The [Vivaldi Mods installer](../../../README.md#install-mods) adds VModToast when a mod you switch on needs it. You can also switch it on yourself under **Helpers**.

### By hand

With the [patcher](../../../tools/patcher/README.md):

1. Copy `VividToast.js` and `VividToast.css` into the patcher's mods folder (`.js` into `tools/patcher/js/`, `.css` into `tools/patcher/css/`).
2. Run `python tools/patcher/vivaldi_patcher.py patch`.
3. Restart Vivaldi. Run the patcher again after every Vivaldi update.

Doing it by hand or with a mod manager is covered in [docs/getting-started/js-mods.md](../../../docs/getting-started/js-mods.md).

## On its own

Installed alone it adds one thing: when a tab opens in the background, a 3-second toast says *New background tab opened*. Click it to switch to the tab, or **Undo** to close it. Turn this off with *Background tab toast* in **Settings → Appearance → Mod Config**, panel *Vivid Toast* (needs [mod-config](../mod-config/README.md); restart Vivaldi after a change). Its text is English, or Chinese in a Chinese UI.

## For mod authors

```js
window.VModToast?.show('Saved', { type: 'success', module: 'MyMod' });
```

| Option | What it does |
|---|---|
| `type` | `info` (default), `success`, `warning` or `error`: picks the icon and default duration |
| `title` | A short faint label before the message, such as *Closed* (none by default) |
| `module` | Your mod's name. Not shown; with the message it identifies the toast, so the same one is reused instead of stacked (or pass `id`) |
| `message`, `description` | Text; `messageHtml` / `descriptionHtml` for HTML |
| `button: { text, action }` | One button. `undo: fn` (with `undoText`) is a shortcut for an Undo button |
| `onClick`, `tabId`, `copyText` | Click the toast to run a function, switch to a tab, or copy text |
| `duration` (or `timeout`) | Milliseconds before it closes |
| `windowId` | Show it in another window |

`VModToast.dismiss(el)` closes one, and `VModToast.showBackgroundTab(tab)` shows the "opened in background" toast.

## Look

- **Place:** bottom center of the page area, in the style of the Lumen Firefox kit's toasts. The newest is nearest the bottom edge and older ones move up. At most 4 are shown; the oldest goes first.
- **Theme:** background, shadow and text come from Vivaldi's button popup, so the toast follows light and dark themes. The corners are the theme's radius plus 6px (rounder, still square-ish on square themes). The button is a text button in the theme's accent color.
- **Type:** only the icon changes color (info, success, warning, error).
- **Size:** one line; a long message wraps to two. It rises in and drops out.
- **Dismiss:** every toast has a small × at its right edge, faint until you point at the toast. It closes the toast without running its click action. Hovering a toast also pauses its timer.
- **Accessibility:** it doesn't animate with reduced motion or with Vivaldi's *Use Animation* off. In forced colors and high contrast it gets a visible border.

## Changes

- **2026-12:** toasts moved from the top-right corner to the bottom center, as one-line pills (title as a faint label, accent text button, at most 4). The module name is no longer shown as a heading; pass `title` for a label. "Copied" after a click-to-copy toast was always in Chinese; it now follows the UI language. A toast closed in a window that isn't drawn (in the background) is now removed too.
- **2026-12:** an Undo button added without its own label (`undo` without `undoText`) read 撤销 (Chinese for "Undo") in every language. It now reads **Undo**. With a Chinese browser UI, the background-tab toast still uses its Chinese text.

## Test

With the harness Vivaldi running (see [tools/harness](../../../tools/harness/README.md)):

```
node mods/js/vivid-toast/test-vivid-toast.mjs
```
