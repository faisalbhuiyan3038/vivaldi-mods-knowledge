# Auto Stack

One click stacks the loose tabs of the current workspace: a toolbar button, or **Auto Stack Tabs** in Quick Commands (F2). With an AI provider set up it groups tabs by topic; without one it stacks tabs from the same site. The on-demand successor to [tidy-tabs](../../archived/tidy-tabs/README.md) and [ai-tab-stack](../../archived/ai-tab-stack/README.md).

| | |
|---|---|
| **Type** | JS mod |
| **Tested on** | Vivaldi 8.3 (Chromium 156), Windows 11 (`test-auto-stack.mjs`, 4 checks) |
| **Author** | [faisalbhuiyan3038](https://github.com/faisalbhuiyan3038) (AI prompt adapted from PaRr0tBoY's Tidy Tabs) |
| **Requires** | [ModCommands](../mod-commands/README.md). Optional: [mod-config](../mod-config/README.md) with an AI provider (or Ollama) for topic grouping, [vivid-toast](../vivid-toast/README.md) for the result toast |

![Auto Stack](screenshot.png)

## What it does

- Only **loose web tabs** in the **active workspace** are touched. Pinned tabs, tabs already in a stack, and start/settings pages stay where they are.
- **By site** (no AI): tabs sharing a site (`www.` ignored) become a stack named after the site. A site with one tab stays loose.
- **By topic** (AI): the model names 1–3 word stacks from the tab titles and may leave tabs out instead of guessing. Up to 80 tabs are sent: their site and title, nothing else. If the request fails, it stacks by site and says why.
- **Existing stacks:** a group whose name matches a stack in the workspace (case-insensitive) joins it, even a single tab. The AI is given your stack names so it can reuse them.

## Install

1. Copy `ModCommands.js` and `AutoStack.js` (plus `VividToast.js` if you want toasts) into the patcher's `js/` folder.
2. Run `python tools/patcher/vivaldi_patcher.py patch` and restart Vivaldi.
3. For topic grouping, install [mod-config](../mod-config/README.md) and add a provider with its key in **Settings → Appearance → Mod Config → AI Config**. Auto Stack uses the default provider, or the one picked for *Auto Stack* under Module Assignment. A local endpoint (Ollama) needs no key. Changes apply at the next click, without re-patching.

The button lands after the address field on first run. Move or remove it with **Customize Toolbar**; removed stays removed.

## How it works

The provider is read from Mod Config's saved file (`.askonpage/config.json` in OPFS) at each click. The AI request is a plain `fetch` to its endpoint from the mod itself (no VividAI), asking for `{"groups":[{"name","tab_ids"}]}` with `response_format: json_object`. The reply is untrusted: unknown or repeated tab ids are dropped.

Stacks are made with Chromium's standard tab groups API, which Vivaldi 8.3 maps onto stacks: `chrome.tabs.group({tabIds})` creates one, `chrome.tabGroups.update(id, {title})` names it, and `chrome.tabs.group({tabIds, groupId})` joins one. No private `tabsPrivate` calls. Read stack membership from `chrome.tabs.query` (its `groupId` is current; `chrome.tabs.get` can still say `-1` just after grouping).

## Testing

```
node tools/harness/vh.mjs launch
node mods/js/auto-stack/test-auto-stack.mjs
```

Sandbox only: it starts by closing the window's tabs. It clicks the real toolbar button (CDP click) and checks site grouping, joining an existing stack, and the AI path with a stubbed `fetch` (invalid and duplicate ids ignored, no one-tab new stacks). No network calls.

## Known issues

- Ollama refuses requests from the browser UI unless it allows the origin: set `OLLAMA_ORIGINS=*` (or `chrome-extension://*`) before starting it.
- No undo. Vivaldi's own **Ungroup** on a stack's menu reverts one stack.
- A keyboard shortcut assigned to the **Auto Stack Tabs** chain runs only the no-op chain (a [ModCommands limit](../mod-commands/README.md#known-issues)).
- New tabs Vivaldi opens next to a stacked tab can land inside that stack; that's Vivaldi's own placement, not this mod.
