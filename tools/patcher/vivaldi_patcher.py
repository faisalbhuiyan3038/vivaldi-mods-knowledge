#!/usr/bin/env python3
"""
Vivaldi one-shot mod patcher.

Patches a Vivaldi version folder once with the CSS/JS mods found in ./css and
./js (or a custom mods dir). No hooks, no background process: run it after an
update to re-apply, run `unpatch` to revert.

    python vivaldi_patcher.py            interactive menu
    python vivaldi_patcher.py patch      apply mods
    python vivaldi_patcher.py unpatch    revert to stock
    python vivaldi_patcher.py order      reorder / enable / disable mods
    python vivaldi_patcher.py status     show what is patched
    python vivaldi_patcher.py ui         browse and install mods in your web browser
    python vivaldi_patcher.py list       list the repo's mods (install with patch --select a,b)

Vivaldi is found on its own (installed, standalone or custom folder, on Windows,
macOS and Linux). Use --vivaldi to point at a specific one.

If <mods dir>/picture-in-picture/picture-in-picture.js exists, `patch` also
replaces Vivaldi's own components/picture-in-picture/picture-in-picture.js with
it (original kept as a .vmp-orig backup). Remove the file to go back to stock.
"""

# ============================ USER CONFIG ===================================
# Vivaldi to patch: vivaldi.exe, its Application folder, a standalone folder,
# Vivaldi.app or /opt/vivaldi. None = find it automatically.
VIVALDI_EXE = None

# Folder containing the `css` and `js` mod folders. None = next to this script.
MODS_DIR = None

# Built-in mod: Vivaldi's max tab width (patches bundle.js). False = Vivaldi's 180 px, True = tabs fill
# the tab bar (5200 px), or a number of px. --tab-width / --stretch-tabs / --no-stretch-tabs override it.
STRETCH_TABS = False

# JS mods run once this selector exists in the Vivaldi UI, after this delay.
UI_READY_SELECTOR = "#browser"
INIT_DELAY_MS = 60
# ============================================================================

import argparse
import json
import os
import re
import shutil
import sys
from pathlib import Path

# The embeddable Python on Windows doesn't put the script's folder on sys.path.
sys.path.insert(0, str(Path(__file__).resolve().parent))

import locate  # noqa: E402
from catalog import Catalog, parse_selection  # noqa: E402

BUNDLE_CSS = "vivaldi-mods.css"
BUNDLE_JS = "vivaldi-mods.js"
BACKUP_SUFFIX = ".vmp-orig"
ORDER_FILE = "order.txt"
PIP_DIR = "picture-in-picture"
PIP_JS = "picture-in-picture.js"

MARK_BEGIN = "<!-- vivaldi-patcher:begin -->"
MARK_END = "<!-- vivaldi-patcher:end -->"
HOOK_BLOCK = f'{MARK_BEGIN}<script src="{BUNDLE_JS}"></script>{MARK_END}'
HOOK_INSERT = f"  {HOOK_BLOCK}\n"
HOOK_RE = re.compile(re.escape(MARK_BEGIN) + r".*?" + re.escape(MARK_END) + r"[ \t]*\r?\n?", re.S)

# Legacy Rust interceptor markers (reported only, never touched).
LEGACY_HOOK_ID = "inject_bundle.js"
IFEO_KEY = r"SOFTWARE\Microsoft\Windows NT\CurrentVersion\Image File Execution Options\vivaldi.exe"

# Same as src/bundle_patcher.rs: (?<![-+!<>=*/%&^|?])=180(?=[;,].{0,1000}isDraggingPinnedTab)
TAB_WIDTH_OLD = b"=180"
TAB_WIDTH_NEW = b"=5200"
TAB_WIDTH_FILL = 5200          # "stretch tabs": wider than any tab bar, so tabs fill it
TAB_WIDTH_MIN, TAB_WIDTH_MAX = 100, 9999
TAB_WIDTH_RE = re.compile(rb"(?<![-+!<>=*/%&^|?])=180(?=[;,].{0,1000}isDraggingPinnedTab)", re.S)
TAB_WIDTH_PATCHED_RE = re.compile(rb"(?<![-+!<>=*/%&^|?])=5200(?=[;,].{0,1000}isDraggingPinnedTab)", re.S)


