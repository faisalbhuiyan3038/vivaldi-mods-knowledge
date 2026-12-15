"""Local web page for browsing and installing mods. Standard library only.

    python vivaldi_patcher.py ui

Listens on 127.0.0.1 at a random port. The page gets a random token in the URL
fragment and sends it with every API call, so other websites can't drive it.
The server stops when the page has been closed for a while, or on Quit.
"""

import contextlib
import hashlib
import io
import json
import mimetypes
import os
import re
import secrets
import shlex
import shutil
import subprocess
import sys
import tempfile
import threading
import time
import webbrowser
import zipfile
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import parse_qs, quote, unquote, urlparse

import locate
import vivaldi_patcher as vp
from catalog import CATEGORIES, HELPERS, IMAGE_EXT, REPO, Catalog, Mod

UI_DIR = Path(__file__).resolve().parent / "ui"
REPO_URL = "https://github.com/faisalbhuiyan3038/vivaldi-mods-knowledge"
IDLE_LIMIT = 180        # seconds without a ping before the server stops
CLOSE_GRACE = 8         # seconds after the page closes (a reload pings again before this)

BUNDLE_JS_MOD_RE = re.compile(r"^        // --- mod: (.+?) ---$", re.M)
BUNDLE_CSS_MOD_RE = re.compile(r"^/\* === mod: (.+?) === \*/$", re.M)


def asset_ref():
    """The branch or tag the installed copy came from, for files fetched from GitHub."""
    ref = os.environ.get("VIVALDI_MODS_REF", "")
    return ref if ref and ref not in ("local", "custom") else "main"


def asset_base():
    """Where pictures left out of the download live (raw files on GitHub, same version)."""
    slug = REPO_URL.split("github.com/", 1)[1]
    return f"https://raw.githubusercontent.com/{slug}/{asset_ref()}/"


def fetch_asset(rel):
    """Download one file the installer's archive left out into the local copy and return its
    path, or None. urllib first; then curl, which uses the system's certificates (Python from
    python.org on macOS has none of its own)."""
    dest = REPO / rel
    if dest.is_file():
        return dest
    url = asset_base() + "/".join(quote(p) for p in rel.split("/"))
    tmp = dest.with_name(dest.name + ".part")
    try:
        dest.parent.mkdir(parents=True, exist_ok=True)
        try:
            import urllib.request
            with urllib.request.urlopen(url, timeout=30) as r:
                tmp.write_bytes(r.read())
        except Exception:
            curl = shutil.which("curl")
            if not curl:
                return None
            r = subprocess.run([curl, "-fsSL", "--max-time", "60", "-o", str(tmp), url], capture_output=True)
            if r.returncode != 0:
                return None
        os.replace(tmp, dest)
        return dest
    except OSError:
        return None
    finally:
        with contextlib.suppress(OSError):
            tmp.unlink()


def platform_name():
    return "windows" if locate.IS_WIN else "mac" if locate.IS_MAC else "linux"


def norm(path):
    return os.path.normcase(str(Path(path).resolve()))


# ---------------------------------------------------------------- saved settings

class Store:
    def __init__(self):
        self.dir = locate.data_dir()
        self.path = self.dir / "config.json"
        try:
            self.data = json.loads(self.path.read_text(encoding="utf-8"))
        except (OSError, ValueError):
            self.data = {}
        self.data.setdefault("installs", [])
        self.data.setdefault("selections", {})

    def save(self):
        self.dir.mkdir(parents=True, exist_ok=True)
        vp.write_text_atomic(self.path, json.dumps(self.data, indent=2) + "\n")

    @staticmethod
    def key(location):
        return hashlib.sha1(norm(location).encode("utf-8")).hexdigest()[:12]

    def stage_dir(self, location):
        return self.dir / "installs" / self.key(location)

    def selection(self, location):
        return self.data["selections"].get(self.key(location))

    def set_selection(self, location, **values):
        sel = self.data["selections"].setdefault(self.key(location), {"location": str(location)})
        sel.update(values)
        self.save()

    def add_install(self, location):
        if norm(location) not in {norm(p) for p in self.data["installs"] if Path(p).exists()}:
            self.data["installs"].append(str(location))
            self.save()

    def forget_install(self, location):
        self.data["installs"] = [p for p in self.data["installs"] if norm(p) != norm(location)]
        self.save()


