// Live test for players embedded from another site. It runs the two mod files in a COPY of Vivaldi, in the hidden sandbox
// (tools/harness/AGENTS.md), and wipes the sandbox profile first. It refuses to touch the installed Vivaldi.
//   robocopy "%LOCALAPPDATA%\Vivaldi\Application" <copy>\Application /E
//   ffmpeg -f lavfi -i testsrc2=s=1920x1080:r=24:d=40 -f lavfi -i "sine=f=300:d=40,volume=0.001" -c:v libx264 -pix_fmt yuv420p -g 24 -c:a aac -movflags +faststart <clips>\wide.mp4
//   the same with s=640x480 for <clips>\narrow.mp4
//   VIVALDI_EXE=<copy>\Application\vivaldi.exe node mods/js/pip-firefox-style/test-embeds.mjs <clips> [parts, e.g. 1,3]
import http from 'node:http';
import { copyFileSync, existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { check, finish } from '../vivid-menu/test-helpers.mjs';
import { attach, evaluate, input, launch, list, stop } from '../../../tools/harness/vh.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const clips = process.argv[2];
const only = process.argv[3]?.split(',');
const sleep = ms => new Promise(r => setTimeout(r, ms));
const until = async (fn, ms = 6000) => { for (const end = Date.now() + ms; ;) { const v = await fn(); if (v || Date.now() > end) return v; await sleep(100); } };

// ---------- the copied Vivaldi ----------
const exe = resolve(process.env.VIVALDI_EXE || '');
const real = resolve(process.env.LOCALAPPDATA || '', 'Vivaldi').toLowerCase();
if (!process.env.VIVALDI_EXE || !existsSync(exe) || exe.toLowerCase().startsWith(real) || /program files/i.test(exe)) throw new Error('set VIVALDI_EXE to a copy of Vivaldi, never the installed one');
if (!clips || !existsSync(join(clips, 'wide.mp4'))) throw new Error('usage: test-embeds.mjs <folder with wide.mp4 and narrow.mp4> [parts]');
await stop();
{
  const version = readdirSync(dirname(exe)).filter(n => /^\d+(\.\d+){3}$/.test(n)).pop();
  const ui = join(dirname(exe), version, 'resources', 'vivaldi');
  const original = f => existsSync(join(ui, f + '.vmp-orig')) ? join(ui, f + '.vmp-orig') : join(ui, f); // the copy may already be patched
  copyFileSync(join(here, 'picture-in-picture.js'), join(ui, 'components/picture-in-picture/picture-in-picture.js'));
  copyFileSync(join(here, 'pip-window-helper.js'), join(ui, 'pip-window-helper.js'));
  if (existsSync(join(ui, 'bundle.js.vmp-orig'))) copyFileSync(original('bundle.js'), join(ui, 'bundle.js'));
  const tag = '<script src="pip-window-helper.js"></script>';
  writeFileSync(join(ui, 'window.html'), readFileSync(original('window.html'), 'utf8').replace(tag, '').replace('</body>', tag + '</body>'));
}

// ---------- pages ----------
const P = 8765, HOST = `http://localhost:${P}`, PLAYER = `http://127.0.0.1:${P}`; // two different sites
const files = { '/wide.mp4': readFileSync(join(clips, 'wide.mp4')), '/narrow.mp4': readFileSync(join(clips, 'narrow.mp4')) };
const server = http.createServer((q, r) => {
  const u = new URL(q.url, 'http://' + q.headers.host), clip = files[u.pathname];
  if (clip) {
    const m = /bytes=(\d+)-(\d*)/.exec(q.headers.range || ''), a = m ? +m[1] : 0, b = m?.[2] ? +m[2] : clip.length - 1;
    r.writeHead(m ? 206 : 200, { 'content-type': 'video/mp4', 'accept-ranges': 'bytes', 'content-length': b - a + 1, ...(m ? { 'content-range': `bytes ${a}-${b}/${clip.length}` } : {}) });
    return r.end(clip.subarray(a, b + 1));
  }
  r.setHeader('content-type', 'text/html');
  if (u.pathname === '/cues.vtt') { r.setHeader('content-type', 'text/vtt'); return r.end('WEBVTT\n\n00:02.000 --> 00:06.000\n<i>Cue</i> at two seconds\n\n00:20.000 --> 00:38.000\nLater cue'); }
  const cc = u.searchParams.get('cc') === 'track' ? '<track kind=subtitles srclang=en label=English src=/cues.vtt>' : '';
  const draw = u.searchParams.get('cc') === 'drawn' ? `<div style="position:absolute;bottom:40px;left:0;right:0;text-align:center;color:#fff;pointer-events:none"><span class="vp-cue"></span></div>
    <script>document.querySelector('video').ontimeupdate = e => { const t = e.target.currentTime, s = t < 2 ? '' : t < 8 ? 'Drawn line' : t < 14 ? 'Another one' : 'Second line', c = document.querySelector('.vp-cue'); if (c.textContent !== s) c.textContent = s; }</script>` : '';
  if (u.pathname === '/embed') return r.end(`<!doctype html><title>player</title><script>window.born = performance.timeOrigin</script><body style="margin:0;background:#000">
    <video src="${u.searchParams.get('src') || '/wide.mp4'}" style="width:100%;height:100vh;display:block" loop onclick="this.paused ? this.play() : this.pause()">${cc}</video>${draw}`);
  if (u.pathname === '/') return r.end(`<!doctype html><title>Host page</title><body style="margin:20px;height:2000px"><p>before</p>
    <iframe id=f src="${PLAYER}/embed${u.search}" style="width:800px;height:450px;border:0" allow="autoplay; picture-in-picture; encrypted-media; fullscreen"></iframe><p>after</p>`);
  r.end('<title>other</title>other');
}).listen(P);

// ---------- driving it ----------
// HOST and PLAYER mean the two pages, not other tabs of those sites.
const find = async target => {
  if (typeof target !== 'string') return target;
  const t = (await list()).find(x => target === HOST ? /^http:\/\/localhost:\d+\/(\?|$)/.test(x.url) : x.url.startsWith(target));
  if (!t) throw new Error(`no target ${target}`);
  return t;
};
// A target that goes away in the middle of a call (a reloading player) never answers.
const within = (p, ms, what) => Promise.race([p, new Promise((_, bad) => setTimeout(() => bad(new Error(`no answer: ${what}`)), ms).unref())]);
// Run fn in a CDP target: in the page's own world, or in the mod's (world: 'mod').
const run = (target, fn, args, world, ms = 6000) => within(runIn(target, fn, args, world), ms, String(fn).slice(0, 90));
async function runIn(target, fn, args = [], world = 'main') {
  const t = await find(target);
  const c = await attach(t);
  try {
    const seen = [];
    c.on('Runtime.executionContextCreated', e => seen.push(e.context));
    await c.send('Runtime.enable');
    const expression = `(${fn})(...${JSON.stringify(args)})`;
    let contextId;
    if (world === 'mod') {
      for (const x of seen.filter(x => !x.auxData?.isDefault)) {
        const r = await c.send('Runtime.evaluate', { expression: '!!window.__vivaldiFirefoxPip', contextId: x.id }).catch(() => null);
        if (r?.result.value) contextId = x.id;
      }
      if (!contextId) throw new Error('the PiP mod is not running in ' + t.url);
    }
    const r = await c.send('Runtime.evaluate', { expression, contextId, awaitPromise: true, returnByValue: true, userGesture: false });
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
    return r.result.value;
  } finally { c.close(); }
}
const inFrame = (fn, ...a) => run(PLAYER, fn, a), inTop = (fn, ...a) => run(HOST, fn, a);
const modInFrame = (fn, ...a) => run(PLAYER, fn, a, 'mod'), modInTop = (fn, ...a) => run(HOST, fn, a, 'mod');

// Run fn(element) on the first element with this tag inside the mod's closed shadow roots.
async function inShadow(target, test, fn, ...args) {
  const c = await attach(await find(target));
  try {
    const { root } = await c.send('DOM.getDocument', { depth: -1, pierce: true });
    const all = [];
    const walk = (n, inside) => { if (inside && n.nodeType === 1) all.push(n); for (const k of n.children || []) walk(k, inside); for (const s of n.shadowRoots || []) if (s.shadowRootType === 'closed') walk(s, true); };
    walk(root, false);
    const node = all.find(test);
    if (!node) return undefined;
    const { object } = await c.send('DOM.resolveNode', { nodeId: node.nodeId });
    const r = await c.send('Runtime.callFunctionOn', { objectId: object.objectId, functionDeclaration: `function(...a){return (${fn})(this,...a)}`, arguments: args.map(value => ({ value })), returnByValue: true, awaitPromise: true });
    return r.result.value;
  } finally { c.close(); }
}

// main.html outlives every window.
const ui = (fn, ...a) => evaluate(`(${fn})(...${JSON.stringify(a)})`, 'main.html');
const activeTab = () => ui(async () => (await chrome.tabs.query({ active: true })).find(t => /^http|^about/.test(t.url || t.pendingUrl))?.id);
let tab = 0;
// Open the host page with the player in it, and wait until the video can play.
async function open(query = '', mode = '') {
  if (tab) await ui(id => chrome.tabs.remove(id).catch(() => {}), tab);
  tab = await ui(async url => (await chrome.tabs.create({ url, active: true })).id, `${HOST}/${query}`);
  await until(() => inFrame(() => document.querySelector('video')?.readyState >= 2).catch(() => false), 10000);
  await until(() => modInFrame(() => true).catch(() => false));
  if (mode && await modInFrame(m => { const k = 'vivaldi.fpip.settings', s = JSON.stringify({ embedMode: m }), had = localStorage.getItem(k); localStorage.setItem(k, s); return had !== s; }, mode)) await open(query);
}
// Page coordinates inside the player -> window coordinates.
async function at(x, y) {
  const w = await evaluate(`(() => { const r = document.querySelector('webview[tab_id="${tab}"]').getBoundingClientRect(); return { x: r.left, y: r.top }; })()`);
  const f = await inTop(() => { const r = document.querySelector('#f').getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width }; });
  return { x: w.x + f.x + (x < 0 ? f.w + x : x), y: w.y + f.y + y };
}
// Click the mod's button in the player (top right of the video).
async function clickButton(button = 'left') {
  const p = await at(-31, 31);
  await input({ action: 'move', x: p.x - 60, y: p.y + 60 });
  await sleep(200);
  await input({ action: 'move', ...p });
  await sleep(150);
  await input({ action: 'click', ...p, button });
}
const setSettings = async raw => { await modInFrame(s => localStorage.setItem('vivaldi.fpip.settings', JSON.stringify(s)), raw); };
const pipWindow = () => ui(async () => (await chrome.windows.getAll()).find(w => w.alwaysOnTop) || null);

