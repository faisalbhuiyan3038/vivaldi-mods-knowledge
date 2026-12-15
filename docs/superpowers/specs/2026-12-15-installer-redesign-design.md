# Installer page redesign

Status: approved 2026-12-15 and built. Still to do: a look in a real browser, and new pictures of the page for the docs.
Prototype: [Combined design](https://claude.ai/artifact/Wo2aWStPNz18srScmUf3A4#page-combined) (private to its owner). Where this document and the prototype differ, this document wins.

## Why

The installer page works, but it is unintuitive for some people and too basic for others:

- About 40 feature mods sit in one alphabetical list with no categories.
- Opening a README covers the list.
- It is easy to miss that switching a mod on does nothing until Apply and a restart.
- The install's folder path is more prominent than the mods.

## Goals

- People find a mod by what it is for, read about it and switch it on without losing their place.
- Before applying, they see exactly what Vivaldi has now and what it will have.
- Every current feature survives. See the checklist below.
- Adding a mod needs no design work.

## Not in scope

- The one-line installers, the patcher's command line, and how mods are bundled or loaded.
- Previewing several mods combined. A drawn browser would need upkeep for every new mod.
- Turning the page into a hosted website or a desktop app.

## It has failed if

- A current feature is missing or harder to reach.
- A new mod needs changes to the page's code to look right.
- The page needs a build step, a framework or an internet connection for anything except pictures.

## Approaches considered

| Approach | Trade-off | Decision |
|---|---|---|
| **New page on the existing server**, plain HTML, CSS and JS, with the selection rules moved to their own file | Some rewriting, but the server's API and its tested behaviour stay | **Chosen** |
| Restyle the current page | Least work, but the card grid and full redraws cause several of the problems | Rejected |
| A framework with a build step | Easier state handling, but adds Node tooling to a project that ships as plain files | Rejected |

The owner chose the look and layout from the prototype. The technical approach is our proposal, approved with this document.

## The screen

```
Vivaldi Mods              [Vivaldi 8.3 ▾] [All profiles ▾]
[ one notice bar, only when something needs attention    ]
┌────────────┬───────────────────┬───────────────────────┐
│ All mods   │ Search            │ Details and README    │
│ Switched on│ ☑ Tab Heat        │   or Review           │
│ ────────   │ ☐ Tab Overview    │   or Result           │
│ Categories │ ☑ Tab Shelf       │   or Add a folder     │
│ ────────   │                   │                       │
│ Themes     │                   │                       │
│ Options    │                   │                       │
│ By hand    │                   │                       │
├────────────┴───────────────────┴───────────────────────┤
│ 3 changes waiting             [Review] [Undo] [Apply 3]│
└────────────────────────────────────────────────────────┘
```

- **List.** One row per mod: checkbox, category icon, name, one line, and its state when that matters ("Will be added", "Updated"). Themes, options and by-hand mods use the same list.
- **Details.** Switch, description, picture, facts (style, needs, better with, not with, checked on, type, author), then the README. The README's Install, Testing and other maintainer sections are folded behind "Show the full README", because the switch does the installing.
- **Review.** "Now" beside "After a restart", in the right pane, so the list stays usable. Below it: style, width and wait changes, updated mods, changes in other profiles, files Apply would replace, and whether the computer will ask for permission.
- **Result.** What happened, how to restart, and the log behind "Show details". After a failure the choices are kept and "Try again" is offered.
- **Narrow windows** (900 px and below): categories become a scrolling row, and the list and details take turns, with a Back button.

### Look

- Warm charcoal `#1D1A18`, panels `#231F1C` and `#2C2723`, apricot `#F0B68C` for actions, sage for additions and rose for removals.
- **Light mode too.** Today's page follows the system's light or dark setting, and the prototype only shows dark. The new page keeps following the system, with a light palette from the same hues. All text meets WCAG 4.5:1 in both.
- Schibsted Grotesk, shipped with the page as a font file with its licence, because the server's security policy rightly blocks outside fonts. System fonts cover other scripts.
- Motion: the list highlight glides, checkmarks draw, added mods slide into Review, and a line sweeps the footer while applying. Nothing loops. All of it is off under `prefers-reduced-motion`.

## Categories

A new README row, `| **Category** | Tabs |`, sets a mod's category. Lint fails when it is missing or not in this list. The page shows a mod without one under Tools, so an unlinted mod is still reachable. Libraries need no row: they always go under Helpers.

| Category | Mods |
|---|---|
| Tabs | auto-stack, compact-tabs, interaction-feedback, smart-throbber, stack-tools, steady-close, tab-heat, tab-hover-effects, tab-overview, tab-polish, tab-separators, tab-shelf, tab-switch-transition, tab-throbbers, tree-tabs, undo-toast |
| Workspaces | workspace-slide, workspace-themes, workspace-tools |
| Look | adaptive-accent, halo, interactive-mainbar-icons, monochrome-icons, prism, remove-clutter |
| Pages and media | colorful-loading-bar, diabar, easy-files, page-transitions, pip-firefox-style, vivid-peek |
| Bars and panels | auto-hide-panel, extension-toggles, firefox-status-panel, search-engine-selector, status-panel-under-cursor, vertical-extension-menu, yandex-address-bar |
| Tools | custom-lock, import-export-command-chains, markdown-editor-for-notes, mod-doctor |
| Helpers | every `(library)` mod |

Icons belong to categories, not to mods, so a new mod never needs an icon. (The prototype gave some mods their own. That is dropped to keep upkeep at zero.)

## Before/after pictures

- `dev/screenshots/capture.mjs` already captures a stock strip and a modded strip for its `compare` scenes, then merges them. It will also save the two strips as `before.png` and `after.png` at the same size.
- The README names both images in a row, `| **Compare** | [before](before.png), [after](after.png) |`. That matters because the installer's download leaves pictures out, so the catalog can't look for the files on disk. It reads the names from the README, as it does for `screenshot.png`, and the page loads them from GitHub.
- A mod with both images gets the slider. Others show their screenshot, and mods with neither show text only.
- This comes last. The page is complete without it.

## Feature checklist

Everything the page does today, and where it goes. Each line is checked before release.

**Installs**
- [ ] Choose between detected installs, with version, path and mods on
- [ ] Add a folder, with examples for the user's system and a clear error
- [ ] Remove a folder that was added (new: the server supports it, the page never did)
- [ ] An install with a problem, and one that can't be modded (Snap, Flatpak)
- [ ] No Vivaldi found: mods can be read and themes downloaded
- [ ] Several Vivaldi versions in one install are listed

**Profiles**
- [ ] Shared mods, or a profile's own: start from a copy, start empty, go back to shared
- [ ] Switching a mod in a profile that shares gives it its own copy first
- [ ] Profile wait, shown only with two or more profiles
- [ ] Mods that affect every profile say so

**Mods**
- [ ] Helpers are added and removed automatically, and say what needs them
- [ ] Conflicts: switching one on switches the other off and says so. This replaces a browser pop-up, and Undo reverses it
- [ ] Style choice, "better with" and its Add button, tested version, author
- [ ] Links to another mod in a README open that mod
- [ ] Search covers mods, themes, options and by-hand mods
- [ ] Show only what's on ("Switched on"), and turn all off

**Applying**
- [ ] Pending changes counted across every profile, with Undo
- [ ] Re-apply after a Vivaldi update, with choices remembered
- [ ] Notice when mods in use have a new version
- [ ] Current mods are recognised when nothing was saved by this page
- [ ] Warning about files that aren't from this collection, with where to copy them
- [ ] Vivaldi is running, admin permission needed, result, log and failure
- [ ] Remove all mods, with a confirmation

**The rest**
- [ ] Themes: pictures, light or dark, download, import steps, schedule tip
- [ ] Tab width in px or fill the bar
- [ ] Your own files: the folder and the files found in it
- [ ] By-hand mods with their instructions
- [ ] Where things are, project link and installer version
- [ ] Run-again command for the user's system (new)
- [ ] Close the page, with a warning about unapplied changes
- [ ] Missing key and lost connection messages

## Bugs to fix

Found by reading the code. Each gets a failing test first, and is dropped from this list if it can't be reproduced.

1. "Search everything" doesn't search themes.
2. Flipping a switch inside "Helper libraries" folds the section shut.
3. Flipping any switch rebuilds the page, so keyboard users lose their place.
4. "Remove all mods" keeps the saved tab width, so the page then shows a tab width change nobody made.
5. After closing with unapplied changes, the browser can still warn about leaving when the tab is closed.
6. The profile picker can stay visible after switching to an install that has a problem.
7. The "Turn all off" hint says "Discard", but the button is called "Undo changes".
8. Your own files are reported as strangers that Apply would replace, after they've been applied once. (Found while building.)

## How it's built

| File | Job |
|---|---|
| `tools/patcher/ui/rules.js` (new) | Selection rules with no page code: helpers, conflicts, profiles, pending changes. Runs in the browser and in Node tests |
| `tools/patcher/ui/app.js` | Draws the page and talks to the server. Updates rows in place instead of rebuilding |
| `tools/patcher/ui/index.html`, `style.css` | Structure and look |
| `tools/patcher/ui/markdown.js` | Kept. Gains folding of maintainer sections |
| `tools/patcher/webui.py` | Serves the new files and the font; clears the tab width on remove. No other API changes |
| `tools/patcher/catalog.py`, `lint_mods.py` | Category and before/after images |

Limits that stay: Python 3.8 and standard library only, no build step, the access key on every request, and the strict security policy. README text is always escaped.

## Testing

- `rules.js`: Node tests for every rule in the checklist, added to the CI lint job.
- Server: the existing smoke test, extended for the new files and fields.
- Remove and tab width: a Python test against a made-up Vivaldi folder in a temp directory.
- The page: run with `ui` against a temporary data folder, checked in light, dark, narrow and keyboard-only use.
- Applying to a real Vivaldi happens only with the owner's OK, or on CI's throwaway machines.

## Order of work

1. Categories in the catalog, lint, template and all mod READMEs.
2. `rules.js` with tests, matching today's behaviour, plus the bug fixes that belong there.
3. The new page, in one go, checked against the list above.
4. Docs that describe the old page: the root README, the install guide, the CSS mods guide, the tab-width README and the patcher README, with new pictures of the page.
5. Before/after pictures.

Each step works on its own and can be released separately.

## Left to the builder

Exact spacing, the light palette's values, wording of minor messages, and how rows are updated in place.