# ---------------------------------------------------------------- the app

class App:
    def __init__(self):
        self.store = Store()
        self.token = secrets.token_urlsafe(24)
        self.lock = threading.Lock()
        self.last_ping = time.time()
        self.closed_at = None
        self.pinged = False
        self.stop = threading.Event()

    # ---- catalog
    def catalog(self):
        return Catalog(REPO)

    def file_index(self, catalog):
        """file name -> mod id, for reading an existing bundle."""
        index = {}
        for mod in catalog.mods.values():
            for name, slot in mod.files:
                index.setdefault(name, mod.id)
        return index

    def mods_json(self):
        catalog = self.catalog()
        extras = []
        for kind in ("bundle-patches", "command-chains"):
            base = REPO / "mods" / kind
            if not base.is_dir():
                continue
            folders = [base] if (base / "README.md").is_file() and kind == "command-chains" else \
                sorted(p for p in base.iterdir() if p.is_dir() and (p / "README.md").is_file())
            for folder in folders:
                m = Mod(kind, folder)
                extras.append({"id": f"{kind}/{folder.name}", "kind": kind, "name": m.name,
                               "description": m.description,
                               "readme": (folder / "README.md").relative_to(REPO).as_posix()})
        return {"mods": catalog.to_json(), "categories": [*CATEGORIES, HELPERS], "manual": extras, "problems": catalog.problems()}

    def themes_json(self):
        out = []
        base = REPO / "themes"
        if not base.is_dir():
            return out
        for folder in sorted(p for p in base.iterdir() if (p / "settings.json").is_file()):
            try:
                settings = json.loads((folder / "settings.json").read_text(encoding="utf-8"))
            except ValueError:
                continue
            previews = [folder / n for n in ("startpage.jpg", "screenshot.jpg", "startpage.png", "screenshot.png")]
            # Not on disk in the installer's download (pictures are fetched from GitHub): every theme has startpage.jpg.
            preview = next((p for p in previews if p.is_file()), previews[0])
            out.append({"id": folder.name, "name": settings.get("name", folder.name),
                        "preview": preview.relative_to(REPO).as_posix() if preview else None,
                        "bg": settings.get("colorBg"), "highlight": settings.get("colorHighlightBg"),
                        "dark": _is_dark(settings.get("colorBg", "#000000"))})
        return out

    def theme_zip(self, theme_id):
        folder = REPO / "themes" / theme_id
        if not re.fullmatch(r"[a-z0-9-]+", theme_id) or not (folder / "settings.json").is_file():
            return None
        sys.path.insert(0, str(REPO / "tools" / "themes"))
        import build_themes
        try:
            image = json.loads((folder / "settings.json").read_text(encoding="utf-8")).get("backgroundImage")
        except ValueError:
            image = None
        if image and not fetch_asset(f"themes/{theme_id}/{image}"):
            raise vp.PatchError("Couldn't download this theme's background picture from GitHub. "
                                "Check your internet connection and try again.")
        settings, problems = build_themes.check(folder)
        if problems:
            return None
        buf = io.BytesIO()
        with zipfile.ZipFile(buf, "w", zipfile.ZIP_DEFLATED) as z:
            z.write(folder / "settings.json", "settings.json")
            if settings.get("backgroundImage"):
                z.write(folder / settings["backgroundImage"], settings["backgroundImage"])
        return buf.getvalue()

    # ---- installs
    def install_state(self, entry, catalog, index):
        location = Path(entry["location"])
        targets = vp.find_targets(location)
        newest = targets[0]
        sel = self.store.selection(location) or {}
        stage = self.store.stage_dir(location)

        current_ids, unknown, current_variants = [], [], {}
        if newest.is_patched():
            current_ids, unknown, current_variants = self._read_bundle(newest, vp.DEFAULT_SET, catalog, index)

        # Vivaldi's profiles, and the ones with mods of their own.
        own = sel.get("profiles") or {}
        profiles = []
        for p in locate.profiles(location) + [{"path": path, "name": v.get("name") or Path(path).name}
                                              for path, v in own.items()]:
            pkey = locate.profile_key(p["path"])
            if any(locate.profile_key(q["path"]) == pkey for q in profiles):
                continue
            saved = next((v for path, v in own.items() if locate.profile_key(path) == pkey), None)
            set_id = vp.profile_set_id(p["path"])
            live = newest.is_patched() and (newest.resources / f"{vp.SET_PREFIX}{set_id}.js").is_file()
            cur = self._read_bundle(newest, set_id, catalog, index) if live else ([], [], {})
            profiles.append({
                "path": p["path"], "name": p["name"],
                "selection": {"mods": saved.get("mods", []), "variants": saved.get("variants", {})} if saved else None,
                "current": {"mods": cur[0], "variants": cur[2]} if live else None,
            })

        managed = set(vp.read_managed(stage).get("files", []))
        custom = []
        for folder in ("css", "js"):
            d = stage / folder
            if d.is_dir():
                custom += [f"{folder}/{p.name}" for p in sorted(d.iterdir())
                           if p.suffix.lower() in (".css", ".js") and f"{folder}/{p.name}" not in managed]

        # Files of the user's own are theirs to keep: Apply puts them back every time.
        own_files = {c.split("/", 1)[1] for c in custom}
        unknown = [u for u in unknown if u not in own_files]

        applied = sel.get("appliedMods") or []
        applied_anywhere = bool(applied) or any(p.get("appliedMods") for p in own.values())
        # Mods updated in the repo since the last Apply (shared set and every profile's own set).
        updates = []
        if newest.is_patched():
            for d in [stage] + [s["dir"] for s in vp.read_profile_sets(stage)]:
                updates += [m for m in vp.stale_mods(catalog, d) if m not in updates]
        return {
            "key": self.store.key(location),
            "location": str(location),
            "label": entry.get("label") or locate.describe(location),
            "running": entry.get("running", False),
            "removable": _removable(entry),
            "writable": locate.is_writable(newest.resources),
            "versions": [{"version": t.version, "patched": t.is_patched()} for t in targets],
            "newest": newest.version,
            "patched": newest.is_patched(),
            "selection": {
                "mods": sel.get("mods") if "mods" in sel else None,
                "variants": sel.get("variants", {}),
                "stretchTabs": vp.tab_width_value(sel.get("stretchTabs")) or False,  # px, or False
                "profileWait": vp.profile_wait_value(sel.get("profileWait")) or vp.PROFILE_WAIT_MS,
            },
            "profileWait": {"default": vp.PROFILE_WAIT_MS, "min": vp.PROFILE_WAIT_MIN, "max": vp.PROFILE_WAIT_MAX,
                            # what Vivaldi runs now, from the staged profiles.json
                            "applied": vp.read_profile_wait(stage)},
            "appliedMods": applied,
            "appliedVersion": sel.get("appliedVersion"),
            "needsReapply": applied_anywhere and not newest.is_patched(),
            "updates": updates,
            "current": {"mods": current_ids, "unknown": unknown, "variants": current_variants},
            "custom": custom,
            "stageDir": str(stage),
            "profiles": profiles,
        }

    def _read_bundle(self, target, set_id, catalog, index):
        """(mod ids, unknown files, variants) in one bundle of a patched Vivaldi."""
        ids, unknown, variants = [], [], {}
        for name in self._bundle_files(target, set_id):
            mod_id = index.get(name)
            if mod_id and catalog[mod_id].variants:
                variants.setdefault(mod_id, name)
            if mod_id and mod_id not in ids:
                ids.append(mod_id)
            elif not mod_id and name not in unknown:
                unknown.append(name)
        return ids, unknown, variants

    @staticmethod
    def _bundle_files(target, set_id=vp.DEFAULT_SET):
        # With per-profile mods, vivaldi-mods.js is only the loader and each set has its own bundle.
        js = target.resources / f"{vp.SET_PREFIX}{set_id}.js"
        if js.is_file() or set_id != vp.DEFAULT_SET:
            pairs = ((f"{vp.SET_PREFIX}{set_id}.css", BUNDLE_CSS_MOD_RE), (js.name, BUNDLE_JS_MOD_RE))
        else:
            pairs = ((vp.BUNDLE_CSS, BUNDLE_CSS_MOD_RE), (vp.BUNDLE_JS, BUNDLE_JS_MOD_RE))
        names = []
        for name, rx in pairs:
            try:
                names += rx.findall(vp.read_text(target.resources / name))
            except OSError:
                pass
        return names

    def state(self):
        installs, unsupported = locate.detect(self.store.data["installs"])
        catalog = self.catalog()
        index = self.file_index(catalog)
        out = []
        for entry in installs:
            try:
                out.append(self.install_state(entry, catalog, index))
            except vp.PatchError as e:
                out.append({"key": self.store.key(entry["location"]), "location": entry["location"],
                            "label": entry.get("label", ""), "removable": _removable(entry), "error": str(e)})
        return {
            "platform": platform_name(),
            "installs": out,
            "unsupported": unsupported,
            "repoUrl": REPO_URL,
            "assetBase": asset_base(),
            "ref": os.environ.get("VIVALDI_MODS_REF", ""),
            "dataDir": str(self.store.dir),
        }

    def add_install(self, path):
        loc = locate.resolve_location(path)
        if loc is None:
            reason = locate.unsupported_reason(path) or \
                "No Vivaldi found there. Pick the folder that holds vivaldi.exe (or Vivaldi.app, or /opt/vivaldi)."
            raise vp.PatchError(reason)
        self.store.add_install(loc)
        return str(loc)

    # ---- apply / remove
    def apply(self, location, mods, variants, stretch_tabs, profiles=None, profile_wait=None):
        """profiles: {profile folder: {mods, variants, name}} for the profiles with mods of their own;
        every other profile gets `mods`. profile_wait: the loader's wait in ms (None = default)."""
        stretch_tabs = vp.tab_width_value(stretch_tabs) or False  # max tab width in px, or False for Vivaldi's own
        profile_wait = vp.profile_wait_value(profile_wait) or vp.PROFILE_WAIT_MS
        location = self._known_location(location)
        profiles = profiles or {}
        out = io.StringIO()
        with self.lock, contextlib.redirect_stdout(out):
            catalog = self.catalog()
            stage = self.store.stage_dir(location)
            ids = vp.stage_selection(catalog, mods, variants, stage)
            wanted = {locate.profile_key(p) for p in profiles}
            for s in vp.read_profile_sets(stage):
                for p in s["profiles"]:
                    if locate.profile_key(p) not in wanted:
                        vp.drop_profile_selection(stage, p)
            profile_ids = {}
            for path, pick in profiles.items():
                profile_ids[path] = vp.set_profile_selection(catalog, stage, path, pick["mods"], pick["variants"],
                                                             pick.get("name"))
            vp.set_profile_wait(stage, profile_wait)
            newest = vp.find_targets(location)[0]
            anything = ids or any(profile_ids.values()) or stretch_tabs or self._has_custom(stage)
            if not anything:
                self._run(location, ["unpatch"], newest, vp.do_unpatch, stage, stretch_tabs)
            else:
                self._run(location, ["patch"], newest, vp.do_patch, stage, stretch_tabs)
            self.store.set_selection(location, mods=list(mods), variants=variants, stretchTabs=stretch_tabs,
                                     appliedMods=ids, appliedVersion=newest.version, profileWait=profile_wait,
                                     profiles={path: {"mods": list(p["mods"]), "variants": p["variants"],
                                                      "name": p.get("name"), "appliedMods": profile_ids[path]}
                                               for path, p in profiles.items()})
        return {"log": out.getvalue(), "mods": ids, "running": locate.vivaldi_running(location)}

    def remove(self, location):
        location = self._known_location(location)
        out = io.StringIO()
        with self.lock, contextlib.redirect_stdout(out):
            newest = vp.find_targets(location)[0]
            stage = self.store.stage_dir(location)
            self._run(location, ["unpatch"], newest, vp.do_unpatch, stage, False)
            for s in vp.read_profile_sets(stage):
                for p in s["profiles"]:
                    vp.drop_profile_selection(stage, p)
            self.store.set_selection(location, mods=[], appliedMods=[], appliedVersion=None, profiles={},
                                     stretchTabs=False)
        return {"log": out.getvalue(), "running": locate.vivaldi_running(location)}

    @staticmethod
    def _has_custom(stage):
        managed = set(vp.read_managed(stage).get("files", []))
        return any(f"{d}/{p.name}" not in managed
                   for d in ("css", "js") if (stage / d).is_dir()
                   for p in (stage / d).iterdir() if p.suffix.lower() in (".css", ".js"))

    def _known_location(self, location):
        loc = locate.resolve_location(location)
        if loc is None:
            raise vp.PatchError(f"Vivaldi isn't at {location} any more.")
        return loc

    def _run(self, location, command, target, action, stage, stretch_tabs):
        if locate.is_writable(target.resources):
            ctx = vp.Context(location, stage, target.version, stretch_tabs, assume_yes=True)
            action(ctx)
            return
        args = command + ["--vivaldi", str(location), "--mods", str(stage), "--version", target.version, "--yes",
                          *([f"--tab-width={vp.tab_width_value(stretch_tabs)}"] if vp.tab_width_value(stretch_tabs) else ["--no-stretch-tabs"])]
        run_elevated(args)