const shut = () => modInTop(() => documentPictureInPicture.window?.close()).catch(() => {});
const videoState = () => inFrame(() => { const v = document.querySelector('video'); return { t: v.currentTime, paused: v.paused, volume: v.volume, muted: v.muted, rate: v.playbackRate, born: window.born }; });
const play = async () => { await input({ action: 'click', ...await at(300, 250) }); await until(async () => !(await videoState()).paused); };
// Real keys and clicks in the PiP window.
async function inPip(events) {
  const c = await attach((await list()).find(t => t.type === 'page' && t.url === 'about:blank'));
  try { for (const [method, params] of events) await within(c.send(method, params), 5000, method); } catch (e) { if (e.message !== 'connection closed') throw e; /* the click closed the window */ } finally { c.close(); }
}
const VK = { ' ': 32, ArrowRight: 39, ArrowLeft: 37, ArrowDown: 40 };
const key = async (k, code = k) => { const e = { key: k, code, windowsVirtualKeyCode: VK[k] || k.toUpperCase().charCodeAt(0), ...(k.length === 1 ? { text: k } : {}) };
  await inPip([['Input.dispatchKeyEvent', { type: k.length === 1 ? 'keyDown' : 'rawKeyDown', ...e }], ['Input.dispatchKeyEvent', { type: 'keyUp', ...e, text: undefined }]]); await sleep(400); };
