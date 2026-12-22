# Halo

The browser frame steps back: tabs and the address bar fold into a floating island that slides in when you need it, and the page's edge glows in the page's own color.

| | |
|---|---|
| **Type** | JS mod + CSS (the CSS works on its own) |
| **Category** | Look |
| **Tested on** | Vivaldi 8.3.4191.47, Windows 11 (33-scenario matrix, see *Testing*) |
| **Author** | [faisalbhuiyan3038](https://github.com/faisalbhuiyan3038) |
| **Conflicts** | [prism](../prism/README.md): it restyles the same surfaces, use one or the other |

![Halo at rest: only the page and a small pill](screenshot.png)
![Settings with Halo](screenshot-settings.png)

## What it changes

- **Island.** With auto-hide on, the tab bar and address bar float as one rounded island. It slides in when the pointer reaches the top edge. At rest, a small pill names the current page.
- **Rail and status pill.** The panel bar becomes a floating rail on the side, and the status bar becomes a pill in the bottom right.
- **Glow.** The page is inset with rounded corners, and its edge glows in the page color.
- **Controls.** Tabs and the address field are pills, and the active tab is tinted with the page color. The address dropdown and toolbar popups get the island material.
- **Settings.** Pill navigation, carded groups, bold headings, and every checkbox becomes a switch.

## Install

Switch on **Halo** in the [Vivaldi Mods installer](../../../README.md#install-mods), press **Apply** and restart Vivaldi.

### By hand

1. Copy `Halo.css` and `Halo.js` into the patcher's mods folder (`css/` and `js/`).
2. Run `python tools/patcher/vivaldi_patcher.py patch`, then restart Vivaldi. Run it again after each Vivaldi update.

Manual install and mod managers: [docs/getting-started/js-mods.md](../../../docs/getting-started/js-mods.md).

## Set up

Turn on Vivaldi's own features that Halo builds on:

- **Settings → Appearance → Layout presets → Auto-hide** for the island. Without it you get the restyle and the glow, and the bars stay in place.
- **Settings → Themes → Editor → Accent from page** for the glow to follow each page's color. Otherwise it uses your theme's accent.

## Retire overlapping mods

Halo restyles tabs, toolbar buttons and transitions. Turn off these visual-only CSS mods to avoid fights (on the installer page, or with `#` in front of their line in the patcher's `css/order.txt`): [tab-hover-effects](../../css/tab-hover-effects/README.md), [tab-switch-transition](../../css/tab-switch-transition/README.md) and [interactive-mainbar-icons](../../css/interactive-mainbar-icons/README.md). Functional mods (VividPeek, SearchEngineSelector, EasyFiles, and so on) can stay.

## Options

Override any of these on `#browser` in a CSS file loaded after Halo:

| Variable | Default | What it does |
|---|---|---|
| `--halo-glow` | `var(--colorAccentBg)` | Edge glow and active tab tint |
| `--halo-pick` | `var(--colorHighlightBg)` | Selected states: settings nav, switches, radios |
| `--halo-island` | darkened `--colorBgDarker` | Island, rail and popup material |
| `--halo-gap` | `6px` | Space around the page |
| `--halo-r` | `16px` | Page corner radius |

## Why it survives updates

- **Layout.** Halo restyles Vivaldi's own auto-hide wrappers (`.auto-hide-wrapper.top/left/bottom`) instead of moving the DOM. Show and hide, hover, drag regions and fullscreen stay Vivaldi's.
- **Colors.** Every color comes from Vivaldi's theme variables, so custom themes, light mode, scheduled themes and private windows all work.
- **Selectors.** It only uses long-standing IDs and classes (`#browser`, `#webpage-stack`, `.tab-position`, `.UrlBar-AddressField`, `.OmniDropdown`, `.vivaldi-settings`). It avoids the hashed class names that change between builds.
- **Sizing.** Fullscreen, popup windows and other layouts (vertical tabs, bottom address bar) fall back to the restyle only.
- **Motion.** `prefers-reduced-motion` turns off Halo's own animations.

## Testing

`test-halo.mjs` runs a 33-scenario matrix against a sandbox Vivaldi (start it with `node tools/harness/vh.mjs launch`). It injects Halo live and changes no files.

**Scenarios covered:**
- tabs top, bottom, left and right, each with auto-hide on and off
- address bar at the bottom
- panels on the right, as an overlay, hidden with F4, revealed with F4 under auto-hide, and open (including with the bookmark bar)
- tab bar hidden; status bar off or in overlay mode; bookmark bar shown
- tab stacks in substrip, accordion and dotted modes
- light theme, the Settings page, and fullscreen

**Checks in every scenario:**
- each bar sits inside the window, and floating bars don't overlap
- the page area, tabs and address field are visible and usable
- the resting pill shows only with auto-hide
- Quick Commands opens and is actually visible, run through its F2 command (`runCommand`, no real key press)
- no blur or filter wraps fixed-position popups (the guard for the Quick Commands bug)

Every pref it touches is restored at the end. It also writes a screenshot per scenario and a contact sheet.

```
node mods/js/halo/test-halo.mjs <outDir> [--no-qc] [--only scenario,scenario]
```

## Changes

- **2026-12:** no longer deprecated. Settings nav: the selected pill on a group's first item (Appearance, Tabs, Mail…) no longer swallows Vivaldi's 12px group gap, and the keyboard-cursor outline only shows while the list has focus, as in Vivaldi.

## Known issues

- **Native menus.** Context menus and the main menu are native Chromium menus, so CSS can't reach them. They take Halo's look only through your Vivaldi theme colors. For the closest match, use a dark theme with a near-black background and turn on *Compact Menu Layout*.
- **Island reveal.** It opens from the very top edge (Vivaldi's auto-hide trigger), not when you hover the pill.
- **Glow color.** It's whatever Vivaldi computes for "accent from page". Some pages give a muted color, and internal pages give grey.
- **Two-row island.** Tabs keep Vivaldi's own layout (titles, stacks, drag and drop), so the island has two rows rather than the single-row mockup.
