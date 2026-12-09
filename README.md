# Vivaldi Mods & Knowledge

Mods that add features to the Vivaldi browser, look tweaks, themes, and the know-how to keep them working across Vivaldi updates.

## Install mods (no coding needed)

Copy one line, paste it, press Enter. A page opens in your web browser where you switch mods on and off.

**Windows**: open the Start menu, type `PowerShell`, press Enter, then paste:

```powershell
irm https://raw.githubusercontent.com/faisalbhuiyan3038/vivaldi-mods-knowledge/main/install.ps1 | iex
```

**macOS and Linux**: open Terminal, then paste:

```sh
curl -fsSL https://raw.githubusercontent.com/faisalbhuiyan3038/vivaldi-mods-knowledge/main/install.sh | sh
```

![The Vivaldi Mods page: switch mods on, press Apply](docs/images/installer-page.jpg)

Then:

1. Switch on what you like. Mods that need a helper bring it along by themselves.
2. Press **Apply**, then restart Vivaldi.
3. **After a Vivaldi update** your mods switch off. Open **Vivaldi Mods** from your Start menu, Desktop or app menu (the installer offers to add it), or paste the line again, and press **Re-apply**.

**Remove all mods from this Vivaldi** at the bottom of the page puts Vivaldi back to normal. The **Themes** tab has the themes, ready to import.

The installer works with normal, standalone and custom-folder installs of Vivaldi. It needs no admin rights unless Vivaldi is installed for all users, and then your computer asks first. If you don't have Python, it downloads a private copy and changes nothing else on your system. You can read [install.ps1](install.ps1) and [install.sh](install.sh) before you run them. The [step-by-step guide](docs/getting-started/install-mods.md) covers each system, the permission prompts, and how to remove everything.

To add a mod or a tip, read [CONTRIBUTING.md](CONTRIBUTING.md). Small tips are as welcome as big mods.

## Catalog

### JS mods

