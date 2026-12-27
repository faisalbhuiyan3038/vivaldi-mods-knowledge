# Containers: several logins in one window

**Deliverable:** `mods/js/containers/` (a mod the installer lists) with its helper extension in `mods/js/containers/helper/`, and `mods/js/container-windows/` as a separate option. Both come with live tests and a README.

## Why it is built this way

| Approach | Verdict |
|---|---|
| `<webview partition>` per tab | Vivaldi ignores it and uses the default storage |
| Blocking `webRequest`, or `declarativeNetRequest`, from `window.html` | Refused: those permissions are for extensions, and Vivaldi's UI is an app |
| Another profile's page shown in this window (`<webview windowId>`) | Isolated, but not a tab, and it crashes the browser when that profile's window closes |
| **Mod + small helper extension (chosen)** | The helper holds per-tab header rules and the page script. The mod keeps the cookies and does everything else |
| A Vivaldi profile per container | Strongest isolation, but in its own window. Offered as *Container Windows* |

## Parts

- `containers-core.js`: pure logic. Parses `Set-Cookie`, keeps the jar, turns a jar into header rules.
- `Containers.js`: the engine (one window leads, through a Web Lock) and the UI (every window).
- `helper/`: `sw.js` applies the rules it is sent, `shim.js` namespaces storage in the page, `relay.js` passes `document.cookie` writes on.

## Rules the code must keep

1. A container tab never sends or stores the browser's real cookies. No helper means no container tab.
2. A redirect that sets a cookie is held until the rules know the cookie.
3. A tab opened from a container page sends nothing until it has been put in that container.
4. Cookies follow Domain, Path, Secure, HttpOnly, SameSite and expiry.
5. The saved jar is encrypted with the operating system's key.

## Phases, each proved live before the next

1. Isolation engine: cookies, storage, redirects, new tabs, restart, helper missing
2. Containers: create, edit, delete, colours, menus, toolbar button, shortcuts
3. Always open in, ask first, limit to sites
4. Temporary, hide, sort, clear, proxy
5. Container Windows
6. Real sites without signing in, installer support, docs

## Not a goal

A security boundary against hostile pages, Mozilla VPN, account sync.
