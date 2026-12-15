# Install mods, step by step

You paste one line into a terminal once. A page opens in your web browser; there you switch mods on, press **Apply** and restart Vivaldi. You need no coding, no Git and no Python setup.

- [Windows](#windows) · [macOS](#macos) · [Linux](#linux)
- [Using the page](#using-the-page)
- [After a Vivaldi update](#after-a-vivaldi-update)
- [Standalone Vivaldi or a custom folder](#standalone-vivaldi-or-a-custom-folder)
- [Remove everything](#remove-everything)
- [If something goes wrong](#if-something-goes-wrong)

## Windows

1. Open the **Start** menu, type `PowerShell` and press **Enter**. A blue or black window opens.
2. Copy this line, right-click inside the window to paste it, and press **Enter**:

   ```powershell
   irm https://raw.githubusercontent.com/faisalbhuiyan3038/vivaldi-mods-knowledge/main/install.ps1 | iex
   ```

3. It downloads the mods (about 1 MB; pictures load on the page as you scroll) into `%LOCALAPPDATA%\vivaldi-mods`. Next time it only downloads again if something changed. If you don't have Python, it also downloads Python's official no-install version from python.org into that folder. Nothing is installed system-wide.
4. It asks **Add "Vivaldi Mods" to your Start menu?** Press **Enter** for yes. Next time, open **Vivaldi Mods** from the Start menu instead of pasting the line.
5. The Vivaldi Mods page opens in your browser. Leave the PowerShell window open while you use it; it closes when you close the page.

If Vivaldi is installed for all users (in `C:\Program Files`), Windows shows a **"Do you want to allow this app to make changes?"** prompt when you press Apply. Press **Yes**; it's needed to change files in Program Files. The usual Vivaldi install (just for you) never asks.

## macOS

1. Open **Terminal**: press **⌘ Space**, type `Terminal`, press **Enter**.
2. Paste this line and press **Enter**:

   ```sh
   curl -fsSL https://raw.githubusercontent.com/faisalbhuiyan3038/vivaldi-mods-knowledge/main/install.sh | sh
   ```

3. It downloads the mods into `~/Library/Application Support/vivaldi-mods`. If your Mac has no working Python, it downloads a private copy into that folder (about 20 MB) instead of asking you to install developer tools.
4. It asks whether to put a **Vivaldi Mods** icon on your Desktop. Press **Enter** for yes. Next time, double-click that icon instead of pasting the line.
5. The Vivaldi Mods page opens in your browser. Leave Terminal open while you use it.

Two prompts you may see when you press **Apply**:

- **Your password.** Vivaldi in `/Applications` usually belongs to the system, so macOS asks for your password to change it.
- **"Terminal was prevented from modifying apps on your Mac."** Open **System Settings → Privacy & Security → App Management**, switch on **Terminal** (or the terminal app you use), then press **Apply** again.

Changing files inside Vivaldi.app breaks its code signature. Vivaldi still runs normally; community mod scripts have worked this way for years. A Vivaldi update replaces the app, which removes the mods (see [After a Vivaldi update](#after-a-vivaldi-update)).

## Linux

1. Open a terminal (often **Ctrl+Alt+T**).
2. Paste this line and press **Enter**:

   ```sh
   curl -fsSL https://raw.githubusercontent.com/faisalbhuiyan3038/vivaldi-mods-knowledge/main/install.sh | sh
   ```

3. It downloads the mods into `~/.local/share/vivaldi-mods`, uses your system's Python 3 (or downloads a private copy if there is none), and offers to add **Vivaldi Mods** to your applications menu.
4. Vivaldi in `/opt/vivaldi` belongs to root, so Apply asks for your password (a system password dialog). Without a desktop password dialog, the page shows the exact `sudo` command to run instead.

**Snap and Flatpak:** those versions of Vivaldi are read-only, so nothing can mod them. The page says so if it finds one. Install the `.deb` or `.rpm` from [vivaldi.com](https://vivaldi.com/download/) to use mods.

## Using the page

![The Vivaldi Mods page](../images/installer-page.jpg)

- **At the top** is the Vivaldi it found. If you have more than one (say, normal and Snapshot), press it to pick another. Each keeps its own mods.
- **On the left** are categories: Tabs, Look, Pages and media and so on. **Switched on** shows only what's on. **Search** looks through mods, themes and options at once.
- **In the middle**, tick a mod to switch it on. Some mods need a helper. It comes along by itself and goes away when nothing needs it.
- **On the right** is everything about the mod you picked: a picture (some have a before/after slider), what it needs, its style choices, options and known issues. Some mods work better with an extra one, and **Better with** offers to add it.
- **Themes** are regular Vivaldi themes to download and import.

![A mod's details](../images/installer-details.jpg)

Nothing changes in Vivaldi until you apply:

1. Press **Review** to compare what Vivaldi has now with what it will have after a restart. **Undo** puts everything back the way it was.
2. Press **Apply**. When it says **Your mods are in**, restart Vivaldi: close every Vivaldi window, then open it again.

**Turn all off** (under **All mods** and **Switched on**) unticks every mod. **Options → Remove all mods** puts Vivaldi back to normal right away.

**Conflicts:** two mods that change the same parts of Vivaldi (Halo and Prism) can't be on together. Switching one on switches the other off, and the page tells you.

**Profiles:** when Vivaldi has more than one profile, a second menu at the top picks whose mods you're changing. Every profile starts with the shared mods. Pick a profile and press **Start empty** to build its own set, or **Start from a copy** (or just tick a mod) to begin with the shared ones. The other profiles don't change, like Firefox profiles. **Use the shared mods again** undoes it. The tab width and picture-in-picture always apply to every profile. If a slow computer sometimes opens a profile with the shared mods instead of its own, raise **Options → Profile wait**.

![Done](../images/installer-done.png)

If you already had mods from this collection installed by hand or with the patcher, the page reads them from Vivaldi and shows them switched on, so you carry on from where you were.

**Your own files:** to keep a mod from somewhere else, put its `.css` or `.js` file in the folder shown under **Options → Your own files**, then press Apply. It loads after the mods from the page.

## After a Vivaldi update

Every Vivaldi update installs a fresh copy of Vivaldi's own files, which switches your mods off. Your choices are remembered, so:

1. Open **Vivaldi Mods** (Start menu, Desktop icon or apps menu), or paste the line again.
2. The page says **"Vivaldi updated, which switched your mods off"**. Press **Re-apply**.
3. Restart Vivaldi.

Opening it again also downloads the newest version of the mods, with any fixes.

## Standalone Vivaldi or a custom folder

The page finds normal installs and any Vivaldi that is running. For a standalone Vivaldi, or one in an unusual place, press the Vivaldi at the top, then **Add a Vivaldi folder**, and paste one of these:

| System | Paste |
|---|---|
| Windows | The folder you unpacked standalone Vivaldi into, its `Application` folder, or the full path of `vivaldi.exe` |
| macOS | The path of the app, e.g. `/Applications/Vivaldi Snapshot.app` |
| Linux | The install folder, e.g. `/opt/vivaldi-snapshot` |

The page remembers it next time.

## Remove everything

1. On the page, press **Remove all mods from this Vivaldi** at the bottom (for each Vivaldi you modded). Vivaldi goes back to normal; your settings, tabs and themes are untouched.
2. Delete the Vivaldi Mods folder:
   - Windows: `%LOCALAPPDATA%\vivaldi-mods` (paste that into File Explorer's address bar)
   - macOS: `~/Library/Application Support/vivaldi-mods`
   - Linux: `~/.local/share/vivaldi-mods`
3. Delete the shortcut: **Vivaldi Mods** in the Start menu, `Vivaldi Mods.command` on the Mac Desktop, or `~/.local/share/applications/vivaldi-mods.desktop` on Linux.

## If something goes wrong

| What you see | What to do |
|---|---|
| The page didn't open | Copy the address printed in the terminal window into your browser. |
| "The page lost its connection" | The terminal window was closed. Open Vivaldi Mods again. |
| "We couldn't find Vivaldi" | Use **Add a Vivaldi folder** (see above). |
| A mod doesn't show up after Apply | Restart Vivaldi fully: close every window, and on Windows check that no Vivaldi icon is left in the tray. |
| A mod breaks Vivaldi or looks wrong | Switch it off and Apply, or **Remove all mods**. Then [open an issue](https://github.com/faisalbhuiyan3038/vivaldi-mods-knowledge/issues/new/choose) and paste what **Details** shows after Apply. |
| "Admin permission was refused" | You pressed No on the permission prompt. Press Apply again and allow it. On a Mac, see the App Management note under [macOS](#macos). |
| Windows: "running scripts is disabled" | That happens only if you saved the script and ran it as a file. Use the one-line command as written; it doesn't need that setting. |

The installer only downloads from GitHub (this project, and a standalone Python if needed) and python.org (Python on Windows). The page runs on your own computer at `127.0.0.1`, with a private key in its address so no website can control it.
