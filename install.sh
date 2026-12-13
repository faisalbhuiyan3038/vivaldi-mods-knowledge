#!/bin/sh
# Vivaldi Mods installer for macOS and Linux.
#
#   curl -fsSL https://raw.githubusercontent.com/faisalbhuiyan3038/vivaldi-mods-knowledge/main/install.sh | sh
#
# What it does, and nothing more:
#   1. Downloads this project (the latest release, or main if there is none) into
#      ~/Library/Application Support/vivaldi-mods (macOS) or ~/.local/share/vivaldi-mods (Linux).
#   2. Finds Python 3.8+; if there is none, downloads a private copy into that same folder
#      (no admin rights, nothing installed system-wide).
#   3. Opens the Vivaldi Mods page in your web browser, where you pick mods.
#   4. Offers a "Vivaldi Mods" shortcut, so next time you don't need this command.
# Remove everything later by deleting that folder (and the shortcut).
#
# Optional settings (environment variables):
#   VIVALDI_MODS_REF=main         use a branch or tag instead of the latest release
#   VIVALDI_MODS_SOURCE=<path>    use a local copy of the project or an archive (for testing)
#   VIVALDI_MODS_HOME=<folder>    keep everything in another folder
#   VIVALDI_MODS_NO_UI=1          set up only, don't open the page
#   VIVALDI_MODS_NO_SHORTCUT=1    don't offer a shortcut

set -u

REPO="faisalbhuiyan3038/vivaldi-mods-knowledge"
SCRIPT_URL="https://raw.githubusercontent.com/$REPO/main/install.sh"
# Used only when Python is missing: a standalone CPython build (python-build-standalone).
PY_FALLBACK_RELEASE="20241016"
PY_FALLBACK_VERSION="3.12.7"

say() { printf '%s\n' "$*"; }
step() { printf '\n==> %s\n' "$*"; }
fail() {
    printf '\nSorry, that did not work: %s\n' "$*" >&2
    exit 1
}

# True when there is a terminal to talk to (stdin may be this script, piped into sh).
have_tty() { (: < /dev/tty > /dev/tty) 2>/dev/null; }

# Ask a yes/no question on the terminal even when this script is piped into sh.
ask_yes() {
    have_tty || return 1
    printf '%s [Y/n] ' "$1" > /dev/tty
    read -r answer < /dev/tty || return 1
    case "$answer" in [nN]*) return 1 ;; *) return 0 ;; esac
}

download() { # url dest
    if command -v curl >/dev/null 2>&1; then
        curl -fsSL --retry 2 -o "$2" "$1"
    elif command -v wget >/dev/null 2>&1; then
        wget -q -O "$2" "$1"
    else
        fail "this needs curl or wget to download files."
    fi
}

fetch_text() { # url -> stdout
    if command -v curl >/dev/null 2>&1; then
        curl -fsSL "$1" 2>/dev/null
    else
        wget -q -O - "$1" 2>/dev/null
    fi
}

data_dir() {
    if [ -n "${VIVALDI_MODS_HOME:-}" ]; then
        printf '%s' "$VIVALDI_MODS_HOME"
    elif [ "$(uname -s)" = "Darwin" ]; then
        printf '%s' "$HOME/Library/Application Support/vivaldi-mods"
    else
        printf '%s' "${XDG_DATA_HOME:-$HOME/.local/share}/vivaldi-mods"
    fi
}

# ---------------------------------------------------------------- the project files

latest_release() {
    fetch_text "https://api.github.com/repos/$REPO/releases/latest" |
        sed -n 's/.*"tag_name"[[:space:]]*:[[:space:]]*"\([^"]*\)".*/\1/p' | head -n 1
}

