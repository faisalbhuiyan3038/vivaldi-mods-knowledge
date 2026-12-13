// Mod Doctor: tells you when a mod broke, usually after a Vivaldi update, instead of it failing silently.
// It checks three things and, if anything is wrong, shows a toast and a red dot in the status bar. Click the
// dot for the details.
//  1. Mods that threw while loading (the patcher records each one in window.__vivaldiMods).
//  2. What each mod says it needs: elements in Vivaldi's UI, APIs, other libraries. Mods declare it with
//     (window.ModDoctorQueue ||= []).push({ mod: 'Name', selectors: [...], apis: ['vivaldi.x.y'], globals: ['VModToast'],
//                                           test: () => true || 'what is wrong' })
//  3. Errors a mod throws later, matched to the mod through the patcher's line map (window.__vivaldiModLines).
(() => {
  'use strict';

  const CHECK_AFTER_MS = 5000; // let every mod load and Vivaldi finish building its UI first
  const TOAST = true;          // false: only the status bar dot

  const problems = new Map(); // mod -> Set of messages
  const add = (mod, msg) => {
    if (!problems.has(mod)) problems.set(mod, new Set());
    const set = problems.get(mod), fresh = !set.has(msg);
    set.add(msg);
    return fresh;
  };

  // ---- 3. runtime errors, attributed by line ----
  const modAt = stack => {
    const lines = window.__vivaldiModLines || [];
    // vivaldi-mods.js, or vivaldi-mods-<set>.js when profiles have mods of their own
    for (const m of String(stack || '').matchAll(/vivaldi-mods(?:-[a-z0-9]+)?\.js:(\d+)/g)) {
      const n = +m[1], hit = lines.find(([a, b]) => n >= a && n <= b);
      if (hit) return hit[2].replace(/\.js$/, '');
    }
    return null;
  };
  let checked = false;
  const onError = err => {
    const mod = modAt(err?.stack);
    if (!mod) return;
    const fresh = add(mod, `Error: ${String(err.message || err).slice(0, 200)}`);
    if (checked && fresh) report([mod]);
  };
  window.addEventListener('error', e => onError(e.error || { message: e.message, stack: `${String(e.filename || 'vivaldi-mods.js').split('/').pop()}:${e.lineno}` }));
  window.addEventListener('unhandledrejection', e => onError(e.reason));

  // ---- 1 & 2: after load ----
  const resolve = path => path.split('.').reduce((o, k) => (o == null ? undefined : o[k]), window);
  const declared = window.ModDoctorQueue || [];
  const runCheck = d => {
    const mod = d.mod || 'unnamed mod';
    for (const sel of d.selectors || []) if (!document.querySelector(sel)) add(mod, `Vivaldi's UI has no ${sel}`);
    for (const api of d.apis || []) if (resolve(api) === undefined) add(mod, `API missing: ${api}`);
    for (const g of d.globals || []) if (resolve(g) === undefined) add(mod, `Needs ${g} (a library mod), which isn't loaded`);
    if (d.test) {
      try { const r = d.test(); if (r !== true && r !== undefined) add(mod, typeof r === 'string' ? r : 'Self-check failed'); }
      catch (e) { add(mod, `Self-check threw: ${e.message}`); }
    }
  };

  const check = () => {
    for (const m of window.__vivaldiMods || []) {
      if (!m.ok) add(m.name.replace(/\.js$/, ''), `Failed to load: ${String(m.error).split('\n')[0].slice(0, 200)}`);
    }
    declared.forEach(runCheck);
    checked = true;
    report([...problems.keys()]);
  };
  // Mods that declare after the check still get checked.
  window.ModDoctorQueue = { push: (...ds) => ds.forEach(d => { declared.push(d); if (checked) { runCheck(d); report([d.mod]); } }) };

  // ---- UI: a toast, and a dot in the status bar that opens the details ----
  const style = document.createElement('style');
  style.textContent = `
    .mod-doctor-dot .ToolbarButton-Button { color: #e5484d; }
    .mod-doctor-dot .mod-doctor-badge { width: 10px; height: 10px; border-radius: 50%; background: currentColor;
      box-shadow: 0 0 0 3px color-mix(in srgb, currentColor 25%, transparent); }
    #mod-doctor-panel { position: fixed; z-index: 2147483000; right: 12px; bottom: 40px; width: min(460px, calc(100vw - 24px));
      max-height: 60vh; overflow: auto; padding: 14px 16px; border-radius: 12px; font-size: 12.5px; line-height: 1.45;
      background: var(--colorBgIntense, Canvas); color: var(--colorFg, CanvasText);
      border: 1px solid color-mix(in srgb, var(--colorFg, CanvasText) 15%, transparent); box-shadow: 0 12px 32px rgb(0 0 0 / .28); }
    #mod-doctor-panel h2 { margin: 0 0 8px; font-size: 13px; }
    #mod-doctor-panel h3 { margin: 10px 0 2px; font-size: 12.5px; }
    #mod-doctor-panel ul { margin: 0; padding-left: 18px; }
    #mod-doctor-panel li { overflow-wrap: anywhere; opacity: .85; }
    #mod-doctor-panel footer { display: flex; gap: 8px; justify-content: flex-end; margin-top: 12px; }
    #mod-doctor-panel button { padding: 4px 10px; border-radius: 6px; border: 1px solid color-mix(in srgb, currentColor 25%, transparent);
      background: transparent; color: inherit; }`;
  document.head.append(style);

  const summary = () => [...problems].map(([mod, msgs]) => `${mod}\n${[...msgs].map(m => `  - ${m}`).join('\n')}`).join('\n');

  const closePanel = () => document.getElementById('mod-doctor-panel')?.remove();
  const openPanel = () => {
    if (document.getElementById('mod-doctor-panel')) return closePanel(); // the dot toggles it
    const panel = document.createElement('div');
    panel.id = 'mod-doctor-panel';
    panel.setAttribute('role', 'dialog');
    panel.setAttribute('aria-label', 'Mod problems');
    const h = document.createElement('h2');
    h.textContent = `${problems.size} mod${problems.size === 1 ? '' : 's'} with problems`;
    panel.append(h);
    for (const [mod, msgs] of problems) {
      const h3 = document.createElement('h3'); h3.textContent = mod;
      const ul = document.createElement('ul');
      for (const m of msgs) { const li = document.createElement('li'); li.textContent = m; ul.append(li); }
      panel.append(h3, ul);
    }
    const foot = document.createElement('footer');
    const copy = Object.assign(document.createElement('button'), { textContent: 'Copy report', type: 'button' });
    copy.onclick = () => navigator.clipboard.writeText(`Vivaldi ${navigator.userAgent.match(/Vivaldi\/([\d.]+)/)?.[1] || '?'}\n${summary()}`)
      .then(() => (copy.textContent = 'Copied'));
    const close = Object.assign(document.createElement('button'), { textContent: 'Close', type: 'button', onclick: closePanel });
    foot.append(copy, close);
    panel.append(foot);
    document.getElementById('browser')?.append(panel);
  };
  document.addEventListener('pointerdown', e => {
    const p = document.getElementById('mod-doctor-panel');
    if (p && !p.contains(e.target) && !e.target.closest('.mod-doctor-dot')) closePanel();
  }, true);
  document.addEventListener('keydown', e => { if (e.key === 'Escape') closePanel(); }, true);

  const placeDot = () => {
    if (!problems.size || document.querySelector('.mod-doctor-dot')) return;
    const bar = document.querySelector('.toolbar-statusbar');
    if (!bar) return;
    const wrap = document.createElement('div');
    wrap.className = 'button-toolbar mod-doctor-dot';
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'ToolbarButton-Button';
    btn.title = 'Some mods have problems. Click for details.';
    btn.setAttribute('aria-label', 'Mod problems');
    btn.innerHTML = '<span class="button-icon" aria-hidden="true"><span class="mod-doctor-badge"></span></span>';
    btn.onclick = openPanel;
    wrap.append(btn);
    bar.prepend(wrap);
  };
  // Vivaldi re-renders the status bar (and it can be hidden and shown), so keep the dot in place.
  new MutationObserver(() => { if (problems.size && !document.querySelector('.mod-doctor-dot')) placeDot(); })
    .observe(document.body, { childList: true, subtree: true });

  const report = mods => {
    if (!problems.size) return void console.info('[ModDoctor] all mods look healthy');
    placeDot();
    const names = [...new Set(mods)].filter(m => problems.has(m));
    if (!names.length) return;
    console.warn('[ModDoctor]\n' + summary());
    if (TOAST && window.VModToast) {
      const first = [...problems.get(names[0])][0];
      window.VModToast.show(`${names.length === 1 ? names[0] : `${names.length} mods`}: ${first}`, {
        id: 'mod-doctor', module: names.length === 1 ? 'Mod problem' : `${names.length} mods have problems`, type: 'warning',
        timeout: 8000, button: { text: 'Details', action: openPanel },
      });
    }
  };

  window.ModDoctor = { problems: () => Object.fromEntries([...problems].map(([k, v]) => [k, [...v]])), recheck: check, open: openPanel };
  setTimeout(check, CHECK_AFTER_MS);
})();
