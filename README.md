# Vivaldi Mods and Knowledge

A place for everything about the Vivaldi browser: mods, themes, tips, guides and tools.

Mods are normally installed by hand-editing files inside Vivaldi, and every Vivaldi update removes them. Here you paste one line, pick the ones you like on a page and press **Apply**. After an update, one button brings them back.

Use Firefox too? See the sister project, [firefox-mods-knowledge](https://github.com/faisalbhuiyan3038/firefox-mods-knowledge).

**[Install mods](#install-mods)** · **[All mods](mods/README.md)** · **[Themes](themes/README.md)** · **[Guides and tips](#guides-tips-and-tools)** · **[Help](docs/getting-started/install-mods.md#if-something-goes-wrong)**

![The Vivaldi Mods page: categories on the left, mods in the middle, details on the right](docs/images/installer-page.jpg)

## Install mods

**Windows:** open the Start menu, type `PowerShell`, press Enter, then paste:

```powershell
irm https://raw.githubusercontent.com/faisalbhuiyan3038/vivaldi-mods-knowledge/main/install.ps1 | iex
```

**macOS and Linux:** open Terminal, then paste:

```sh
curl -fsSL https://raw.githubusercontent.com/faisalbhuiyan3038/vivaldi-mods-knowledge/main/install.sh | sh
```

1. A page opens in your web browser. Tick the mods you want.
2. Press **Review** to see what will change, then **Apply**.
3. Close every Vivaldi window and open Vivaldi again.

You don't need Git or Python. The [step-by-step guide](docs/getting-started/install-mods.md) covers permission prompts, profiles and standalone Vivaldi.

**After a Vivaldi update,** your mods switch off. Open **Vivaldi Mods** from your Start menu, Desktop or app menu (the installer offers to add it) and press **Re-apply**.

**To undo everything,** open the page and choose **Options → Remove all mods**. Your tabs, settings and themes stay.

## Mods to try first

### [Adaptive Accent](mods/js/adaptive-accent/README.md)

The tab bar and toolbars take the colour at the top of the page you're on. Vivaldi has a setting for this, *Accent from page*. This mod makes it pick the colour you actually see and keeps it in step when you switch tabs.

<img src="mods/js/adaptive-accent/screenshot.png" width="640" alt="Hacker News open in Vivaldi, with the tab bar and address bar in the site's orange">

### [Auto Stack](mods/js/auto-stack/README.md)

One click sorts your loose tabs into tab stacks, like the tab organizer in Microsoft Edge. You see a preview first and can move tabs around before you apply it. It groups tabs by site, or by topic if you connect an AI provider.

Before:

![A tab bar with eight loose tabs](mods/js/auto-stack/before.png)

After, grouped by site:

![The same tabs, with the MDN and GitHub tabs in stacks](mods/js/auto-stack/after.png)

### [Firefox-Style Status Panel](mods/js/firefox-status-panel/README.md)

Point at a link and its address appears in the bottom-left corner, so you can see where it goes before you click. While a page loads, the same spot shows which server it is connecting to or waiting for, the way Firefox does.

<img src="mods/js/firefox-status-panel/screenshot.png" width="640" alt="The address of a hovered link shown in a small panel in the bottom-left corner of the window">

### More favourites

| | |
|---|---|
| **[Halo](mods/js/halo/README.md)**<br>Tabs and the address bar fold into a floating island, and the window's edge glows in the page's colour.<br><img src="mods/js/halo/screenshot.png" width="400" alt="Halo"> | **[Tab Overview](mods/js/tab-overview/README.md)**<br>Every tab in the workspace as a thumbnail. Type to filter.<br><img src="mods/js/tab-overview/screenshot.png" width="400" alt="Tab Overview"> |
| **[Tab Shelf](mods/js/tab-shelf/README.md)**<br>Tabs you haven't used for 12 hours close into a searchable archive. You can also snooze a tab until later.<br><img src="mods/js/tab-shelf/screenshot.png" width="400" alt="Tab Shelf"> | **[Tree Tabs](mods/js/tree-tabs/README.md)**<br>In a vertical tab bar, tabs sit indented under the tab that opened them.<br><img src="mods/js/tree-tabs/screenshot.png" width="400" alt="Tree Tabs"> |
| **[Arc Peek](mods/js/vivid-peek/README.md)**<br>Hold the middle or right mouse button on a link to open it in a panel over the page.<br><img src="mods/js/vivid-peek/screenshot.png" width="400" alt="Arc Peek"> | **[Undo Toast](mods/js/undo-toast/README.md)**<br>Close a tab, stack or window and an Undo button appears for a few seconds.<br><img src="mods/js/undo-toast/screenshot.png" width="400" alt="Undo Toast"> |

- **[Containers](mods/js/containers/README.md):** stay signed in to several accounts of the same site, side by side in one window.
- **[Workspace Themes](mods/js/workspace-themes/README.md):** give each workspace its own theme.
- **[Firefox-style Picture-in-Picture](mods/js/pip-firefox-style/README.md):** videos keep playing in a small window when you switch tabs, with captions and fullscreen on any monitor.

**[See all mods](mods/README.md)**, sorted the same way as the installer page.

## Themes

There are twelve: six with original art behind see-through tabs, and six in plain colours. Download them from **Themes** on the installer page, or [look at them here](themes/README.md). They are normal Vivaldi themes, so Vivaldi updates don't remove them.

| Aurora | Paper |
|---|---|
| <img src="themes/aurora/screenshot.jpg" width="400" alt="Aurora, a dark theme with northern lights behind the tab bar"> | <img src="themes/paper/screenshot.jpg" width="400" alt="Paper, a clean light theme"> |

## Guides, tips and tools

What I and others learn about Vivaldi goes into [docs](docs/README.md), so the next person doesn't have to dig for it again.

- **Guides:** [install mods step by step](docs/getting-started/install-mods.md), or add [CSS mods](docs/getting-started/css-mods.md) and [JS mods](docs/getting-started/js-mods.md) by hand
- **Fixes:** [mods gone after a Vivaldi update](docs/troubleshooting/mods-gone-after-update.md)
- **Tips:** [inspect Vivaldi's own interface with DevTools](docs/tips/inspect-vivaldi-ui.md)
- **How Vivaldi works inside:** [notes on bundle.js](docs/reference/bundle-js.md), the file that holds most of its interface code
- **Ready-made Command Chains:** [import them](mods/command-chains/README.md) into Quick Commands
- **Tools for mod authors:** the [patcher](tools/patcher/README.md) behind the installer, and a [test Vivaldi](tools/harness/README.md) that scripts can control

## Questions

**What does it change on my computer?** The installer edits files in Vivaldi's program folder and can put the originals back. It asks for admin rights only when that folder belongs to the system, for example when Vivaldi is installed for all users. If you don't have Python, it downloads a private copy into its own folder. You can read [install.ps1](install.ps1) and [install.sh](install.sh) before you run them.

**Which Vivaldi versions work?** Most mods were checked on Vivaldi 8.3 on Windows 11. Each mod's page has a **Tested on** line, and some have no version recorded yet. A Vivaldi update can break a mod; [Mod Doctor](mods/js/mod-doctor/README.md) tells you which one.

**Does it work with Snap or Flatpak?** No. Those versions of Vivaldi are read-only.

**A mod broke or looks wrong. What now?** Switch it off on the page and press **Apply**. Then [open an issue](../../issues/new/choose) with your Vivaldi version.

## Contribute

Share a mod, a tip, a guide or a fix for a problem you solved. Small tips are as welcome as big mods. [CONTRIBUTING.md](CONTRIBUTING.md) says where each one goes. For a mod, start from [`_template/`](_template/README.md).

## Credits and license

Many mods here come from the Vivaldi modding community, especially **Tam710562** and **PaRr0tBoY**'s [Awesome-Vivaldi](https://github.com/PaRr0tBoY/Awesome-Vivaldi). Each mod's README names its authors.

Original work is [MIT](LICENSE). Mods by other authors keep their authors' terms (e.g. [Markdown Editor for Notes](mods/js/markdown-editor-for-notes/README.md) is GPL-3.0); see each mod's README.
