# Use CSS mods

**Easiest:** use the [Vivaldi Mods installer](install-mods.md). It installs CSS mods with one tick each, next to the other mods in their category. It needs no experiment flag and no folder.

## By hand

Vivaldi can load custom UI CSS on its own:

1. Open `vivaldi://experiments` and turn on **Allow for using CSS modifications**.
2. Make a folder for your CSS mods anywhere on your drive and copy the `.css` files you want into it (from `mods/css/*/`). A JS mod's CSS only works together with its JS, so leave those out.
3. In **Settings → Appearance → Custom UI Modifications**, click **Select Folder** and pick that folder.
4. Restart Vivaldi.

Every `.css` file in the folder is loaded. To turn a mod off, move it out of the folder. CSS loaded this way survives Vivaldi updates.

Some CSS mods offer a choice of styles, one file each (for example [tab-throbbers](../../mods/css/tab-throbbers/README.md)). Copy only the one you want.
