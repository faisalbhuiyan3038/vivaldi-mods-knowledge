# Installer Redesign Implementation Plan

> **For agentic workers:** use superpowers:executing-plans. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace the installer page with the approved three-pane design without losing a feature.

**Architecture:** The Python server and its API stay. Selection rules move to `ui/rules.js`, which has no page code and runs in Node tests. `ui/app.js` draws three panes and updates rows in place, keyed by id.

**Tech Stack:** Python 3.8 standard library, plain HTML, CSS and JavaScript, `unittest`, `node --test`.

**Spec:** `docs/superpowers/specs/2026-12-15-installer-redesign-design.md`

## Global Constraints

- Python 3.8 compatible and standard library only. No build step, no framework.
- Security policy stays strict: `script-src 'self'`, key on every API request, README text escaped.
- Only files directly in a mod's folder ending in `.js` or `.css` ship into Vivaldi. Tests use other places or extensions.
- Text contrast 4.5:1 in light and dark. Motion off under `prefers-reduced-motion`.
- Never patch a real Vivaldi. Use a made-up folder and a temporary `VIVALDI_MODS_HOME`.

## Review Focus

1. A saved choice names a mod that no longer exists: it is ignored, and nothing breaks.
2. An older saved tab width of `true`: it means "fill the bar" (5200).
3. A profile that had its own mods goes back to the shared ones: this counts as a change.
4. The server stops while the page is open: the page says so instead of failing on the next click.
5. Pictures are missing on disk, as in the real download: they load from GitHub, the slider's too.

### Task 1: Categories and compare pictures in the catalog

**Files:** `tools/patcher/catalog.py`, `lint_mods.py`, new `test_catalog.py`, every mod README, `_template/README.md`, `CONTRIBUTING.md`, `AGENTS.md`

**Produces:** `CATEGORIES`, `HELPERS`; `Mod.category: str`; `Mod.compare: {"before": Path, "after": Path} | None`; JSON keys `category` and `compare`

- [x] Tests: the row is read; a library is always Helpers; a missing or unknown category falls back to Tools and is reported; `| **Compare** | [before](before.png), [after](after.png) |` is read without the files on disk and never becomes the screenshot
- [x] Run `python tools/patcher/test_catalog.py`: fails, then implement, then passes
- [x] Add the row to all 42 mods from the spec's table. `lint_mods.py` prints "All READMEs follow the pattern."

### Task 2: Server

**Files:** `tools/patcher/webui.py`, `smoke_test.py`, new `test_webui.py`, `ui/fonts`

**Produces:** serves `/rules.js` and `/schibsted-grotesk.woff2`; `App.remove` clears the saved tab width

- [x] Test with a made-up Vivaldi: apply with tab width 300, remove, then `selection.stretchTabs` is `False`
- [x] Smoke test: every page file answers 200 with the right type, and every mod has a category

### Task 3: Selection rules

**Files:** new `tools/patcher/ui/rules.js`, new `tools/patcher/test_rules.mjs`

**Produces:** `Rules(mods)` with `closure`, `neededBy`, `start(inst)`, `baseline(inst)`, `ensureOwn`, `useShared`, `toggle`, `allOff`, `setVariant`, `variantOf`, `changes`, `stateOf`, `review`; plus `tabWidth(v)` and `matches(text, query)`

- [x] One test per rule in the spec's Profiles, Mods and Applying lists, plus Review Focus 1 to 3
- [x] `node --test tools/patcher/test_rules.mjs` passes

### Task 4: The page

**Files:** `tools/patcher/ui/index.html`, `style.css`, `app.js`, `markdown.js`

**Consumes:** Task 1's JSON keys, Task 2's files, Task 3's `Rules`

- [x] `splitReadme(md) -> {main, rest}` with tests: `rest` gets Install, Test, How it works, For mod authors, Why, API, Changes and Versions
- [x] Build every line of the spec's checklist
- [x] Check behaviour in jsdom against a made-up Vivaldi: every state in the prototype, and keyboard focus
- [ ] Look at it in a real browser: light, dark and narrow

### Task 5: Compare pictures

**Files:** `dev/screenshots/capture.mjs` and its README, `mods/*/*/before.png`, `after.png`, README rows

- [x] `capture.mjs` also writes `<id>-before.png` and `<id>-after.png`, and `--install` copies them
- [x] First set cropped from the existing screenshots

### Task 6: CI and docs

**Files:** `.github/workflows/test-installer.yml`, root `README.md`, `docs/getting-started/install-mods.md`, `css-mods.md`, tab-width README, `tools/patcher/README.md`, `docs/images/installer-*`

- [ ] New pictures of the page for `docs/images/` (same file names)
- [x] CI runs the three new test files
- [x] No doc mentions Features, Look tweaks, "More →" or Read more as page labels
- [x] Full check: lint, py_compile, smoke test, all tests