def tab_width_value(value):
    """The max tab width to patch in, or None for stock. Accepts False/None (off), True (fill: 5200) or px."""
    if value is None or value is False:
        return None
    if value is True:
        return TAB_WIDTH_FILL
    try:
        px = int(value)
    except (TypeError, ValueError):
        return None
    if px <= 0:
        return None
    return max(TAB_WIDTH_MIN, min(TAB_WIDTH_MAX, px))


def width_re(px):
    """The patched max-width assignment for one value, anchored like the stock pattern."""
    return re.compile(rb"(?<![-+!<>=*/%&^|?])=" + str(px).encode() + rb"(?=[;,].{0,1000}isDraggingPinnedTab)", re.S)


class PatchError(Exception):
    pass


# ---------------------------------------------------------------- utilities

def info(msg=""):
    print(msg)


def warn(msg):
    print(f"  ! {msg}")


def read_text(path):
    with open(path, "r", encoding="utf-8", newline="") as f:
        return f.read()


def write_text_atomic(path, content):
    tmp = path.with_name(path.name + ".tmp")
    with open(tmp, "w", encoding="utf-8", newline="") as f:
        f.write(content)
    os.replace(tmp, path)


def write_bytes_atomic(path, data):
    tmp = path.with_name(path.name + ".tmp")
    tmp.write_bytes(data)
    os.replace(tmp, path)


def ask(prompt):
    try:
        return input(prompt).strip()
    except EOFError:
        return ""


# ---------------------------------------------------------------- discovery

class Target:
    def __init__(self, resources, version):
        self.version = version
        self.resources = Path(resources)
        self.window_html = self.resources / "window.html"
        self.bundle_js = self.resources / "bundle.js"
        self.pip_js = self.resources / "components" / PIP_DIR / PIP_JS

    def backup_of(self, path):
        return path.with_name(path.name + BACKUP_SUFFIX)

    def is_patched(self):
        try:
            return MARK_BEGIN in read_text(self.window_html)
        except OSError:
            return False

    def has_legacy_hook(self):
        try:
            return LEGACY_HOOK_ID in read_text(self.window_html)
        except OSError:
            return False

    def stretch_tabs_state(self):
        if not self.bundle_js.is_file():
            return "bundle.js missing"
        data = self.bundle_js.read_bytes()
        if TAB_WIDTH_RE.search(data):
            return "off"
        backup = self.backup_of(self.bundle_js)
        if backup.is_file():
            stock = backup.read_bytes()
            m = TAB_WIDTH_RE.search(stock)
            if m:
                tail = data[m.start():m.start() + 12]
                n = re.match(rb"=(\d+)", tail)
                if n:
                    return f"on ({int(n.group(1))} px)"
        if TAB_WIDTH_PATCHED_RE.search(data):
            return f"on ({TAB_WIDTH_FILL} px)"
        return "pattern not found"

    def pip_state(self, mod_file):
        if not self.pip_js.is_file():
            return "picture-in-picture.js missing"
        if not self.backup_of(self.pip_js).is_file():
            return "stock"
        if mod_file.is_file() and self.pip_js.read_bytes() == mod_file.read_bytes():
            return "replaced"
        return "replaced (differs from mod file, re-patch to update)"


def find_targets(location):
    if location is None:
        raise PatchError("Vivaldi not found. Pass --vivaldi with the path to vivaldi.exe, "
                         "its folder, Vivaldi.app or /opt/vivaldi.")
    targets = [Target(res, ver) for res, ver in locate.resource_dirs(location)]
    if not targets:
        reason = locate.unsupported_reason(location)
        raise PatchError(reason or f"No Vivaldi UI folder (resources/vivaldi/window.html) found in {location}")
    return targets


