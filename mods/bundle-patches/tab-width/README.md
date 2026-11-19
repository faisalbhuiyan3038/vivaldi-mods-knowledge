# Wider Tabs (bundle.js)

Raises Vivaldi's maximum tab width (default 180px), so tabs can stretch further across the tab bar.

| | |
|---|---|
| **Type** | bundle.js patch |
| **Tested on** | Vivaldi 8.2 |
| **Author** | [faisalbhuiyan3038](https://github.com/faisalbhuiyan3038), technique from [Aldaviva's notes](https://gist.github.com/Aldaviva/9fbe321331b7f80786a371e0fd4bcfaf#file-bundle-js-md) |

## Install

**Easiest:** the [patcher](../../../tools/patcher/README.md) has this built in. Run `python tools/patcher/vivaldi_patcher.py patch --stretch-tabs`, which sets the width to 5200.

**With the script** (sets 300; edit `REPLACE_PATTERN` for another value):

```bash
node update-bundle.js "<Vivaldi>/Application/<version>/resources/vivaldi/bundle.js"
# or
BUNDLE_PATH="<path to bundle.js>" node update-bundle.js
```

**By hand:**

1. Open `Application/<version>/resources/vivaldi/bundle.js` in a text editor (back it up first).
2. Find the constant declaration with the value `180,` (the default max tab width). Its name changes between releases because the file is minified.
3. Replace `180` with the width you want in pixels, e.g. `4000`.
4. Restart Vivaldi.

## Known issues

`bundle.js` is replaced by every Vivaldi update, so re-apply the patch afterwards.
