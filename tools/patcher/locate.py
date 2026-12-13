"""Find Vivaldi installs (installed, standalone, custom location) on Windows, macOS and Linux.

A *location* is the folder a user would point at: the Windows `Application` folder,
a macOS `Vivaldi.app`, or the Linux install root (`/opt/vivaldi`). Each location holds
one or more `resources/vivaldi` folders (one per version while an update is pending).
"""

import os
import re
import subprocess
import sys
from pathlib import Path

VERSION_RE = re.compile(r"^\d+(\.\d+){3}$")
VERSION_IN_TEXT_RE = re.compile(r"(\d+\.\d+\.\d+\.\d+)")

IS_WIN = os.name == "nt"
IS_MAC = sys.platform == "darwin"

# Relative to a location, newest layouts first.
RESOURCE_PATTERNS = (
    "*/resources/vivaldi",                                         # Windows: Application/<ver>/...
    "Application/*/resources/vivaldi",                             # Windows standalone root
    "Contents/Frameworks/*.framework/Versions/*/Resources/vivaldi",  # macOS .app
    "resources/vivaldi",                                           # Linux root, or one version folder
)

UNSUPPORTED_HINTS = (
    ("/snap/", "Vivaldi from the Snap Store is read-only, so it can't be modded. "
               "Install the .deb or .rpm from vivaldi.com instead."),
    ("flatpak", "Vivaldi from Flatpak is read-only, so it can't be modded. "
                "Install the .deb or .rpm from vivaldi.com instead."),
)


def version_key(version):
    try:
        return tuple(int(p) for p in version.split("."))
    except ValueError:
        return ()


# ---------------------------------------------------------------- resources folders

def resource_dirs(location):
    """[(resources dir, version)] under a location, newest first."""
    location = Path(location)
    if not location.is_dir():
        return []
    found, seen = [], set()
    for pattern in RESOURCE_PATTERNS:
        try:
            matches = sorted(location.glob(pattern), key=lambda p: "Current" in p.parts)
        except OSError:
            continue
        for res in matches:
            if not (res / "window.html").is_file():
                continue
            try:
                real = res.resolve()
            except OSError:
                real = res
            if real in seen:
                continue
            seen.add(real)
            version = res.parent.parent.name
            found.append((res, version if VERSION_RE.match(version) else None))
    if any(v is None for _, v in found):
        guessed = guess_version(location)
        found = [(r, v or guessed or "installed") for r, v in found]
    found.sort(key=lambda rv: version_key(rv[1]), reverse=True)
    return found


def guess_version(location):
    """Version of a Linux-style install with no version folder, from `vivaldi --version`."""
    for name in ("vivaldi", "vivaldi-bin", "vivaldi-stable", "vivaldi-snapshot"):
        exe = Path(location) / name
        if exe.is_file() and os.access(exe, os.X_OK):
            try:
                out = subprocess.run([str(exe), "--version"], capture_output=True, text=True,
                                     timeout=15).stdout
            except (OSError, subprocess.SubprocessError):
                continue
            m = VERSION_IN_TEXT_RE.search(out)
            if m:
                return m.group(1)
    return None


def resolve_location(path):
    """Turn whatever the user pasted (vivaldi.exe, Application folder, standalone folder,
    Vivaldi.app, /opt/vivaldi, a version or resources folder) into a location, or None."""
    if not path:
        return None
    p = Path(str(path).strip().strip('"').strip("'")).expanduser()
    if not p.exists():
        return None
    candidate = p if p.is_dir() else p.parent
    for _ in range(7):
        if resource_dirs(candidate):
            # A version folder: use its parent so every version is seen.
            if VERSION_RE.match(candidate.name) and resource_dirs(candidate.parent):
                candidate = candidate.parent
            # A standalone root: use its Application folder.
            elif (candidate / "Application").is_dir() and resource_dirs(candidate / "Application"):
                candidate = candidate / "Application"
            return candidate
        if candidate.parent == candidate:
            break
        candidate = candidate.parent
    return None


def unsupported_reason(path):
    text = str(path).replace("\\", "/").lower()
    for hint, reason in UNSUPPORTED_HINTS:
        if hint in text:
            return reason
    return None


def describe(location):
    """Short label: Installed / Standalone / Snapshot."""
    loc = Path(location)
    text = str(loc).lower()
    kind = "Snapshot" if "snapshot" in text else "Vivaldi"
    if IS_WIN:
        defaults = {os.path.normcase(str(p)) for p in _default_paths()}
        if os.path.normcase(str(loc)) in defaults:
            return kind
        if (loc.parent / "User Data").is_dir():
            return f"{kind} (standalone)"
        return f"{kind} (custom folder)"
    return kind


