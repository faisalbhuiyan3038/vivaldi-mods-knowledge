# Browser Lock

Covers every browser window with a password screen at start-up. Unlocking one window unlocks them all; the browser locks again at the next start.

| | |
|---|---|
| **Type** | JS mod |
| **Tested on** | Not recorded yet. Add your Vivaldi version in a PR. |
| **Author** | [faisalbhuiyan3038](https://github.com/faisalbhuiyan3038) |

![Browser Lock](screenshot.png)

## Install

JS mods are injected into Vivaldi's `window.html`. The easiest way is the repo's [one-time patcher](../../../tools/patcher/README.md):

1. Copy `custom-lock.js` into the patcher's mods folder (`.js` into `tools/patcher/js/`).
2. Run `python tools/patcher/vivaldi_patcher.py patch`.
3. Restart Vivaldi. Run the patcher again after every Vivaldi update.

Doing it by hand or with a mod manager is covered in [docs/getting-started/js-mods.md](../../../docs/getting-started/js-mods.md).

## Notes

**Change `PASSWORD` at the top of `custom-lock.js` before installing.** The default is `yourSecretPassword123`. It's stored in plain text, so treat this as a privacy screen, not as security.

- Press Enter to submit. After 5 wrong tries the screen refuses input for 30 seconds.
- The unlocked state lives in memory only (a `BroadcastChannel` between windows), so nothing is written to disk.
