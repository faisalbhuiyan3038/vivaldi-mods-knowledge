"""Discover the repo's mods from their folders and READMEs. No manifest file.

A mod is a folder `mods/js/<id>/` or `mods/css/<id>/` with a README.md:

  # Name                       -> name ("(library)" at the end marks a library)
  first paragraph              -> description
  | **Tested on** | ... |      -> tested
  | **Requires** | [x](../x/README.md) ... |   (or **Needs**) -> required mods;
      links after the word "optional", or followed by "(optional)", are optional
  | **Optional** | ... |       -> optional mods
  | **Conflicts** | ... |      -> mods that can't be on at the same time
  | **Category** | Tabs |      -> where the page lists it, one of CATEGORIES
                                (libraries need none: they go under Helpers)
  | **Compare** | [before](before.png), [after](after.png) |  -> before/after pictures
  first ![](image) / screenshot.* -> screenshot

Files: every .js/.css directly in the folder. `picture-in-picture.js` replaces
Vivaldi's own PiP script. A CSS-only folder with several .css files offers them
as variants: you pick one.
"""

import re
from pathlib import Path

REPO = Path(__file__).resolve().parents[2]
KINDS = ("js", "css")
IMAGE_EXT = (".png", ".jpg", ".jpeg", ".gif", ".webp")
PIP_FILE = "picture-in-picture.js"
# The page lists mods under these, in this order, then the libraries under HELPERS.
CATEGORIES = ("Tabs", "Workspaces", "Look", "Pages and media", "Bars and panels", "Tools")
HELPERS = "Helpers"

ROW_RE = re.compile(r"^\|\s*\*\*(.+?)\*\*\s*\|\s*(.*?)\s*\|\s*$")
LINK_RE = re.compile(r"\[([^\]]*)\]\(([^)\s]+)\)")
MOD_LINK_RE = re.compile(r"^\.\./([a-z0-9-]+)/README\.md(#.*)?$")
IMAGE_RE = re.compile(r"!\[([^\]]*)\]\(([^)\s]+)\)")


def strip_md(text):
    text = IMAGE_RE.sub("", text)
    text = LINK_RE.sub(r"\1", text)
    text = re.sub(r"\*\*|__|`", "", text)
    text = re.sub(r"(?<![\w*])\*(?=\S)(.+?)(?<=\S)\*(?![\w*])", r"\1", text)
    return re.sub(r"\s+", " ", text).strip()


def parse_deps(value, all_optional=False):
    """Split a Requires/Needs cell into (required ids, optional ids)."""
    required, optional = [], []
    for segment in value.split(";"):
        links = [(m, MOD_LINK_RE.match(m.group(2))) for m in LINK_RE.finditer(segment)]
        for m, mod in links:
            if not mod:
                continue
            before = segment[:m.start()].lower()
            after = segment[m.end():].lower()
            is_optional = all_optional or "optional" in before or "(optional)" in after
            (optional if is_optional else required).append(mod.group(1))
    return required, optional


def mod_links(value):
    return [mod.group(1) for m in LINK_RE.finditer(value)
            if (mod := MOD_LINK_RE.match(m.group(2)))]