const pipButton = async label => { // found in the closed shadow root, clicked with the mouse
  const p = await inShadow('about:blank', n => n.nodeName === 'BUTTON' && n.attributes.some((a, i) => a === 'aria-label' && n.attributes[i + 1] === label), b => { const r = b.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; });
  if (!p) throw new Error('no button ' + label);
  await inPip([['Input.dispatchMouseEvent', { type: 'mouseMoved', ...p }], ...['mousePressed', 'mouseReleased'].map(type => ['Input.dispatchMouseEvent', { type, ...p, button: 'left', clickCount: 1 }])]);
};
const pipLabel = label => inShadow('about:blank', n => n.nodeName === 'BUTTON' && n.attributes.some((a, i) => a === 'aria-label' && n.attributes[i + 1] === label), () => true);
// A coarse fingerprint of the picture on show.
const picture = () => inShadow('about:blank', n => n.nodeName === 'CANVAS', c => { const o = new OffscreenCanvas(16, 9), x = o.getContext('2d'); x.drawImage(c, 0, 0, 16, 9); return [...x.getImageData(0, 0, 16, 9).data].filter((_, i) => i % 4 !== 3); });
// Count the pictures shown in the PiP window (from the mod's world, which is where they are drawn).
const countPictures = () => modInTop(() => {
  const w = documentPictureInPicture.window, proto = w.ImageBitmapRenderingContext.prototype, show = proto.transferFromImageBitmap;
  window.__shown = 0;
  proto.transferFromImageBitmap = function (b) { window.__shown++; window.__size = [b.width, b.height]; return show.call(this, b); };
});
const pictures = () => modInTop(() => window.__shown);
const pictureRate = async (ms = 3000) => { const a = await pictures(), t = Date.now(); await sleep(ms); return ((await pictures()) - a) / (Date.now() - t) * 1000; };
const openMirror = async (query = '', { playing = true } = {}) => {
  await open(query, 'mirror');
  if (playing) await play();
  await clickButton();
  const w = await until(pipWindow);
  if (w) await countPictures();
  return w;
};

const started = Date.now();
const part = async (name, fn) => {
  if (only && !only.includes(name.split(' ')[0])) return;
  console.log('\n' + name);
  try { await fn(); } catch (e) { check(name, false, e.stack?.slice(0, 500)); }
  console.log(`(${((Date.now() - started) / 1000).toFixed(0)} s)`);
};