def choose_target(targets, wanted_version, action, assume_yes=False):
    if wanted_version:
        for t in targets:
            if t.version == wanted_version:
                return t
        raise PatchError(f"Version {wanted_version} not found. Available: "
                         + ", ".join(t.version for t in targets))
    if len(targets) == 1 or assume_yes:
        return targets[0]

    info(f"\nMultiple Vivaldi versions found (an update is probably pending). Which one to {action}?")
    for i, t in enumerate(targets, 1):
        tags = ["newest"] if i == 1 else []
        tags.append("patched" if t.is_patched() else "not patched")
        info(f"  {i}. {t.version}  ({', '.join(tags)})")
    while True:
        choice = ask(f"Select [1-{len(targets)}, Enter = 1, q = cancel]: ")
        if choice == "":
            return targets[0]
        if choice.lower() == "q":
            raise PatchError("Cancelled.")
        if choice.isdigit() and 1 <= int(choice) <= len(targets):
            return targets[int(choice) - 1]
        info("  Invalid choice.")


# ---------------------------------------------------------------- mod ordering

class ModList:
    """One mods folder (css or js) and its order.txt."""

    def __init__(self, folder, ext):
        self.folder = folder
        self.ext = ext
        self.order_file = folder / ORDER_FILE
        self.entries = []  # list of [name, enabled]

    def load(self):
        """Read order.txt and reconcile it with the files on disk."""
        self.folder.mkdir(parents=True, exist_ok=True)
        on_disk = {p.name for p in self.folder.iterdir()
                   if p.is_file() and p.suffix.lower() == self.ext}

        listed = []
        seen = set()
        if self.order_file.is_file():
            for raw in read_text(self.order_file).splitlines():
                line = raw.strip()
                if not line:
                    continue
                enabled = not line.startswith("#")
                name = line.lstrip("#").strip()
                if name in on_disk and name not in seen:
                    listed.append([name, enabled])
                    seen.add(name)

        for name in sorted(on_disk - seen, key=str.lower):
            listed.append([name, True])

        self.entries = listed
        return self

    def save(self):
        lines = [name if enabled else f"# {name}" for name, enabled in self.entries]
        write_text_atomic(self.order_file, "\n".join(lines) + ("\n" if lines else ""))

    def enabled(self):
        return [self.folder / name for name, enabled in self.entries if enabled]


def load_mods(mods_dir):
    css = ModList(mods_dir / "css", ".css").load()
    js = ModList(mods_dir / "js", ".js").load()
    css.save()
    js.save()
    return css, js


# ---------------------------------------------------------------- bundling

def build_css(css_files):
    parts = ["/* [Vivaldi one-shot patcher - compiled stylesheet] */\n"]
    for path in css_files:
        parts.append(f"\n/* === mod: {path.name} === */\n")
        parts.append(read_text(path))
        parts.append("\n")
    return "".join(parts)


def js_string(s):
    return "'" + s.replace("\\", "\\\\").replace("'", "\\'") + "'"


def build_js(js_files, css_count):
    out = [f"""// [Vivaldi one-shot patcher - JavaScript bootstrap]
(function() {{
    'use strict';

    // 1. Inject compiled stylesheet into <head>
    if (!document.getElementById('vivaldi-patcher-css')) {{
        const link = document.createElement('link');
        link.id = 'vivaldi-patcher-css';
        link.rel = 'stylesheet';
        link.href = '{BUNDLE_CSS}';
        (document.head || document.documentElement).appendChild(link);
    }}

    // 2. Run each mod in its own scope so one failure can't break the rest.
    //    window.__vivaldiMods records how each one loaded (read by mod-doctor).
    const loaded = window.__vivaldiMods = [];
    function executeMods() {{
"""]
    line_map = []  # (first line, last line, file name): lets mod-doctor tell which mod an error came from
    for path in js_files:
        name = js_string(path.name)
        out.append(f"""        // --- mod: {path.name} ---
        try {{
            (function() {{
""")
        # LF only, so the line map matches the lines the JS engine reports (it counts CRLF differently).
        code = read_text(path).replace("\r\n", "\n").replace("\r", "\n")
        first = "".join(out).count("\n") + 1
        line_map.append((first, first + code.count("\n"), path.name))
        out.append(f"""{code}
            }})();
            loaded.push({{ name: {name}, ok: true }});
        }} catch (err) {{
            loaded.push({{ name: {name}, ok: false, error: String(err && err.stack || err) }});
            console.error('[vivaldi-patcher] Error in mod ' + {name} + ':', err);
        }}

""")
    out.append(f"""        console.info('[vivaldi-patcher] Loaded {css_count} CSS and {len(js_files)} JS mods.');
    }}

    // 3. Wait for the Vivaldi UI before running DOM mods
    function waitForUI() {{
        if (document.querySelector({js_string(UI_READY_SELECTOR)})) {{
            setTimeout(executeMods, {int(INIT_DELAY_MS)});
        }} else {{
            setTimeout(waitForUI, 200);
        }}
    }}

    if (document.readyState === 'loading') {{
        document.addEventListener('DOMContentLoaded', waitForUI);
    }} else {{
        waitForUI();
    }}
}})();
""")
    lines = ", ".join(f"[{a}, {b}, {js_string(n)}]" for a, b, n in line_map)
    out.append(f"window.__vivaldiModLines = [{lines}];\n")
    return "".join(out)


