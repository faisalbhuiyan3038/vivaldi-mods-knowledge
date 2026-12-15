#!/usr/bin/env python3
"""Smoke test for the `ui` server: start it, check its API and token, stop it.

    python tools/patcher/smoke_test.py [--vivaldi PATH] [--expect-install] [--roundtrip tab-shelf]

Used by CI on Windows, macOS and Linux. Uses a throwaway data folder unless
VIVALDI_MODS_HOME is set. Exit code 0 when everything passed.
"""

import argparse
import json
import os
import re
import subprocess
import sys
import tempfile
import time
import urllib.error
import urllib.request
from pathlib import Path

HERE = Path(__file__).resolve().parent


def request(url, token=None, body=None):
    headers = {"Content-Type": "application/json"}
    if token:
        headers["X-Token"] = token
    data = json.dumps(body).encode() if body is not None else None
    req = urllib.request.Request(url, data=data, headers=headers, method="POST" if data is not None else "GET")
    try:
        with urllib.request.urlopen(req, timeout=60) as r:
            return r.status, json.loads(r.read().decode() or "{}")
    except urllib.error.HTTPError as e:
        return e.code, {}


def page_type(url):
    """The Content-Type of a page file, or '' when it isn't served."""
    try:
        with urllib.request.urlopen(url, timeout=60) as r:
            return r.headers.get("Content-Type", "") if r.read() else ""
    except urllib.error.HTTPError:
        return ""


def roundtrip(selection, vivaldi=None):
    """patch --select, check window.html and the bundle, unpatch, check it's stock again."""
    sys.path.insert(0, str(HERE))
    import vivaldi_patcher as vp
    from catalog import Catalog

    failures = 0

    def check(ok, what):
        nonlocal failures
        print(("ok   " if ok else "FAIL ") + what)
        failures += not ok

    location = vp.find_location(vivaldi, assume_yes=True)
    target = vp.find_targets(location)[0]
    print(f"     round trip on {location} ({target.version})")
    stock = vp.read_text(target.window_html)
    check(vp.MARK_BEGIN not in stock, "starts unpatched")
    mods_dir = tempfile.mkdtemp(prefix="vivaldi-mods-roundtrip-")
    base = [sys.executable, str(HERE / "vivaldi_patcher.py")]
    common = ["--vivaldi", str(location), "--mods", mods_dir, "--yes"]

    r = subprocess.run(base + ["patch", "--select", selection] + common, capture_output=True, text=True)
    print(r.stdout + r.stderr)
    check(r.returncode == 0, "patch exits 0")
    check(target.is_patched(), "window.html has the hook")
    bundle = vp.read_text(target.resources / vp.BUNDLE_JS) if (target.resources / vp.BUNDLE_JS).is_file() else ""
    catalog = Catalog()
    ids = catalog.resolve([s.split(":")[0] for s in selection.split(",")])
    positions = []
    for mod_id in ids:
        for src, slot in catalog[mod_id].files_for():
            if slot == "js":
                pos = bundle.find(f"// --- mod: {src.name} ---")
                check(pos != -1, f"bundle has {src.name}")
                positions.append(pos)
    check(positions == sorted(positions), "libraries load before the mods that need them")

    r = subprocess.run(base + ["status"] + common, capture_output=True, text=True)
    check(r.returncode == 0 and "PATCHED" in r.stdout, "status says PATCHED")

    r = subprocess.run(base + ["unpatch"] + common, capture_output=True, text=True)
    print(r.stdout + r.stderr)
    check(r.returncode == 0, "unpatch exits 0")
    check(vp.read_text(target.window_html) == stock, "window.html is byte-for-byte stock again")
    leftovers = [n for n in (vp.BUNDLE_CSS, vp.BUNDLE_JS, "window.html" + vp.BACKUP_SUFFIX)
                 if (target.resources / n).exists()]
    check(not leftovers, "no files left behind " + ", ".join(leftovers))
    return failures


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--vivaldi", help="add this Vivaldi through the page's 'Add a Vivaldi folder'")
    ap.add_argument("--expect-install", action="store_true", help="fail unless a Vivaldi is found")
    ap.add_argument("--roundtrip", metavar="MODS",
                    help="also patch the Vivaldi found with these mods, check it, and unpatch it")
    args = ap.parse_args()
    if args.roundtrip:
        failures = roundtrip(args.roundtrip, args.vivaldi)
        if failures:
            print(f"\n{failures} round-trip check(s) failed.")
            return 1

    env = dict(os.environ)
    env.setdefault("VIVALDI_MODS_HOME", tempfile.mkdtemp(prefix="vivaldi-mods-smoke-"))
    env["PYTHONUNBUFFERED"] = "1"
    proc = subprocess.Popen([sys.executable, str(HERE / "vivaldi_patcher.py"), "ui", "--no-browser"],
                            stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True, env=env)
    failures = []

    def check(ok, what):
        print(("ok   " if ok else "FAIL ") + what)
        if not ok:
            failures.append(what)

    try:
        url = None
        deadline = time.time() + 30
        while time.time() < deadline and url is None:
            line = proc.stdout.readline()
            if not line:
                break
            m = re.search(r"(http://127\.0\.0\.1:\d+)/#t=(\S+)", line)
            if m:
                url, token = m.group(1), m.group(2)
        if url is None:
            print("FAIL the server didn't print its address")
            return 1

        check(request(url + "/api/state")[0] == 403, "API refuses a request without the token")
        status, mods = request(url + "/api/mods", token)
        check(status == 200 and len(mods.get("mods", [])) > 10, f"lists mods ({len(mods.get('mods', []))})")
        check(not mods.get("problems"), "no README problems: " + "; ".join(mods.get("problems", [])))
        check(all(m.get("category") for m in mods.get("mods", [])), "every mod has a category")
        for name, kind in (("", "text/html"), ("app.js", "text/javascript"), ("rules.js", "text/javascript"),
                           ("markdown.js", "text/javascript"), ("style.css", "text/css"),
                           ("schibsted-grotesk.woff2", "font/woff2")):
            check(page_type(f"{url}/{name}").startswith(kind), f"serves /{name}")
        status, themes = request(url + "/api/themes", token)
        check(status == 200 and len(themes) > 0, f"lists themes ({len(themes)})")

        if args.vivaldi:
            status, res = request(url + "/api/installs", token, {"path": args.vivaldi})
            check(status == 200, f"adds {args.vivaldi}: {res}")
        status, state = request(url + "/api/state", token)
        installs = state.get("installs", [])
        for inst in installs:
            print(f"     found {inst.get('label')} {inst.get('newest', '')} at {inst['location']}"
                  f"{'  ERROR ' + inst['error'] if inst.get('error') else ''}")
        if args.expect_install or args.vivaldi:
            check(any(not i.get("error") for i in installs), "finds a usable Vivaldi")
    finally:
        try:
            request(url + "/api/quit", token, {}) if url else None
        except OSError:
            pass
        try:
            proc.wait(timeout=15)
        except subprocess.TimeoutExpired:
            proc.kill()
    check(proc.returncode is not None, "server stops on Quit")
    print("\nAll passed." if not failures else f"\n{len(failures)} failed.")
    return 1 if failures else 0


if __name__ == "__main__":
    sys.exit(main())