def is_writable(folder):
    test = Path(folder) / ".vivaldi-mods-write-test"
    try:
        with open(test, "w") as f:
            f.write("x")
        test.unlink()
        return True
    except OSError:
        return False


# ---------------------------------------------------------------- running Vivaldi

def _win_process_paths():
    import ctypes
    from ctypes import wintypes
    psapi = ctypes.WinDLL("psapi")
    k32 = ctypes.WinDLL("kernel32")
    k32.OpenProcess.restype = wintypes.HANDLE
    k32.OpenProcess.argtypes = (wintypes.DWORD, wintypes.BOOL, wintypes.DWORD)
    k32.CloseHandle.argtypes = (wintypes.HANDLE,)
    k32.QueryFullProcessImageNameW.argtypes = (wintypes.HANDLE, wintypes.DWORD,
                                               wintypes.LPWSTR, ctypes.POINTER(wintypes.DWORD))
    pids = (wintypes.DWORD * 8192)()
    needed = wintypes.DWORD()
    if not psapi.EnumProcesses(pids, ctypes.sizeof(pids), ctypes.byref(needed)):
        return []
    out = set()
    buf = ctypes.create_unicode_buffer(32768)
    for pid in pids[:needed.value // ctypes.sizeof(wintypes.DWORD)]:
        handle = k32.OpenProcess(0x1000, False, pid)  # PROCESS_QUERY_LIMITED_INFORMATION
        if not handle:
            continue
        try:
            size = wintypes.DWORD(len(buf))
            if k32.QueryFullProcessImageNameW(handle, 0, buf, ctypes.byref(size)):
                if os.path.basename(buf.value).lower() == "vivaldi.exe":
                    out.add(buf.value)
        finally:
            k32.CloseHandle(handle)
    return sorted(out)


def running_vivaldi_paths():
    """Executable paths of running Vivaldi processes (best effort)."""
    try:
        if IS_WIN:
            return _win_process_paths()
        if IS_MAC:
            out = subprocess.run(["ps", "-axo", "comm="], capture_output=True, text=True, timeout=10).stdout
            return sorted({l.strip() for l in out.splitlines()
                           if ".app/Contents/MacOS/" in l and os.path.basename(l.strip()).startswith("Vivaldi")})
        paths = set()
        for exe in Path("/proc").glob("[0-9]*/exe"):
            try:
                target = os.readlink(exe)
            except OSError:
                continue
            if os.path.basename(target) in ("vivaldi-bin", "vivaldi"):
                paths.add(target)
        return sorted(paths)
    except Exception:  # never let detection break the tool
        return []


def vivaldi_running(location=None):
    paths = running_vivaldi_paths()
    if location is None:
        return bool(paths)
    loc = os.path.normcase(str(Path(location).resolve()))
    return any(os.path.normcase(str(Path(p).resolve())).startswith(loc) for p in paths)


# ---------------------------------------------------------------- detection

def _registry_paths():
    import winreg
    out = []
    roots = ((winreg.HKEY_CURRENT_USER, 0), (winreg.HKEY_LOCAL_MACHINE, 0),
             (winreg.HKEY_LOCAL_MACHINE, winreg.KEY_WOW64_32KEY))
    uninstall = r"Software\Microsoft\Windows\CurrentVersion\Uninstall"
    for root, flag in roots:
        try:
            with winreg.OpenKey(root, uninstall, 0, winreg.KEY_READ | flag) as key:
                for i in range(winreg.QueryInfoKey(key)[0]):
                    try:
                        with winreg.OpenKey(key, winreg.EnumKey(key, i)) as sub:
                            name = str(winreg.QueryValueEx(sub, "DisplayName")[0])
                            if not name.lower().startswith("vivaldi"):
                                continue
                            for value in ("InstallLocation", "DisplayIcon"):
                                try:
                                    v = str(winreg.QueryValueEx(sub, value)[0]).split(",")[0].strip('"')
                                    if v:
                                        out.append(v)
                                except OSError:
                                    pass
                    except OSError:
                        continue
        except OSError:
            continue
        try:
            with winreg.OpenKey(root, r"Software\Microsoft\Windows\CurrentVersion\App Paths\vivaldi.exe",
                                0, winreg.KEY_READ | flag) as key:
                out.append(str(winreg.QueryValueEx(key, "")[0]).strip('"'))
        except OSError:
            pass
    return out


def _default_paths():
    home = Path.home()
    if IS_WIN:
        out = []
        for env in ("LOCALAPPDATA", "ProgramFiles", "ProgramFiles(x86)"):
            base = os.environ.get(env)
            if base:
                out += [Path(base) / "Vivaldi" / "Application", Path(base) / "Vivaldi Snapshot" / "Application"]
        return out
    if IS_MAC:
        return [base / name for base in (Path("/Applications"), home / "Applications")
                for name in ("Vivaldi.app", "Vivaldi Snapshot.app")]
    return [Path("/opt/vivaldi"), Path("/opt/vivaldi-snapshot"), Path("/usr/share/vivaldi"),
            Path("/usr/lib/vivaldi"), Path("/usr/lib64/vivaldi")]


def _unsupported_installs():
    if IS_WIN or IS_MAC:
        return []
    out = []
    for p in (Path("/snap/vivaldi"), Path("/var/lib/flatpak/app/com.vivaldi.Vivaldi"),
              Path.home() / ".local/share/flatpak/app/com.vivaldi.Vivaldi"):
        if p.exists():
            out.append({"location": str(p), "unsupported": unsupported_reason(p)})
    return out


def detect(extra=()):
    """Every Vivaldi location found, as dicts: location, label, sources, running.
    `extra` = locations the user added before (they come first)."""
    candidates = [(p, "saved") for p in extra]
    running = running_vivaldi_paths()
    candidates += [(p, "running") for p in running]
    if IS_WIN:
        try:
            candidates += [(p, "registry") for p in _registry_paths()]
        except Exception:
            pass
    candidates += [(p, "default") for p in _default_paths()]

    installs, index = [], {}
    for raw, source in candidates:
        loc = resolve_location(raw)
        if loc is None:
            continue
        key = os.path.normcase(str(loc.resolve()))
        if key in index:
            if source not in index[key]["sources"]:
                index[key]["sources"].append(source)
            continue
        entry = {"location": str(loc), "label": describe(loc), "sources": [source]}
        index[key] = entry
        installs.append(entry)
    for entry in installs:
        entry["running"] = vivaldi_running(entry["location"]) if running else False
    return installs, _unsupported_installs()


# ---------------------------------------------------------------- Vivaldi profiles

def user_data_dirs(location):
    """Vivaldi's user data folders for a location (where its profiles live), existing ones only."""
    loc = Path(location)
    snapshot = "snapshot" in str(loc).lower()
    out = []
    if IS_WIN:
        out.append(loc.parent / "User Data")  # installed per user, and standalone
        base = os.environ.get("LOCALAPPDATA")
        if base and not (out[0] / "Local State").is_file():
            # Installed for all users: its data still lives in the user's AppData.
            out.append(Path(base) / ("Vivaldi Snapshot" if snapshot else "Vivaldi") / "User Data")
    elif IS_MAC:
        out.append(Path.home() / "Library" / "Application Support" / ("Vivaldi Snapshot" if snapshot else "Vivaldi"))
    else:
        config = Path(os.environ.get("XDG_CONFIG_HOME", Path.home() / ".config"))
        out.append(config / ("vivaldi-snapshot" if snapshot else "vivaldi"))
    seen, found = set(), []
    for d in out:
        key = os.path.normcase(str(d))
        if key not in seen and (d / "Local State").is_file():
            seen.add(key)
            found.append(d)
    return found


def profiles(location):
    """Vivaldi's profiles for a location, from its Local State: [{path, dir, name}]."""
    import json
    out = []
    for data in user_data_dirs(location):
        try:
            state = json.loads((data / "Local State").read_text(encoding="utf-8-sig"))
            cache = state.get("profile", {}).get("info_cache", {})
        except (OSError, ValueError, AttributeError):
            continue
        for folder, info in sorted(cache.items(), key=lambda kv: (kv[0] != "Default", kv[0])):
            path = data / folder
            if path.is_dir():
                name = (info or {}).get("name") or folder
                out.append({"path": str(path), "dir": folder, "name": name})
    return out


def profile_key(path):
    """The form the loader in Vivaldi compares profile paths in: lower case, no trailing separator."""
    return str(path).rstrip("\\/").lower()


# ---------------------------------------------------------------- per-user data

def data_dir():
    env = os.environ.get("VIVALDI_MODS_HOME")
    if env:
        return Path(env)
    if IS_WIN:
        return Path(os.environ.get("LOCALAPPDATA", Path.home())) / "vivaldi-mods"
    if IS_MAC:
        return Path.home() / "Library" / "Application Support" / "vivaldi-mods"
    return Path(os.environ.get("XDG_DATA_HOME", Path.home() / ".local" / "share")) / "vivaldi-mods"