# ---------------------------------------------------------------- window.html

def inject_hook(html):
    if MARK_BEGIN in html:
        return html
    pos = html.lower().rfind("</body>")
    if pos == -1:
        return html + ("" if html.endswith("\n") else "\n") + HOOK_INSERT
    return html[:pos] + HOOK_INSERT + html[pos:]


def remove_hook(html):
    if HOOK_INSERT in html:
        return html.replace(HOOK_INSERT, "")
    return HOOK_RE.sub("", html)


# ---------------------------------------------------------------- stretch tabs

def apply_stretch_tabs(target, width):
    """Bring bundle.js's max tab width in line with `width` (px, True = fill, None/False = Vivaldi's 180)."""
    width = tab_width_value(width)
    bundle = target.bundle_js
    backup = target.backup_of(bundle)
    if not bundle.is_file():
        if width:
            warn(f"Tab width: bundle.js not found in {target.resources}, skipped.")
        return

    if not width:
        if backup.is_file():
            os.replace(backup, bundle)
            info("  Tab width: restored original bundle.js")
        return

    data = bundle.read_bytes()
    if TAB_WIDTH_RE.search(data):
        stock = data                      # unpatched (also after a Vivaldi update replaced bundle.js)
    elif backup.is_file() and TAB_WIDTH_RE.search(backup.read_bytes()):
        stock = backup.read_bytes()       # patched before: start again from Vivaldi's own file
    elif width_re(width).search(data):
        info(f"  Tab width: already {width} px")
        return
    else:
        warn("Tab width: max tab width pattern not found in bundle.js "
             "(Vivaldi may have changed its code). Skipped.")
        return
    match = TAB_WIDTH_RE.search(stock)
    patched = stock[:match.start()] + b"=" + str(width).encode() + stock[match.end():]
    if patched == data:
        info(f"  Tab width: already {width} px")
        return
    if stock is data:
        backup.write_bytes(data)
    write_bytes_atomic(bundle, patched)
    info(f"  Tab width: max {width} px")


# ---------------------------------------------------------------- picture-in-picture

def apply_pip(target, mod_file):
    """Replace Vivaldi's PiP component script with mod_file, or restore stock if mod_file is None."""
    dest = target.pip_js
    backup = target.backup_of(dest)

    if mod_file is None:
        if backup.is_file():
            os.replace(backup, dest)
            info("  Picture-in-picture: restored original picture-in-picture.js")
        return

    if not dest.is_file():
        warn(f"Picture-in-picture: {dest} not found "
             "(Vivaldi may have moved it). Skipped.")
        return
    if not backup.is_file():
        # No backup yet, so the current file is Vivaldi's original.
        backup.write_bytes(dest.read_bytes())
    write_bytes_atomic(dest, mod_file.read_bytes())
    info(f"  Picture-in-picture: replaced with {mod_file}")


# ---------------------------------------------------------------- actions