def _removable(entry):
    """Added by hand and not found any other way, so forgetting it really takes it off the list."""
    return entry.get("sources") == ["saved"]


def _is_dark(hex_colour):
    try:
        r, g, b = (int(hex_colour[i:i + 2], 16) for i in (1, 3, 5))
    except (ValueError, TypeError):
        return True
    return (0.299 * r + 0.587 * g + 0.114 * b) < 128


# ---------------------------------------------------------------- admin rights

def run_elevated(args):
    """Run the patcher with admin rights (UAC, the macOS password prompt or pkexec) and
    print its output. Raises PatchError if it was cancelled or failed."""
    script = str(Path(vp.__file__).resolve())
    fd, log = tempfile.mkstemp(prefix="vivaldi-mods-", suffix=".log")
    os.close(fd)
    cmd = [sys.executable, script] + args + ["--log", log]
    shell = " ".join(shlex.quote(c) for c in cmd)
    print("Vivaldi's folder needs admin rights: asking for permission...")
    try:
        if locate.IS_WIN:
            def psq(s):
                return "'" + s.replace("'", "''") + "'"
            ps = (f"$p = Start-Process -FilePath {psq(cmd[0])} -ArgumentList {psq(subprocess.list2cmdline(cmd[1:]))} "
                  "-Verb RunAs -Wait -PassThru -WindowStyle Hidden; exit $p.ExitCode")
            r = subprocess.run(["powershell", "-NoProfile", "-NonInteractive", "-Command", ps],
                               capture_output=True, text=True)
        elif locate.IS_MAC:
            script_text = shell.replace("\\", "\\\\").replace('"', '\\"')
            r = subprocess.run(["osascript", "-e", f'do shell script "{script_text}" with administrator privileges'],
                               capture_output=True, text=True)
        elif shutil.which("pkexec") and (os.environ.get("DISPLAY") or os.environ.get("WAYLAND_DISPLAY")):
            r = subprocess.run(["pkexec"] + cmd, capture_output=True, text=True)
        else:
            raise vp.PatchError("Vivaldi's folder needs admin rights. Run this in a terminal, then reload this page:\n"
                                f"  sudo {' '.join(shlex.quote(c) for c in cmd[:-2])}")
        try:
            print(Path(log).read_text(encoding="utf-8", errors="replace"))
        except OSError:
            pass
        if r.returncode != 0:
            detail = (r.stderr or "").strip().splitlines()[-1:] or [""]
            msg = "Admin permission was refused or the patch failed. " + detail[0]
            if locate.IS_MAC:
                msg += "\n" + vp.MAC_APP_MANAGEMENT_HINT
            raise vp.PatchError(msg)
    finally:
        with contextlib.suppress(OSError):
            os.unlink(log)


