# Use JS mods

JS mods run inside Vivaldi's UI by being referenced from `window.html` in the install folder. **Every Vivaldi update replaces that folder**, so JS mods have to be re-applied after updates.

## Option 1: the installer (recommended)

The [Vivaldi Mods installer](install-mods.md) is one line to paste. It opens a page where you switch mods on, adds the libraries they need, and tells you when an update has switched them off. It works on Windows, macOS and Linux.

## Option 2: the patcher from the command line

The installer runs [`tools/patcher`](../../tools/patcher/README.md), a Python script with no dependencies, and you can run it yourself. It bundles your chosen CSS/JS into Vivaldi, controls load order, isolates errors per mod, and fully reverts with `unpatch`:

```
python tools/patcher/vivaldi_patcher.py patch --select tab-shelf,tab-heat
python tools/patcher/vivaldi_patcher.py unpatch
```

Run `patch` again after each Vivaldi update.

## Option 3: a mod manager

| Platform | Tool |
|---|---|
| Windows | [Vivaldi Mod Manager](https://github.com/eximido/vivaldimodmanager) |
| Linux (Arch) | [vivaldi-autoinject-custom-js-ui](https://aur.archlinux.org/packages/vivaldi-autoinject-custom-js-ui) |
| macOS | [upviv patch script](https://github.com/PaRr0tBoY/Vivaldi-Mods/blob/8a1e9f8a63f195f67f27ab2e5b86c4aff0081096/macOS_Patch_Scripts/upviv), as a reference |
| Any | [Patching Vivaldi with batch scripts](https://forum.vivaldi.net/topic/10592/patching-vivaldi-with-batch-scripts/21?page=2) (forum thread) |

## Option 4: by hand

1. Go to Vivaldi's UI folder:
   - Windows: `%LOCALAPPDATA%\Vivaldi\Application\<version>\resources\vivaldi\`
   - macOS: `/Applications/Vivaldi.app/Contents/Frameworks/Vivaldi Framework.framework/Versions/<version>/Resources/vivaldi/`
   - Linux: `/opt/vivaldi/resources/vivaldi/`
2. **Back up `window.html`.**
3. Create a `custom-js/` folder there and copy your mods into it.
4. Before `</body>` in `window.html`, add one line per mod:
   ```html
   <script src="custom-js/colorful-loading-bar.js"></script>
   ```
5. Restart Vivaldi.

If a mod needs a library (its README lists it under **Requires**), load the library first.