def do_patch(ctx):
    target = choose_target(find_targets(ctx.location), ctx.version, "patch", ctx.assume_yes)
    css, js = load_mods(ctx.mods_dir)
    css_files, js_files = css.enabled(), js.enabled()
    pip_file = ctx.pip_file if ctx.pip_file.is_file() else None

    info(f"\nPatching Vivaldi {target.version}")
    info(f"  Mods folder: {ctx.mods_dir}")
    print_mod_lists(css, js, indent="  ")
    info(f"  Picture-in-picture: {pip_file or '(none)'}")
    if not css_files and not js_files and not tab_width_value(ctx.stretch_tabs) and not pip_file:
        warn("No enabled mods. Bundles will be empty.")

    write_text_atomic(target.resources / BUNDLE_CSS, build_css(css_files))
    write_text_atomic(target.resources / BUNDLE_JS, build_js(js_files, len(css_files)))

    html_path = target.window_html
    html = read_text(html_path)
    backup = target.backup_of(html_path)
    if MARK_BEGIN not in html:
        # Unpatched file is the pristine baseline, so (re)take the backup now.
        with open(backup, "w", encoding="utf-8", newline="") as f:
            f.write(html)
        write_text_atomic(html_path, inject_hook(html))
        info("  window.html: hook added")
    else:
        info("  window.html: hook already present, bundles rebuilt")

    apply_stretch_tabs(target, ctx.stretch_tabs)
    apply_pip(target, pip_file)

    if target.has_legacy_hook():
        warn("window.html also contains the old Rust interceptor hook (inject_bundle.js). "
             "Mods may load twice. Run `interceptor unpatch` to remove it.")
    info(f"\nDone. {len(css_files)} CSS + {len(js_files)} JS mods applied to {target.version}.")
    if vivaldi_running(ctx):
        info("Vivaldi is running: restart it to see the changes.")
    return {"version": target.version, "css": len(css_files), "js": len(js_files)}


def do_unpatch(ctx):
    target = choose_target(find_targets(ctx.location), ctx.version, "unpatch", ctx.assume_yes)
    info(f"\nUnpatching Vivaldi {target.version}")

    html_path = target.window_html
    backup = target.backup_of(html_path)
    html = read_text(html_path)
    if MARK_BEGIN in html:
        cleaned = remove_hook(html)
        if MARK_BEGIN in cleaned:
            if not backup.is_file():
                raise PatchError("Could not remove the hook from window.html and no backup exists.")
            os.replace(backup, html_path)
            info("  window.html: restored from backup")
        else:
            write_text_atomic(html_path, cleaned)
            info("  window.html: hook removed")
    else:
        info("  window.html: not patched")
    if backup.is_file():
        backup.unlink()

    for name in (BUNDLE_CSS, BUNDLE_JS):
        p = target.resources / name
        if p.is_file():
            p.unlink()
            info(f"  removed {name}")

    apply_stretch_tabs(target, None)
    apply_pip(target, None)
    info(f"\nDone. Vivaldi {target.version} is back to stock.")
    if vivaldi_running(ctx):
        info("Vivaldi is running: restart it to see the changes.")


def print_mod_lists(css, js, indent=""):
    for label, mods in (("CSS", css), ("JS", js)):
        if not mods.entries:
            info(f"{indent}{label}: (none)")
            continue
        info(f"{indent}{label}:")
        for i, (name, enabled) in enumerate(mods.entries, 1):
            info(f"{indent}  {i:2}. {'' if enabled else '[off] '}{name}")


def do_status(ctx):
    info(f"Vivaldi     : {ctx.location}")
    info(f"Mods folder : {ctx.mods_dir}")
    width = tab_width_value(ctx.stretch_tabs)
    info(f"Tab width   : {f'max {width} px' if width else 'Vivaldi default (180 px)'}")
    info(f"PiP mod     : {ctx.pip_file if ctx.pip_file.is_file() else '(none)'}")
    info("")
    for t in find_targets(ctx.location):
        line = f"  {t.version}: {'PATCHED' if t.is_patched() else 'not patched'}"
        line += f", tab width {t.stretch_tabs_state()}"
        line += f", PiP {t.pip_state(ctx.pip_file)}"
        if t.has_legacy_hook():
            line += ", OLD RUST HOOK PRESENT"
        info(line)
    info("")
    css, js = load_mods(ctx.mods_dir)
    print_mod_lists(css, js)
    check_legacy(ctx)