await launch({ fresh: true });
try {
  await part('1 settings', async () => {
    const isSelect = n => n.nodeName === 'SELECT';
    const modeAfter = async raw => {
      if (!tab) await open();
      await setSettings(raw);
      await open();
      await clickButton('right');
      return until(() => inShadow(PLAYER, isSelect, s => s.value), 2000);
    };
    check('old "reload" setting carries over', await modeAfter({ iframeReload: true }) === 'reload');
    check('old "own player" setting carries over', await modeAfter({ iframeReload: true, iframeNativePlayer: true }) === 'reload-own');
    check('an unknown value means native', await modeAfter({ embedMode: 'x' }) === 'native');
    check('no old setting means native', await modeAfter({}) === 'native');
    const options = await inShadow(PLAYER, isSelect, s => [...s.options].map(o => o.value));
    check('the dialog offers the five choices', JSON.stringify(options) === '["native","mirror","window","reload","reload-own"]', options);
    await inShadow(PLAYER, isSelect, s => { s.value = 'mirror'; s.closest('.dialog').querySelector('.save').click(); });
    await sleep(300);
    const saved = await modInFrame(() => JSON.parse(localStorage.getItem('vivaldi.fpip.settings')));
    check('saving keeps the choice', saved.embedMode === 'mirror' && !('iframeReload' in saved), saved);

    await open('', 'reload');
    await clickButton();
    check('"reload" still opens the enhanced window', !!(await until(pipWindow)));
    check('and shows the player with our controls', await until(() => inFrame(() => !!document.querySelector('#vivaldi-fpip-fullwindow')).catch(() => false), 10000));
  });

  await part('2 mirror', async () => {
    const w = await openMirror();
    const before = await videoState();
    check('a click in the player opens an always-on-top window', w?.alwaysOnTop === true);
    const rate = await pictureRate();
    check('pictures arrive at the clip\'s rate', rate >= 20, rate);
    check('they are full size', JSON.stringify(await modInTop(() => window.__size)) === '[1920,1080]');
    check('the page can\'t get at them in the PiP window', await inTop(() => { const d = documentPictureInPicture.window.document; return !d.querySelector('canvas,video') && !d.body.innerText.trim(); }));
    const other = await ui(async url => (await chrome.tabs.create({ url, active: true })).id, HOST + '/other');
    await sleep(13000); // Chromium slows down hidden pages after a while
    const hidden = await pictureRate();
    check('they keep coming in a hidden tab', hidden >= 20, hidden);
    const after = await videoState();
    check('the player did not reload', after.born === before.born && after.t > before.t + 10, [before, after]);
    await ui(id => chrome.tabs.remove(id), other);
    await shut();
  });

  await part('3 only for us', async () => {
    await open(`?src=${encodeURIComponent(HOST + '/wide.mp4')}`, 'mirror');
    await play();
    await clickButton();
    check('unreadable video opens native PiP', await until(() => inFrame(() => !!document.pictureInPictureElement)));
    check('and no enhanced window', (await pipWindow()) === null);
    await open('', 'mirror');
    await inFrame(async () => { // a player set up for DRM
      const access = await navigator.requestMediaKeySystemAccess('org.w3.clearkey', [{ initDataTypes: ['cenc'], videoCapabilities: [{ contentType: 'video/mp4; codecs="avc1.640028"' }] }]);
      const v = document.querySelector('video');
      v.removeAttribute('src'); v.load();
      await v.setMediaKeys(await access.createMediaKeys());
      v.src = '/wide.mp4';
    });
    await until(() => inFrame(() => document.querySelector('video').readyState >= 2));
    await play();
    await clickButton();
    check('a DRM player opens native PiP', await until(() => inFrame(() => !!document.pictureInPictureElement)) && (await pipWindow()) === null);
    await open('', 'mirror');
    await play();
    // The page answers the player before the mod does, asks for a mirror through a frame of its own, and listens everywhere.
    await inTop(key => {
      const got = window.got = { port: 0, bitmap: 0, code: 0 };
      let asked = false;
      const player = document.querySelector('#f').contentWindow;
      const forge = code => { const ch = new MessageChannel(); ch.port1.onmessage = () => got.port++; player.postMessage({ [key]: { type: 'mirror', code } }, '*', [ch.port2]); };
      const look = e => {
        if (e.data?.b || e.ports?.length) got.bitmap++;
        const m = e.data?.[key];
        if (m?.type !== 'open' || asked) return;
        asked = true;
        forge('x'); forge(undefined); forge(m.code);
        mine.contentWindow.eval(`addEventListener('message', e => { if (e.data?.['${key}']?.code) parent.got.code++; }); parent.postMessage(${JSON.stringify({ [key]: m })}, '*')`);
      };
      const mine = document.createElement('iframe');
      mine.src = '/other'; mine.style.cssText = 'width:500px;height:300px';
      document.body.append(mine);
      window.addEventListener('message', look, true);
      return new Promise(r => { mine.onload = () => r(1); });
    }, 'vivaldi-fpip-frame');
    await clickButton();
    await sleep(2500);
    const got = await inTop(() => window.got);
    check('forged messages get no pictures, no port and no code', got.port + got.bitmap + got.code === 0, got);
    await shut();
  });

  await part('4 controls', async () => {
    await openMirror();
    await key(' ', 'Space');
    check('Space pauses the real video', (await videoState()).paused);
    check('and the button follows', await pipLabel('Play'));
    const still = await picture();
    const a = await videoState();
    await key('ArrowRight');
    const b = await videoState();
    check('right arrow seeks the real video', Math.abs(b.t - a.t - 10) < 0.5, [a.t, b.t]);
    check('sought while paused: the picture changes', JSON.stringify(await picture()) !== JSON.stringify(still));
    await key('ArrowRight'); await key('ArrowLeft'); await key('ArrowLeft');
    check('several seeks add up', Math.abs((await videoState()).t - a.t) < 0.5);
    for (let i = 0; i < 5; i++) await key('ArrowDown');
    await key('m', 'KeyM'); await key(']', 'BracketRight');
    const c = await videoState();
    check('volume, mute and speed reach the real video', Math.abs(c.volume - 0.5) < 0.01 && c.muted && c.rate === 1.25, c);
    await inFrame(() => { document.querySelector('video').play(); });
    check('a change on the site\'s own player shows in PiP', await until(() => pipLabel('Pause')));
    await inTop(() => { const w = documentPictureInPicture.window; w.document.dispatchEvent(new w.KeyboardEvent('keydown', { key: ' ', bubbles: true })); });
    await sleep(300);
    check('the page can\'t press keys for the user', !(await videoState()).paused);
    await inFrame(() => { const v = document.querySelector('video'); v.src = '/narrow.mp4'; v.play(); });
    await until(async () => (await modInTop(() => window.__size))?.[0] === 640);
    const shape = await until(() => inTop(() => { const w = documentPictureInPicture.window, r = w.innerWidth / w.innerHeight; return Math.abs(r - 4 / 3) < 0.03 && r; }));
    check('new source: the window takes its shape', !!shape);
    check('and pictures continue', await pictureRate(1500) >= 15);
    await pipButton('Close');
    await sleep(500);
    check('X pauses and closes', (await videoState()).paused && (await pipWindow()) === null);
  });

  await part('6 captions', async () => {
    const shown = () => inShadow('about:blank', n => n.attributes?.some((a, i) => a === 'class' && n.attributes[i + 1] === 'captions'), e => e.innerText);
    const seek = t => inFrame(t => { document.querySelector('video').currentTime = t; }, t);
    const modes = () => inFrame(() => [...document.querySelector('video').textTracks].map(t => t.mode).join());
    const tip = () => inShadow('about:blank', n => n.nodeName === 'BUTTON' && n.attributes.some((a, i) => a === 'class' && /^cc\b/.test(n.attributes[i + 1])), b => b.dataset.tip);
    await openMirror('?cc=track');
    check('captions the page doesn\'t show start off', await tip() === 'Captions off', await tip());
    await key('c', 'KeyC'); await seek(3);
    check('track captions show in PiP', await until(async () => await shown() === 'Cue at two seconds'), await shown());
    check('but not twice in the page', !/showing/.test(await modes()));
    await key('c', 'KeyC');
    check('C hides them', await shown() === '' && await tip() === 'Captions off');
    await key('c', 'KeyC');
    const other = await ui(async url => (await chrome.tabs.create({ url, active: true })).id, HOST + '/other');
    await seek(21);
    check('they change in a hidden tab', await until(async () => await shown() === 'Later cue'), await shown());
    await ui(id => chrome.tabs.remove(id), other);
    await pipButton('Back to tab'); await sleep(400);
    check('the track is left as it was', await modes() === 'disabled', await modes());

    await openMirror('?cc=drawn');
    await seek(0.5);
    check('captions the player draws show in PiP', await until(async () => await shown() === 'Drawn line', 9000), await shown());
    await seek(15);
    check('and change with it', await until(async () => await shown() === 'Second line', 4000), await shown());
    await shut();
    await openMirror();
    check('no captions: the button says so', await tip() === 'No captions found', await tip());
    await shut();
  });

  // The small window and its own copy of Vivaldi's UI.
  const place = () => ui(async id => { const t = await chrome.tabs.get(id).catch(() => null); if (!t) return null; const e = JSON.parse(t.vivExtData || '{}'), w = await chrome.windows.get(t.windowId);
    return { windowId: t.windowId, index: t.index, active: t.active, workspace: e.workspaceId || 0, group: e.group || null, left: w.left, top: w.top, width: w.width, height: w.height }; }, tab);
  const spot = p => JSON.stringify([p.windowId, p.index, p.active, p.workspace, p.group]);
  const inSmall = async (fn, ...a) => { // window.html of the window that shows the bar
    for (const t of (await list()).filter(t => t.url.includes('/window.html'))) { const v = await run(t, () => !!document.querySelector('#fpip-bar')).catch(() => false); if (v) return run(t, fn, a); }
    return undefined;
  };
  const press = name => inSmall(n => { document.querySelector(`#fpip-bar [data-do="${n}"]`).click(); }, name).catch(() => {});
  const openSmall = async () => {
    const home = await place();
    await clickButton();
    await until(async () => (await place()).windowId !== home.windowId);
    await until(() => inSmall(() => true));
    await sleep(700);
    return home;
  };
  const isHome = home => until(async () => { const p = await place(); return p && p.windowId === home.windowId && p.active && p; });
  const clean = f => f(() => { const c = document.documentElement.cloneNode(true); c.querySelector('#vivaldi-fpip-host')?.remove(); return c.outerHTML; });

  await part('7 small window', async () => {
    await open('', 'window');
    await play();
    const html = await clean(inTop), before = await videoState();
    const home = await openSmall(), small = await place();
    check('the tab moved to its own small window', small.windowId !== home.windowId && small.width <= 700 && small.height <= 440, small);
    const view = await inTop(() => { const r = document.querySelector('#f').getBoundingClientRect(); return [r.left, r.top, r.width - innerWidth, r.height - innerHeight].map(Math.round).join() + ' ' + (innerWidth / innerHeight).toFixed(2); });
    check('the player fills the page in the shape of a film', /^0,0,0,0 1\.7[5-9]$/.test(view), view);
    const left = await inSmall(() => { const w = document.querySelector('webview').getBoundingClientRect(); return [w.left, w.top, innerWidth - w.right, innerHeight - w.bottom].map(Math.round).join(); });
    check('only the bar is left of Vivaldi\'s interface', left === '0,28,0,0', left);
    // An ad opening a tab must not cover the player.
    await ui((url, windowId) => chrome.tabs.create({ url, windowId, active: true }), HOST + '/other', small.windowId);
    await sleep(800);
    check('a new tab goes to the main window', await ui(async (tab, homeId) => { const t = await chrome.tabs.get(tab), o = (await chrome.tabs.query({ windowId: homeId })).find(t => t.url.endsWith('/other')); if (o) await chrome.tabs.remove(o.id); return t.active && !!o; }, tab, home.windowId));
    await press('back');
    check('Back to tab: same window and place', !!(await isHome(home)) && spot(await place()) === spot(home), [home, await place()]);
    await sleep(500);
    const after = await videoState();
    check('the player did not reload and still plays', after.born === before.born && !after.paused);
    const now = await clean(inTop);
    check('the page is unchanged', now === html, [html, now]);
    await openSmall();
    await press('close');
    check('Close goes back and pauses', !!(await isHome(home)) && await until(async () => (await videoState()).paused));
  });

  await part('8 small window, more', async () => {
    await open('', 'window');
    // Two tabs in a stack, in a workspace.
    const mate = await ui(async (url, id) => { const t = await chrome.tabs.create({ url, active: false }); await vivaldi.tabsPrivate.move({ tabIds: [id, t.id], target: id, tweaks: ['do-not-reparent', 'create-new-group'] }); return t.id; }, HOST + '/other', tab);
    await sleep(500);
    const home = await openSmall();
    await ui(async id => { const w = (await chrome.tabs.get(id)).windowId; await chrome.windows.update(w, { left: 120, top: 90, width: 760, height: 470 }); }, tab);
    await sleep(500);
    const moved = await place();
    await modInFrame(() => { document.dispatchEvent(new KeyboardEvent('keydown', { key: 'p', code: 'KeyP', altKey: true, bubbles: true })); });
    check('Alt+P in the player goes back', !!(await isHome(home)));
    await sleep(500);
    const back = await place();
    check('into its stack', !!back.group && await ui(async (id, g) => JSON.parse((await chrome.tabs.get(id)).vivExtData).group === g, mate, back.group), [home, back]);
    await openSmall();
    const again = await place();
    check('it reopens where it was left', ['left', 'top', 'width', 'height'].every(k => Math.abs(again[k] - moved[k]) <= 12), [moved, again]);
    await press('back');
    await isHome(home);
    // By itself, on a tab switch, only native PiP.
    await play();
    const other = await ui(async url => (await chrome.tabs.create({ url, active: true })).id, HOST + '/other');
    check('switching tabs uses native PiP', await until(() => inFrame(() => !!document.pictureInPictureElement)) && (await place()).windowId === home.windowId);
    await ui(id => chrome.tabs.remove(id), other);
    await ui(id => chrome.tabs.update(id, { active: true }), tab);
    await sleep(500);
    await openSmall();
    // The original window goes away.
    await ui(homeId => chrome.windows.remove(homeId), home.windowId);
    await sleep(1500);
    const stay = await place();
    await press('back');
    await sleep(800);
    const now = await place();
    check('original window gone: the tab stays, with Vivaldi\'s interface back', now?.windowId === stay.windowId && !(await inSmall(() => true)), now);
    // The only tab of a window.
    await ui(async id => { for (const t of await chrome.tabs.query({ windowId: (await chrome.tabs.get(id)).windowId })) if (t.id !== id) await chrome.tabs.remove(t.id); }, tab);
    const alone = await openSmall();
    await press('back');
    check('a lone tab can go and come back', !!(await isHome(alone)));
    await sleep(600);
    check('and is alone again', await ui(async id => (await chrome.tabs.query({ windowId: (await chrome.tabs.get(id)).windowId })).length, tab) === 1);
  });

  await part('5 opening and closing', async () => {
    const html = () => Promise.all([inTop, inFrame].map(f => f(() => { const c = document.documentElement.cloneNode(true); c.querySelector('#vivaldi-fpip-host')?.remove(); return c.outerHTML; })));
    await open('', 'mirror');
    const before = await html();
    await clickButton();
    check('opened while paused', !!(await until(pipWindow)));
    check('a picture, not black', await until(async () => (await picture())?.some(v => v > 60)));
    await modInFrame(() => { window.__sent = 0; const p = OffscreenCanvas.prototype, f = p.transferToImageBitmap; p.transferToImageBitmap = function () { window.__sent++; return f.call(this); }; });
    await key(' ', 'Space');
    await sleep(700);
    const sending = await modInFrame(() => window.__sent);
    await pipButton('Back to tab');
    await sleep(700);
    check('Back to tab keeps playing', (await pipWindow()) === null && !(await videoState()).paused);
    const atClose = await modInFrame(() => window.__sent);
    await sleep(1000);
    check('nothing is captured after closing', sending > 5 && await modInFrame(() => window.__sent) === atClose, [sending, atClose]);
    const after = await html();
    check('the page is unchanged', JSON.stringify(after) === JSON.stringify(before), after);
    await clickButton();
    await until(pipWindow);
    await clickButton();
    check('the button closes it again', await until(async () => !(await pipWindow())));
    await clickButton();
    await until(pipWindow);
    await inTop(() => document.querySelector('#f').remove());
    check('removing the player closes the PiP window', await until(async () => !(await pipWindow())));
    // Leaving the tab right after a click opens it by itself; coming back closes it.
    await open('', 'mirror');
    await play();
    const other = await ui(async url => (await chrome.tabs.create({ url, active: true })).id, HOST + '/other');
    check('switching tabs opens it', !!(await until(pipWindow)));
    await ui(id => chrome.tabs.remove(id), other);
    await ui(id => chrome.tabs.update(id, { active: true }), tab);
    check('returning to the tab closes it', await until(async () => !(await pipWindow())));
    check('and keeps playing', !(await videoState()).paused);
  });
  await part('9 ordinary video', async () => { // not embedded: everything as before
    await open();
    await ui((id, url) => chrome.tabs.update(id, { url }), tab, PLAYER + '/embed');
    await until(() => inTop(() => false).catch(() => true)); // the host page is gone
    await until(() => inFrame(() => document.querySelector('video')?.readyState >= 2).catch(() => false), 10000);
    await until(() => modInFrame(() => true).catch(() => false));
    const w = await evaluate(`(() => { const r = document.querySelector('webview[tab_id="${tab}"]').getBoundingClientRect(); return { x: r.left, y: r.top, right: r.right }; })()`);
    await input({ action: 'click', x: w.x + 300, y: w.y + 250 });
    await until(async () => !(await videoState()).paused);
    const inPage = () => inFrame(() => !!document.querySelector('video'));
    const home = await place();
    const toPip = async () => { await input({ action: 'move', x: w.right - 90, y: w.y + 90 }); await sleep(200); await input({ action: 'move', x: w.right - 31, y: w.y + 31 }); await sleep(150); await input({ action: 'click', x: w.right - 31, y: w.y + 31 }); };
    await toPip();
    check('the video itself moves into the PiP window', !!(await until(pipWindow)) && await until(async () => !(await inPage())));
    const state = () => ui(async id => { const t = await chrome.tabs.get(id), v = await chrome.windows.get(t.windowId); return { state: v.state, windowId: t.windowId }; }, tab);
    await sleep(500);
    await key('f', 'KeyF');
    const full = await until(async () => { const s = await state(); return s.state === 'fullscreen' && s; });
    check('F goes fullscreen', !!full, await state());
    await sleep(1000);
    const c = await attach(await find(PLAYER));
    try { for (const type of ['rawKeyDown', 'keyUp']) await c.send('Input.dispatchKeyEvent', { type, key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 }); } finally { c.close(); }
    check('Esc goes back to PiP and the tab to its window', !!(await until(async () => (await pipWindow()) && (await state()).windowId === home.windowId)));
    await sleep(500);
    await modInFrame(() => documentPictureInPicture.window.close());
    check('closing puts the video back, paused', await until(async () => (await inPage()) && (await videoState()).paused));
  });
  await part('10 mirror, long run', async () => {
    await openMirror();
    await modInFrame(() => { const p = HTMLMediaElement.prototype, f = p.captureStream; window.streams = []; p.captureStream = function () { const s = f.call(this); window.streams.push(s); return s; }; });
    const live = () => modInFrame(() => window.streams.flatMap(s => s.getVideoTracks()).filter(t => t.readyState === 'live').length);
    await inFrame(() => { const v = document.querySelector('video'); v.loop = false; v.currentTime = v.duration - 0.5; });
    await until(() => inFrame(() => document.querySelector('video').ended));
    await key(' ', 'Space');
    await until(async () => !(await videoState()).paused);
    check('played again after the end: the picture moves', await pictureRate(1500) >= 15);
    const swap = src => inFrame(src => { const v = document.querySelector('video'); v.src = src; return v.play(); }, src);
    await swap('/narrow.mp4'); await sleep(1000); await swap('/wide.mp4'); await sleep(1000);
    check('only one capture runs after two new sources', await live() === 1, await live());
    await pipButton('Close'); await sleep(500);
    await swap('/narrow.mp4'); await sleep(1000);
    check('and none after closing', await live() === 0, await live());
    await openMirror();
    await inFrame(() => { const v = document.querySelector('video'), n = v.cloneNode(true); v.replaceWith(n); });
    check('the player swaps its video element: the window closes', await until(async () => !(await pipWindow())));
  });

  await part('11 small window, on purpose only', async () => {
    const KEY = 'vivaldi-fpip-frame';
    const forge = async () => { // right after a real click in the page
      const home = await place();
      const p = await at(300, 250); await input({ action: 'click', ...p });
      await inFrame(k => { window.top.postMessage({ [k]: { type: 'open', mode: 'window', state: {} } }, '*'); }, KEY);
      await sleep(2000);
      return (await place()).windowId === home.windowId && inTop(() => !document.querySelector('#f').hasAttribute('popover'));
    };
    await open('', 'native');
    check('a frame can\'t open it by itself', await forge());
    await open('', 'window');
    check('nor where the user chose it', await forge());

    await play();
    // The site's own fullscreen button, pressed for real.
    const siteFullscreen = async () => {
      await inFrame(() => { const b = document.createElement('button'); b.style.cssText = 'position:fixed;left:0;bottom:0;width:80px;height:40px'; b.onclick = () => { b.remove(); document.querySelector('video').requestFullscreen().catch(e => { window.fsError = e.message; }); }; document.body.append(b); });
      const h = await inFrame(() => innerHeight);
      await input({ action: 'click', ...await at(40, h - 20) });
    };
    await siteFullscreen();
    check('(the player is fullscreen)', await until(() => inTop(() => !!document.fullscreenElement)));
    const home = await place();
    await modInFrame(() => { document.dispatchEvent(new KeyboardEvent('keydown', { key: 'p', code: 'KeyP', altKey: true, bubbles: true })); });
    check('from a fullscreen player it opens', !!(await until(async () => (await place()).windowId !== home.windowId)) && await inTop(() => document.querySelector('#f').matches(':popover-open') && !document.fullscreenElement));
    await until(() => inSmall(() => true)); await sleep(700);
    check('the bar names the site', (await inSmall(() => document.querySelector('#fpip-bar').textContent)).startsWith('localhost'));

    await sleep(300);
    await siteFullscreen();
    await sleep(1500);
    const fs = await inFrame(() => [!!document.fullscreenElement, window.fsError, innerWidth, innerHeight]);
    const box = await inSmall(() => { const w = document.querySelector('webview').getBoundingClientRect(); return [w.top, innerHeight - w.bottom].map(Math.round).join(); });
    check('the site\'s fullscreen button fills the screen', fs[0] && box === '0,0', [fs, box, await place()]);
    await inFrame(() => document.fullscreenElement && document.exitFullscreen()); await sleep(1200);
    check('and comes back to the small window', (await place()).width <= 700 && await inTop(() => document.querySelector('#f').matches(':popover-open')), await place());

    // Main window closed, then the player opens a tab: normal window, normal page.
    await ui(id => chrome.windows.remove(id), home.windowId);
    await sleep(500);
    const windowId = (await place()).windowId;
    const ad = await ui(async (url, windowId) => (await chrome.tabs.create({ url, windowId, active: false })).id, HOST + '/other', windowId);
    check('no main window, new tab: the page is itself again', await until(() => inTop(() => !document.querySelector('#f').hasAttribute('popover'))) && !(await inSmall(() => true)));
    await ui(id => chrome.tabs.remove(id), ad);
  });
} finally {
  if (tab) await ui(id => chrome.tabs.remove(id), tab).catch(() => {});
  await stop();
  server.close();
}
finish();
