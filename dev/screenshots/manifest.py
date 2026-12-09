"""Prints, as JSON, the files each mod needs for a screenshot: the mod, its required libraries and optional
extras, in load order (the patcher's own catalog and resolver). Used by capture.mjs."""
import json
import sys
from pathlib import Path

REPO = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(REPO / "tools" / "patcher"))
from catalog import Catalog  # noqa: E402

cat = Catalog(REPO)
out = {}
for mid, m in cat.mods.items():
    files = []
    for dep in cat.resolve([mid] + [o for o in m.optional if o in cat]):
        for src, slot in cat[dep].files_for(None):
            if slot in ("js", "css"):
                files.append(str(src.resolve()))
    out[mid] = {"files": files, "library": m.library, "kind": m.kind, "hasShot": bool(m.screenshot), "name": m.name}
print(json.dumps(out))