def do_order(ctx):
    css, js = load_mods(ctx.mods_dir)
    changed = False
    while True:
        info("\nReorder which list?  1. CSS   2. JS   q. done")
        choice = ask("> ").lower()
        if choice in ("q", ""):
            break
        mods = {"1": css, "2": js}.get(choice)
        if mods is None:
            continue
        changed |= edit_order(mods, "CSS" if mods is css else "JS")

    if changed and ask("\nRe-patch Vivaldi now with the new order? [y/N] ").lower() == "y":
        do_patch(ctx)


def edit_order(mods, label):
    """Interactive editor for one ModList. Returns True if saved."""
    original = [e[:] for e in mods.entries]
    while True:
        info(f"\n{label} mods (top loads first):")
        if not mods.entries:
            info(f"  (no {mods.ext} files in {mods.folder})")
            return False
        for i, (name, enabled) in enumerate(mods.entries, 1):
            info(f"  {i:2}. {'' if enabled else '[off] '}{name}")
        info("Commands: m <n> <pos> = move,  t <n> = toggle on/off,  s = save,  q = back without saving")
        parts = ask("> ").split()
        if not parts:
            continue
        cmd, args = parts[0].lower(), parts[1:]
        n = len(mods.entries)
        try:
            nums = [int(a) for a in args]
        except ValueError:
            info("  Numbers please.")
            continue
        if cmd == "m" and len(nums) == 2 and all(1 <= x <= n for x in nums):
            entry = mods.entries.pop(nums[0] - 1)
            mods.entries.insert(nums[1] - 1, entry)
        elif cmd == "t" and len(nums) == 1 and 1 <= nums[0] <= n:
            mods.entries[nums[0] - 1][1] = not mods.entries[nums[0] - 1][1]
        elif cmd == "s":
            mods.save()
            info(f"  Saved {mods.order_file}")
            return True
        elif cmd == "q":
            mods.entries = original
            return False
        else:
            info("  Invalid command.")


# ---------------------------------------------------------------- environment checks

def vivaldi_running(ctx):
    return locate.vivaldi_running(ctx.location)


def admin_hint():
    if os.name == "nt":
        return ("Close Vivaldi and try again. If Vivaldi is installed under Program Files, "
                "run this from an Administrator terminal.")
    if sys.platform == "darwin":
        return (MAC_APP_MANAGEMENT_HINT + " If Vivaldi.app belongs to another user, "
                "run the same command again with sudo in front.")
    return "Vivaldi's folder belongs to the system: run the same command again with sudo in front."


MAC_APP_MANAGEMENT_HINT = ("macOS may block changes to apps: open System Settings > Privacy & Security > "
                           "App Management, switch on your terminal app (Terminal or iTerm), then try again.")


def check_legacy(ctx):
    if os.name == "nt":
        try:
            import winreg
            with winreg.OpenKey(winreg.HKEY_LOCAL_MACHINE, IFEO_KEY) as key:
                debugger, _ = winreg.QueryValueEx(key, "Debugger")
            warn(f"The old IFEO hook is still installed (Debugger = {debugger}).")
            warn("It intercepts every Vivaldi launch and re-patches new installs. "
                 "Remove it with: interceptor uninstall-hook")
        except OSError:
            pass
    if ctx.location and (Path(ctx.location) / "vivaldi_real.exe").exists():
        warn("vivaldi_real.exe (old interceptor hardlink) exists. "
             "`interceptor uninstall-hook` removes it.")


# ---------------------------------------------------------------- picking mods from the repo

MANAGED_FILE = "managed.json"


def read_managed(mods_dir):
    try:
        data = json.loads(read_text(Path(mods_dir) / MANAGED_FILE))
        return data if isinstance(data, dict) else {}
    except (OSError, ValueError):
        return {}


