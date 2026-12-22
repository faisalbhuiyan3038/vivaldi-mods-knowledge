#!/usr/bin/env python3
"""Check that every mod's README follows the pattern the installer reads.

    python tools/patcher/lint_mods.py

There is no manifest: the installer (the `ui` page and `patch --select`) learns each
mod's name, description and dependencies from its folder and README. This script
catches the slips that would make it guess wrong. Exit code 1 if anything is wrong.

What it checks, for every folder under mods/js and mods/css:
  - a `# Title` line and a description paragraph right under it
  - at least one .js or .css file in the folder
  - every link in **Requires** / **Needs** / **Optional** / **Conflicts** points to a
    real mod folder (`../<id>/README.md`), and no dependency loops
  - a mod named in those rows is linked, not just written as text
  - a **Category** row with one of the page's categories (libraries need none)
  - images the README shows or compares exist
  - two mods don't ship a file with the same name (they couldn't be on together)
  - mods/README.md lists the mod, under the same category as the installer page
"""

import re
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))

from catalog import IMAGE_RE, LINK_RE, REPO, ROW_RE, Catalog  # noqa: E402

DEP_LABELS = ("requires", "needs", "optional", "conflicts")


def unlinked_mentions(mod, catalog):
    """Mods named in a dependency row as plain text instead of a link."""
    out = []
    text = mod.readme.read_text(encoding="utf-8") if mod.readme.is_file() else ""
    for line in text.splitlines():
        m = ROW_RE.match(line)
        if not m or m.group(1).strip().lower() not in DEP_LABELS:
            continue
        plain = LINK_RE.sub(" ", m.group(2))          # drop the linked parts
        plain = re.sub(r"`[^`]*`", " ", plain)       # and code (file names)
        for other in catalog.mods.values():
            if other.id == mod.id:
                continue
            for word in {other.id, other.name}:
                if len(word) > 3 and re.search(rf"(?<![\w-]){re.escape(word)}(?![\w-])", plain):
                    out.append(f"{mod.id}: names '{word}' in its {m.group(1)} row without a link "
                               f"([{other.name}](../{other.id}/README.md))")
                    break
    return out


def missing_images(mod):
    out = []
    text = mod.readme.read_text(encoding="utf-8") if mod.readme.is_file() else ""
    for m in IMAGE_RE.finditer(text):
        src = m.group(2).split("#")[0]
        if src.startswith(("http:", "https:", "data:")):
            continue
        if not (mod.folder / src).is_file():
            out.append(f"{mod.id}: README shows {src}, which doesn't exist")
    for path in (mod.compare or {}).values():
        if not path.is_file():
            out.append(f"{mod.id}: the Compare row links {path.name}, which doesn't exist")
    return out


def file_clashes(catalog):
    owners, out = {}, []
    for mod in catalog.mods.values():
        for name, slot in mod.files:
            key = (slot, name.lower())
            if key in owners and owners[key] != mod.id:
                out.append(f"{mod.id}: {name} has the same name as a file in {owners[key]}; "
                           "rename one so both mods can be on at once")
            owners.setdefault(key, mod.id)
    return out


def mod_list_problems(catalog):
    """Mods missing from mods/README.md, or listed under another category than the installer's."""
    readme = catalog.repo / "mods" / "README.md"
    if not readme.is_file():
        return ["mods/README.md is missing"]
    listed, heading = {}, ""
    for line in readme.read_text(encoding="utf-8").splitlines():
        if line.startswith("## "):
            heading = line[3:].strip()
        elif line.startswith("|"):
            for m in LINK_RE.finditer(line):
                listed.setdefault(m.group(2), []).append(heading)
    out = []
    for mod in catalog.mods.values():
        link = f"{mod.kind}/{mod.id}/README.md"
        headings = listed.get(link)
        if not headings:
            out.append(f"{mod.id}: no row in mods/README.md (link {link})")
        elif headings != [mod.category]:
            out.append(f"{mod.id}: mods/README.md lists it under {', '.join(headings)}; "
                       f"it belongs once, under {mod.category}")
    return out


def lint(repo=REPO):
    catalog = Catalog(repo)
    problems = list(catalog.problems())
    for mod in catalog.mods.values():
        problems += unlinked_mentions(mod, catalog)
        problems += missing_images(mod)
    problems += file_clashes(catalog)
    problems += mod_list_problems(catalog)
    return catalog, problems


def main():
    catalog, problems = lint()
    libs = sum(m.library for m in catalog.mods.values())
    print(f"{len(catalog.mods)} mods found ({libs} libraries).")
    if not problems:
        print("All READMEs follow the pattern.")
        return 0
    print(f"\n{len(problems)} problem(s):")
    for p in problems:
        print(f"  - {p}")
    print("\nSee CONTRIBUTING.md, 'How the installer reads your README'.")
    return 1


if __name__ == "__main__":
    sys.exit(main())
