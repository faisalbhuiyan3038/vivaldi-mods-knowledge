# Containers

Stay signed in to several accounts of the same site, side by side in one window. A tab in a container has its own cookies and site data, a coloured line and its name in the address bar. Works like Firefox's Multi-Account Containers and Brave's Containers. Needs a small helper extension, which you load once.

| | |
|---|---|
| **Type** | JS mod + helper extension |
| **Category** | Tabs |
| **Tested on** | Vivaldi 8.3.4191.64, Windows 11 (`test-containers.mjs` and `test-core.mjs`) |
| **Author** | [faisalbhuiyan3038](https://github.com/faisalbhuiyan3038) |
| **Requires** | [VividMenu](../vivid-menu/README.md); [ModCommands](../mod-commands/README.md) for the toolbar button and Quick Command (optional); [vivid-toast](../vivid-toast/README.md) for notes (optional) |

![Tabs in four containers, and the Containers list](screenshot.png)

## Set up

Vivaldi doesn't let its own interface change what a tab sends, so a helper extension does that part. Load it once per profile:

1. Open `vivaldi://extensions` and switch on **Developer mode**. Keep it on, or Vivaldi switches the helper off.
2. Click **Load unpacked** and choose the `mods/js/containers/helper` folder of this project. If you used the one-line installer on Windows, that is `%LOCALAPPDATA%\vivaldi-mods\repo\mods\js\containers\helper`.
3. Restart Vivaldi.

Leave the folder where it is: Vivaldi reads it at every start. Until the helper is on, **Containers** shows how to load it and opens no container tabs.

## What it does

**The Containers list: Alt+Shift+C**, the toolbar button, or **Containers** in Quick Commands. Pick a container to open a new tab in it. **Alt+Shift+1** to **9** do that directly. You start with Personal, Work, Banking and Shopping.

- **Right-click a tab ▸ Reopen in Container** moves the page to another container, or out of one. Works on a selection.
- **Right-click a link ▸ Open Link in Container.** Links you open from a container tab stay in that container.
- **Always open this site in…** Opening the site elsewhere then asks where you want it. Choose **Always** to stop asking. The site gets no request until you answer.
- **Edit containers… ▸ Limit to its own sites** sends every other site to a normal tab.
- **Temporary containers** are deleted, with their logins, when their last tab closes.
- **Hide** closes a container's tabs and remembers their pages. Picking the container again brings them back.
- **Sort tabs by container** groups loose tabs. Pinned and stacked tabs stay where they are.
- **Clear logins and site data** signs out one container only.
- **Proxy** sends a container's assigned sites through a proxy.

Container tabs keep their container and logins after a restart, and when you reopen a closed tab. Saved cookies are encrypted with your system's key.

## Install

Switch on **Containers** in the [Vivaldi Mods installer](../../../README.md#install-mods), press **Apply**, restart Vivaldi and follow [Set up](#set-up).

### By hand

1. Install [VividMenu](../vivid-menu/README.md) first.
2. Copy `containers-core.js` and `Containers.js` into the patcher's `js/` folder, in that order below `VividMenu.js` in `order.txt`.
3. Run `python tools/patcher/vivaldi_patcher.py patch`, restart Vivaldi and follow [Set up](#set-up).

## Known issues

- **It keeps logins apart; it is not a security wall.** Pages could detect it, and all containers share one IP address and browser fingerprint. For stronger separation use [Container Windows](../container-windows/README.md).
- Service workers are off in container tabs, so sites there have no push notifications and no offline mode.
- A normal tab's `localStorage` list also shows the container entries of the same site, under names starting with `__vct_`.
- The proxy goes by site, not by tab: an assigned site uses it in every tab. It replaces a proxy set in Vivaldi while it is on. Proxies that need a password aren't supported.
- **Hide** reloads pages when it brings them back, so text typed into a form is lost.
- "Clear" and deleting a container leave its old `localStorage` and databases on disk. Nothing reads them; clearing that site's data in Vivaldi removes them.
- A web app or extension that sends requests outside a tab uses the normal login. Private windows have no containers.
- After a Vivaldi update removes the mods, container tabs open as normal tabs until you apply the mods again. On the first start, their sites can be blocked for up to 15 seconds.

## How it works

`Containers.js` reads `Set-Cookie` from container tabs' responses, keeps the cookies per container, and turns them into `declarativeNetRequest` rules for those tabs, which the helper applies. The same rules stop the browser's own cookies from being sent or changed. The helper's page script gives the page its container's `document.cookie`, and prefixes the names of `localStorage`, `sessionStorage`, IndexedDB, caches, channels and locks. A redirect that sets a cookie is held until the rules include it.

## Testing

```
node mods/js/containers/test-core.mjs
VH_EXT=mods/js/containers/helper node tools/harness/vh.mjs launch <new empty folder>
VH_EXT=mods/js/containers/helper node mods/js/containers/test-containers.mjs <that folder>
```

Sandbox only: it closes tabs, resets the mod's storage and restarts the browser. Add part numbers (`1,3`) to run only those; part 1 makes the tabs the others use.