commit_of() { # ref -> the commit it points at (one tiny request), or nothing
    sha="$(if command -v curl >/dev/null 2>&1; then
               curl -fsSL --max-time 20 -H 'Accept: application/vnd.github.sha' "https://api.github.com/repos/$REPO/commits/$1" 2>/dev/null
           else
               wget -q -T 20 --header='Accept: application/vnd.github.sha' -O - "https://api.github.com/repos/$REPO/commits/$1" 2>/dev/null
           fi)"
    case "$sha" in
        *[!0-9a-f]* | "") ;;
        *) [ ${#sha} -eq 40 ] && printf '%s' "$sha" ;;
    esac
}

get_project() { # data dir
    data="$1"
    sha=""
    tmp="$data/download.tmp"
    rm -rf "$tmp"
    mkdir -p "$tmp/x" || fail "can't write to $data"

    if [ -n "${VIVALDI_MODS_SOURCE:-}" ] && [ -d "$VIVALDI_MODS_SOURCE" ]; then
        say "Using the local copy in $VIVALDI_MODS_SOURCE"
        ref="local"
        (cd "$VIVALDI_MODS_SOURCE" && tar -cf - --exclude=.git --exclude=__pycache__ --exclude=node_modules .) | (mkdir -p "$tmp/x/src" && cd "$tmp/x/src" && tar -xf -) ||
            fail "couldn't copy $VIVALDI_MODS_SOURCE"
    else
        if [ -n "${VIVALDI_MODS_SOURCE:-}" ]; then
            ref="custom"
            url="$VIVALDI_MODS_SOURCE"
        else
            ref="${VIVALDI_MODS_REF:-}"
            [ -n "$ref" ] || ref="$(latest_release)"
            [ -n "$ref" ] || ref="main"
            # Nothing new since last time: keep the copy we have.
            sha="$(commit_of "$ref")"
            if [ -n "$sha" ] && [ -f "$data/repo/tools/patcher/vivaldi_patcher.py" ] &&
                    [ "$(cat "$data/repo/.vivaldi-mods-sha" 2>/dev/null)" = "$sha" ]; then
                printf '%s\n' "$ref" > "$data/repo/.vivaldi-mods-ref"
                rm -rf "$tmp"
                say "Vivaldi Mods is up to date ($ref)."
                return 0
            fi
            url="https://codeload.github.com/$REPO/tar.gz/${sha:-$ref}"
        fi
        say "Downloading Vivaldi Mods ($ref)..."
        if [ -f "$url" ]; then cp "$url" "$tmp/project.tar.gz"; else download "$url" "$tmp/project.tar.gz"; fi ||
            { rm -rf "$tmp"; return 1; }
        tar -xzf "$tmp/project.tar.gz" -C "$tmp/x" || { rm -rf "$tmp"; return 1; }
    fi

    src="$(find "$tmp/x" -mindepth 1 -maxdepth 1 -type d | head -n 1)"
    if [ -z "$src" ] || [ ! -f "$src/tools/patcher/vivaldi_patcher.py" ]; then
        rm -rf "$tmp"
        return 1
    fi
    printf '%s\n' "$ref" > "$src/.vivaldi-mods-ref"
    [ -z "$sha" ] || printf '%s\n' "$sha" > "$src/.vivaldi-mods-sha"
    rm -rf "$data/repo.old"
    [ -d "$data/repo" ] && mv "$data/repo" "$data/repo.old"
    mv "$src" "$data/repo" || { [ -d "$data/repo.old" ] && mv "$data/repo.old" "$data/repo"; rm -rf "$tmp"; return 1; }
    rm -rf "$data/repo.old" "$tmp"
    return 0
}

# ---------------------------------------------------------------- Python

python_ok() { # command -> success if it runs Python 3.8+
    "$1" -c 'import sys; sys.exit(0 if sys.version_info >= (3, 8) else 1)' >/dev/null 2>&1
}

find_python() { # data dir -> prints a python command
    data="$1"
    if [ -x "$data/python/bin/python3" ] && python_ok "$data/python/bin/python3"; then
        printf '%s' "$data/python/bin/python3"
        return 0
    fi
    for cmd in python3 python3.13 python3.12 python3.11 python3.10 python3.9 python3.8 python; do
        path="$(command -v "$cmd" 2>/dev/null)" || continue
        # On a Mac without developer tools, /usr/bin/python3 only opens an install prompt.
        if [ "$(uname -s)" = "Darwin" ] && [ "$path" = "/usr/bin/python3" ] && ! xcode-select -p >/dev/null 2>&1; then
            continue
        fi
        if python_ok "$path"; then
            printf '%s' "$path"
            return 0
        fi
    done
    return 1
}

get_python() { # data dir -> downloads a private Python
    data="$1"
    case "$(uname -s)-$(uname -m)" in
        Darwin-arm64) triple="aarch64-apple-darwin" ;;
        Darwin-x86_64) triple="x86_64-apple-darwin" ;;
        Linux-x86_64) triple="x86_64-unknown-linux-gnu" ;;
        Linux-aarch64 | Linux-arm64) triple="aarch64-unknown-linux-gnu" ;;
        *) return 1 ;;
    esac
    # The newest 3.12 build, or a known one if GitHub's API can't be reached.
    url="$(fetch_text "https://api.github.com/repos/astral-sh/python-build-standalone/releases/latest" |
        grep -o "https://[^\"]*/cpython-3\.12\.[0-9]*[^\"]*-$triple-install_only\.tar\.gz" | head -n 1)"
    [ -n "$url" ] || url="https://github.com/astral-sh/python-build-standalone/releases/download/$PY_FALLBACK_RELEASE/cpython-$PY_FALLBACK_VERSION%2B$PY_FALLBACK_RELEASE-$triple-install_only.tar.gz"
    say "Downloading a private copy of Python (about 20 MB, kept in $data/python)..."
    rm -rf "$data/python" "$data/python.tar.gz"
    download "$url" "$data/python.tar.gz" || return 1
    tar -xzf "$data/python.tar.gz" -C "$data" || return 1   # unpacks to ./python
    rm -f "$data/python.tar.gz"
    python_ok "$data/python/bin/python3"
}

