# Use JS mods

JS mods run inside Vivaldi's UI by being referenced from `window.html` in the install folder. **Every Vivaldi update replaces that folder**, so JS mods have to be re-applied after updates.

## Option 1: the repo's patcher (recommended)

[`tools/patcher`](../../tools/patcher/README.md) is a single Python script with no dependencies. It bundles your chosen CSS/JS into Vivaldi, controls load order, isolates errors per mod, and fully reverts with `unpatch`. Run it once after each update.

## Option 2: a mod manager

| Platform | Tool |
|---|---|
| Windows | [Vivaldi Mod Manager](https://github.com/eximido/vivaldimodmanager) |
| Linux (Arch) | [vivaldi-autoinject-custom-js-ui](https://aur.archlinux.org/packages/vivaldi-autoinject-custom-js-ui) |
| macOS | [upviv patch script](https://github.com/PaRr0tBoY/Vivaldi-Mods/blob/8a1e9f8a63f195f67f27ab2e5b86c4aff0081096/macOS_Patch_Scripts/upviv), as a reference |
| Any | [Patching Vivaldi with batch scripts](https://forum.vivaldi.net/topic/10592/patching-vivaldi-with-batch-scripts/21?page=2) (forum thread) |

## Option 3: by hand

1. Go to `<Vivaldi>/Application/<version>/resources/vivaldi/`. On Windows that's usually `%LOCALAPPDATA%\Vivaldi\Application\<version>\resources\vivaldi\`.
2. **Back up `window.html`.**
3. Create a `custom-js/` folder there and copy your mods into it.
4. Before `</body>` in `window.html`, add one line per mod:
   ```html
   <script src="custom-js/colorful-loading-bar.js"></script>
   ```
5. Restart Vivaldi.

If a mod needs a library (VividAI, VividToast, …), load the library first.
