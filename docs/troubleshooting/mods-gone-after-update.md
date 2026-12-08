# JS mods gone after a Vivaldi update

**Symptom:** after an update, JS mods and bundle.js patches stop working (and CSS mods too, if they were installed with the installer or the patcher), while CSS loaded from a Custom UI Modifications folder still works.

**Cause:** updates install a new copy of Vivaldi's UI files (on Windows a new `Application/<version>/` folder) with a fresh `window.html` and `bundle.js`. Your edits were in the old copy.

**Fix:**

- If you used the [installer](../getting-started/install-mods.md): open **Vivaldi Mods** again (Start menu, Desktop icon or apps menu, or paste the install line) and press **Re-apply**. The page notices the update by itself.
- From the command line: run `python tools/patcher/vivaldi_patcher.py patch` again. While an update is pending, both version folders exist, and the patcher asks which one to patch.
- Re-run bundle patches such as [tab-width](../../mods/bundle-patches/tab-width/README.md) and [web-panel-enhancements](../../mods/bundle-patches/web-panel-enhancements/README.md).
- If a bundle patch reports a pattern wasn't found, the update changed the minified code. Open an issue with your Vivaldi version.
