# Auto Stack

One click proposes stacks for the loose tabs of the current workspace: a toolbar button, or **Auto Stack Tabs** in Quick Commands (F2). You review and adjust the proposal in a preview, then **Apply** or **Discard** it. With an AI provider set up it groups tabs by topic; without one it stacks tabs from the same site.

| | |
|---|---|
| **Type** | JS mod |
| **Category** | Tabs |
| **Compare** | [before](before.png), [after](after.png) |
| **Tested on** | Vivaldi 8.3 (Chromium 156), Windows 11 (`test-auto-stack.mjs`, 11 checks) |
| **Author** | [faisalbhuiyan3038](https://github.com/faisalbhuiyan3038) (AI prompt adapted from PaRr0tBoY's Tidy Tabs) |
| **Requires** | [ModCommands](../mod-commands/README.md). Optional: [mod-config](../mod-config/README.md) with an AI provider (or Ollama) for topic grouping, [vivid-toast](../vivid-toast/README.md) for the result toast |

![Auto Stack](screenshot.png)

## What it does

- Only **loose web tabs** in the **active workspace** are touched. Pinned tabs, tabs already in a stack, and start/settings pages stay where they are.
- **By site** (no AI): tabs sharing a site (`www.` ignored) become a stack named after the site. A site with one tab stays loose.
- **By topic** (AI): the model names 1–3 word stacks from the tab titles and may leave tabs out instead of guessing. Up to 80 tabs are sent: their site and title, nothing else. If the request fails, it stacks by site and says why.
- **Existing stacks:** a group whose name matches a stack in the workspace (case-insensitive) joins it, even a single tab. The AI is given your stack names so it can reuse them. Existing stacks only ever *receive* tabs: their own tabs are never moved out, and no stack is replaced.

### The preview

Nothing changes in the tab bar until you press **Apply**. The panel opens under the toolbar button and lists:

- **New stacks**, each with an editable name and an **×** that drops it (its tabs go to *Not stacked*). Renaming one to the name of an existing stack makes it join that stack. A new stack left with one tab is marked *needs 2 tabs* and stays loose (Vivaldi has no one-tab stacks).
- **Existing stacks** that tabs will join, tagged *existing stack*. Only the tabs being added are listed.
- **Not stacked**: loose tabs the proposal left out.

Drag a tab to another stack, to *Not stacked*, or to the *new stack* drop zone. With the keyboard, use the **Move to…** list on each row (shown on hover or focus), which also offers every other stack in the workspace. **Apply (N)** shows how many tabs will move. **Discard**, Esc or a click outside closes the preview without changes. While the AI is grouping, **Cancel** stops the request. Tabs closed, pinned or stacked while the preview is open are skipped.

## Install

Switch on **Auto Stack** in the [Vivaldi Mods installer](../../../README.md#install-mods), press **Apply** and restart Vivaldi.

### By hand

1. Copy `ModCommands.js` and `AutoStack.js` (plus `VividToast.js` if you want toasts) into the patcher's `js/` folder.
2. Run `python tools/patcher/vivaldi_patcher.py patch` and restart Vivaldi.

## Set up

The button lands after the address field on first run. Move or remove it with **Customize Toolbar**; removed stays removed.

For topic grouping, install [mod-config](../mod-config/README.md) and add a provider with its key in **Settings → Appearance → Mod Config → AI Config**. Auto Stack uses the default provider, or the one picked for *Auto Stack* under Module Assignment. A local endpoint (Ollama) needs no key. Changes apply at the next click, without re-patching.

## How it works

The provider is read from Mod Config's saved file (`.askonpage/config.json` in OPFS) at each click. The AI request is a plain `fetch` to its endpoint from the mod itself (no VividAI), asking for `{"groups":[{"name","tab_ids"}]}` with `response_format: json_object`. The reply is untrusted: unknown or repeated tab ids are dropped.

The proposal (`propose()`) moves nothing; the preview edits a copy of it, and Apply turns that into moves (`apply()`), re-checking each tab first. Stacks are made with Chromium's standard tab groups API, which Vivaldi 8.3 maps onto stacks: `chrome.tabs.group({tabIds})` creates one, `chrome.tabGroups.update(id, {title})` names it, and `chrome.tabs.group({tabIds, groupId})` joins one. No private `tabsPrivate` calls. Read stack membership from `chrome.tabs.query` (its `groupId` is current; `chrome.tabs.get` can still say `-1` just after grouping).

## Testing

```
node tools/harness/vh.mjs launch
node mods/js/auto-stack/test-auto-stack.mjs
```

Sandbox only: it starts by closing the window's tabs. It clicks the real toolbar button (CDP click) and checks that the preview opens with nothing stacked yet, Discard and dismissing, moving tabs, renaming and dropping stacks, joining an existing stack without touching its tabs, skipping a tab closed during the preview, site grouping, and the AI path with a stubbed `fetch` (invalid and duplicate ids ignored, no one-tab new stacks, Cancel aborts the request). No network calls.

## Known issues

- Ollama refuses requests from the browser UI unless it allows the origin: set `OLLAMA_ORIGINS=*` (or `chrome-extension://*`) before starting it.
- No undo after **Apply** (the preview is the place to correct things). Vivaldi's own **Ungroup** on a stack's menu reverts one stack.
- A keyboard shortcut assigned to the **Auto Stack Tabs** chain runs only the no-op chain (a [ModCommands limit](../mod-commands/README.md#known-issues)).
- New tabs Vivaldi opens next to a stacked tab can land inside that stack; that's Vivaldi's own placement, not this mod.