def stage_selection(catalog, selected, variants, mods_dir):
    """Copy the chosen repo mods, plus the mods they require, into mods_dir's css/, js/ and
    picture-in-picture/ folders. Files staged last time but no longer wanted are removed;
    files the user put there by hand are kept (they load after the repo mods).
    Returns the mod ids in load order."""
    unknown = [m for m in selected if m not in catalog]
    if unknown:
        raise PatchError("Unknown mod(s): " + ", ".join(unknown) + ". `list` shows the names.")
    ids = catalog.resolve(selected)
    mods_dir = Path(mods_dir)

    wanted, owner = [], {}
    for mod_id in ids:
        for src, slot in catalog[mod_id].files_for(variants.get(mod_id)):
            rel = f"{PIP_DIR}/{PIP_JS}" if slot == "pip" else f"{slot}/{src.name}"
            if rel in owner:
                raise PatchError(f"{owner[rel]} and {mod_id} both have a file called {rel}; "
                                 "turn one of them off.")
            owner[rel] = mod_id
            wanted.append((rel, src))
    wanted_rels = {rel for rel, _ in wanted}

    for rel in read_managed(mods_dir).get("files", []):
        if rel not in wanted_rels and (mods_dir / rel).is_file():
            (mods_dir / rel).unlink()
    for rel, src in wanted:
        dest = mods_dir / rel
        dest.parent.mkdir(parents=True, exist_ok=True)
        shutil.copyfile(src, dest)

    mods_dir.mkdir(parents=True, exist_ok=True)
    write_text_atomic(mods_dir / MANAGED_FILE, json.dumps({
        "mods": ids,
        "selected": list(selected),
        "variants": {k: v for k, v in variants.items() if k in ids},
        "files": sorted(wanted_rels),
    }, indent=2) + "\n")

    for folder, ext in (("css", ".css"), ("js", ".js")):
        mods = ModList(mods_dir / folder, ext).load()
        managed = [[rel.split("/", 1)[1], True] for rel, _ in wanted if rel.startswith(folder + "/")]
        custom = [e for e in mods.entries if f"{folder}/{e[0]}" not in wanted_rels]
        mods.entries = managed + custom
        mods.save()
    return ids


def do_list(ctx):
    catalog = Catalog()
    for kind in ("js", "css"):
        info(f"\n{kind.upper()} mods:")
        for mod in catalog.mods.values():
            if mod.kind != kind:
                continue
            tag = " (library)" if mod.library else ""
            info(f"  {mod.id}{tag}: {mod.description}")
            if mod.requires:
                info(f"      needs {', '.join(mod.requires)}")
            if mod.variants:
                labels = mod.variant_labels()
                info("      pick one with " + mod.id + ":<file>, e.g. "
                     + f"{mod.id}:{mod.default_variant}  ({', '.join(labels.values())})")
    info("\nInstall: python vivaldi_patcher.py patch --select tab-shelf,tab-heat")


# ---------------------------------------------------------------- entry point

class Context:
    def __init__(self, location=None, mods_dir=None, version=None, stretch_tabs=None, assume_yes=False):
        self.location = Path(location) if location else None
        self.mods_dir = Path(mods_dir) if mods_dir else Path(__file__).resolve().parent
        self.pip_file = self.mods_dir / PIP_DIR / PIP_JS
        self.version = version
        self.stretch_tabs = STRETCH_TABS if stretch_tabs is None else stretch_tabs
        self.assume_yes = assume_yes


def find_location(wanted, assume_yes=False):
    """The Vivaldi location to work on: the one asked for, or the one found."""
    if wanted:
        loc = locate.resolve_location(wanted)
        if loc is None:
            raise PatchError(locate.unsupported_reason(wanted) or f"No Vivaldi found at {wanted}")
        return loc
    installs, unsupported = locate.detect()
    if not installs:
        msg = ("Vivaldi wasn't found. Pass --vivaldi with the path to vivaldi.exe, "
               "its folder, Vivaldi.app or /opt/vivaldi.")
        if unsupported:
            msg += "\n  " + unsupported[0]["unsupported"]
        raise PatchError(msg)
    if len(installs) == 1 or assume_yes:
        return Path(installs[0]["location"])
    info("\nMore than one Vivaldi found. Which one?")
    for i, inst in enumerate(installs, 1):
        running = "  (running)" if inst["running"] else ""
        info(f"  {i}. {inst['label']}: {inst['location']}{running}")
    while True:
        choice = ask(f"Select [1-{len(installs)}, Enter = 1, q = cancel]: ")
        if choice == "":
            return Path(installs[0]["location"])
        if choice.lower() == "q":
            raise PatchError("Cancelled.")
        if choice.isdigit() and 1 <= int(choice) <= len(installs):
            return Path(installs[int(choice) - 1]["location"])
        info("  Invalid choice.")


