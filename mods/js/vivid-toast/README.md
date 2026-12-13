# VModToast (library)

Lightweight toast notifications shared by other mods, drawn like Vivaldi's own popups. Other mods call it as `window.VModToast`.

| | |
|---|---|
| **Type** | JS mod + CSS |
| **Tested on** | Vivaldi 8.3.4191.47, Windows 11 (live, `test-vivid-toast.mjs` through `tools/harness`) |
| **Author** | PaRr0tBoY |
| **Upstream** | [PaRr0tBoY/Awesome-Vivaldi](https://github.com/PaRr0tBoY/Awesome-Vivaldi) |

![VModToast](screenshot.png)

## Install

JS mods are injected into Vivaldi's `window.html`. The easiest way is the repo's [one-time patcher](../../../tools/patcher/README.md):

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
| `module`, `title` | Heading of the toast (defaults to `module`) |
| `message`, `description` | Text; `messageHtml` / `descriptionHtml` for HTML |
| `button: { text, action }` | One button. `undo: fn` (with `undoText`) is a shortcut for an Undo button |
| `onClick`, `tabId`, `copyText` | Click the toast to run a function, switch to a tab, or copy text |
| `duration` (or `timeout`) | Milliseconds before it closes |
| `windowId` | Show it in another window |

`VModToast.dismiss(el)` closes one, and `VModToast.showBackgroundTab(tab)` shows the "opened in background" toast.

## Look

- **Theme:** background, shadow, text and corner radius come from Vivaldi's button popup, so the toast follows light and dark themes and the theme's corner radius. The button is Vivaldi's own `FormButton`.
- **Type:** only the icon changes color (info, success, warning, error).
- **Size:** messages wrap up to three lines; the toast grows to fit.
- **Dismiss:** every toast has a small × at its right edge, faint until you point at the toast. It closes the toast without running its click action. Hovering a toast also pauses its timer.
- **Accessibility:** it doesn't animate with reduced motion or with Vivaldi's *Use Animation* off. In forced colors and high contrast it gets a visible border.

## Changes

- **2026-12:** an Undo button added without its own label (`undo` without `undoText`) read 撤销 (Chinese for "Undo") in every language. It now reads **Undo**. With a Chinese browser UI, the background-tab toast still uses its Chinese text.

## Test

With the harness Vivaldi running (see [tools/harness](../../../tools/harness/README.md)):

```
node mods/js/vivid-toast/test-vivid-toast.mjs
```
