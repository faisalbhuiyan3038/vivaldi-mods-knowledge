// Tests for the page's selection rules and README splitting. Run: node --test tools/patcher/test_rules.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { Rules, tabWidth, matches, TAB_FILL } = require('./ui/rules.js');
const { splitReadme, renderMarkdown } = require('./ui/markdown.js');

const mod = (id, o = {}) => ({ id, name: id.toUpperCase(), library: false, requires: [], optional: [], conflicts: [], variants: [], defaultVariant: null, ...o });
const MODS = [
  mod('heat'), mod('toast'), mod('lock'),
  mod('menu', { library: true }), mod('ai', { library: true, requires: ['menu'] }),
  mod('shelf', { requires: ['menu'] }), mod('chat', { requires: ['ai'] }),
  mod('halo', { conflicts: ['prism'] }), mod('prism', { conflicts: ['halo'] }),
  mod('spin', { variants: [{ file: 'a.css', label: 'A' }, { file: 'b.css', label: 'B' }], defaultVariant: 'a.css' }),
];
const R = new Rules(MODS);
// An install as /api/state describes it. `live` is what Vivaldi runs, `saved` what was chosen here.
const inst = ({ live = [], saved = live, variants = {}, liveVariants = variants, patched = live.length > 0, ...o } = {}) => ({
  location: 'C:/V', patched, needsReapply: false, updates: [], profiles: [],
  selection: { mods: saved, variants, stretchTabs: false, profileWait: 5000 },
  current: { mods: patched ? [...R.closure(live)] : [], unknown: [], variants: patched ? liveVariants : {} },
  profileWait: { default: 5000, min: 500, max: 60000, applied: 5000 }, ...o,
});
const open = i => ({ i, p: R.start(i), b: R.baseline(i) });
const ch = s => R.changes(s.i, s.p, s.b);

test('nothing changed, nothing to apply', () => {
  const s = open(inst({ live: ['shelf'] }));
  assert.equal(ch(s).any, false);
  assert.equal(ch(s).count, 0);
});

test('a mod brings its helpers, all the way down, and helpers are not counted', () => {
  const s = open(inst());
  R.toggle(s.p, '', 'chat', true);
  assert.deepEqual([...R.closure(['chat'])].sort(), ['ai', 'chat', 'menu']);
  assert.deepEqual(ch(s).add.map(x => x[1]).sort(), ['ai', 'chat', 'menu']);
  assert.equal(ch(s).count, 1);
});

test('a helper goes away with the last mod that needs it', () => {
  const s = open(inst({ live: ['shelf'] }));
  R.toggle(s.p, '', 'shelf', false);
  assert.deepEqual(ch(s).remove.map(x => x[1]).sort(), ['menu', 'shelf']);
  assert.equal(ch(s).count, 1);
});

test('a helper something needs cannot be switched off, and the rule says why', () => {
  const s = open(inst({ live: ['shelf'] }));
  assert.deepEqual(R.toggle(s.p, '', 'menu', false), { off: [], neededBy: ['shelf'] });
  assert.equal(ch(s).any, false);
  assert.equal(R.stateOf(s.i, s.p, s.b, '', 'menu').auto, true);
});

test('switching on a mod switches off the one it conflicts with', () => {
  const s = open(inst({ live: ['halo'] }));
  assert.deepEqual(R.toggle(s.p, '', 'prism', true), { off: ['halo'], neededBy: [] });
  assert.equal(R.stateOf(s.i, s.p, s.b, '', 'halo').st, 'gone');
  assert.equal(R.stateOf(s.i, s.p, s.b, '', 'prism').st, 'new');
});

test('a style change counts, and going back to the same style does not', () => {
  const s = open(inst({ live: ['spin'] }));
  R.setVariant(s.p, '', 'spin', 'b.css');
  assert.deepEqual(ch(s).changed, [['', 'spin']]);
  assert.equal(ch(s).count, 1);
  assert.deepEqual(R.review(s.i, s.p, s.b, '').styles, [{ id: 'spin', from: 'a.css', to: 'b.css' }]);
  R.setVariant(s.p, '', 'spin', 'a.css');
  assert.equal(ch(s).any, false);
});

