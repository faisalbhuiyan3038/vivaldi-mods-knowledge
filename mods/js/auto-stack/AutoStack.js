// Auto Stack: one click on a toolbar button, or "Auto Stack Tabs" in Quick Commands, stacks the loose tabs of
// the current workspace. With an AI provider set up in Mod Config, tabs are grouped by topic; otherwise tabs from
// the same site are stacked. Tabs join an existing stack of the same name. Pinned and already-stacked tabs stay put.
// Requires ModCommands (mods/js/mod-commands). Optional: ModConfig (AI provider), VividToast (result toast).
(() => {
  'use strict';

  // AI: the provider set up in Mod Config (Settings → Appearance → Mod Config → AI Config). Its Module Assignment
  // can give "Auto Stack" its own provider; otherwise the default one is used. No provider, or one without a key
  // (a local endpoint such as Ollama needs none): tabs are stacked by site.
  // `AI` overrides Mod Config when endpoint and model are set (the test uses it).
  const AI = { endpoint: '', apiKey: '', model: '' };
  const AI_TIMEOUT = 60000; // ms
  async function aiConfig() {
    if (AI.endpoint && AI.model) return AI;
    try {
      const dir = await (await navigator.storage.getDirectory()).getDirectoryHandle('.askonpage');
      const ai = JSON.parse(await (await (await dir.getFileHandle('config.json')).getFile()).text())?.ai;
      const list = Array.isArray(ai?.providers) ? ai.providers : [];
      const p = list.find(x => x.id === (ai.moduleProviderIds?.autoStack || ai.defaultProviderId)) || list[0];
      const endpoint = String(p?.apiEndpoint || '').trim(), model = String(p?.model || '').trim();
      const apiKey = String(p?.apiKey || '').trim();
      const local = /^https?:\/\/(localhost|127\.0\.0\.1|\[::1\])[:/]/.test(endpoint);
      // ModConfig starts with a placeholder key in brackets: that's no key.
      if (!endpoint || !model || (!local && (!apiKey || /^\[.*\]$/.test(apiKey)))) return null;
      return { endpoint, apiKey, model };
    } catch { return null; } // no Mod Config, or nothing saved yet
  }
  const MAX_AI_TABS = 80; // keeps the prompt small; the rest are left alone

  const WINDOW_ID = window.vivaldiWindowId;
  const host = url => {
    try { const u = new URL(url); return /^https?:$/.test(u.protocol) ? u.hostname.replace(/^www\./, '') : ''; } catch { return ''; }
  };
  const ext = t => { try { return JSON.parse(t.vivExtData || '{}'); } catch { return {}; } };
  const toast = msg => window.VModToast?.show(msg, { module: 'AutoStack' });

  // [{name, tabs}] -> moves: join a stack of the same name, or a new stack (2+ tabs: Vivaldi has no one-tab stacks).
  function plan(groups, stacks) {
    const moves = [];
    for (const g of groups) {
      const tabIds = g.tabs.map(t => t.id);
      const s = stacks.find(s => s.title.toLowerCase() === g.name.toLowerCase());
      if (s) moves.push({ tabIds, groupId: s.groupId });
      else if (tabIds.length > 1) moves.push({ tabIds, title: g.name });
    }
    return moves;
  }

  const bySite = tabs => {
    const m = new Map();
    for (const t of tabs) { const h = host(t.url || t.pendingUrl); if (h) m.set(h, [...(m.get(h) || []), t]); }
    return [...m].map(([name, tabs]) => ({ name, tabs }));
  };

  // Self-check: cheap, runs once at load.
  {
    const t = (id, url) => ({ id, url });
    const g = bySite([t(1, 'https://www.a.com/x'), t(2, 'https://a.com/y'), t(3, 'https://b.com'), t(4, 'vivaldi://settings'), t(5, 'https://c.com')]);
    const moves = plan(g, [{ groupId: 9, title: 'B.com' }]);
    console.assert(JSON.stringify(moves) === JSON.stringify([{ tabIds: [1, 2], title: 'a.com' }, { tabIds: [3], groupId: 9 }]), '[AutoStack] plan', moves);
  }

  // AI grouping, prompt adapted from Tidy Tabs (mods/archived/tidy-tabs). Returns [{name, tabs}].
  async function byTopic(tabs, stacks, ai) {
    tabs = tabs.slice(0, MAX_AI_TABS);
    const lines = tabs.map((t, i) => `${i}: ${host(t.url || t.pendingUrl)} | ${(t.title || 'Untitled').slice(0, 80)}`).join('\n');
    const prompt = `Group these browser tabs into stacks by what the user is doing with them (a task or topic, read from the titles), not by website.
Name each stack in 1-3 words, specific, in the language of the tab titles. Prefer 2-${Math.max(2, Math.ceil(Math.sqrt(tabs.length)))} stacks.
${stacks.length ? `Existing stacks (reuse a name exactly to add tabs to it): ${stacks.map(s => JSON.stringify(s.title)).join(', ')}` : ''}
Leave out tabs that fit no group, rather than guessing. Each tab in at most one group.
Tabs ("id: site | title"):
${lines}
Reply with JSON only: {"groups":[{"name":"Stack name","tab_ids":[0,1]}]}`;
    const res = await fetch(ai.endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...(ai.apiKey && { Authorization: `Bearer ${ai.apiKey}` }) },
      body: JSON.stringify({ model: ai.model, temperature: 0.2, response_format: { type: 'json_object' }, messages: [{ role: 'user', content: prompt }] }),
      signal: AbortSignal.timeout(AI_TIMEOUT),
    });
    if (!res.ok) throw new Error(`HTTP ${res.status} ${(await res.text().catch(() => '')).slice(0, 200)}`);
    const data = await res.json();
    if (data?.error) throw new Error(data.error.message || JSON.stringify(data.error));
    const raw = data?.choices?.[0]?.message?.content || '';
    const json = JSON.parse(raw.slice(raw.indexOf('{'), raw.lastIndexOf('}') + 1));
    const used = new Set(); // model output is untrusted: valid ids only, each tab once
    return (json.groups || [])
      .filter(g => typeof g?.name === 'string' && Array.isArray(g.tab_ids))
      .map(g => ({
        name: g.name.trim().slice(0, 40),
        tabs: g.tab_ids.filter(i => Number.isInteger(i) && tabs[i] && !used.has(i) && used.add(i)).map(i => tabs[i]),
      }))
      .filter(g => g.name && g.tabs.length);
  }

  let busy = false;
  async function run() {
    if (busy) return;
    busy = true;
    try {
      const all = (await chrome.tabs.query({ windowId: WINDOW_ID })).filter(t => t.id > 0 && !ext(t).panelId); // web panels are tabs too
      const active = all.find(t => t.active);
      const ws = ext(active || {}).workspaceId || 0;
      const here = all.filter(t => (ext(t).workspaceId || 0) === ws);
      // tabs.query has the real groupId (tabs.get can still say -1 right after grouping).
      const titles = new Map((await chrome.tabGroups.query({ windowId: WINDOW_ID })).map(g => [g.id, g.title || '']));
      const stacks = [...new Set(here.map(t => t.groupId).filter(id => id > -1))].map(groupId => ({ groupId, title: titles.get(groupId) || '' })).filter(s => s.title);
      const loose = here.filter(t => !t.pinned && t.groupId === -1 && host(t.url || t.pendingUrl)); // web pages only
      if (!loose.length) return toast('No loose tabs to stack');

      let groups, how = 'by site';
      const ai = await aiConfig();
      if (ai) {
        try { groups = await byTopic(loose, stacks, ai); how = 'by topic'; }
        catch (e) { console.warn('[AutoStack] AI grouping failed, stacking by site:', e); toast(`AI grouping failed (${e.message}), stacking by site`); }
      }
      const moves = plan(groups || bySite(loose), stacks);
      if (!moves.length) return toast('Nothing to stack: no tabs share a site or topic');

      for (const m of moves) {
        if (m.groupId) await chrome.tabs.group({ tabIds: m.tabIds, groupId: m.groupId });
        else await chrome.tabGroups.update(await chrome.tabs.group({ tabIds: m.tabIds }), { title: m.title });
      }
      const n = moves.reduce((s, m) => s + m.tabIds.length, 0);
      toast(`Stacked ${n} tab${n > 1 ? 's' : ''} into ${moves.length} stack${moves.length > 1 ? 's' : ''} ${how}`);
    } catch (e) {
      console.error('[AutoStack]', e);
      toast('Auto Stack failed: ' + e.message);
    } finally {
      busy = false;
    }
  }

  (window.ModCommandsQueue ||= []).push({
    id: 'autoStack', label: 'Auto Stack Tabs', run, toolbar: true,
    icon: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 28 28" fill="none" stroke="currentColor" stroke-width="1.5">'
      + '<rect x="7.75" y="12.75" width="12.5" height="7.5" rx="1.5"/><path d="M9.75 10.25h8.5M11.75 7.75h4.5"/></svg>',
  });

  // What this mod needs from Vivaldi, for Mod Doctor (mods/js/mod-doctor) to check after an update.
  (window.ModDoctorQueue ||= []).push({ mod: 'AutoStack', apis: ['chrome.tabs.group', 'chrome.tabGroups.update', 'chrome.tabGroups.query'] });

  window.AutoStack = { run, plan, bySite, AI }; // for the test
})();
