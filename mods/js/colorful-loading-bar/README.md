# Colorful Loading Bar

A thin gradient bar across the top of the window fills in while the current tab's page loads, then disappears.

| | |
|---|---|
| **Type** | JS mod + CSS |
| **Category** | Pages and media |
| **Tested on** | Not recorded yet. Add your Vivaldi version in a PR. |
| **Author** | [faisalbhuiyan3038](https://github.com/faisalbhuiyan3038) |

![Colorful Loading Bar](screenshot.png)

## Install

Switch on **Colorful Loading Bar** in the [Vivaldi Mods installer](../../../README.md#install-mods), press **Apply** and restart Vivaldi.

### By hand

With the [patcher](../../../tools/patcher/README.md):

1. Copy `colorful-loading-bar.js` into `tools/patcher/js/` and `colorful-loading-bar.css` into `tools/patcher/css/`.
2. Run `python tools/patcher/vivaldi_patcher.py patch`.
3. Restart Vivaldi. Run the patcher again after every Vivaldi update.

Doing it by hand or with a mod manager is covered in [docs/getting-started/js-mods.md](../../../docs/getting-started/js-mods.md).

## How it works

The bar jumps to 20 % when navigation starts, 70 % when the page's DOM is ready and 100 % when it finishes, then empties. It only shows for the tab you're looking at; a failed load clears it.

## Options

In `colorful-loading-bar.css`: `height` (4px) for thickness, and the `linear-gradient` colours.

## Changes

- **2026-12:** the stylesheet was missing (lost in an old cleanup), so the bar was invisible. It's back as `colorful-loading-bar.css`.