# ---------------------------------------------------------------- shortcut

make_launcher() { # data dir -> writes the script the shortcut runs: it updates, then opens the page
    data="$1"
    launcher="$data/vivaldi-mods.sh"
    if [ -f "$data/repo/install.sh" ]; then
        cp "$data/repo/install.sh" "$launcher.tmp" || return 1
    else
        download "$SCRIPT_URL" "$launcher.tmp" || return 1
    fi
    chmod +x "$launcher.tmp"
    # A rename, not an overwrite: the shortcut may be running the old copy right now.
    mv "$launcher.tmp" "$launcher"
}

offer_shortcut() { # data dir
    data="$1"
    [ -z "${VIVALDI_MODS_NO_SHORTCUT:-}" ] || return 0
    [ ! -f "$data/.shortcut-asked" ] || return 0
    have_tty || return 0
    make_launcher "$data" || return 0
    touch "$data/.shortcut-asked"
    if [ "$(uname -s)" = "Darwin" ]; then
        where="$HOME/Desktop/Vivaldi Mods.command"
        ask_yes "Put a \"Vivaldi Mods\" icon on your Desktop, so next time you can just double-click it?" || return 0
        {
            printf '#!/bin/sh\n'
            printf '# Opens Vivaldi Mods (updates it first). Made by the Vivaldi Mods installer.\n'
            printf 'VIVALDI_MODS_HOME="%s" VIVALDI_MODS_NO_SHORTCUT=1 exec /bin/sh "%s"\n' "$data" "$data/vivaldi-mods.sh"
        } > "$where" && chmod +x "$where" && say "Added: $where"
    else
        apps="${XDG_DATA_HOME:-$HOME/.local/share}/applications"
        where="$apps/vivaldi-mods.desktop"
        ask_yes "Add \"Vivaldi Mods\" to your applications menu, so next time you can open it from there?" || return 0
        mkdir -p "$apps"
        {
            printf '[Desktop Entry]\nType=Application\nName=Vivaldi Mods\n'
            printf 'Comment=Pick and install mods for the Vivaldi browser\n'
            printf 'Exec=env "VIVALDI_MODS_HOME=%s" VIVALDI_MODS_NO_SHORTCUT=1 /bin/sh "%s"\n' "$data" "$data/vivaldi-mods.sh"
            printf 'Icon=vivaldi\nTerminal=true\nCategories=Utility;Network;\n'
        } > "$where" && say "Added: Vivaldi Mods, in your applications menu"
    fi
}

# ---------------------------------------------------------------- main

main() {
    say "Vivaldi Mods installer"
    data="$(data_dir)"
    mkdir -p "$data" || fail "can't create $data"

    step "Getting the mods"
    if ! get_project "$data"; then
        if [ -f "$data/repo/tools/patcher/vivaldi_patcher.py" ]; then
            say "Couldn't download the latest version (offline?). Using the copy from last time."
        else
            fail "couldn't download the project. Check your internet connection and try again."
        fi
    fi

    step "Checking for Python"
    if py="$(find_python "$data")"; then
        say "Using $py"
    else
        say "Python 3 isn't installed."
        get_python "$data" || fail "couldn't get Python. Install Python 3 (python.org, or your package manager: e.g. sudo apt install python3) and run this again."
        py="$data/python/bin/python3"
        say "Using $py"
    fi

    # Keep the shortcut's script as new as the project.
    [ ! -f "$data/vivaldi-mods.sh" ] || make_launcher "$data"
    offer_shortcut "$data"

    if [ -n "${VIVALDI_MODS_NO_UI:-}" ]; then
        step "Ready"
        say "Set up in $data. Open the page with:"
        say "  \"$py\" \"$data/repo/tools/patcher/vivaldi_patcher.py\" ui"
        return 0
    fi

    step "Opening the Vivaldi Mods page in your browser"
    VIVALDI_MODS_REF="$(cat "$data/repo/.vivaldi-mods-ref" 2>/dev/null || printf 'main')"
    export VIVALDI_MODS_REF
    # stdin from the terminal, not from this script (which may be piped into sh).
    if have_tty; then
        "$py" "$data/repo/tools/patcher/vivaldi_patcher.py" ui < /dev/tty
    else
        "$py" "$data/repo/tools/patcher/vivaldi_patcher.py" ui < /dev/null
    fi
}

# Everything runs from here, so a download cut short can't run half a script.
main "$@"
