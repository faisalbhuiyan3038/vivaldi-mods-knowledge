# bundle.js notes

`resources/vivaldi/bundle.js` is Vivaldi's minified UI code, built from React components such as `TabStrip.jsx`. Patching it is the only way to change some built-in limits.

- **Names change every release.** Match on values and code shape (e.g. `const <name>=180,`), never on minified identifiers.
- **Tab width:** the max tab width constant (`180`) is used by `getTabConfig` in `TabStrip.jsx`. See [tab-width](../../mods/bundle-patches/tab-width/README.md).
- **Updates overwrite it.** Patch with a script, never only by hand. See [Aldaviva/VivaldiCustomLauncher](https://github.com/Aldaviva/VivaldiCustomLauncher) for an auto-patching launcher.
- **Find code:** with [UI inspection](../tips/inspect-vivaldi-ui.md) enabled, use the Sources panel's search across `bundle.js`.

Further reading: [Aldaviva's Vivaldi customizations](https://gist.github.com/Aldaviva/9fbe321331b7f80786a371e0fd4bcfaf#file-bundle-js-md).
