"""Bundle every mod with the helpers it needs, for load-bundles.mjs to try in the test Vivaldi.

    python dev/live-load/build-bundles.py <output folder>

Writes one .js per mod that has requirements, ALL.js with every mod, and manifest.json.
"""
import json, sys, tempfile
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "tools" / "patcher"))
import vivaldi_patcher as vp
from catalog import Catalog
cat = Catalog()
out = Path(sys.argv[1]); out.mkdir(parents=True, exist_ok=True)
sels = {"ALL": sorted(cat.mods)}
for m in sorted(cat.mods):
    if cat[m].requires:
        sels[m] = [m]
manifest = []
for label, sel in sels.items():
    d = Path(tempfile.mkdtemp(prefix="vm-live-"))
    ids = vp.stage_selection(cat, sel, {}, d)
    js = vp.ModList(d / "js", ".js").load().enabled()
    (out / f"{label}.js").write_text(vp.build_js(js, 0), encoding="utf-8")
    manifest.append({"label": label, "file": str((out / f"{label}.js").resolve()), "mods": ids, "files": [p.name for p in js]})
(out / "manifest.json").write_text(json.dumps(manifest, indent=1))
print(len(manifest), "bundles")
