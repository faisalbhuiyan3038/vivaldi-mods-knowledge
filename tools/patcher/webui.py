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
from urllib.parse import parse_qs, unquote, urlparse

import locate
import vivaldi_patcher as vp
from catalog import IMAGE_EXT, REPO, Catalog, Mod

UI_DIR = Path(__file__).resolve().parent / "ui"
REPO_URL = "https://github.com/faisalbhuiyan3038/vivaldi-mods-knowledge"
IDLE_LIMIT = 180        # seconds without a ping before the server stops
CLOSE_GRACE = 8         # seconds after the page closes (a reload pings again before this)

BUNDLE_JS_MOD_RE = re.compile(r"^        // --- mod: (.+?) ---$", re.M)
BUNDLE_CSS_MOD_RE = re.compile(r"^/\* === mod: (.+?) === \*/$", re.M)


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
        return {"mods": catalog.to_json(), "manual": extras, "problems": catalog.problems()}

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
            preview = next((p for p in previews if p.is_file()), None)
            out.append({"id": folder.name, "name": settings.get("name", folder.name),
                        "preview": preview.relative_to(REPO).as_posix() if preview else None,
                        "dark": _is_dark(settings.get("colorBg", "#000000"))})
        return out

    def theme_zip(self, theme_id):
        folder = REPO / "themes" / theme_id
        if not re.fullmatch(r"[a-z0-9-]+", theme_id) or not (folder / "settings.json").is_file():
            return None
        sys.path.insert(0, str(REPO / "tools" / "themes"))
        import build_themes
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
            for name in self._bundle_files(newest):
                mod_id = index.get(name)
                if mod_id and catalog[mod_id].variants:
                    current_variants.setdefault(mod_id, name)
                if mod_id and mod_id not in current_ids:
                    current_ids.append(mod_id)
                elif not mod_id and name not in unknown:
                    unknown.append(name)

        managed = set(vp.read_managed(stage).get("files", []))
        custom = []
        for folder in ("css", "js"):
            d = stage / folder
            if d.is_dir():
                custom += [f"{folder}/{p.name}" for p in sorted(d.iterdir())
                           if p.suffix.lower() in (".css", ".js") and f"{folder}/{p.name}" not in managed]

        applied = sel.get("appliedMods") or []
        return {
            "key": self.store.key(location),
            "location": str(location),
            "label": entry.get("label") or locate.describe(location),
            "running": entry.get("running", False),
            "saved": "saved" in entry.get("sources", []),
            "writable": locate.is_writable(newest.resources),
            "versions": [{"version": t.version, "patched": t.is_patched()} for t in targets],
            "newest": newest.version,
            "patched": newest.is_patched(),
            "selection": {
                "mods": sel.get("mods") if "mods" in sel else None,
                "variants": sel.get("variants", {}),
                "stretchTabs": vp.tab_width_value(sel.get("stretchTabs")) or False,  # px, or False
            },
            "appliedMods": applied,
            "appliedVersion": sel.get("appliedVersion"),
            "needsReapply": bool(applied) and not newest.is_patched(),
            "current": {"mods": current_ids, "unknown": unknown, "variants": current_variants},
            "custom": custom,
            "stageDir": str(stage),
        }

    @staticmethod
    def _bundle_files(target):
        names = []
        for name, rx in ((vp.BUNDLE_CSS, BUNDLE_CSS_MOD_RE), (vp.BUNDLE_JS, BUNDLE_JS_MOD_RE)):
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
                            "label": entry.get("label", ""), "error": str(e)})
        return {
            "platform": platform_name(),
            "installs": out,
            "unsupported": unsupported,
            "repoUrl": REPO_URL,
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
    def apply(self, location, mods, variants, stretch_tabs):
        stretch_tabs = vp.tab_width_value(stretch_tabs) or False  # max tab width in px, or False for Vivaldi's own
        location = self._known_location(location)
        out = io.StringIO()
        with self.lock, contextlib.redirect_stdout(out):
            catalog = self.catalog()
            stage = self.store.stage_dir(location)
            ids = vp.stage_selection(catalog, mods, variants, stage)
            newest = vp.find_targets(location)[0]
            if not ids and not stretch_tabs and not self._has_custom(stage):
                self._run(location, ["unpatch"], newest, vp.do_unpatch, stage, stretch_tabs)
            else:
                self._run(location, ["patch"], newest, vp.do_patch, stage, stretch_tabs)
            self.store.set_selection(location, mods=list(mods), variants=variants, stretchTabs=stretch_tabs,
                                     appliedMods=ids, appliedVersion=newest.version)
        return {"log": out.getvalue(), "mods": ids, "running": locate.vivaldi_running(location)}

    def remove(self, location):
        location = self._known_location(location)
        out = io.StringIO()
        with self.lock, contextlib.redirect_stdout(out):
            newest = vp.find_targets(location)[0]
            self._run(location, ["unpatch"], newest, vp.do_unpatch, self.store.stage_dir(location), False)
            self.store.set_selection(location, mods=[], appliedMods=[], appliedVersion=None)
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
        if path in ("/app.js", "/style.css", "/markdown.js"):
            return self._static(path[1:])
        if path.startswith("/file/"):
            return self._repo_file(path[len("/file/"):])
        if path.startswith("/theme/") and path.endswith(".zip"):
            data = self.app.theme_zip(path[len("/theme/"):-4])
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
                return self._send(200, app.apply(body.get("location", ""), mods, variants,
                                                 body.get("stretchTabs")))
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
        ctype = mimetypes.guess_type(name)[0] or "application/octet-stream"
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