test('style changes ignore mods that are off', () => {
  const s = open(inst({ live: ['heat'] }));
  R.setVariant(s.p, '', 'spin', 'b.css');
  assert.equal(ch(s).any, false);
});

test('turn all off, then undo by starting over', () => {
  const s = open(inst({ live: ['shelf', 'heat'] }));
  R.allOff(s.p, '');
  assert.equal(ch(s).count, 2);
  assert.equal(ch(open(s.i)).any, false);
});

const twoProfiles = o => inst({ live: ['heat'], profiles: [
  { path: 'P/home', name: 'Home', selection: null, current: null },
  { path: 'P/work', name: 'Work', selection: { mods: ['lock'], variants: {} }, current: { mods: ['lock'], variants: {} } }], ...o });

test('a profile that shares gets its own copy when a mod is switched there', () => {
  const s = open(twoProfiles());
  R.toggle(s.p, 'P/home', 'toast', true, 'Home');
  assert.deepEqual([...s.p.own['P/home'].mods].sort(), ['heat', 'toast']);
  assert.deepEqual([...s.p.all.mods], ['heat']);
  assert.deepEqual(ch(s).add, [['P/home', 'toast']]);
});

test('a profile can start empty without touching the shared mods', () => {
  const s = open(twoProfiles());
  R.ensureOwn(s.p, 'P/home', 'Home', true);
  assert.equal(s.p.own['P/home'].mods.size, 0);
  assert.deepEqual(ch(s).remove, [['P/home', 'heat']]);
  assert.deepEqual([...s.p.all.mods], ['heat']);
});

test('going back to the shared mods counts as a change', () => {
  const s = open(twoProfiles());
  R.useShared(s.p, 'P/work');
  assert.equal(s.p.own['P/work'], undefined);
  assert.equal(ch(s).any, true);
  assert.equal(ch(s).count, 2);
});

test('review lists what changes in the other profiles', () => {
  const s = open(twoProfiles());
  R.toggle(s.p, 'P/work', 'shelf', true, 'Work');
  assert.deepEqual(R.review(s.i, s.p, s.b, '').others, [{ scope: 'P/work', add: ['shelf'], remove: [], styles: [] }]);
  assert.deepEqual(R.review(s.i, s.p, s.b, 'P/work').others, []);
});

test('review rows: what stays, goes and comes', () => {
  const s = open(inst({ live: ['heat', 'toast'] }));
  R.toggle(s.p, '', 'toast', false);
  R.toggle(s.p, '', 'shelf', true);
  const r = R.review(s.i, s.p, s.b, '');
  assert.deepEqual(r.rows, [{ id: 'heat', st: 'on' }, { id: 'toast', st: 'gone' }, { id: 'shelf', st: 'new' }]);
  assert.deepEqual(r.helpersNext, ['menu']);
});

test('after a Vivaldi update: re-apply, with the choices remembered', () => {
  const s = open(inst({ live: [], saved: ['shelf', 'heat'], needsReapply: true }));
  const c = ch(s);
  assert.equal(c.reapply, true);
  assert.equal(c.any, true);
  assert.equal(c.count, 0, 'putting the same mods back is not a change');
  assert.equal(c.mods, 2);
  assert.equal(R.stateOf(s.i, s.p, s.b, '', 'shelf').st, 'asleep');
  assert.deepEqual(R.review(s.i, s.p, s.b, '').rows.map(r => r.st), ['new', 'new']);
  R.toggle(s.p, '', 'lock', true);
  assert.equal(ch(s).count, 1);
});

test('after an update, switching everything off can be applied, so the page stops offering to re-apply', () => {
  const s = open(inst({ live: [], saved: ['heat'], needsReapply: true }));
  R.allOff(s.p, '');
  assert.equal(ch(s).reapply, false);
  assert.equal(ch(s).count, 1);
});