def menu(ctx):
    actions = {"1": do_patch, "2": do_unpatch, "3": do_order, "4": do_status}
    while True:
        info("\n=== Vivaldi mod patcher ===")
        info(f"Vivaldi: {ctx.location}")
        info("  1. Patch\n  2. Unpatch\n  3. Reorder / toggle mods\n  4. Status\n  q. Quit")
        info("  (To pick mods with a mouse instead, run: python vivaldi_patcher.py ui)")
        choice = ask("> ").lower()
        if choice in ("q", ""):
            return
        action = actions.get(choice)
        if action:
            run(action, ctx)


def run(action, ctx):
    try:
        action(ctx)
        return 0
    except PatchError as e:
        print(f"\nError: {e}")
    except PermissionError as e:
        print(f"\nPermission denied: {e.filename or e}")
        print(admin_hint())
    return 1


def main(argv=None):
    for stream in (sys.stdout, sys.stderr):
        try:
            stream.reconfigure(errors="replace")
        except (AttributeError, ValueError):
            pass

    parser = argparse.ArgumentParser(description="One-shot Vivaldi mod patcher.")
    parser.add_argument("command", nargs="?",
                        choices=["patch", "unpatch", "order", "status", "list", "ui"],
                        help="omit for the interactive menu; `ui` opens the mod browser")
    parser.add_argument("--vivaldi", "--install", dest="vivaldi",
                        help="Vivaldi to patch: vivaldi.exe, its folder, a standalone folder, "
                             "Vivaldi.app or /opt/vivaldi (default: found automatically)")
    parser.add_argument("--mods", help="folder containing css/, js/ and picture-in-picture/ (overrides MODS_DIR)")
    parser.add_argument("--version", help="Vivaldi version folder to use, e.g. 7.5.2.3")
    parser.add_argument("--select", help="with patch: install these repo mods (and what they need) "
                                         "into the mods folder first, e.g. tab-shelf,tab-throbbers:TabThrobberChrome.css")
    parser.add_argument("-y", "--yes", action="store_true",
                        help="never ask: use the newest version and the first Vivaldi found")
    parser.add_argument("--log", help=argparse.SUPPRESS)
    parser.add_argument("--no-browser", action="store_true", help="with ui: print the address, don't open it")
    stretch = parser.add_mutually_exclusive_group()
    stretch.add_argument("--stretch-tabs", dest="stretch_tabs", action="store_true", default=None,
                         help=f"tabs fill the tab bar (max tab width {TAB_WIDTH_FILL} px)")
    stretch.add_argument("--tab-width", dest="stretch_tabs", type=int, metavar="PX",
                         help=f"max tab width in px ({TAB_WIDTH_MIN}-{TAB_WIDTH_MAX}); Vivaldi's own is 180")
    stretch.add_argument("--no-stretch-tabs", dest="stretch_tabs", action="store_false",
                         help="Vivaldi's own max tab width (180 px)")
    args = parser.parse_args(argv)

    if args.log:
        log = open(args.log, "w", encoding="utf-8", errors="replace")
        sys.stdout = sys.stderr = log

    if args.command == "ui":
        import webui
        return webui.serve(open_browser=not args.no_browser)
    if args.command == "list":
        do_list(None)
        return 0

    try:
        location = find_location(args.vivaldi or VIVALDI_EXE, args.yes)
    except PatchError as e:
        print(f"Error: {e}")
        return 1
    ctx = Context(location, args.mods or MODS_DIR, args.version, args.stretch_tabs, args.yes)

    if args.command is None:
        check_legacy(ctx)
        menu(ctx)
        return 0
    if args.command in ("patch", "unpatch"):
        check_legacy(ctx)
    if args.command == "patch" and args.select is not None:
        ids, variants = parse_selection(args.select)
        try:
            staged = stage_selection(Catalog(), ids, variants, ctx.mods_dir)
        except PatchError as e:
            print(f"Error: {e}")
            return 1
        info("Selected: " + (", ".join(staged) or "(none)"))
    commands = {"patch": do_patch, "unpatch": do_unpatch, "order": do_order, "status": do_status}
    return run(commands[args.command], ctx)


if __name__ == "__main__":
    sys.exit(main())