# ---------------------------------------------------------------- HTTP

class Handler(BaseHTTPRequestHandler):
    app = None  # set by serve()
    server_version = "VivaldiMods/1"

    def log_message(self, *args):
        pass

    # ---- helpers
    def _send(self, code, body, ctype="application/json; charset=utf-8", headers=None):
        if isinstance(body, (dict, list)):
            body = json.dumps(body).encode("utf-8")
        elif isinstance(body, str):
            body = body.encode("utf-8")
        self.send_response(code)
        self.send_header("Content-Type", ctype)
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("Referrer-Policy", "no-referrer")
        for k, v in (headers or {}).items():
            self.send_header(k, v)
        self.end_headers()
        if self.command != "HEAD":
            self.wfile.write(body)

    def _host_ok(self):
        host = (self.headers.get("Host") or "").split(":")[0]
        return host in ("127.0.0.1", "localhost")

    def _token_ok(self, query):
        token = self.headers.get("X-Token") or (query.get("t") or [""])[0]
        return secrets.compare_digest(token, self.app.token)

    def _json_body(self):
        length = int(self.headers.get("Content-Length") or 0)
        if length > 1_000_000:
            raise ValueError("request too large")
        raw = self.rfile.read(length) if length else b"{}"
        return json.loads(raw.decode("utf-8") or "{}")

    # ---- routes
    def do_GET(self):
        if not self._host_ok():
            return self._send(403, {"error": "bad host"})
        url = urlparse(self.path)
        path, query = unquote(url.path), parse_qs(url.query)

        if path in ("/", "/index.html"):
            return self._static("index.html")
        if path in ("/app.js", "/rules.js", "/markdown.js", "/style.css", "/schibsted-grotesk.woff2"):
            return self._static(path[1:])
        if path.startswith("/file/"):
            return self._repo_file(path[len("/file/"):])
        if path.startswith("/theme/") and path.endswith(".zip"):
            try:
                data = self.app.theme_zip(path[len("/theme/"):-4])
            except vp.PatchError as e:
                return self._send(502, str(e), "text/plain; charset=utf-8")
            if data is None:
                return self._send(404, {"error": "no such theme"})
            name = Path(path).name
            return self._send(200, data, "application/zip",
                              {"Content-Disposition": f'attachment; filename="{name}"'})

        if not path.startswith("/api/"):
            return self._send(404, {"error": "not found"})
        if not self._token_ok(query):
            return self._send(403, {"error": "bad token"})
        try:
            if path == "/api/state":
                return self._send(200, self.app.state())
            if path == "/api/mods":
                return self._send(200, self.app.mods_json())
            if path == "/api/themes":
                return self._send(200, self.app.themes_json())
            if path == "/api/readme":
                rel = (query.get("path") or [""])[0]
                file = self._safe_repo_path(rel)
                if not file or file.name != "README.md":
                    return self._send(404, {"error": "not found"})
                return self._send(200, {"markdown": file.read_text(encoding="utf-8"), "path": rel})
        except vp.PatchError as e:
            return self._send(400, {"error": str(e)})
        return self._send(404, {"error": "not found"})

    do_HEAD = do_GET

    def do_POST(self):
        if not self._host_ok():
            return self._send(403, {"error": "bad host"})
        url = urlparse(self.path)
        path, query = url.path, parse_qs(url.query)
        if not self._token_ok(query):
            return self._send(403, {"error": "bad token"})
        app = self.app
        try:
            body = self._json_body() if path not in ("/api/bye",) else {}
            if path == "/api/ping":
                app.last_ping, app.closed_at, app.pinged = time.time(), None, True
                return self._send(200, {"ok": True})
            if path == "/api/bye":
                app.closed_at = time.time()
                return self._send(200, {"ok": True})
            if path == "/api/quit":
                self._send(200, {"ok": True})
                app.stop.set()
                return None
            if path == "/api/installs":
                return self._send(200, {"location": app.add_install(body.get("path", ""))})
            if path == "/api/forget":
                app.store.forget_install(body.get("location", ""))
                return self._send(200, {"ok": True})
            if path == "/api/apply":
                mods = [str(m) for m in body.get("mods", [])]
                variants = {str(k): str(v) for k, v in (body.get("variants") or {}).items()}
                profiles = {}
                for path, pick in (body.get("profiles") or {}).items():
                    pick = pick if isinstance(pick, dict) else {}
                    profiles[str(path)] = {
                        "mods": [str(m) for m in pick.get("mods", [])],
                        "variants": {str(k): str(v) for k, v in (pick.get("variants") or {}).items()},
                        "name": str(pick.get("name") or "") or None,
                    }
                return self._send(200, app.apply(body.get("location", ""), mods, variants,
                                                 body.get("stretchTabs"), profiles, body.get("profileWait")))
            if path == "/api/remove":
                return self._send(200, app.remove(body.get("location", "")))
        except vp.PatchError as e:
            return self._send(400, {"error": str(e)})
        except PermissionError as e:
            return self._send(400, {"error": f"Permission denied: {e.filename or e}. {vp.admin_hint()}"})
        except (ValueError, OSError) as e:
            return self._send(400, {"error": str(e)})
        return self._send(404, {"error": "not found"})

    # ---- files
    def _static(self, name):
        file = UI_DIR / name
        if not file.is_file():
            return self._send(404, "not found", "text/plain")
        # Windows takes types from the registry, which may not know fonts.
        ctype = "font/woff2" if name.endswith(".woff2") else mimetypes.guess_type(name)[0] or "application/octet-stream"
        if ctype.startswith("text/") or name.endswith(".js"):
            ctype = ("text/javascript" if name.endswith(".js") else ctype) + "; charset=utf-8"
        csp = ("default-src 'self'; img-src 'self' data: blob: https:; style-src 'self' 'unsafe-inline'; "
               "script-src 'self'; connect-src 'self'; frame-ancestors 'none'")
        return self._send(200, file.read_bytes(), ctype, {"Content-Security-Policy": csp})

    @staticmethod
    def _safe_repo_path(rel):
        if not rel:
            return None
        file = (REPO / rel).resolve()
        allowed = [(REPO / "mods").resolve(), (REPO / "themes").resolve()]
        if not any(str(file).startswith(str(a) + os.sep) for a in allowed) or not file.is_file():
            return None
        return file

    def _repo_file(self, rel):
        file = self._safe_repo_path(rel)
        if not file or file.suffix.lower() not in IMAGE_EXT:
            return self._send(404, "not found", "text/plain")
        ctype = mimetypes.guess_type(file.name)[0] or "application/octet-stream"
        return self._send(200, file.read_bytes(), ctype, {"Cache-Control": "max-age=3600"})