| Mod | What it does |
|---|---|
| [diabar](mods/js/diabar/README.md) | AI chat sidebar: page Q&A, summaries, rewrites |
| [vivid-peek](mods/js/vivid-peek/README.md) | Arc-style link peek panel |
| [halo](mods/js/halo/README.md) | Full UI theme: chrome folds into a floating island, page edge glows in the page's color, restyled Settings |
| [prism](mods/js/prism/README.md) | Full UI theme (port of Lumen's Prism): frame in the site's colour, glass pill tabs, round buttons, floating page. `Prism-fonts.css` alone applies just its UI font |
| [tab-overview](mods/js/tab-overview/README.md) | Full-screen tab overview: thumbnail cards grouped by stack, type to filter. Open it from a toolbar button, Quick Commands or a shortcut |
| [tree-tabs](mods/js/tree-tabs/README.md) | Vertical tabs indent under the tab that opened them; collapse a branch; survives restarts |
| [stack-tools](mods/js/stack-tools/README.md) | "Move to stack ▸" in the tab menu (stacks from every workspace), bookmark folder → stack, paste links → stack |
| [extension-toggles](mods/js/extension-toggles/README.md) | Toolbar button with its own menu: a switch and Site access per extension, and Turn all off / back on; finds the extension that breaks a site |
| [auto-stack](mods/js/auto-stack/README.md) | One click (toolbar button or Quick Commands) stacks the workspace's loose tabs by topic with AI, or by site without |
| [tab-shelf](mods/js/tab-shelf/README.md) | Idle tabs close into a searchable archive; "Snooze ▸" reopens a tab later, back in its workspace and stack. Toolbar menu to reopen, remove or clear, and to switch archiving off or change its time |
| [tab-heat](mods/js/tab-heat/README.md) | Tabs fade the longer you haven't used them; hover shows how long ago |
| [workspace-tools](mods/js/workspace-tools/README.md) | Workspace name in the window title, Alt+` between your last two workspaces, idle workspaces hibernate |
| [workspace-slide](mods/js/workspace-slide/README.md) | Switching workspace slides the tabs in from that side and briefly names the workspace |
| [tab-polish](mods/js/tab-polish/README.md) | Per-tab volume mixer, notes on tabs, hibernated tabs look hibernated |
| [steady-close](mods/js/steady-close/README.md) | Closing tabs keeps the others' width, so the next ✕ lands under your cursor (Firefox-style) |
| [undo-toast](mods/js/undo-toast/README.md) | Undo toast with a countdown when you close a tab, a stack or a window; stacks come back as stacks |
| [mod-doctor](mods/js/mod-doctor/README.md) | Toast and status bar dot when a mod broke (failed to load, missing UI or API, later errors), with a copyable report |
| [adaptive-accent](mods/js/adaptive-accent/README.md) | Better "Accent from page": picks what the page shows at its top, never a tab behind, and paints the tab bar and toolbars with it |
| [workspace-themes](mods/js/workspace-themes/README.md) | A theme per workspace (Edge-style): pick it from the tab menu, share one theme between workspaces, works with a theme schedule |
| [auto-hide-panel](mods/js/auto-hide-panel/README.md) | Panels open on hover |
| [interaction-feedback](mods/js/interaction-feedback/README.md) | An auto-hidden tab bar peeks out when tabs change; gesture trails and tiled-tab indicators (off by default) |
| [easy-files](mods/js/easy-files/README.md) | Recent downloads and clipboard in the file picker |
| [search-engine-selector](mods/js/search-engine-selector/README.md) | Quick search-engine picker |
| [yandex-address-bar](mods/js/yandex-address-bar/README.md) | Domain + title address bar, Yandex style |
| [firefox-status-panel](mods/js/firefox-status-panel/README.md) | Firefox-style link status panel |
| [status-panel-under-cursor](mods/js/status-panel-under-cursor/README.md) | Add-on: hovered links show under the pointer |
| [smart-throbber](mods/js/smart-throbber/README.md) | Tab icon pops when a page finishes; red ring when it fails |
| [page-transitions](mods/js/page-transitions/README.md) | New pages rise in; Back and Forward slide in from their side |
| [colorful-loading-bar](mods/js/colorful-loading-bar/README.md) | Animated page-load bar |
| [monochrome-icons](mods/js/monochrome-icons/README.md) | Monochrome web panel icons |
| [custom-lock](mods/js/custom-lock/README.md) | Password lock overlay |
| [pip-firefox-style](mods/js/pip-firefox-style/README.md) | Firefox/Yandex-style PiP: keeps playing on tab switch, captions, fullscreen on any monitor |
| [markdown-editor-for-notes](mods/js/markdown-editor-for-notes/README.md) | Markdown editor for Notes |
| [import-export-command-chains](mods/js/import-export-command-chains/README.md) | Import/export Command Chains |
| [vivid-ai](mods/js/vivid-ai/README.md) · [vivid-menu](mods/js/vivid-menu/README.md) · [vivid-markdown](mods/js/vivid-markdown/README.md) · [vivid-toast](mods/js/vivid-toast/README.md) · [mod-config](mods/js/mod-config/README.md) · [mod-commands](mods/js/mod-commands/README.md) | Shared libraries and settings for the mods above |

### CSS mods

| Mod | What it does |
|---|---|
| [vertical-extension-menu](mods/css/vertical-extension-menu/README.md) | Extensions dropdown as a vertical list |
| [remove-clutter](mods/css/remove-clutter/README.md) | Hides tab bar scrollbars, the tab lock button and the update button |
| [interactive-mainbar-icons](mods/css/interactive-mainbar-icons/README.md) | Animated main bar icons |
| [tab-hover-effects](mods/css/tab-hover-effects/README.md) | Tab hover effects |
| [tab-switch-transition](mods/css/tab-switch-transition/README.md) | Tab switch animation |
| [tab-separators](mods/css/tab-separators/README.md) | Edge-style lines between tabs, hidden next to the active and hovered tab |
| [compact-tabs](mods/css/compact-tabs/README.md) | Shorter tabs, less space between them |
| [tab-throbbers](mods/css/tab-throbbers/README.md) | Classic tab loading spinners |

### Archived JS mods

I dropped these as unusable and no longer use or maintain them. They stay here for reference and for anyone who wants to revive one.

| Mod | What it does |
|---|---|
| [ai-tab-stack](mods/archived/ai-tab-stack/README.md) | AI groups tabs into stacks (OpenAI-compatible or Ollama) |
| [tidy-tabs](mods/archived/tidy-tabs/README.md) | AI tab grouping and cleanup |
| [tidy-downloads](mods/archived/tidy-downloads/README.md) | AI renames downloads |
| [ask-on-page](mods/archived/ask-on-page/README.md) | Ctrl+F asks the page with AI, with citations |
| [fav-dock](mods/archived/fav-dock/README.md) | Arc-like favorites dock |
| [workspace-theme-switcher](mods/archived/workspace-theme-switcher/README.md) | A theme per workspace; does nothing while a theme schedule is on. Use workspace-themes |
| [vivid-player](mods/archived/vivid-player/README.md) | Media controller in the sidebar |
| [quick-capture](mods/archived/quick-capture/README.md) | Capture the hovered element |
| [advanced-pip](mods/archived/advanced-pip/README.md) | PiP button, auto-PiP, boss key, seek controls |

### Themes

| Themes | What they are |
|---|---|
| [Art themes](themes/README.md#art-themes) | Aurora, Ember, Iris, Lagoon, Dusk, Obsidian: original generated art behind see-through tabs and glass |
| [Solid themes](themes/README.md#solid-themes) | Graphite, Ink, Fjord, Paper, Dune, Mist: clean colour themes with a calm active tab |

### bundle.js patches & command chains

| Mod | What it does |
|---|---|
| [tab-width](mods/bundle-patches/tab-width/README.md) | Wider max tab width (full-width tabs) |
| [web-panel-enhancements](mods/bundle-patches/web-panel-enhancements/README.md) | Edge-like web panels: wider, real close, shortcuts reach web apps |
| [command-chains](mods/command-chains/README.md) | Ready-made Command Chains (restart browser, …) |

## For developers

Other ways in, if you'd rather not use the installer:

- **Themes**: run `python tools/themes/build_themes.py`, then import a zip from `themes/dist/` in **Settings → Themes → Import**. Nothing is patched.
- **CSS mods**: point Vivaldi at a folder of `.css` files. See [Use CSS mods](docs/getting-started/css-mods.md).
- **JS mods**: the [patcher](tools/patcher/README.md) behind the installer also works from the command line, e.g. `python tools/patcher/vivaldi_patcher.py patch --select tab-shelf,tab-heat`. See [Use JS mods](docs/getting-started/js-mods.md).

The installer finds mods by reading each mod's folder and README; there is no list to keep up to date. `python tools/patcher/lint_mods.py` checks that a README follows the pattern it reads (see [CONTRIBUTING.md](CONTRIBUTING.md)).

```text
install.ps1, install.sh  one-line installers (download, find Python, open the page)
mods/
  css/<mod>/             CSS for the Vivaldi UI
  js/<mod>/              JS (+ its CSS) injected into window.html
  bundle-patches/<mod>/  scripts that patch bundle.js
  command-chains/<name>/ exported Command Chains
  archived/<mod>/        mods dropped as unusable; not maintained
themes/<name>/           native Vivaldi themes (settings.json + art), built into importable zips
tools/patcher/           the patcher, the mod catalog reader and the local web page
tools/themes/            theme art generator, zip builder, sandbox preview
tools/harness/           drives a test Vivaldi for mod tests (Node 22+)
dev/screenshots/         takes the installer's card screenshots in that test Vivaldi
docs/                    getting started, tips, troubleshooting, reference
_template/               copy this to start a new mod
```

## Compatibility

JS mods use private Vivaldi APIs that can change between versions. Every mod README has a **Tested on** line. If a mod breaks, [open an issue](../../issues/new/choose) or send a fix.

## Credits

Many mods here come from the Vivaldi modding community, especially **Tam710562** and **PaRr0tBoY**'s [Awesome-Vivaldi](https://github.com/PaRr0tBoY/Awesome-Vivaldi). Each mod's README names its authors.

## License

Original work is [MIT](LICENSE). Mods by other authors keep their authors' terms (e.g. [markdown-editor-for-notes](mods/js/markdown-editor-for-notes/README.md) is GPL-3.0); see each mod's README.
