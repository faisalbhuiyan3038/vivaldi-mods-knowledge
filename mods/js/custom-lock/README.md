# Browser Lock

Covers every browser window with a password screen at start-up. Unlocking one window unlocks them all; the browser locks again at the next start.

| | |
|---|---|
| **Type** | JS mod |
| **Category** | Tools |
| **Tested on** | Not recorded yet. Add your Vivaldi version in a PR. |
| **Author** | [faisalbhuiyan3038](https://github.com/faisalbhuiyan3038) |
| **Optional** | [ModCommands](../mod-commands/README.md), for the *Browser Lock: Change Password* Quick Command; [vivid-toast](../vivid-toast/README.md) to confirm the change |

![Browser Lock](screenshot.png)

## Install

Switch on **Browser Lock** in the [Vivaldi Mods installer](../../../README.md#install-mods), press **Apply** and restart Vivaldi.

### By hand

With the [patcher](../../../tools/patcher/README.md):

1. Copy `custom-lock.js` into the patcher's mods folder (`.js` into `tools/patcher/js/`).
2. Run `python tools/patcher/vivaldi_patcher.py patch`.
3. Restart Vivaldi. Run the patcher again after every Vivaldi update.

Doing it by hand or with a mod manager is covered in [docs/getting-started/js-mods.md](../../../docs/getting-started/js-mods.md).

## Password

- **First start:** with no password saved yet, the lock screen asks you to create one (twice, at least 4 characters). Nothing needs editing in the file.
- **Change it:** Quick Commands (F2) → *Browser Lock: Change Password* (needs [ModCommands](../mod-commands/README.md)). It asks for the current password first.
- Only a salted PBKDF2-SHA-256 hash is stored, in Vivaldi's own extension storage for that profile. It survives Vivaldi updates and re-applying the mods.
- **Forgot it?** Switch the mod off in the installer and restart Vivaldi. Or press F12 on the lock screen and run `chrome.storage.local.remove('customLock.secret')` in the console: the next start asks for a new password.

This is a privacy screen, not security: DevTools stay available on the lock screen, and anyone who can edit Vivaldi's files can remove the mod.

## Notes

- Press Enter to submit. After 5 wrong tries the screen refuses input for 30 seconds.
- The unlocked state lives in memory only (a `BroadcastChannel` between windows), so nothing about it is written to disk.
