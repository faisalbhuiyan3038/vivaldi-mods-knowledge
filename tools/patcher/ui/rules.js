// What's on, what it brings along, and what Apply would change. No page code in here, so
// test_rules.mjs can run it in Node.
//
// A selection ("pending") holds the shared mods and the mods of each profile that has its own:
//   { all: { mods: Set, variants: {} }, own: { [profile path]: { mods, variants, name } },
//     stretchTabs: px | false, profileWait: ms, found: bool }
// A "scope" is '' for the shared mods, or a profile's path.
(function (root) {
  'use strict';

  const TAB_FILL = 5200, TAB_MIN = 100, TAB_MAX = 9999;
  // false = Vivaldi's own 180 px, else px. Older saved settings stored true (= fill).
  function tabWidth(v) {
    if (v === true) return TAB_FILL;
    const n = Math.round(Number(v));
    return n > 0 ? Math.min(TAB_MAX, Math.max(TAB_MIN, n)) : false;
  }

  function matches(text, query) {
    const hay = text.toLowerCase();
    return query.toLowerCase().split(/\s+/).every(w => hay.includes(w));
  }

  const setFor = (o, scope) => (scope && o.own[scope]) || o.all;
  const minus = (a, b) => [...a].filter(x => !b.has(x));

  class Rules {
    constructor(mods) {
      this.mods = mods;
      this.byId = Object.fromEntries(mods.map(m => [m.id, m]));
    }

    known(ids) { return (ids || []).filter(id => this.byId[id]); }
    isHelper(id) { return this.byId[id].library; }

    /** The ids plus everything they need. */
    closure(ids) {
      const out = new Set(), todo = [...ids];
      while (todo.length) {
        const id = todo.pop();
        if (out.has(id) || !this.byId[id]) continue;
        out.add(id);
        todo.push(...this.byId[id].requires);
      }
      return out;
    }

    /** Picked mods that (directly or not) need this one. */
    neededBy(id, picked) {
      return [...picked].filter(p => p !== id && this.closure([p]).has(id));
    }

    /** Drop helpers that are only there because something else needs them. */
    topLevel(ids) {
      const set = new Set(this.known(ids));
      return [...set].filter(id => !(this.isHelper(id) && this.neededBy(id, set).length));
    }

    variantOf(id, variants) {
      const mod = this.byId[id];
      return mod.variants.length ? (variants[id] || mod.defaultVariant) : null;
    }

    // ---- where a selection starts

    /** What was chosen here before, else what Vivaldi already runs. */
    start(inst) {
      const sel = inst.selection || {};
      const found = sel.mods == null;
      const mods = found ? this.topLevel(inst.current.mods || []) : this.known(sel.mods);
      const own = {};
      for (const p of inst.profiles || []) {
        const cur = p.current || {};
        if (p.selection) own[p.path] = { mods: new Set(this.known(p.selection.mods)), variants: { ...cur.variants, ...p.selection.variants }, name: p.name };
        else if (p.current) own[p.path] = { mods: new Set(this.topLevel(cur.mods)), variants: { ...cur.variants }, name: p.name };
      }
      return {
        all: { mods: new Set(mods), variants: { ...inst.current.variants, ...sel.variants } }, own,
        stretchTabs: tabWidth(sel.stretchTabs), profileWait: sel.profileWait || inst.profileWait.default,
        found: found && mods.length > 0,
      };
    }

    /** What Vivaldi runs now. It comes from its own files, not from what was saved here. */
    baseline(inst) {
      const sel = inst.selection || {}, own = {};
      for (const p of inst.profiles || []) {
        if (p.current) own[p.path] = { mods: new Set(this.known(p.current.mods)), variants: { ...p.current.variants } };
      }
      return {
        all: { mods: new Set(inst.patched ? this.known(inst.current.mods) : []), variants: { ...sel.variants, ...inst.current.variants } }, own,
        stretchTabs: inst.patched ? tabWidth(sel.stretchTabs) : false, profileWait: inst.profileWait.applied,
      };
    }

    /** What choices are compared with: what Vivaldi runs, or after an update what it ran before. */
    reference(inst, base) {
      if (!inst.needsReapply) return base;
      const before = this.start(inst);
      for (const set of [before.all, ...Object.values(before.own)]) set.mods = this.closure(set.mods);
      return before;
    }

    // ---- changing it

    /** Give a profile that shares the common mods its own copy (or an empty set). */
    ensureOwn(pending, scope, name, empty = false) {
      if (!scope || pending.own[scope]) return;
      pending.own[scope] = { mods: new Set(empty ? [] : pending.all.mods), variants: { ...pending.all.variants }, name };
    }

    useShared(pending, scope) { delete pending.own[scope]; }

    /** Returns { off: mods switched off because they conflict, neededBy: mods that keep this one on }. */
    toggle(pending, scope, id, on, name) {
      this.ensureOwn(pending, scope, name);
      const picked = setFor(pending, scope).mods;
      if (!on) {
        picked.delete(id);
        return { off: [], neededBy: this.neededBy(id, picked) };
      }
      const now = this.closure(picked);
      const off = this.byId[id].conflicts.filter(c => now.has(c));
      off.forEach(c => picked.delete(c));
      picked.add(id);
      return { off, neededBy: [] };
    }

    allOff(pending, scope, name) {
      this.ensureOwn(pending, scope, name, true);
      setFor(pending, scope).mods.clear();
    }

    setVariant(pending, scope, id, file, name) {
      this.ensureOwn(pending, scope, name);
      setFor(pending, scope).variants[id] = file;
    }

    // ---- what Apply would do

    diff(inst, pending, base, scope) {
      const p = setFor(pending, scope), b = setFor(this.reference(inst, base), scope);
      const now = this.closure(p.mods), before = b.mods;
      return { now, before, add: minus(now, before), remove: minus(before, now),
        styles: [...now].filter(id => before.has(id) && this.variantOf(id, p.variants) !== this.variantOf(id, b.variants)) };
    }

    changes(inst, pending, base) {
      const ref = this.reference(inst, base);
      const scopes = new Set(['', ...Object.keys(pending.own), ...Object.keys(ref.own)]);
      const add = [], remove = [], changed = [], on = new Set();
      let count = 0;
      for (const scope of scopes) {
        const d = this.diff(inst, pending, base, scope);
        d.now.forEach(id => on.add(id));
        add.push(...d.add.map(id => [scope, id]));
        remove.push(...d.remove.map(id => [scope, id]));
        changed.push(...d.styles.map(id => [scope, id]));
        // Helpers come along by themselves, so they count only when nothing else in this set changed.
        const seen = [...d.add, ...d.remove].filter(id => !this.isHelper(id)).length + d.styles.length;
        count += seen || (d.add.length + d.remove.length ? 1 : 0);
      }
      const stretch = pending.stretchTabs !== ref.stretchTabs, wait = pending.profileWait !== ref.profileWait;
      const reapply = !!inst.needsReapply && on.size > 0;
      // Mods whose files changed in the downloaded copy since the last Apply: Apply installs the new files.
      const updates = this.known(inst.updates).filter(id => on.has(id));
      count += (stretch ? 1 : 0) + (wait ? 1 : 0);
      const picked = count;
      if (!reapply) count += updates.length;
      return { add, remove, changed, stretch, wait, reapply, updates, count, picked,
        mods: [...on].filter(id => !this.isHelper(id)).length, any: count > 0 || reapply };
    }

    /** One mod in one scope. st: on, new, gone, off, or asleep (on, but switched off by a Vivaldi update). */
    stateOf(inst, pending, base, scope, id) {
      const d = this.diff(inst, pending, base, scope), picked = setFor(pending, scope).mods.has(id);
      const on = d.now.has(id), was = d.before.has(id);
      return { on, picked, auto: on && !picked, needers: on && !picked ? this.neededBy(id, setFor(pending, scope).mods) : [],
        st: on ? (was ? (inst.needsReapply ? 'asleep' : 'on') : 'new') : (was ? 'gone' : 'off'), styleChanged: d.styles.includes(id) };
    }

    review(inst, pending, base, scope) {
      const ref = this.reference(inst, base), d = this.diff(inst, pending, base, scope), seen = id => !this.isHelper(id);
      const pv = setFor(pending, scope).variants, rv = setFor(ref, scope).variants;
      const rows = [...[...d.before].filter(seen).sort((a, c) => this.byId[a].name.localeCompare(this.byId[c].name)).map(id => ({ id, st: !d.now.has(id) ? 'gone' : inst.needsReapply ? 'new' : 'on' })),
        ...d.add.filter(seen).map(id => ({ id, st: 'new' }))].filter(r => !(inst.needsReapply && r.st === 'gone'));
      const others = [];
      for (const other of new Set(['', ...Object.keys(pending.own), ...Object.keys(ref.own)])) {
        if (other === scope) continue;
        // A profile that shares, before and after, is covered by the shared set.
        const o = this.diff(inst, pending, base, other);
        const entry = { scope: other, add: o.add.filter(seen), remove: o.remove.filter(seen), styles: o.styles };
        if (entry.add.length || entry.remove.length || entry.styles.length) others.push(entry);
      }
      return { rows, others,
        styles: d.styles.map(id => ({ id, from: this.variantOf(id, rv), to: this.variantOf(id, pv) })),
        width: pending.stretchTabs !== ref.stretchTabs ? { from: ref.stretchTabs, to: pending.stretchTabs } : null,
        wait: pending.profileWait !== ref.profileWait ? { from: ref.profileWait, to: pending.profileWait } : null,
        helpersNow: inst.needsReapply ? [] : [...d.before].filter(id => !seen(id)), helpersNext: [...d.now].filter(id => !seen(id)) };
    }
  }

  const api = { Rules, tabWidth, matches, setFor, TAB_FILL, TAB_MIN, TAB_MAX };
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.ModRules = api;
})(typeof window === 'undefined' ? globalThis : window);
