# Smart Throbber

A tab's icon pops once when its page finishes loading, and sits in a red ring when the load failed.

| | |
|---|---|
| **Type** | JS mod |
| **Category** | Tabs |
| **Compare** | [before](before.png), [after](after.png) |
| **Tested on** | Vivaldi 8.3.4191.52, Windows 11 (`test-smart-throbber.mjs`) |
| **Author** | [faisalbhuiyan3038](https://github.com/faisalbhuiyan3038) |
| **Upstream** | Port of the Smart throbber from Lumen, the Firefox kit in faisalbhuiyan3038's own Firefox repo `firefox-mods-knowledge` (MPL-2.0) |

![Smart Throbber](screenshot.png)

## Install

Switch on **Smart Throbber** in the [Vivaldi Mods installer](../../../README.md#install-mods), press **Apply** and restart Vivaldi.

### By hand

1. Copy `SmartThrobber.js` into the [patcher](../../../tools/patcher/README.md)'s `js/` folder.
2. Run `python tools/patcher/vivaldi_patcher.py patch` and restart Vivaldi.

## Set up

For the ring that spins while connecting and fills while loading, Vivaldi already has it: set **Settings → Tabs → loading indicator** to **Progress Icon**.

## Known issues

- Only network failures count (no such host, connection refused…). A server's 404 or 500 page counts as loaded.
