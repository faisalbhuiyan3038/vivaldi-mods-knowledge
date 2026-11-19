# JS mods gone after a Vivaldi update

**Symptom:** after an update, JS mods and bundle.js patches stop working, while CSS mods still work.

**Cause:** updates install a new `Application/<version>/` folder with a fresh `window.html` and `bundle.js`. Your edits were in the old version folder.

**Fix:**

- Run `python tools/patcher/vivaldi_patcher.py patch` again. While an update is pending, both version folders exist, and the patcher asks which one to patch.
- Re-run bundle patches such as [tab-width](../../mods/bundle-patches/tab-width/README.md) and [web-panel-enhancements](../../mods/bundle-patches/web-panel-enhancements/README.md).
- If a bundle patch reports a pattern wasn't found, the update changed the minified code. Open an issue with your Vivaldi version.