# ---------------------------------------------------------------- entry

def _watchdog(app, server):
    started = time.time()
    while not app.stop.wait(2):
        now = time.time()
        if app.closed_at and now - app.closed_at > CLOSE_GRACE:
            break
        if app.pinged and now - app.last_ping > IDLE_LIMIT:
            break
        if not app.pinged and now - started > 15 * 60:
            break
    server.shutdown()


def serve(open_browser=True, port=0):
    app = App()
    Handler.app = app
    server = ThreadingHTTPServer(("127.0.0.1", port), Handler)
    server.daemon_threads = True
    url = f"http://127.0.0.1:{server.server_address[1]}/#t={app.token}"
    if open_browser:
        print("\nVivaldi Mods is opening in your web browser.")
        print(f"If it didn't open, copy this address into your browser:\n  {url}\n")
    else:
        print(f"\nOpen this address in your web browser:\n  {url}\n")
    print("Leave this window open while you use the page. It closes by itself when you close the page.")
    sys.stdout.flush()
    threading.Thread(target=_watchdog, args=(app, server), daemon=True).start()
    if open_browser:
        threading.Timer(0.3, lambda: webbrowser.open(url)).start()
    try:
        server.serve_forever(poll_interval=0.5)
    except KeyboardInterrupt:
        pass
    finally:
        server.server_close()
    print("Closed. Run the same command again any time to change your mods.")
    return 0
