#!/usr/bin/env python3
"""Tests for the page's server, on a made-up Vivaldi in a temp folder. Run: python tools/patcher/test_webui.py"""

import os
import sys
import tempfile
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))


class WebUiTest(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        root = Path(self.tmp.name).resolve()
        self.old_home = os.environ.get("VIVALDI_MODS_HOME")
        os.environ["VIVALDI_MODS_HOME"] = str(root / "data")
        self.app_dir = root / "Vivaldi" / "Application"
        self.res = self.app_dir / "8.3.4191.47" / "resources" / "vivaldi"
        self.res.mkdir(parents=True)
        (self.res / "window.html").write_text("<!doctype html><html><head></head><body></body></html>", encoding="utf-8")
        (self.res / "bundle.js").write_text("const a=1,tabMax=180,b=2;", encoding="utf-8")
        import webui
        self.app = webui.App()
        self.app.add_install(str(self.app_dir))

    def tearDown(self):
        if self.old_home is None:
            os.environ.pop("VIVALDI_MODS_HOME", None)
        else:
            os.environ["VIVALDI_MODS_HOME"] = self.old_home
        self.tmp.cleanup()

    def install(self):
        import locate
        loc = locate.resolve_location(str(self.app_dir))
        catalog = self.app.catalog()
        return self.app.install_state({"location": str(loc), "sources": ["saved"]}, catalog, self.app.file_index(catalog))

    def test_apply_then_remove(self):
        self.app.apply(str(self.app_dir), ["tab-shelf"], {}, False)
        inst = self.install()
        self.assertTrue(inst["patched"])
        self.assertEqual(sorted(inst["current"]["mods"]), ["tab-shelf", "vivid-menu"])
        self.app.remove(str(self.app_dir))
        self.assertFalse(self.install()["patched"])
        self.assertTrue(self.install()["removable"])
        self.assertEqual(self.install()["selection"]["mods"], [])

    def test_lists_categories_and_theme_colours(self):
        mods = self.app.mods_json()
        self.assertEqual(mods["categories"][0], "Tabs")
        self.assertEqual({m["category"] for m in mods["mods"]}, set(mods["categories"]))
        self.assertTrue(all(t["bg"] and t["highlight"] for t in self.app.themes_json()))

    def test_your_own_files_are_not_strangers(self):
        self.app.apply(str(self.app_dir), ["tab-heat"], {}, False)
        own = Path(self.install()["stageDir"]) / "css"
        own.mkdir(exist_ok=True)
        (own / "mine.css").write_text("a{}", encoding="utf-8")
        self.app.apply(str(self.app_dir), ["tab-heat"], {}, False)
        self.assertEqual(self.install()["custom"], ["css/mine.css"])
        self.assertEqual(self.install()["current"]["unknown"], [])

    def test_remove_forgets_the_tab_width(self):
        self.app.store.set_selection(self.app._known_location(str(self.app_dir)), mods=["tab-heat"], stretchTabs=300)
        self.assertEqual(self.install()["selection"]["stretchTabs"], 300)
        self.app.remove(str(self.app_dir))
        self.assertFalse(self.install()["selection"]["stretchTabs"])


if __name__ == "__main__":
    unittest.main()