class Mod:
    def __init__(self, kind, folder):
        self.kind = kind
        self.id = folder.name
        self.folder = folder
        self.readme = folder / "README.md"
        self.name = self.id
        self.description = ""
        self.tested = ""
        self.type = ""
        self.author = ""
        self.author_url = ""
        self.needs_text = ""
        self.library = False
        self.requires = []
        self.optional = []
        self.conflicts = []
        self.category = "Tools"
        self.screenshot = None
        self.compare = None    # {"before": path, "after": path}
        self.files = []        # [(file name, slot)]  slot: css | js | pip
        self.variants = []     # CSS-only folders with several files: pick one
        self.default_variant = None
        self.problems = []
        self._load()

    # ---- parsing
    def _load(self):
        text = self.readme.read_text(encoding="utf-8") if self.readme.is_file() else ""
        if not text:
            self.problems.append("no README.md")
        lines = text.splitlines()

        h1 = next((l[2:].strip() for l in lines if l.startswith("# ")), None)
        if h1 is None:
            self.problems.append("no '# Title' line")
        else:
            self.library = h1.lower().endswith("(library)")
            self.name = re.sub(r"\s*\(library\)\s*$", "", h1, flags=re.I)

        self.description = self._first_paragraph(lines)
        if not self.description:
            self.problems.append("no description paragraph under the title")

        needs, category = [], ""
        for line in lines:
            m = ROW_RE.match(line)
            if not m:
                continue
            label, value = m.group(1).strip().lower(), m.group(2)
            if label == "tested on":
                self.tested = strip_md(value)
            elif label == "type":
                self.type = strip_md(value)
            elif label == "author":
                self.author = strip_md(value)
                links = [m.group(2) for m in LINK_RE.finditer(value)]
                self.author_url = links[0] if len(links) == 1 and links[0].startswith("https://") else ""
            elif label in ("requires", "needs", "optional"):
                req, opt = parse_deps(value, all_optional=(label == "optional"))
                self.requires += req
                self.optional += opt
                needs.append(strip_md(value) if label != "optional" else "Optional: " + strip_md(value))
            elif label == "conflicts":
                self.conflicts += mod_links(value)
            elif label == "category":
                category = strip_md(value)
            elif label == "compare":
                self._read_compare(value)
        if self.library:
            self.category = HELPERS
        else:
            known = next((c for c in CATEGORIES if c.lower() == category.lower()), None)
            if known:
                self.category = known
            else:
                what = f"'{category}' is not a category" if category else "no **Category** row"
                self.problems.append(f"{what}; use one of: {', '.join(CATEGORIES)}")
        self.needs_text = " · ".join(needs)
        self.requires = list(dict.fromkeys(r for r in self.requires if r != self.id))
        self.optional = [o for o in dict.fromkeys(self.optional)
                         if o != self.id and o not in self.requires]

        # The installer's download leaves pictures out (.gitattributes export-ignore) and the page
        # loads them from GitHub, so a picture the README names counts even when it isn't on disk.
        for m in IMAGE_RE.finditer(text):
            src = m.group(2)
            if src.startswith(("http:", "https:")):
                continue
            path = (self.folder / src).resolve()
            if path.is_file() or (path.suffix.lower() in IMAGE_EXT and self.folder.resolve() in path.parents):
                self.screenshot = path
                break
        if self.screenshot is None:
            shots = sorted(p for p in self.folder.glob("screenshot.*") if p.suffix.lower() in IMAGE_EXT)
            if shots:
                self.screenshot = shots[0].resolve()

        files = sorted((p for p in self.folder.iterdir()
                        if p.is_file() and p.suffix.lower() in (".js", ".css")),
                       key=lambda p: p.name.lower())
        for p in files:
            if p.name == PIP_FILE:
                slot = "pip"
            else:
                slot = p.suffix.lower()[1:]
            self.files.append((p.name, slot))
        if not self.files:
            self.problems.append("no .js or .css files")

        if self.kind == "css" and len(self.files) > 1:
            self.variants = [name for name, _ in self.files]
            self.default_variant = self._pick_default_variant(text)

    def _read_compare(self, value):
        """The pictures may not be on disk (the installer's download leaves them out), so the README's word counts."""
        found = {}
        for m in LINK_RE.finditer(value):
            path = (self.folder / m.group(2)).resolve()
            if path.suffix.lower() in IMAGE_EXT and self.folder.resolve() in path.parents:
                found[path.stem.lower()] = path
        if "before" in found and "after" in found:
            self.compare = {"before": found["before"], "after": found["after"]}
        else:
            self.problems.append("the **Compare** row needs links to before.png and after.png")

    @staticmethod
    def _first_paragraph(lines):
        para, started = [], False
        for line in lines:
            s = line.strip()
            if not started:
                if s.startswith("# "):
                    started = True
                continue
            if not s:
                if para:
                    break
                continue
            if s.startswith(("|", "#", "!", "```", ">")):
                if para:
                    break
                continue
            if s.startswith(("- ", "* ")) and not para:
                break
            para.append(s)
        return strip_md(" ".join(para))

    def variant_labels(self):
        stems = [Path(v).stem for v in self.variants]
        prefix = stems[0]
        for s in stems[1:]:
            while not s.startswith(prefix):
                prefix = prefix[:-1]
        labels = {}
        for v, s in zip(self.variants, stems):
            label = s[len(prefix):].strip("-_ ")
            label = re.sub(r"(?<=[a-z])(?=[A-Z])", " ", label).replace("-", " ").strip()
            labels[v] = label[:1].upper() + label[1:] if label else "Original"
        return labels

    def _pick_default_variant(self, text):
        labels = self.variant_labels()
        best, best_pos = None, None
        for v, label in labels.items():
            for needle in (f"`{v}`", f"`{label}`"):
                pos = text.find(needle)
                if pos != -1 and (best_pos is None or pos < best_pos):
                    best, best_pos = v, pos
        if best:
            return best
        originals = [v for v, l in labels.items() if l == "Original"]
        return originals[0] if originals else self.variants[0]

    # ---- install helpers
    def files_for(self, variant=None):
        """[(source path, slot)] to install for this mod."""
        if self.variants:
            chosen = variant if variant in self.variants else self.default_variant
            return [(self.folder / chosen, "css")]
        return [(self.folder / name, slot) for name, slot in self.files]

    def to_json(self, repo=REPO):
        def rel(p):
            return p.relative_to(repo).as_posix() if p else None
        return {
            "id": self.id, "kind": self.kind, "name": self.name, "description": self.description,
            "tested": self.tested, "type": self.type, "author": self.author, "authorUrl": self.author_url,
            "library": self.library, "category": self.category, "needs": self.needs_text,
            "requires": self.requires, "optional": self.optional, "conflicts": self.conflicts,
            "screenshot": rel(self.screenshot),
            "compare": {k: rel(p) for k, p in self.compare.items()} if self.compare else None,
            "readme": rel(self.readme),
            "files": [n for n, _ in self.files],
            "variants": [{"file": v, "label": l} for v, l in self.variant_labels().items()] if self.variants else [],
            "defaultVariant": self.default_variant,
            # Replaces one of Vivaldi's own files, so it can't be limited to some profiles.
            "global": any(slot == "pip" for _, slot in self.files),
        }


