"""Build importable Vivaldi theme zips from themes/<name>/ (settings.json + background.jpg).

Usage: python tools/themes/build_themes.py   -> themes/dist/<name>.zip  (Settings > Themes > Import)
Checks every theme has the keys Vivaldi 8.3's own themes carry, that its background file exists, and that
text on the UI surfaces stays readable (foreground vs background and window colour, WCAG 4.5:1).
"""
import json
import re
import sys
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2] / "themes"
REQUIRED = {
    "engineVersion", "version", "id", "name", "url", "backgroundImage", "backgroundPosition", "alpha", "blur",
    "transparencyTabBar", "transparencyTabs", "colorWindowBg", "colorBg", "colorFg", "colorAccentBg",
    "colorHighlightBg", "accentFromPage", "accentOnWindow", "accentSaturationLimit", "contrast", "radius",
}

# Ranges Vivaldi's importer enforces (it rejects the whole theme with "badSettings" otherwise).
RANGES = {"blur": (0, 10), "alpha": (0, 1), "accentSaturationLimit": (0, 1)}


def luminance(hex_colour):
    channels = [int(hex_colour[i:i + 2], 16) / 255 for i in (1, 3, 5)]
    lin = [c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4 for c in channels]
    return 0.2126 * lin[0] + 0.7152 * lin[1] + 0.0722 * lin[2]


def contrast(a, b):
    hi, lo = sorted((luminance(a), luminance(b)), reverse=True)
    return (hi + 0.05) / (lo + 0.05)


assert round(contrast("#000000", "#ffffff"), 1) == 21.0 and round(contrast("#777777", "#ffffff"), 1) == 4.5


def check(folder):
    settings = json.loads((folder / "settings.json").read_text(encoding="utf-8"))
    problems = [f"missing key {k}" for k in sorted(REQUIRED - settings.keys())]
    for key, (low, high) in RANGES.items():
        if key in settings and not low <= settings[key] <= high:
            problems.append(f"{key} {settings[key]} outside {low}-{high}")
    if not re.fullmatch(r"[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}", str(settings.get("id", ""))):
        problems.append("id must be a UUID (Vivaldi's importer rejects anything else)")
    image = settings.get("backgroundImage")
    if image and not (folder / image).is_file():
        problems.append(f"background file {image} not found")
    for surface in ("colorBg", "colorWindowBg"):
        ratio = contrast(settings["colorFg"], settings[surface])
        if ratio < 4.5:
            problems.append(f"colorFg on {surface} is {ratio:.1f}:1, needs 4.5:1")
    return settings, problems


def main():
    dist = ROOT / "dist"
    dist.mkdir(exist_ok=True)
    failed = False
    for folder in sorted(p for p in ROOT.iterdir() if (p / "settings.json").is_file()):
        settings, problems = check(folder)
        if problems:
            failed = True
            print(f"{folder.name}: " + "; ".join(problems))
            continue
        out = dist / f"{folder.name}.zip"
        with zipfile.ZipFile(out, "w", zipfile.ZIP_DEFLATED) as z:
            z.write(folder / "settings.json", "settings.json")
            if settings.get("backgroundImage"):
                z.write(folder / settings["backgroundImage"], settings["backgroundImage"])
        print(f"{folder.name}: {out.relative_to(ROOT.parent)} ({out.stat().st_size // 1024} KB)")
    sys.exit(1 if failed else 0)


if __name__ == "__main__":
    main()
