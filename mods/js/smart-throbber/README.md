# Smart Throbber

A tab's icon pops once when its page finishes loading, and sits in a red ring when the load failed.

| | |
|---|---|
| **Type** | JS mod |
| **Tested on** | Vivaldi 8.3.4191.52, Windows 11 (`test-smart-throbber.mjs`) |
| **Author** | Faisal Bhuiyan |
| **Upstream** | Port of Lumen's Smart throbber (MPL-2.0) |

## Install

1. Copy `SmartThrobber.js` into the [patcher](../../../tools/patcher/README.md)'s `js/` folder.
2. Run `python tools/patcher/vivaldi_patcher.py patch` and restart Vivaldi.

For the ring that spins while connecting and fills while loading, Vivaldi already has it: set **Settings → Tabs → loading indicator** to **Progress Icon**.

## Known issues

- Only network failures count (no such host, connection refused…). A server's 404 or 500 page counts as loaded.
