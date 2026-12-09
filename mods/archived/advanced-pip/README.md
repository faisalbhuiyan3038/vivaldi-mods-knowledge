# Advanced Picture-in-Picture

A PiP button on videos, auto-PiP when you switch tabs, a boss key and seek controls.

| | |
|---|---|
| **Type** | Replacement for Vivaldi's own PiP script (`picture-in-picture.js`), not a `window.html` mod |
| **Tested on** | Not recorded yet. Add your Vivaldi version in a PR. |
| **Author** | Unknown (please add) |

## Install

This file replaces Vivaldi's built-in `components/picture-in-picture/picture-in-picture.js`; it is not loaded from `window.html`.

1. Copy `picture-in-picture.js` to `tools/patcher/picture-in-picture/picture-in-picture.js` (not into `js/`).
2. Run `python tools/patcher/vivaldi_patcher.py patch`. The stock file is backed up, and `unpatch` restores it.
3. Restart Vivaldi. Run the patcher again after every Vivaldi update.

By hand: back up `<Vivaldi>/Application/<version>/resources/vivaldi/components/picture-in-picture/picture-in-picture.js` and replace it with this file.

## Notes

Don't combine this with [pip-firefox-style](../../js/pip-firefox-style/README.md). Both take over PiP.