class Catalog:
    def __init__(self, repo=REPO):
        self.repo = Path(repo)
        self.mods = {}
        for kind in KINDS:
            base = self.repo / "mods" / kind
            if not base.is_dir():
                continue
            for folder in sorted(p for p in base.iterdir() if p.is_dir()):
                mod = Mod(kind, folder)
                if mod.id in self.mods:
                    mod.problems.append(f"id clashes with mods/{self.mods[mod.id].kind}/{mod.id}")
                    continue
                self.mods[mod.id] = mod
        # Conflicts work both ways.
        for mod in self.mods.values():
            for other in mod.conflicts:
                if other in self.mods and mod.id not in self.mods[other].conflicts:
                    self.mods[other].conflicts.append(mod.id)

    def __getitem__(self, mod_id):
        return self.mods[mod_id]

    def __contains__(self, mod_id):
        return mod_id in self.mods

    def problems(self):
        """README pattern problems, as 'id: message' lines."""
        out = []
        for mod in self.mods.values():
            out += [f"{mod.id}: {p}" for p in mod.problems]
            for dep in mod.requires + mod.optional + mod.conflicts:
                if dep not in self.mods:
                    out.append(f"{mod.id}: links to '{dep}', which isn't a mod folder under mods/js or mods/css")
        try:
            self.order(self.mods)
        except ValueError as e:
            out.append(str(e))
        return out

    def resolve(self, selected):
        """The selected ids plus everything they require, in load order."""
        wanted, stack = set(), list(selected)
        while stack:
            mod_id = stack.pop()
            if mod_id in wanted or mod_id not in self.mods:
                continue
            wanted.add(mod_id)
            stack += self.mods[mod_id].requires
        return self.order(wanted)

    def order(self, ids):
        """Topological order: a mod's requirements (and optional extras) load before it.
        Ties: libraries first, then by id."""
        ids = set(ids)
        done, out, visiting = set(), [], []

        def key(mod_id):
            return (not self.mods[mod_id].library, mod_id)

        def visit(mod_id):
            if mod_id in done:
                return
            if mod_id in visiting:
                cycle = visiting[visiting.index(mod_id):] + [mod_id]
                raise ValueError("dependency cycle: " + " -> ".join(cycle))
            visiting.append(mod_id)
            mod = self.mods[mod_id]
            for dep in sorted((d for d in mod.requires + mod.optional if d in ids and d in self.mods), key=key):
                visit(dep)
            visiting.pop()
            done.add(mod_id)
            out.append(mod_id)

        for mod_id in sorted((i for i in ids if i in self.mods), key=key):
            visit(mod_id)
        return out

    def to_json(self):
        return [m.to_json(self.repo) for m in self.mods.values()]


def parse_selection(text):
    """'tab-shelf,tab-throbbers:TabThrobberChrome.css' -> (ids, {id: variant})."""
    ids, variants = [], {}
    for item in filter(None, (s.strip() for s in text.split(","))):
        mod_id, _, variant = item.partition(":")
        ids.append(mod_id.strip())
        if variant:
            variants[mod_id.strip()] = variant.strip()
    return ids, variants