test('updated mods count once, and only while something is on', () => {
  const s = open(inst({ live: ['heat'], updates: ['heat', 'no-longer-here'] }));
  assert.deepEqual(ch(s).updates, ['heat']);
  assert.equal(ch(s).count, 1);
  R.allOff(s.p, '');
  assert.deepEqual(ch(s).updates, []);
});

test('tab width and profile wait count as changes', () => {
  const s = open(inst({ live: ['heat'] }));
  s.p.stretchTabs = 300;
  s.p.profileWait = 8000;
  assert.equal(ch(s).count, 2);
  assert.deepEqual(R.review(s.i, s.p, s.b, '').width, { from: false, to: 300 });
  assert.deepEqual(R.review(s.i, s.p, s.b, '').wait, { from: 5000, to: 8000 });
});

test('mods already in Vivaldi are picked up when nothing was saved here', () => {
  const i = inst({ live: ['shelf'] });
  i.selection.mods = null;
  const s = open(i);
  assert.equal(s.p.found, true);
  assert.deepEqual([...s.p.all.mods], ['shelf'], 'the helper is not a choice of its own');
  assert.equal(ch(s).any, false);
});

test('a saved mod that no longer exists is ignored', () => {
  const s = open(inst({ live: ['heat'], saved: ['heat', 'deleted-mod'] }));
  assert.deepEqual([...s.p.all.mods], ['heat']);
  assert.equal(ch(s).any, false);
});

test('tab width: old saved true means fill, and numbers are kept in range', () => {
  assert.equal(tabWidth(true), TAB_FILL);
  assert.equal(tabWidth(false), false);
  assert.equal(tabWidth('abc'), false);
  assert.equal(tabWidth(20), 100);
  assert.equal(tabWidth('300'), 300);
  assert.equal(tabWidth(99999), 9999);
});

test('search needs every word, in any order', () => {
  assert.equal(matches('Aurora Dark theme', 'theme aurora'), true);
  assert.equal(matches('Aurora Dark theme', 'light'), false);
  assert.equal(matches('anything', '  '), true);
});

const README = `# Tab Shelf

Closes idle tabs.

| | |
|---|---|
| **Type** | JS mod |

![Tab Shelf](screenshot.png)

## What it does

It tidies.

## Install

1. Copy it.

\`\`\`
## Not a heading
\`\`\`

### For manual setups

More steps.

## Options

Some.

## Testing

Run it.
`;

test('a README shows what a mod does and folds the maintainer sections', () => {
  const { main, rest } = splitReadme(README);
  assert.match(main, /## What it does/);
  assert.match(main, /## Options/);
  assert.doesNotMatch(main, /Copy it|Run it|screenshot\.png|Closes idle tabs|\*\*Type\*\*|# Tab Shelf/);
  assert.match(rest, /## Install[\s\S]*Not a heading[\s\S]*For manual setups[\s\S]*## Testing/);
  assert.doesNotMatch(rest, /What it does/);
});

test('a README keeps what it says between the description and the first heading', () => {
  const { main } = splitReadme('# X\n\nDoes x,\nand y.\n\n- **One** thing\n- Another\n\n| | |\n|---|---|\n| **Type** | CSS |\n\n![X](screenshot.png)\n![More](screenshot-settings.png)\n\n## Use\n\nUse it.\n');
  assert.match(main, /\*\*One\*\* thing\n- Another[\s\S]*screenshot-settings\.png[\s\S]*## Use/);
  assert.doesNotMatch(main, /Does x|and y|\*\*Type|\(screenshot\.png/);
});

test('a README with Windows line endings and nothing extra', () => {
  const { main, rest } = splitReadme('# X\r\n\r\nDoes x.\r\n\r\n| | |\r\n|---|---|\r\n| **Type** | CSS |\r\n');
  assert.equal(main.trim(), '');
  assert.equal(rest, '');
});

test('README html is shown as text', () => {
  assert.match(renderMarkdown('<img src=x onerror=alert(1)>', {}), /&lt;img/);
});
