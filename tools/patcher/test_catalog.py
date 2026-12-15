#!/usr/bin/env python3
"""Tests for what catalog.py reads from a mod's README. Run: python tools/patcher/test_catalog.py"""

import sys
import tempfile
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))

from catalog import CATEGORIES, HELPERS, Catalog  # noqa: E402


class CatalogTest(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.repo = Path(self.tmp.name).resolve()

    def tearDown(self):
        self.tmp.cleanup()

    def mod(self, rows="", title="Some Mod", body="", files=("Some.js",)):
        folder = self.repo / "mods" / "js" / "some-mod"
        folder.mkdir(parents=True, exist_ok=True)
        for name in files:
            (folder / name).write_text("", encoding="utf-8")
        (folder / "README.md").write_text(
            f"# {title}\n\nDoes a thing.\n\n| | |\n|---|---|\n| **Type** | JS mod |\n{rows}\n{body}", encoding="utf-8")
        return Catalog(self.repo)

    def test_reads_the_category(self):
        cat = self.mod("| **Category** | Pages and media |\n")
        self.assertEqual(cat["some-mod"].category, "Pages and media")
        self.assertEqual(cat.problems(), [])
        self.assertEqual(cat.to_json()[0]["category"], "Pages and media")

    def test_category_ignores_case(self):
        self.assertEqual(self.mod("| **Category** | tabs |\n")["some-mod"].category, "Tabs")

    def test_a_library_is_always_a_helper(self):
        cat = self.mod(title="Some Mod (library)")
        self.assertEqual(cat["some-mod"].category, HELPERS)
        self.assertEqual(cat.problems(), [])

    def test_missing_category_is_reported_and_still_shown(self):
        cat = self.mod()
        self.assertEqual(cat["some-mod"].category, "Tools")
        self.assertIn("Category", " ".join(cat.problems()))

    def test_unknown_category_is_reported(self):
        cat = self.mod("| **Category** | Gadgets |\n")
        self.assertEqual(cat["some-mod"].category, "Tools")
        self.assertIn("Gadgets", " ".join(cat.problems()))
        self.assertIn(CATEGORIES[0], " ".join(cat.problems()))

    def test_compare_pictures_need_no_file_on_disk(self):
        cat = self.mod("| **Category** | Tabs |\n| **Compare** | [before](before.png), [after](after.png) |\n",
                       body="\n![Some Mod](screenshot.png)\n")
        self.assertEqual(cat.to_json()[0]["compare"],
                         {"before": "mods/js/some-mod/before.png", "after": "mods/js/some-mod/after.png"})
        self.assertEqual(cat.to_json()[0]["screenshot"], "mods/js/some-mod/screenshot.png")

    def test_half_a_comparison_is_reported(self):
        cat = self.mod("| **Category** | Tabs |\n| **Compare** | [before](before.png) |\n")
        self.assertIsNone(cat.to_json()[0]["compare"])
        self.assertIn("Compare", " ".join(cat.problems()))

    def test_no_comparison(self):
        self.assertIsNone(self.mod("| **Category** | Tabs |\n").to_json()[0]["compare"])


if __name__ == "__main__":
    unittest.main()
