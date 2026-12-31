// Runs the app from source with a throwaway profile. See CLAUDE.md for how to run it.
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { KEY, WIN, capture, isOnTop } from './screen.mjs';
const require = createRequire(import.meta.url);
const npx = path.join(os.homedir(), WIN ? 'AppData/Local/npm-cache/_npx' : '.npm/_npx');
const pw = process.env.PLAYWRIGHT_CORE || fs.readdirSync(npx)
  .map((d) => path.join(npx, d, 'node_modules/playwright-core')).find((d) => fs.existsSync(d));
const { _electron } = require(pw);
const { toUrl, toSite } = require('../app/address.js');
const root = path.resolve(import.meta.dirname, '..');
const data = fs.mkdtempSync(path.join(os.tmpdir(), 'perch-test-'));
const shots = process.argv[2] || data;
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const until = async (fn, what, ms = 6000) => {
  for (let i = 0; i < ms / 100; i++) { if (await fn().catch(() => false)) return; await wait(100); }
  throw new Error('timed out: ' + what);
};
const ok = (s) => console.log('ok  ' + s);

for (const [typed, want] of [['example.com', 'https://example.com'], ['localhost:3000/a', 'http://localhost:3000/a'],
  ['http://a.b/c', 'http://a.b/c'], ['cat videos', 'https://www.google.com/search?q=cat%20videos'],
  ['javascript:alert(1)', 'https://www.google.com/search?q=javascript%3Aalert(1)'], ['', null]]) {
  assert.equal(toUrl(typed), want);
}
assert.equal(toSite('nba.com'), 'https://nba.com');
assert.equal(toSite('my team'), null);
assert.equal(toSite(''), null);
ok('typed text becomes a URL or a search');

const { gameIn } = require(path.join(root, 'app/nba.js'));
for (const [text, want] of [['/watch/miami-heat-v-boston-celtics-401909098', 'MIA vs BOS'], ['San Antonio Spurs vs New York Knicks', 'SAS vs NYK'],
  ['Philadelphia 76ers @ Los Angeles Lakers', 'PHI vs LAL'], ['LA Clippers at Portland Trail Blazers', 'LAC vs POR'], ['NBA: MIA vs BOS live', 'MIA vs BOS'],
  ['/watch/oklahoma-city-thunder-v-minnesota-timberwolves-1', 'OKC vs MIN'], ['/nba/toronto-vs-utah', 'TOR vs UTA'], ['lakers-celtics', 'LAL vs BOS'],
  ['/watch/bills-v-broncos-401873142', null], ['Boston vs Miami', null], ['The heat is on in Boston', null], ['NBA League Pass Live and VOD', null], ['', null]]) {
  assert.equal(gameIn(text), want, text);
}
ok('NBA games are recognised in links and titles, and nothing else is');

let icons = false, version = '0.0.1', failing = false, asked = 0, broken = false;
// A hockey game some days from now: only today's are shown.
const soon = (days, state, period) => ({ date: new Date(Date.now() + days * 86400000).toISOString(), status: { period, displayClock: '2:22', type: { state, name: 'X', shortDetail: 'x' } },
  competitions: [{ competitors: [{ homeAway: 'home', score: '3', team: { abbreviation: 'MTL', displayName: 'Canadiens' } }, { homeAway: 'away', score: '3', team: { abbreviation: 'TOR', displayName: 'Leafs' } }] }] });
const server = http.createServer((q, r) => {
  r.setHeader('content-type', 'text/html');
  // A stream page: the video and its chat are both inside an embedded frame.
  if (q.url === '/stream') return r.end('<body class="has-chat"><div class="chat-layout"><iframe id=f src="/embed" allowfullscreen width=400 height=250></iframe></div><div id="live-chat">side chat</div><p id=words>score</p>');
  // Common stream layouts: video and chat side by side, with fixed sizes.
  const side = { '/flex': 'display:flex', '/grid': 'display:grid;grid-template-columns:300px 150px' }[q.url];
  if (side) return r.end(`<body style="margin:0"><div id=row style="${side}"><div style="width:300px"><iframe id=f src="/embed" allowfullscreen style="width:300px;height:169px;border:0"></iframe></div><div style="width:150px"><iframe src="/chat-room" width=150 height=169></iframe></div></div>`);
  // A chat service with no telling name, and a box called a player, as on StreamCorner.
  if (q.url === '/heading') return r.end('<title>Free sports, NBA League Pass and more</title><body style="background:#eee"><script>setTimeout(() => { document.body.innerHTML = "<h1>San Antonio Spurs vs New York Knicks</h1>"; }, 600)</script>');
  if (q.url === '/named') return r.end('<body style="margin:0"><div style="display:flex"><iframe id=f src="/embed" allowfullscreen width=300 height=169></iframe><section id=player-chat style="width:150px">Live<iframe id=player-chat-content allowfullscreen src="/chat-room" width=150></iframe></section></div><div id=plain><iframe id=odd src="http://site.example:' + server.address().port + '/talk" width=300 height=150></iframe></div>');
  if (q.url === '/to-sign-in') return r.writeHead(302, { location: base.replace('127.0.0.1', 'accounts.example') + '/agent' }).end();
  if (q.url === '/agent') return r.end(`<script>window.seen = [${JSON.stringify(q.headers['user-agent'])}, navigator.userAgent]</script>`);
  if (q.url === '/talk') return r.end('<script>setTimeout(() => { document.body.innerHTML = "<input placeholder=\'Type here to send a message\'>"; }, 900)</script>');
  if (q.url === '/messages/') return r.end('<title>Messenger</title><style>:root{--header-height:56px}</style><div role=banner>Facebook</div><h1 id=talk>Chats</h1><div id=themed style="position:absolute;visibility:hidden;--header-height:56px;height:calc(100vh - var(--header-height))"></div><a id=out target=_blank href="/l.php?u=' + encodeURIComponent(base + '/from-messenger') + '">link</a><a id=feed href="/somebody">person</a>');
  if (q.url.startsWith('/tube')) return r.end('<title>Tube</title><video id=v width=200 height=100></video><div id=live-chat>chat</div><a id=in href="/tube2">video</a><a id=away target=_blank href="/redirect?q=' + encodeURIComponent(base + '/from-tube') + '">site</a>');
  if (q.url === '/updates/latest') return r.end(JSON.stringify({ tag_name: 'v' + version, assets: [{ name: 'Perch-Mac.zip' }, { name: 'Perch-Mac-Intel.zip' }, { name: 'Perch-Windows.zip' }] }));
  if (q.url.startsWith('/updates/v9.10.0/Perch-')) {
    if (failing) return r.writeHead(404).end('gone');
    r.writeHead(200, { 'content-type': 'application/octet-stream', 'content-length': 400000 });
    if (q.method === 'HEAD') return r.end();
    r.write(Buffer.alloc(200000));
    return void setTimeout(() => r.end(Buffer.alloc(200000)), 1500);
  }
  if (q.url === '/scores/hockey/nhl/scoreboard') return r.end(JSON.stringify({ events: [soon(0, 'in', 4), soon(3, 'pre', 0)] }));
  if (q.url === '/scores/basketball/nba/scoreboard') {
    asked++;
    if (broken) return r.writeHead(500).end();
    const g = (state, name, detail, period, clock, a, b, x, y) => ({ date: new Date().toISOString(), status: { period, displayClock: clock, type: { state, name, shortDetail: detail } },
      competitions: [{ competitors: [{ homeAway: 'home', score: y, team: { abbreviation: b, displayName: b } }, { homeAway: 'away', score: x, team: { abbreviation: a, displayName: a } }] }] });
    return r.end(JSON.stringify({ events: [g('in', 'STATUS_IN_PROGRESS', '9:03 - 3rd', 3, '9:03', 'BOS', 'TOR', '41', String(66 + asked)), g('in', 'STATUS_IN_PROGRESS', '', 6, '1:10', 'GS', 'NY', '120', '118'),
      g('in', 'STATUS_HALFTIME', 'Halftime', 2, '0.0', 'UTAH', 'SA', '50', '52'), g('post', 'STATUS_FINAL', 'Final/OT', 5, '0.0', 'NO', 'WSH', '101', '99'), g('pre', 'STATUS_SCHEDULED', 'x', 0, '0.0', 'LAL', 'PHI', '0', '0')] }));
  }
  if (q.url === '/favicon.ico') {
    if (!icons) return r.writeHead(404).end();
    r.setHeader('content-type', 'image/svg+xml');
    return r.end('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16"><circle cx="8" cy="8" r="8" fill="orange"/></svg>');
  }
  if (q.url === '/embed') return r.end('<div class="player-chat-wrap"><video id=v width=200 height=100></video><div class="chatBox">spam</div></div>');
  r.end(`<title>${q.url}</title><meta name="theme-color" content="#224466"><body style="margin:0;background:#eee">
    <h1>Page ${q.url}</h1><p>needle needle</p><a id=blank target=_blank href="/blank">blank</a>
    <button id=pop onclick="window.w=window.open('/pop','x','width=300,height=300')">pop</button>
    <button id=full onclick="document.body.requestFullscreen()">full</button><input id=field>`);
}).listen(0, '127.0.0.1');
await new Promise((r) => server.on('listening', r));
const base = `http://127.0.0.1:${server.address().port}`;
fs.writeFileSync(path.join(data, 'window.json'), JSON.stringify({ url: base + '/start', groupMarks: false, sites: [{ id: 'messenger' }, { id: 'odd', url: 'https://site.example' }, { id: 'site-x', url: 'file:///etc/hosts' }], bounds: { x: 200, y: 200, width: 520, height: 420 } })); // sites that make no sense are left out

const launch = () => _electron.launch({ executablePath: require(path.join(root, 'node_modules/electron')), args: [root, '--host-resolver-rules=MAP site.example 127.0.0.1, MAP tube.example 127.0.0.1, MAP accounts.example 127.0.0.1'], env: { ...process.env, PERCH_DATA: data, PERCH_SIGNIN: 'accounts.example', PERCH_MESSENGER: base + '/messages/', PERCH_SCORES: base + '/scores/', PERCH_UPDATES: base + '/updates', PERCH_YOUTUBE: base.replace('127.0.0.1', 'tube.example') + '/tube' } });
let app = await launch();
// Runs fn with { wc: page contents, box, win } in the app's main process.
const main = (fn, arg) => app.evaluate(({ BrowserWindow, webContents, app, globalShortcut, screen }, [src, arg]) => {
  const win = BrowserWindow.getAllWindows().filter((w) => w.contentView.children.length > 0).at(-1);
  const views = win.contentView.children.filter((v) => v.webContents && v.webContents !== win.webContents);
  const box = views.find((v) => v.webContents.getURL().endsWith('/box.html'));
  const page = views.find((v) => v !== box && !/\/messages\/$|tube\.example/.test(v.webContents.getURL()));
  return (0, eval)('(' + src + ')')({ BrowserWindow, webContents, app, globalShortcut, screen, win, page, box, wc: page.webContents }, arg);
}, [fn.toString(), arg]);
const url = () => main(({ wc }) => wc.getURL());
const press = (where, keyCode, modifiers = []) => main(({ wc, box }, a) => {
  const t = a.where === 'box' ? box.webContents : wc;
  t.sendInputEvent({ type: 'keyDown', keyCode: a.keyCode, modifiers: a.modifiers });
  t.sendInputEvent({ type: 'keyUp', keyCode: a.keyCode, modifiers: a.modifiers });
}, { where, keyCode, modifiers: modifiers.map((m) => (m === 'meta' ? KEY : m)) });
const js = (code) => main(({ wc }, c) => wc.executeJavaScript(c, true), code);
const shot = async (name) => capture(await main(({ win }) => ({ id: win.getMediaSourceId().split(':')[1], ...win.getBounds() })), path.join(shots, name));

try {
  await until(async () => (await url()) === base + '/start' && !(await main(({ wc }) => wc.isLoading())), 'first page');
  ok('opens the saved page');
  assert.deepEqual(await main(({ win }) => win.getBounds()), { x: 200, y: 200, width: 520, height: 420 });
  ok('opens at the saved size and place');
  assert.ok(await main(({ win }) => win.isAlwaysOnTop() && (process.platform === 'win32' || win.isVisibleOnAllWorkspaces())));
  const agent = await js('navigator.userAgent');
  assert.ok(/Chrome\//.test(agent) && !/Electron|perch/i.test(agent));
  ok('looks like Chrome to sites');
  const names = await main(async ({ BrowserWindow }, [to, from]) => {
    const w = new BrowserWindow({ show: false });
    await w.loadURL(to); // sent there by another site, as YouTube does
    const there = await w.webContents.executeJavaScript('window.seen');
    await w.loadURL(from);
    const back = await w.webContents.executeJavaScript('window.seen');
    w.destroy();
    return { there, back };
  }, [base + '/to-sign-in', base + '/agent']);
  assert.ok(/ Chrome\/\S+ Safari\/\S+ Perch\/\d+\.\d+\.\d+$/.test(names.there[0]), names.there[0]);
  assert.equal(names.there[1], names.there[0]);
  assert.deepEqual(names.back, [agent, agent]);
  ok("gives its own name on Google's sign-in page, and only there");
  assert.equal(await js('typeof perch + typeof require'), 'undefinedundefined');
  ok('pages cannot reach the app');

  assert.ok(await isOnTop(await main(() => process.pid), await main(({ win }) => win.getBounds()), root));
  ok('is above every normal window while Finder is active');
  await shot('page.png');

  const bar = (code) => main(({ win }, c) => win.webContents.executeJavaScript(c), code);
  const above = async () => isOnTop(await main(() => process.pid), await main(({ win }) => win.getBounds()), root);
  await bar("document.getElementById('pin').click()");
  await until(() => main(({ win }) => !win.isAlwaysOnTop()), 'floating off');
  assert.equal(await bar("document.getElementById('pin').getAttribute('aria-pressed')"), 'false');
  assert.equal(await above(), false);
  await main(({ win }) => win.show());
  await shot('unpinned.png');
  await bar("document.getElementById('pin').click()");
  await until(() => main(({ win }) => win.isAlwaysOnTop()), 'floating on');
  assert.equal(await above(), true);
  ok('the pin button turns floating off and on');
  const pageTop = () => main(({ page }) => page.getBounds().y);
  const barKey = (keyCode) => main(({ win }, k) => { for (const type of ['keyDown', 'keyUp']) win.webContents.sendInputEvent({ type, keyCode: k }); }, keyCode);
  const field = () => bar("document.getElementById('url').value");
  assert.equal(await field(), base + '/start');
  assert.deepEqual(await bar("[back.disabled, forward.disabled]"), [true, true]);
  await press('page', 'l', ['meta']);
  const room = () => bar("[Math.round(innerWidth - document.getElementById('url').getBoundingClientRect().right), document.getElementById('settings').offsetWidth].join()");
  await until(() => bar("document.activeElement.id === 'url'"), 'address field focus');
  await until(async () => (await room()) === '8,0', 'the field covers the buttons on its right');
  await shot('typing.png');
  assert.equal(await main(({ box }) => !!box?.getVisible()), false);
  await bar(`document.getElementById('url').value = ${JSON.stringify(base.replace('http://127.0.0.1', 'localhost') + '/field')}`);
  await barKey('Enter');
  await until(async () => (await url()).endsWith('/field') && (await field()).endsWith('/field'), 'toolbar address');
  assert.match(await room(), /^\d{3},28$/); // and gives the room back
  await until(() => bar("!back.disabled"), 'back enabled');
  await bar("document.getElementById('back').click()");
  await until(async () => (await url()) === base + '/start' && await bar("back.disabled && !forward.disabled"), 'back button');
  await bar("document.getElementById('forward').click()");
  await until(async () => (await url()).endsWith('/field'), 'forward button');
  await bar("document.getElementById('back').click()");
  await until(async () => (await url()) === base + '/start', 'back again');
  await js('window.stale = true');
  await bar("document.getElementById('reload').click()");
  await until(async () => (await url()) === base + '/start' && !(await js('window.stale')), 'refresh button');
  ok('toolbar address field, back, forward and refresh work');
  await bar("document.getElementById('fold').click()");
  await until(async () => (await pageTop()) === 28, 'folding');

  await press('page', 'l', ['meta']);
  await until(() => main(({ box }) => !!box?.getVisible()), 'address box');
  await until(() => main(({ box }, b) => box.webContents.executeJavaScript('q.value').then((v) => v === b), base + '/start'), 'address');
  await wait(300);
  await shot('address.png');
  await main(({ box }, t) => box.webContents.executeJavaScript(`q.value=${JSON.stringify(t)}`), base.replace('http://', '').replace('127.0.0.1', 'localhost') + '/typed');
  await press('box', 'Enter');
  await until(async () => (await url()).endsWith('/typed'), 'typed address');
  assert.equal(await main(({ box }) => !!box?.getVisible()), false);
  ok('Cmd+L, type, Enter works with the toolbar folded');
  await bar("document.getElementById('fold').click()");
  await until(async () => (await pageTop()) === 64, 'unfolding');

  await press('page', '[', ['meta']);
  await until(async () => (await url()) === base + '/start', 'back');
  ok('Cmd+[ goes back');
  await press('page', '=', ['meta']);
  await until(() => main(({ wc }) => wc.getZoomLevel() === 0.5), 'zoom');
  await press('page', '0', ['meta']);
  ok('zoom works');

  await main(({ wc }) => { globalThis.found = 0; wc.on('found-in-page', (_e, r) => { globalThis.found = r.matches; }); });
  await press('page', 'f', ['meta']);
  await until(() => main(({ box }) => box.webContents.executeJavaScript("mode==='find'")), 'find box');
  await main(({ box }) => box.webContents.executeJavaScript("q.value='needle';q.dispatchEvent(new Event('input'))"));
  await until(() => main(() => globalThis.found === 2), 'find matches');
  await press('box', 'Escape');
  await until(() => main(({ box }) => !box?.getVisible()), 'box closed');
  ok('Cmd+F finds, Esc closes');

  const small = await main(({ win }) => win.getBounds());
  await js("document.getElementById('full').click()");
  const whole = () => main(({ win, page, screen }) => { const d = screen.getDisplayMatching(win.getBounds()).bounds, b = win.getBounds(), p = page.getBounds(); return b.width === d.width && b.height === d.height && p.x === 0 && p.y === 0 && p.width === d.width && p.height === d.height; });
  await until(whole, 'full-screen video covers the display');
  await wait(1000);
  assert.ok(await whole());
  await press('page', 'Escape');
  await until(() => main(({ page }) => page.getBounds().y === 64), 'leaving full screen');
  await until(async () => JSON.stringify(await main(({ win }) => win.getBounds())) === JSON.stringify(small), 'its old size');
  ok('full-screen video covers the display, and Esc brings the window back');

  const windows = () => main(({ BrowserWindow }) => BrowserWindow.getAllWindows().length);
  const other = base.replace('127.0.0.1', 'site.example');
  const here = await url();
  const tries = {
    'pop-up': "document.getElementById('pop').click()",
    'script opening an ad': `window.open('${other}/ad'); 0`,
    'invisible link over the page': `document.body.insertAdjacentHTML('beforeend', '<a id=trap target=_blank href="${other}/ad" style="position:fixed;inset:0"></a>'); trap.focus(); trap.click(); trap.remove()`,
    'pop-up and redirect in one click': `window.open('${other}/ad'); location.href = '${other}/ad'; 0`,
    'frame redirecting the page': `document.body.insertAdjacentHTML('beforeend', '<iframe id=bad srcdoc="<script>top.location.href=\\'${other}/ad\\'</scr' + 'ipt>"></iframe>'); 0`,
  };
  for (const [what, code] of Object.entries(tries)) {
    await js(code);
    await wait(350);
    assert.equal(await windows(), 1, what);
    assert.ok(!(await url()).includes('/ad'), what + ' took over the page');
  }
  await wait(2100);
  await js(`document.body.insertAdjacentHTML('beforeend', '<a id=real target=_blank href="${other}/real">Highlights</a>'); real.focus(); real.click()`);
  await until(async () => (await url()) === other + '/real', 'a real link opens in the same window');
  assert.equal(await windows(), 1);
  await main(({ wc }, u) => wc.loadURL(u), here);
  ok('nothing opens a new window; real links stay in this one');
  await bar("document.getElementById('popups').click()");
  await until(() => bar("document.getElementById('popups').getAttribute('aria-pressed') === 'false'"), 'pop-ups allowed');
  await js("document.getElementById('pop').click()");
  await until(() => main(({ BrowserWindow }) => BrowserWindow.getAllWindows().length === 2), 'pop-up');
  assert.ok(await main(({ BrowserWindow }) => BrowserWindow.getAllWindows().every((w) => w.isAlwaysOnTop())));
  assert.equal(await js('!!window.w && !window.w.closed'), true);
  await js('window.w.close()');
  await bar("document.getElementById('popups').click()");
  ok('sign-in style pop-ups open, float and stay linked');

  await js("document.getElementById('blank').click()");
  await until(async () => (await url()).endsWith('/blank'), 'new-tab link');
  ok('new-tab links open in the same window');

  assert.ok(await main(({ globalShortcut }) => globalShortcut.isRegistered('Alt+Shift+Space')));
  ok('show/hide shortcut is registered');

  // Every button fully inside the window, and room to read the address.
  const fits = () => bar("[...document.querySelectorAll('#bar button')].filter((b) => b.offsetWidth).every((b) => b.getBoundingClientRect().right <= innerWidth - 4) && document.getElementById('url').offsetWidth >= 60");
  const shown = () => bar("[...document.querySelectorAll('#bar > .row > button')].filter((b) => b.offsetWidth).map((b) => b.id).join()");
  const rows = () => main(async ({ box }) => box?.getVisible() ? box.webContents.executeJavaScript("menu.hidden ? null : [...menu.children].map((b) => b.querySelector('span').textContent + (b.getAttribute('aria-checked') || ''))") : null);
  const choose = (n, type = 'click') => main(({ box }, [n, type]) => box.webContents.executeJavaScript(`menu.children[${n}].dispatchEvent(new MouseEvent('${type}', { bubbles: true })); 0`), [n, type]);
  const drop = async (id, what) => { await wait(450); await bar(`document.getElementById('${id}').click()`); await until(rows, what); await wait(250); };
  const marks = () => bar("[...document.querySelectorAll('#marks button')].map((b) => b.dataset.tip)");
  const goTo = async (p) => { await main(({ wc }, u) => wc.loadURL(u), base + p); await wait(200); };
  assert.equal(await pageTop(), 64);
  const kinds = () => bar("[...document.querySelectorAll('#marks button')].map((b) => b.firstChild.tagName.toLowerCase() + b.textContent).join()");
  for (const p of ['/one', '/two-with-a-much-longer-title-than-fits', '/three']) {
    icons = p === '/three'; // the first two have no icon of their own
    await goTo(p);
    const n = (await marks()).length;
    await bar("document.getElementById('add').click()");
    await until(async () => (await marks()).length === n + 1, 'bookmark added');
    await bar("document.getElementById('add').click()"); // the same page twice does nothing
  }
  await wait(300);
  assert.deepEqual(await marks(), ['/one', '/two-with-a-much-longer-title-than-fits', '/three']);
  await until(async () => (await kinds()) === 'svg,svg,img', 'icon-only bookmarks');
  ok('three icon-only bookmarks sit on the toolbar');
  await shot('toolbar.png');
  await main(({ win }) => win.setSize(512, 420));
  await wait(300);
  assert.ok(await fits());
  await shot('toolbar-narrow.png');
  await main(({ win }) => win.setSize(520, 420));
  await bar("document.querySelector('#marks button').click()");
  await until(async () => (await url()).endsWith('/one'), 'bookmark visit');
  ok('a bookmark opens its page');
  await app.evaluate(({ Menu }) => {
    const build = Menu.buildFromTemplate;
    Menu.buildFromTemplate = (t) => { Menu.buildFromTemplate = build; t.find((i) => i.label === 'Remove Bookmark').click(); return { popup() {} }; };
  });
  await bar("document.querySelectorAll('#marks button')[1].dispatchEvent(new MouseEvent('contextmenu'))");
  await until(async () => (await marks()).join() === '/one,/three', 'bookmark removed');
  ok('right-click removes a bookmark');
  await bar("document.getElementById('fold').click()");
  await until(async () => (await pageTop()) === 28, 'toolbar folded');
  await wait(200);
  await shot('toolbar-folded.png');
  await press('page', 'b', ['meta', 'shift']);
  await until(async () => (await pageTop()) === 64, 'toolbar open');

  await goTo('/four');
  await bar("document.getElementById('add').click()");
  await wait(300);
  assert.deepEqual(await marks(), ['/one', '/three', '/four']);
  await goTo('/five');
  await main(({ win }) => win.setSize(980, 420));
  await wait(200);
  await bar("document.getElementById('add').click()");
  await until(() => bar("!document.getElementById('more-marks').hidden"), 'a fourth bookmark brings the dropdown');
  await drop('more-marks', 'bookmarks dropdown');
  assert.deepEqual(await rows(), ['/five', 'Bookmark this page']);
  await shot('menu-marks.png');
  await press('box', 'Escape');
  await until(async () => !(await rows()), 'Esc closes the dropdown');

  const sizes = {};
  for (const w of [980, 700, 520, 360]) {
    await main(({ win }, w) => win.setSize(w, 420), w);
    await until(() => bar('innerWidth === ' + w), 'resize');
    await wait(100);
    assert.ok(await fits(), 'toolbar at ' + w);
    sizes[w] = (await shown()).split(',').length;
    if (w === 360) await shot('toolbar-tiny.png');
  }
  assert.ok(sizes[980] > sizes[520] && sizes[520] > sizes[360]);
  await drop('more', 'dropdown of what did not fit');
  assert.ok((await rows()).includes('Ad blocker is ontrue'));
  await shot('menu-more.png');
  await choose((await rows()).indexOf('New tabs and windows are blockedtrue'));
  await until(async () => (await rows())?.includes('New tabs and windows are allowedfalse'), 'a switch in the dropdown shows its new state');
  await choose((await rows()).indexOf('New tabs and windows are allowedfalse'));
  await until(async () => (await rows())?.includes('New tabs and windows are blockedtrue'), 'and back');
  await press('box', 'Escape');
  await main(({ win }) => win.setSize(980, 420));
  await until(() => bar('innerWidth === 980'), 'wide');
  ok('buttons that do not fit move into the dropdown, and work there');

  await goTo('/heading');
  await until(async () => fs.existsSync(path.join(data, 'history.json')) && fs.readFileSync(path.join(data, 'history.json'), 'utf8').includes('SAS vs NYK'), 'the game in a heading is saved');
  await goTo('/watch/miami-heat-v-boston-celtics-401909098');
  await goTo('/four');
  await goTo('/five');
  await drop('history', 'history');
  const pills = await main(({ box }) => box.webContents.executeJavaScript("[...menu.children].slice(0, 5).map((b) => b.querySelector('.pill')?.textContent || '')"));
  assert.deepEqual(pills.slice(0, 4), ['', '', 'NBA - MIA vs BOS', 'NBA - SAS vs NYK']);
  let seen = await rows();
  assert.deepEqual(seen.slice(0, 2), ['/five', '/four']);
  assert.equal(seen.at(-1), 'Clear history');
  assert.equal(new Set(seen).size, seen.length);
  await shot('history.png');
  await choose(1);
  await until(async () => (await url()).endsWith('/four'), 'history opens a page');
  assert.equal(await rows(), null);
  ok('history lists pages once each, newest first, marks NBA games, and opens them');

  await js("document.cookie = 'who=me; max-age=9999'");
  const incognito = () => bar("document.getElementById('incognito').getAttribute('aria-pressed')");
  await bar("document.getElementById('incognito').click()");
  await until(async () => (await incognito()) === 'true' && (await url()).endsWith('/four') && !(await main(({ wc }) => wc.isLoading())), 'incognito');
  assert.equal(await js('document.cookie'), '');
  assert.equal(await main(({ wc }) => wc.session.isPersistent()), false);
  await goTo('/secret');
  await js("document.cookie = 'hidden=yes; max-age=9999'");
  await wait(300);
  await shot('incognito.png');
  await until(async () => fs.existsSync(path.join(data, 'filters.bin')), 'the ad lists', 60000);
  await main(({ wc }, u) => wc.loadURL(u), base.replace('127.0.0.1', 'site.example') + '/private-ads');
  await wait(300);
  const blocked = await js(`document.body.insertAdjacentHTML('beforeend', '<div class="top-ad" id=ad>ad</div>'); new Promise((r) => { const i = new Image(); i.onload = i.onerror = (e) => setTimeout(() => r([performance.getEntriesByType('resource').some((x) => x.name.includes('doubleclick') && x.transferSize > 0), getComputedStyle(document.getElementById('ad')).display].join()), 1200); i.src = 'https://ad.doubleclick.net/ddm/ad/x.gif'; })`);
  assert.equal(blocked, 'false,none');
  await bar("document.getElementById('incognito').click()");
  await until(async () => (await incognito()) === 'false' && (await url()).endsWith('/four') && !(await main(({ wc }) => wc.isLoading())), 'back to normal');
  assert.equal(await js('document.cookie'), 'who=me');
  await drop('history', 'history again');
  seen = await rows();
  assert.ok(!seen.some((t) => /secret|private/.test(t)));
  await choose(seen.length - 1);
  await drop('history', 'cleared history');
  assert.deepEqual(await rows(), ['No pages yet']);
  await press('box', 'Escape');
  await bar("document.getElementById('incognito').click()");
  await until(async () => (await incognito()) === 'true' && !(await main(({ wc }) => wc.isLoading())), 'incognito again');
  assert.equal(await js('document.cookie'), '');
  await bar("document.getElementById('incognito').click()");
  await until(async () => (await incognito()) === 'false' && !(await main(({ wc }) => wc.isLoading())), 'normal again');
  ok('incognito starts empty, still blocks ads, leaves no history or cookies, and gives the normal page back');
  await main(({ win }) => win.setSize(520, 420));
  await wait(200);
  const removeMark = async (title) => {
    await main(({ win }) => win.setSize(980, 420));
    await wait(200);
    await app.evaluate(({ Menu }) => {
      const build = Menu.buildFromTemplate;
      Menu.buildFromTemplate = (t) => { Menu.buildFromTemplate = build; t.find((i) => i.label === 'Remove Bookmark').click(); return { popup() {} }; };
    });
    const at = (await marks()).indexOf(title);
    if (at >= 0) await bar(`document.querySelectorAll('#marks button')[${at}].dispatchEvent(new MouseEvent('contextmenu'))`);
    else { await drop('more-marks', 'dropdown'); await choose((await rows()).indexOf(title), 'contextmenu'); }
    await wait(300);
  };
  await app.evaluate(({ Menu, clipboard }) => {
    globalThis.copied = null;
    const write = clipboard.writeText;
    clipboard.writeText = (t) => { globalThis.copied = t; clipboard.writeText = write; };
    const build = Menu.buildFromTemplate;
    Menu.buildFromTemplate = (t) => { Menu.buildFromTemplate = build; t.find((i) => i.label === 'Copy Link').click(); return { popup() {} }; };
  });
  await bar("document.querySelector('#marks button').dispatchEvent(new MouseEvent('contextmenu'))");
  await until(() => app.evaluate(() => globalThis.copied), 'copied');
  assert.equal(await app.evaluate(() => globalThis.copied), base + '/one');
  ok('right-click copies a bookmark link');
  await removeMark('/five');
  await removeMark('/four');
  assert.deepEqual(await marks(), ['/one', '/three']);
  ok('extra bookmarks live in the dropdown, and right-click removes them there too');
  await main(({ win }) => win.setSize(520, 420));
  await wait(200);
  const before = await main(({ win }) => win.getBounds());
  await bar("document.getElementById('fill').click()");
  await until(() => main(({ win }) => win.isSimpleFullScreen() || win.isMaximized()), 'full screen');
  await until(() => bar("document.getElementById('fill').getAttribute('aria-label') === 'Leave full screen'"), 'button turned');
  await wait(700);
  const filled = await main(({ win, page }) => { const [w, h] = win.getContentSize(), b = page.getBounds(); return { w, h, page: [b.width, b.y + b.height] }; });
  assert.ok(filled.page[0] === filled.w && filled.h - filled.page[1] <= (WIN ? 2 : 0) && filled.page[1] <= filled.h, JSON.stringify(filled));
  assert.ok(filled.w > before.width && filled.h > before.height, JSON.stringify([filled, before]));
  const id = await main(({ win }) => win.getMediaSourceId().split(':')[1]);
  const layer = () => Number(new RegExp(`^id=${id} .*layer=(\\d+)`, 'm').exec(execFileSync('swift', [path.join(root, 'dev/windows.swift'), String(app.process().pid)], { encoding: 'utf8' }))?.[1]);
  if (!WIN) { // the pointer on the toolbar lifts Perch over the Mac's menu bar, and only then
    const point = (y) => main(({ win }, y) => { win.webContents.sendInputEvent({ type: 'mouseMove', x: 300, y }); }, y);
    await point(5);
    await wait(300);
    assert.equal(layer(), 26);
    await shot('full-screen.png');
    await main(({ win }) => win.webContents.sendInputEvent({ type: 'mouseLeave', x: 300, y: 400 }));
    await wait(300);
    assert.equal(layer(), 3);
    await point(5); // so that leaving full screen has to lower it
    await wait(200);
  }
  await bar("document.getElementById('fill').click()");
  await until(async () => JSON.stringify(await main(({ win }) => win.getBounds())) === JSON.stringify(before), 'back to its size');
  assert.equal(await main(({ win }) => win.isAlwaysOnTop()), true);
  if (!WIN) assert.equal(layer(), 3);
  await bar("document.getElementById('minimize').click()");
  await until(() => main(({ win }) => win.isMinimized()), 'minimized');
  await app.evaluate(({ app }) => app.emit('activate'));
  await until(() => main(({ win }) => !win.isMinimized() && win.isVisible()), 'comes back from the Dock');
  await wait(600);
  assert.deepEqual(await main(({ win }) => win.getBounds()), before);
  ok('full screen, minimize and back');
  const was = await url();
  const inMessenger = (code) => app.evaluate(({ webContents }, code) => { const w = webContents.getAllWebContents().find((x) => x.getURL().endsWith('/messages/')); return w ? w.executeJavaScript(code, true) : null; }, code);
  const marksShown = () => bar("[document.querySelectorAll('#marks button').length, document.getElementById('more-marks').offsetWidth > 0].join()");
  const marksThere = await marksShown();
  assert.notEqual(marksThere, '0,false');
  await bar("document.getElementById('messenger').click()");
  await until(() => inMessenger("document.getElementById('talk')?.offsetWidth > 0 && !document.querySelector('[role=banner]').offsetWidth"), 'Messenger without the Facebook bar');
  await until(() => inMessenger("document.getElementById('themed').offsetHeight === innerHeight"), 'a themed chat filling the page');
  await wait(300);
  assert.equal((await shown()).replace('more-marks,', ''), 'screens,reload,pin,mute,sidebar,settings');
  assert.equal(await marksShown(), marksThere); // the same bookmarks on every side
  assert.ok(await bar("document.getElementById('settings').getBoundingClientRect().right <= innerWidth - 4"));
  await shot('messenger.png');
  const dot = () => bar("getComputedStyle(document.getElementById('messenger'), '::after').width === '8px'");
  await bar("document.getElementById('browser').click()");
  assert.equal(await dot(), false);
  await inMessenger("document.title = '(1) Messenger'");
  await until(dot, 'red dot for a new message');
  await wait(300);
  await shot('new-message.png');
  await bar("document.getElementById('messenger').click()");
  await inMessenger("document.title = 'Messenger'");
  await until(async () => !(await dot()), 'dot gone once read');
  await inMessenger("document.cookie = 'c_user=1; max-age=9999'");
  ok('a new message puts a red dot on the Messenger icon');
  // Right-clicking the dot takes it away until there is more than there was.
  const markRead = async (id) => {
    await app.evaluate(({ Menu }) => {
      const build = Menu.buildFromTemplate;
      Menu.buildFromTemplate = (t) => { Menu.buildFromTemplate = build; t.find((i) => i.label === 'Mark as Read').click(); return { popup() {} }; };
    });
    await bar(`document.getElementById('${id}').dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true })); 0`);
  };
  await inMessenger("document.title = '(2) Messenger'");
  await until(dot, 'a dot again');
  await inMessenger("document.title = 'Ann messaged you'");
  await wait(200);
  await markRead('messenger');
  await until(async () => !(await dot()), 'marked as read');
  await inMessenger("document.title = '(2) Chats'");
  await wait(200);
  await inMessenger("document.title = 'Ann messaged you'");
  await wait(300);
  assert.equal(await dot(), false, 'the same messages stay read');
  await until(async () => JSON.parse(fs.readFileSync(path.join(data, 'window.json'), 'utf8')).messagesRead === 2, 'remembered');
  await inMessenger("document.title = '(3) Messenger'");
  await until(dot, 'one more brings it back');
  await inMessenger("document.title = 'Messenger'");
  await until(async () => !(await dot()), 'read on the page');
  ok('a red dot can be marked as read');
  await inMessenger("document.getElementById('out').click()");
  await until(async () => (await url()).endsWith('/from-messenger'), 'a link in a message opens on the browser side');
  assert.equal(await bar("document.getElementById('browser').getAttribute('aria-pressed')"), 'true');
  await bar("document.getElementById('messenger').click()");
  await wait(200);
  await inMessenger("document.getElementById('feed').click()");
  await until(async () => (await url()).endsWith('/somebody'), 'so does the rest of Facebook');
  assert.ok(await inMessenger("document.getElementById('talk').textContent === 'Chats'"));
  const inTube = (code) => app.evaluate(({ webContents }, code) => { const w = webContents.getAllWebContents().find((x) => x.getURL().includes('tube.example')); return w ? w.executeJavaScript(code, true) : null; }, code);
  await bar("document.getElementById('youtube').click()");
  await until(() => inTube("document.getElementById('live-chat')?.offsetWidth > 0"), 'YouTube');
  await wait(300);
  assert.equal((await shown()).replace('more-marks,', ''), 'screens,back,forward,reload,pin,mute,ads,chat,sidebar,settings');
  await js('window.stale = true');
  await inTube('window.stale = true');
  await bar("document.getElementById('reload').click()");
  await until(() => inTube("!window.stale && document.getElementById('live-chat')?.offsetWidth > 0"), 'refreshing YouTube');
  assert.equal(await js('window.stale'), true); // the page behind it is left alone
  assert.equal(await marksShown(), marksThere);
  await bar("document.getElementById('chat').click()");
  await until(() => inTube("document.getElementById('live-chat').offsetWidth === 0"), 'chat hidden there');
  await shot('youtube.png');
  await inTube("document.getElementById('in').click()");
  await until(() => inTube("location.pathname === '/tube2' && document.getElementById('live-chat').offsetWidth === 0"), 'the next video stays, still without chat');
  await until(() => bar("!document.getElementById('back').disabled"), 'back');
  await bar("document.getElementById('back').click()");
  await until(() => inTube("location.pathname === '/tube'"), 'went back');
  await inTube("document.getElementById('away').click()");
  await until(async () => (await url()).endsWith('/from-tube'), 'a link away opens on the browser side');
  assert.equal(await bar("document.getElementById('browser').getAttribute('aria-pressed')"), 'true');
  // A bookmark pressed beside YouTube opens on the browser side.
  if (Number(marksThere.split(',')[0])) {
    await bar("document.getElementById('youtube').click()");
    await wait(300);
    await bar("document.querySelector('#marks button').click()");
    await until(() => bar("document.getElementById('browser').getAttribute('aria-pressed') === 'true'"), 'a bookmark opens on the browser side');
    await until(async () => !(await url()).endsWith('/from-tube'), 'the bookmark');
  }
  await goTo(new URL(was).pathname);
  ok('Messenger and YouTube sit beside the browser, and their links away open in it');
  // A finished download is marked as coming from the internet.
  const saved = path.join(data, 'got.bin');
  await app.evaluate(({ session }, to) => { session.defaultSession.once('will-download', (_e, item) => item.setSavePath(to)); }, saved);
  await main(({ page }, url) => page.webContents.downloadURL(url), base + '/one');
  await until(async () => {
    try {
      return WIN ? /ZoneId=3/.test(fs.readFileSync(saved + ':Zone.Identifier', 'utf8')) : /Perch/.test(execFileSync('/usr/bin/xattr', ['-p', 'com.apple.quarantine', saved], { stdio: ['ignore', 'pipe', 'ignore'] }).toString());
    } catch { return false; }
  }, 'the download is marked');
  // The toolbar's page holds Perch's controls, so it can't be sent anywhere.
  await bar(`location.href = ${JSON.stringify(base + '/one')}; 0`);
  await wait(500);
  assert.match(await main(({ win }) => win.webContents.getURL()), /strip\.html$/);
  ok('downloads are marked as from the internet, and the toolbar page stays put');
  await main(({ win }) => win.setSize(400, 420));
  assert.equal(asked, 0); // nothing is fetched before the sidebar is opened
  await bar("document.getElementById('sidebar').click()");
  const games = () => bar("[...document.querySelectorAll('.games li')].map((l) => l.innerText.replace(/\\s+/g, ' ').trim())");
  await until(async () => (await games()).length === 5, 'scores');
  assert.deepEqual((await games()).slice(0, 4), ['BOS 41 TOR 67 Q3 9:03', 'GSW 120 NYK 118 2OT 1:10', 'UTA 50 SAS 52 Halftime', 'NOP 101 WAS 99 Final/OT']);
  assert.match((await games())[4], /^LAL PHI \d+:\d\d/);
  assert.deepEqual(await main(({ win, page }) => [win.getSize()[0], page.getBounds().width]), [580, 360]);
  await shot('sidebar.png');
  await bar("document.querySelector('.scores-refresh').click()");
  await until(async () => (await games())[0].includes('TOR 68'), 'refreshed');
  broken = true;
  await bar("document.querySelector('.scores-refresh').click()");
  await until(() => bar("document.querySelector('.scores-note').offsetHeight > 0"), 'says when they did not load');
  assert.equal((await games()).length, 5);
  broken = false;
  await bar("document.querySelector('.scores-refresh').click()");
  await until(() => bar("document.querySelector('.scores-note').offsetHeight === 0"), 'loads again');
  await bar("document.querySelector('.scores-toggle').click()");
  await until(() => bar("!document.querySelector('.games').offsetHeight && !document.querySelector('.scores-refresh').offsetWidth"), 'section folded');
  await bar("document.querySelector('.scores-toggle').click()");
  await until(() => bar("document.querySelector('.games').offsetHeight > 0"), 'section open');
  await bar("document.getElementById('sidebar').click()");
  await until(() => main(({ win, page }) => page.getBounds().width === win.getSize()[0]), 'sidebar gone');
  await main(({ win }) => win.setSize(520, 420));
  await wait(200);
  ok('the sidebar shows, folds, refreshes and hides the scores');
  const heights = await main(async ({ win, page }) => {
    const seen = [];
    win.webContents.executeJavaScript("document.getElementById('fold').click()");
    for (let i = 0; i < 30; i++) { await new Promise((r) => setTimeout(r, 12)); seen.push(page.getBounds().height); }
    win.webContents.executeJavaScript("document.getElementById('fold').click()");
    return new Set(seen).size;
  });
  assert.ok(heights <= 2, 'the page is resized once, not on every frame');
  await wait(400);
  assert.equal(await main(({ win, page }) => page.getBounds().y + page.getBounds().height === win.getContentSize()[1]), true);
  ok('toolbar slides from its button and Shift+Cmd+B');

  // The filter lists skip local addresses, so use an ordinary-looking one.
  await main(({ wc }, u) => wc.loadURL(u), base.replace('127.0.0.1', 'site.example') + '/ads');
  const adsOn = async () => {
    await main(({ wc }) => {
      globalThis.blocked = false;
      wc.session.webRequest.onErrorOccurred((d) => { if (d.url.includes('doubleclick') && d.error === 'net::ERR_BLOCKED_BY_CLIENT') globalThis.blocked = true; });
    });
    await js(`document.body.insertAdjacentHTML('beforeend', '<div class="top-ad" id=ad>ad</div><p id=text>text</p>'); new Image().src = 'https://ad.doubleclick.net/ddm/ad/x.gif'; 0`);
    await wait(1200);
    return { request: await main(() => globalThis.blocked), box: await js("getComputedStyle(document.getElementById('ad')).display === 'none'"), text: await js("getComputedStyle(document.getElementById('text')).display") };
  };
  const switchAds = async () => {
    await bar("document.getElementById('ads').click()");
    await wait(300);
    await until(async () => !(await main(({ wc }) => wc.isLoading())), 'reload');
  };
  assert.deepEqual(await adsOn(), { request: true, box: true, text: 'block' });
  ok('ad requests are blocked and ad boxes hidden');
  await switchAds();
  assert.deepEqual(await adsOn(), { request: false, box: false, text: 'block' });
  await switchAds();
  assert.equal((await adsOn()).request, true);
  ok('Block Ads switches off and on');

  const chatState = () => js(`(() => { const f = document.getElementById('f').contentDocument, seen = (d, s) => d.querySelector(s).getClientRects().length > 0;
    return [seen(document, '#live-chat'), seen(f, '.chatBox'), seen(document, '#f'), seen(f, '#v'), seen(document, '#words')].join(); })()`);
  await goTo('/stream');
  assert.equal(await chatState(), 'true,true,true,true,true');
  await bar("document.getElementById('chat').click()");
  await until(async () => (await chatState()) === 'false,false,true,true,true', 'chat hidden, video kept');
  await goTo('/stream');
  await until(async () => (await chatState()) === 'false,false,true,true,true', 'chat still hidden after reload');
  await bar("document.getElementById('chat').click()");
  await until(async () => (await chatState()) === 'true,true,true,true,true', 'chat back');
  ok('chat hides, also inside frames, and the video stays');
  await goTo('/named');
  const odd = () => js("['f', 'player-chat', 'odd'].map((id) => document.getElementById(id).getClientRects().length > 0).join()");
  assert.equal(await odd(), 'true,true,true');
  await bar("document.getElementById('chat').click()");
  await until(async () => (await odd()) === 'true,false,false', 'unnamed chat hidden');
  await bar("document.getElementById('chat').click()");
  await until(async () => (await odd()) === 'true,true,true', 'and back');
  await goTo('/stream');
  ok('chats with other names, or that load late, hide too');

  await bar("document.getElementById('chat').click()");
  for (const p of ['/flex', '/grid']) {
    await goTo(p);
    const size = () => js("(() => { const f = document.getElementById('f'); return [f.offsetWidth, Math.round(f.offsetWidth / f.offsetHeight * 10) / 10, document.getElementById('row').clientWidth].join(); })()");
    await until(async () => { const [w, ratio, row] = (await size()).split(','); return w === row && ratio === '1.8'; }, p + ' video fills the row').catch(async (e) => { throw new Error(e.message + ' ' + await size()); });
  }
  await bar("document.getElementById('chat').click()");
  await until(async () => (await js("document.getElementById('f').offsetWidth")) === 300, 'video back to its own size');
  ok('the video grows into the space the chat took, and shrinks back');

  const prefs = (code) => app.evaluate(({ BrowserWindow }, c) => BrowserWindow.getAllWindows().find((w) => w.getTitle() === 'Perch Settings').webContents.executeJavaScript(c), code);
  await bar("document.getElementById('settings').click()");
  await until(() => prefs("document.querySelectorAll('#marks li').length === 2"), 'settings window');
  await wait(400);
  const settingsAt = await app.evaluate(({ BrowserWindow }) => { const w = BrowserWindow.getAllWindows().find((w) => w.getTitle() === 'Perch Settings'); return { id: w.getMediaSourceId().split(':')[1], ...w.getBounds() }; });
  capture(settingsAt, path.join(shots, 'settings.png'));
  const applyHome = (t) => prefs(`(async () => { const h = document.getElementById('home'); h.value = ${JSON.stringify(t)}; h.dispatchEvent(new Event('input', { bubbles: true })); document.getElementById('apply').click(); for (let i = 0; i < 60 && !document.getElementById('done').textContent && !document.getElementById('note').classList.contains('bad'); i++) await new Promise((r) => setTimeout(r, 50)); return document.getElementById('note').textContent + document.getElementById('done').textContent; })()`);
  assert.equal(await prefs("document.getElementById('apply').disabled"), true);
  assert.match(await applyHome('not a site'), /isn.t a web address/);
  await prefs("document.querySelector('[value=home]').click(); document.querySelector('[value=tipoff]').click()");
  assert.equal(await bar("document.body.style.background"), ''); // nothing changes until Apply
  assert.match(await applyHome(base + '/home'), /Applied/);
  assert.match(await bar("document.body.style.background"), /linear-gradient/);
  assert.equal(await prefs("document.getElementById('apply').disabled"), true);
  await wait(300);
  await prefs("document.querySelector('[name=place-mute][value=menu]').click(); document.querySelector('#marks input').click(); document.getElementById('apply').click()");
  await main(({ win }) => win.setSize(980, 420));
  await until(async () => !(await shown()).includes('mute') && (await marks()).join() === '/three', 'unpinned in settings');
  await prefs("document.getElementById('group-actions').click(); document.getElementById('group-marks').click(); document.getElementById('apply').click()");
  await until(async () => (await shown()) === 'back,forward,more,more-marks,settings', 'all under two icons');
  assert.equal(await bar("document.getElementById('lights').offsetWidth > 0"), true);
  await prefs("document.getElementById('window-buttons').click(); document.getElementById('apply').click()");
  await until(() => bar("document.getElementById('lights').offsetWidth === 0"), 'window buttons hidden');
  await prefs("document.getElementById('window-buttons').click(); document.getElementById('apply').click()");
  await until(() => bar("document.getElementById('lights').offsetWidth > 0"), 'window buttons back');
  await wait(300);
  await shot('grouped.png');
  await drop('more', 'all buttons');
  assert.equal((await rows()).length, 13);
  await shot('grouped-menu.png');
  await choose((await rows()).indexOf('History'));
  await until(async () => (await rows())?.at(-1) === 'Clear history', 'history opens from the dropdown');
  await press('box', 'Escape');
  await prefs("document.getElementById('group-actions').click(); document.getElementById('group-marks').click(); document.querySelector('[name=place-mute][value=bar]').click(); document.querySelector('#marks input').click(); document.getElementById('apply').click()");
  await until(async () => (await marks()).join() === '/one,/three' && (await shown()).includes('mute'), 'everything pinned again');
  await main(({ win }) => win.setSize(520, 420));
  await wait(200);
  ok('settings choose what stays on the toolbar, or put it all under one icon');
  // The preview shows what is picked before it is applied, and then the toolbar matches it.
  const preview = () => prefs("[document.querySelectorAll('#sample > div').length, document.querySelectorAll('#sample b').length, document.querySelectorAll('#sample .top i').length].join()");
  const real = () => bar("[...document.querySelectorAll('#bar button')].filter((b) => b.offsetWidth).length");
  await until(async () => (await preview()) === `2,${await real()},3`, 'the preview matches the toolbar');
  const before2 = await real();
  await prefs("document.getElementById('two-rows').click()");
  assert.match(await preview(), /^3,/);
  assert.equal(await real(), before2); // nothing changes until Apply
  await prefs("document.getElementById('apply').click()");
  await until(async () => (await pageTop()) === 100 && (await preview()) === `3,${await real()},3`, 'and with two rows');
  await prefs("document.getElementById('two-rows').click(); document.getElementById('apply').click()");
  await until(async () => (await pageTop()) === 64, 'one row');
  ok('settings show the toolbar as it would be');
  // Two rows hold more in the same width, down to the narrowest window.
  const one = (await shown()).split(',').length;
  await prefs("document.getElementById('two-rows').click(); document.getElementById('apply').click()");
  await until(async () => (await pageTop()) === 100, 'room for two rows');
  await wait(300);
  assert.ok((await shown()).split(',').length > one);
  assert.equal(await bar("new Set([...document.querySelectorAll('#bar button')].filter((b) => b.offsetWidth).map((b) => Math.round(b.getBoundingClientRect().top))).size"), 2);
  assert.ok(await fits());
  await shot('two-rows.png');
  await main(({ win }) => win.setSize(360, 420));
  await until(() => bar('innerWidth === 360'), 'narrow');
  await wait(200);
  assert.ok(await fits());
  await shot('two-rows-tiny.png');
  await main(({ win }) => win.setSize(520, 420));
  await prefs("document.getElementById('window-buttons').click(); document.getElementById('apply').click()");
  await until(async () => (await pageTop()) === 88, 'a slim bar without window buttons');
  await wait(300);
  await shot('two-rows-no-buttons.png');
  await prefs("document.getElementById('window-buttons').click(); document.getElementById('two-rows').click(); document.getElementById('apply').click()");
  await until(async () => (await pageTop()) === 64, 'one row again');
  ok('the toolbar can have two rows');
  // The switch takes other sites, with a chosen icon, name and place.
  const use = "document.getElementById('apply').click()";
  await prefs("document.getElementById('site-url').value = 'not a site'; document.getElementById('add-site').requestSubmit()");
  await until(() => prefs("/isn.t a web address/.test(document.getElementById('site-note').textContent)"), 'a bad address is refused');
  await prefs(`document.getElementById('site-url').value = ${JSON.stringify(base.replace('127.0.0.1', 'site.example') + '/mine')}; document.getElementById('add-site').requestSubmit()`);
  await until(() => prefs("document.querySelectorAll('#picker button').length > 30"), 'icons to pick from');
  await prefs("document.getElementById('tab-sites').click()");
  await wait(200);
  capture(await app.evaluate(({ BrowserWindow }) => { const w = BrowserWindow.getAllWindows().find((w) => w.getTitle() === 'Perch Settings'); return { id: w.getMediaSourceId().split(':')[1], ...w.getBounds() }; }), path.join(shots, 'settings-icons.png'));
  await prefs(`document.querySelector('#picker [title=hockey]').click(); const n = document.querySelector('#sites input[type=text]'); n.value = 'My site'; n.dispatchEvent(new Event('input', { bubbles: true })); document.querySelectorAll('#sites .up')[3].click(); 0`);
  const switchIs = () => bar("[...document.querySelectorAll('#sides button')].map((b) => b.dataset.tip + ' ' + b.querySelector('use').getAttribute('href')).join()");
  const plain = await switchIs();
  assert.equal(await prefs("[...document.querySelectorAll('#sample .sides use')].map((u) => u.getAttribute('href')).join()"), '#globe,#messenger-logo,#hockey,#youtube-logo');
  assert.equal(plain, 'Browser #globe,Messenger #messenger-logo,YouTube #youtube-logo');
  await prefs(use);
  await until(async () => (await switchIs()) === 'Browser #globe,Messenger #messenger-logo,My site #hockey,YouTube #youtube-logo', 'the added site');
  const inMine = (code) => app.evaluate(({ webContents }, code) => { const w = webContents.getAllWebContents().find((x) => /site\.example.*\/mine/.test(x.getURL())); return w ? w.executeJavaScript(code, true) : null; }, code);
  assert.equal(await inMine('1'), null); // not loaded until it is opened
  await bar("document.querySelectorAll('#sides button')[2].click()");
  await until(() => inMine("document.readyState === 'complete'"), 'the site opens');
  await wait(300);
  assert.equal(await bar("document.querySelectorAll('#sides button')[2].getAttribute('aria-pressed')"), 'true');
  await shot('site.png');
  await inMine(`location.href = ${JSON.stringify(base + '/from-mine')}; 0`);
  await until(async () => (await url()).endsWith('/from-mine') && (await bar("document.getElementById('browser').getAttribute('aria-pressed')")) === 'true', 'its links elsewhere open in the browser');
  await main(({ win }) => win.setSize(360, 420));
  await until(() => bar('innerWidth === 360'), 'narrow');
  await wait(200);
  assert.ok(await fits(), 'four sites in the narrowest window');
  await main(({ win }) => win.setSize(520, 420));
  await prefs(`document.querySelectorAll('#sites .remove')[2].click(); ${use}`);
  await until(async () => (await switchIs()) === plain, 'the site is gone');
  assert.equal(await inMine('1'), null);
  await goTo('/grid');
  ok('any site can join the switch, with its own icon, name and place');
  // The sidebar holds any leagues, on any side.
  await prefs(`document.querySelector('#sports [value=nhl]').click(); document.querySelector('[name=sidebar-side][value=left]').click(); ${use}`);
  await bar("document.getElementById('sidebar').click()");
  await until(async () => (await bar("[...document.querySelectorAll('.scores-toggle')].map((t) => t.innerText.trim()).join()")) === 'NBA scores,NHL' && (await games()).length === 6, 'two leagues, today only');
  assert.equal((await games())[5], 'TOR 3 MTL 3 OT 2:22');
  const pageAt = () => main(({ win, page }) => { const b = page.getBounds(), [w, h] = win.getContentSize(); return [b.x, w - b.x - b.width, h - b.y - b.height].join(); });
  await until(async () => (await pageAt()) === '220,0,0', 'on the left');
  await wait(300);
  await shot('sidebar-left.png');
  await prefs(`document.querySelector('[name=sidebar-side][value=bottom]').click(); ${use}`);
  await until(async () => (await pageAt()) === '0,0,84', 'along the bottom');
  await wait(300);
  assert.ok(await bar("(() => { const p = document.getElementById('sidebar-panel').getBoundingClientRect(); return p.bottom === innerHeight && p.height === 84 && document.querySelector('.games li').getBoundingClientRect().bottom <= innerHeight; })()"));
  await shot('sidebar-bottom.png');
  await bar("document.querySelector('.scores-toggle').click()");
  await until(async () => (await bar("[...document.querySelectorAll('.games')].map((g) => g.offsetWidth > 0).join()")) === 'false,true', 'one league folds alone');
  await bar("document.querySelector('.scores-toggle').click()");
  await prefs(`for (const b of document.querySelectorAll('#sports :checked')) b.click(); ${use}`);
  await until(() => bar("document.getElementById('no-sports').offsetWidth > 0"), 'says when no sport is picked');
  await prefs(`document.querySelector('#sports [value=nba]').click(); document.querySelector('[name=sidebar-side][value=right]').click(); ${use}`);
  await until(async () => (await pageAt()) === '0,220,0', 'on the right again');
  await bar("document.getElementById('sidebar').click()");
  await until(async () => (await pageAt()) === '0,0,0', 'closed');
  await main(({ win }) => win.setSize(520, 420));
  ok('the sidebar shows chosen leagues, on the left, right or bottom');
  // Every item can be hidden, and a hidden one is in no dropdown either.
  const every = (place) => prefs(`for (const i of document.querySelectorAll('#actions [value=${place}]')) i.click(); for (const i of document.querySelectorAll('#sites input[type=checkbox]:not(:disabled)')) if (i.checked !== ${place === 'bar'}) i.click(); document.getElementById('apply').click()`);
  await main(({ win }) => win.setSize(1200, 420));
  const seen2 = () => bar("[...document.querySelectorAll('#bar > .row > *, #sides > *')].filter((e) => e.offsetWidth && !['gap', 'sides'].includes(e.id)).map((e) => e.id).join()");
  await until(() => bar('innerWidth > 1000'), 'wide');
  await wait(200);
  const everything = await seen2();
  await every('off');
  await until(async () => (await seen2()) === 'browser' || (await seen2()) === '', 'an empty toolbar');
  assert.equal(await app.evaluate(({ webContents }) => webContents.getAllWebContents().filter((w) => /tube\.example|\/messages\/$/.test(w.getURL())).length), 0);
  await every('bar');
  await until(async () => (await seen2()) === everything, 'everything back').catch(async (e) => { throw new Error(`${e.message}: ${await seen2()}, not ${everything}`); });
  const iconAt = () => prefs("[...document.querySelectorAll('#sample b')].find((b) => b.innerHTML.includes('#sidebar-simple')).previousElementSibling.innerHTML.includes('#detective') && document.querySelector('#sample b').getBoundingClientRect().width > 12");
  assert.equal(await iconAt(), true, 'the preview is in order and readable in a wide window');
  const places = await prefs("[...document.querySelectorAll('[role=tab]')].map((t) => { t.click(); return [t.id, [...document.querySelectorAll('[role=tabpanel]')].filter((p) => p.offsetHeight).length, document.querySelector('main').scrollWidth <= document.querySelector('main').clientWidth].join(); })");
  assert.deepEqual(places, ['general', 'theme', 'toolbar', 'sites', 'sidebar', 'bookmarks', 'extensions', 'versions'].map((t) => `tab-${t},1,true`));
  assert.equal(await prefs("document.querySelector('#versions b').textContent"), JSON.parse(fs.readFileSync(new URL('../package.json', import.meta.url), 'utf8')).version, 'the newest version has its note in Settings');
  for (const t of ['toolbar', 'sites', 'sidebar', 'bookmarks', 'theme', 'general']) {
    await prefs(`document.getElementById('tab-${t}').click()`);
    await wait(200);
    capture(await app.evaluate(({ BrowserWindow }) => { const w = BrowserWindow.getAllWindows().find((w) => w.getTitle() === 'Perch Settings'); return { id: w.getMediaSourceId().split(':')[1], ...w.getBounds() }; }), path.join(shots, `settings-${t}.png`));
  }
  // The app icon: black unless another is picked, and remembered.
  const picture = () => app.evaluate(({ app }) => app.dock?.getBadge !== undefined && globalThis.dockIcon);
  await app.evaluate(({ app }) => { if (app.dock) { const set = app.dock.setIcon.bind(app.dock); app.dock.setIcon = (i) => { globalThis.dockIcon = i.isEmpty() ? 'empty' : i.getSize().width; set(i); }; } });
  assert.equal(await prefs("document.querySelector('[name=icon]:checked').value + document.querySelectorAll('#icons img').length"), 'black7');
  assert.ok(await prefs("[...document.querySelectorAll('#icons img')].every((i) => i.naturalWidth > 0)"));
  await prefs("document.querySelector('[name=icon][value=green]').click(); document.getElementById('apply').click()");
  await until(async () => JSON.parse(fs.readFileSync(path.join(data, 'window.json'), 'utf8')).icon === 'green', 'the icon is saved');
  if (!WIN) assert.equal(await picture(), 512);
  await prefs("document.querySelector('[name=icon][value=black]').click(); document.getElementById('apply').click()");
  await main(({ win }) => win.setSize(520, 420));
  await wait(200);
  ok('every toolbar item can be hidden, and settings have tabs');
  await shot('theme.png');
  capture(settingsAt, path.join(shots, 'settings.png'));
  await prefs("document.querySelectorAll('#marks button')[1].click()");
  await until(async () => (await marks()).join() === '/one', 'bookmark removed in settings');
  const addMark = (text) => prefs(`(async () => { document.getElementById('mark-url').value = ${JSON.stringify(text)}; document.querySelector('#add-mark button').click(); await new Promise((r) => setTimeout(r, 300)); return document.getElementById('mark-note').textContent; })()`);
  assert.match(await addMark('not a site'), /isn.t a web address/);
  assert.match(await addMark(base + '/one'), /already/);
  assert.equal(await addMark(base + '/two'), '');
  await until(async () => (await marks()).join() === `/one,${new URL(base).host}/two`, 'bookmark added in settings'); // named by its address
  await prefs("document.querySelectorAll('#marks button')[1].click()");
  await until(async () => (await marks()).join() === '/one', 'and removed again');
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().find((w) => w.getTitle() === 'Perch Settings').close());
  await press('page', 'h', ['meta', 'shift']);
  await until(async () => (await url()).endsWith('/home'), 'home shortcut');
  await goTo('/one');
  await bar("document.getElementById('home').click()");
  await until(async () => (await url()).endsWith('/home'), 'home button');
  const tipWindow = () => app.evaluate(({ BaseWindow, BrowserWindow }) => {
    const w = BaseWindow.getAllWindows().find((w) => !(w instanceof BrowserWindow) && w.isVisible());
    return w && { id: w.getMediaSourceId().split(':')[1], ...w.getBounds() };
  });
  const tipShown = async () => !!(await tipWindow());
  const hover = (id) => bar(`document.getElementById('${id}').dispatchEvent(new PointerEvent('pointerover', { bubbles: true, composed: true }))`);
  await hover('popups');
  await until(tipShown, 'tooltip');
  await wait(150);
  const tip = await tipWindow();
  capture({ x: tip.x - 150, y: tip.y - 56, width: 420, height: 120 }, path.join(shots, 'tooltip.png'));
  await bar("document.documentElement.dispatchEvent(new PointerEvent('pointerleave'))");
  await until(async () => !(await tipShown()), 'tooltip gone');
  ok('hovering a button shows a tooltip box over the page');
  ok('settings: Apply, themes, home page, bad addresses, adding and removing bookmarks, home button and shortcut');

  const extensionId = await app.evaluate(async ({ session }, p) => (await session.defaultSession.extensions.loadExtension(p)).id, path.join(root, 'dev/test-extension'));
  await goTo('/ext');
  await until(async () => (await js('document.documentElement.dataset.extension')) === 'hello!', 'content script and background');
  await until(() => bar("!!document.getElementById('extensions').shadowRoot.querySelector('.action')"), 'toolbar button');
  await wait(400);
  await shot('extension.png');
  await bar("document.getElementById('extensions').shadowRoot.querySelector('.action').click()");
  const popup = (fn) => app.evaluate(({ BrowserWindow }, src) => { const w = BrowserWindow.getAllWindows().find((w) => w.webContents.getURL().endsWith('/popup.html')); return w && (0, eval)('(' + src + ')')(w); }, fn.toString());
  await until(() => popup((w) => w.isVisible() && w.webContents.executeJavaScript("document.getElementById('tab').textContent.endsWith('/ext')")), 'popup that knows the page');
  assert.ok(await popup((w) => w.isAlwaysOnTop()));
  // Beside Messenger and YouTube the button stays, and acts on what shows there.
  await popup((w) => w.close());
  // Settings place each extension on its own: hidden, in the dropdown, or on the bar.
  const placeExt = async (where) => {
    if (!(await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().some((w) => w.getTitle() === 'Perch Settings')))) await bar("document.getElementById('settings').click()");
    const run = (code) => app.evaluate(({ BrowserWindow }, code) => BrowserWindow.getAllWindows().find((w) => w.getTitle() === 'Perch Settings')?.webContents.executeJavaScript(code), code);
    const radio = `document.querySelector('[name="place-ext:${extensionId}"][value=${where}]')`;
    await until(() => run(`!!${radio}`), 'the extension in Settings');
    await run(`document.getElementById('tab-toolbar').click(); ${radio}.click(); ${radio}.scrollIntoView({ block: 'center' }); document.getElementById('apply').click()`);
    await wait(400);
  };
  const extSeen = () => bar("(() => { const h = document.getElementById('extensions'), b = h.shadowRoot.querySelector('.action'); return !!b?.offsetWidth && h.offsetWidth > 0 && getComputedStyle(h).opacity === '1' && getComputedStyle(b).visibility === 'visible'; })()");
  assert.ok(await extSeen());
  await placeExt('off');
  assert.equal(await extSeen(), false);
  await placeExt('menu');
  assert.equal(await extSeen(), false);
  capture(await app.evaluate(({ BrowserWindow }) => { const w = BrowserWindow.getAllWindows().find((w) => w.getTitle() === 'Perch Settings'); return { id: w.getMediaSourceId().split(':')[1], ...w.getBounds() }; }), path.join(shots, 'settings-extension.png'));
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().find((w) => w.getTitle() === 'Perch Settings').close());
  await wait(300);
  await bar("document.getElementById('more').click()");
  await until(async () => (await rows())?.includes('Perch test'), 'the extension in the dropdown');
  await shot('extension-menu.png');
  await choose((await rows()).indexOf('Perch test'));
  await until(() => popup((w) => w.isVisible()), 'its pop-up from the dropdown');
  await popup((w) => w.close());
  await placeExt('bar');
  assert.equal(await extSeen(), true);
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().find((w) => w.getTitle() === 'Perch Settings').close());
  await wait(300);
  ok('each extension can be hidden, or moved to the dropdown and used from there');
  const popupKnows = async (side, end) => {
    await bar(`document.getElementById('${side}').click()`);
    await until(() => bar("document.getElementById('extensions').offsetWidth > 0 && !!document.getElementById('extensions').shadowRoot.querySelector('.action')"), 'toolbar button beside ' + side);
    await wait(500);
    await shot(`extension-${side}.png`);
    await bar("document.getElementById('extensions').shadowRoot.querySelector('.action').click()");
    await until(() => app.evaluate(({ BrowserWindow }, end) => BrowserWindow.getAllWindows().find((w) => w.webContents.getURL().endsWith('/popup.html'))?.webContents.executeJavaScript(`document.getElementById('tab').textContent.includes(${JSON.stringify(end)})`), end), 'the pop-up knows ' + end);
    await popup((w) => w.close());
    await wait(500);
  };
  await popupKnows('messenger', '/messages/');
  await popupKnows('youtube', 'tube.example');
  await popupKnows('browser', '/ext');
  ok('extensions work beside Messenger and YouTube too');
  const openTab = (u) => app.evaluate(async ({ BrowserWindow }, [id, u]) => {
    const w = BrowserWindow.getAllWindows().find((w) => w.webContents.getURL().endsWith('/popup.html')) || new BrowserWindow({ show: false });
    if (!w.webContents.getURL()) await w.loadURL(`chrome-extension://${id}/popup.html`);
    await w.webContents.executeJavaScript(`chrome.tabs.create({ url: ${JSON.stringify(u)} }).then(() => 1)`);
    if (!w.isDestroyed()) w.close();
  }, [extensionId, u]);
  await openTab(base + '/from-popup');
  await until(async () => (await url()).endsWith('/from-popup'), 'a page asked for in the pop-up opens in this window');
  await wait(1700);
  await openTab(base + '/welcome');
  await wait(400);
  assert.ok((await url()).endsWith('/from-popup'), 'a welcome page was not ignored');
  assert.equal(await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().length), 1);
  // A second window has the same bookmarks, history and extensions, also when they change.
  await app.evaluate(({ BrowserWindow, Menu }) => {
    globalThis.first = BrowserWindow.getAllWindows()[0];
    Menu.getApplicationMenu().items.find((i) => i.label === 'File').submenu.items[0].click();
  });
  const inBoth = (code) => app.evaluate(({ BrowserWindow }, c) => Promise.all(BrowserWindow.getAllWindows().map((w) => w.webContents.executeJavaScript(c))), code);
  const has = "[document.querySelectorAll('#marks button').length + (document.getElementById('more-marks').hidden ? 0 : 1), document.getElementById('extensions').shadowRoot.querySelectorAll('.action').length].join()";
  await until(async () => { const b = await inBoth(has); return b.length === 2 && b[0] === b[1] && b[0].endsWith(',1'); }, 'the same in both windows');
  const marksBefore = (await inBoth(has))[0];
  const second = (code) => app.evaluate(({ BrowserWindow }, c) => { const w = BrowserWindow.getAllWindows().find((w) => w !== globalThis.first); return w.webContents.executeJavaScript(c); }, code);
  await app.evaluate(({ BrowserWindow }, u) => { const w = BrowserWindow.getAllWindows().find((w) => w !== globalThis.first); w.setSize(1100, 420); globalThis.first.setSize(1100, 420); return w.contentView.children.find((v) => v.webContents && v.webContents !== w.webContents).webContents.loadURL(u); }, base + '/other-window');
  await second("document.getElementById('add').click()");
  await until(async () => { const b = await inBoth(has); return b[0] === b[1] && b[0] !== marksBefore; }, 'a bookmark added in one shows in both');
  await app.evaluate(({ BrowserWindow }) => { const w = BrowserWindow.getAllWindows().find((w) => w !== globalThis.first); const gone = new Promise((r) => w.once('closed', r)); w.close(); return gone; });
  await main(({ win }) => win.focus());
  await wait(300);
  await drop('history', 'history in the first window');
  assert.ok((await rows()).some((t) => t.endsWith('/other-window')), JSON.stringify(await rows()));
  await press('box', 'Escape');
  await app.evaluate(({ Menu }) => {
    const build = Menu.buildFromTemplate;
    Menu.buildFromTemplate = (t) => { Menu.buildFromTemplate = build; t.find((i) => i.label === 'Remove Bookmark').click(); return { popup() {} }; };
  });
  await bar("[...document.querySelectorAll('#marks button')].at(-1).dispatchEvent(new MouseEvent('contextmenu'))");
  await until(async () => (await marks()).join() === '/one', 'removed again');
  ok('windows share bookmarks, history and extensions');
  await app.evaluate(({ session }, id) => session.defaultSession.extensions.removeExtension(id), extensionId);
  await until(() => bar("getComputedStyle(document.getElementById('extensions')).display === 'none'"), 'button gone');
  ok('extensions run, show a button and a pop-up, and can be removed');

  const toggle = () => app.evaluate(({ Menu }) => Menu.getApplicationMenu().items[0].submenu.items.find((i) => i.label === 'Show or Hide').click());
  await toggle();
  assert.equal(await main(({ win }) => win.isVisible()), false);
  await toggle();
  assert.ok(await main(({ win }) => win.isVisible() && win.isAlwaysOnTop()));
  ok('hides and comes back');
  assert.notEqual(await js("navigator.permissions.query({name:'geolocation'}).then((p) => p.state)"), 'granted');
  ok('pages are not given permissions silently');

  await goTo('/blank');
  await bar("document.getElementById('pin').click()");
  await main(({ win }) => win.setBounds({ x: 260, y: 240, width: 620, height: 460 }));
  await wait(300);
  const offered = await bar("!document.getElementById('update').hidden");
  // The red button closes the app with its last window.
  const gone = new Promise((r) => app.process().once('exit', r));
  await bar("setTimeout(() => document.getElementById('close').click(), 50); 0");
  await Promise.race([gone, wait(8000).then(() => { throw new Error('the red button did not close the app'); })]);
  ok('the red button closes the app');
  assert.equal(offered, false); // nothing newer was out until now
  version = '9.10.0';
  app = await launch();
  await until(async () => (await url()).endsWith('/home'), 'home page at start');
  assert.deepEqual(await main(({ win }) => win.getBounds()), { x: 260, y: 240, width: 620, height: 460 });
  await until(async () => (await marks()).join() === '/one', 'bookmarks after restart');
  assert.equal(await main(({ win }) => win.isAlwaysOnTop()), false);
  await until(() => app.evaluate(({ webContents }) => webContents.getAllWebContents().some((w) => w.getURL().endsWith('/messages/'))), 'Messenger loads by itself when signed in');
  assert.ok(!(await url()).endsWith('/messages/') && await bar("document.getElementById('browser').getAttribute('aria-pressed') === 'true'"));
  await drop('history', 'history after restart').catch(async () => { await drop('more', 'dropdown'); await choose((await rows()).indexOf('History')); await until(async () => (await rows())?.at(-1) === 'Clear history', 'history after restart'); });
  assert.ok((await rows()).some((t) => t.endsWith('/other-window')));
  await press('box', 'Escape');
  ok('size, place, page, bookmarks, history and the pin survive a restart');

  // A newer version puts a button on the toolbar, which downloads it.
  const button = () => bar("(() => { const b = document.getElementById('update'); return (b.hidden ? 'hidden ' : '') + b.dataset.tip; })()");
  const folder = path.join(data, 'got');
  fs.mkdirSync(folder);
  await app.evaluate(({ app, shell }, f) => { app.setPath('downloads', f); globalThis.shownFile = null; shell.showItemInFolder = (x) => { globalThis.shownFile = x; }; }, folder);
  assert.equal(await button(), 'Download Perch 9.10.0');
  const redDot = () => bar("getComputedStyle(document.getElementById('update'), '::after').backgroundColor");
  assert.equal(await redDot(), 'rgb(255, 59, 48)');
  await shot('update.png');
  failing = true;
  await markRead('update');
  await until(async () => (await redDot()) !== 'rgb(255, 59, 48)', 'the update dot is marked as read');
  assert.ok(await bar("document.getElementById('update').offsetWidth > 0")); // the button stays
  await bar("document.getElementById('update').click()");
  await until(async () => (await button()).endsWith('Try again'), 'a failed download says so');
  failing = false;
  await bar("document.getElementById('update').click()");
  await until(async () => (await button()) === 'Downloading Perch 9.10.0: 50%', 'the download shows how far it is');
  await shot('update-busy.png');
  await until(async () => (await button()).endsWith('is in your Downloads'), 'downloaded');
  assert.notEqual(await redDot(), 'rgb(255, 59, 48)');
  await shot('update-ready.png');
  const got = path.join(folder, 'Perch-9.10.0.zip');
  assert.equal(fs.statSync(got).size, 400000);
  assert.equal(await app.evaluate(() => globalThis.shownFile), got);
  if (!WIN) await until(async () => execFileSync('/usr/bin/xattr', ['-p', 'com.apple.quarantine', got], { encoding: 'utf8' }).includes('Perch'), 'marked as from the internet');
  await bar("document.getElementById('messenger').click()");
  await until(async () => (await bar("document.getElementById('messenger').getAttribute('aria-pressed')")) === 'true' && !(await button()).startsWith('hidden'), 'there on every side');
  await bar("document.getElementById('browser').click()");
  await wait(300);
  ok('a newer version is offered on the toolbar and downloads');

  await main(({ wc }) => { wc.loadURL('http://127.0.0.1:1/').catch(() => {}); });
  await until(async () => (await url()).includes('error.html'), 'error page');
  await wait(300);
  await shot('error.png');
  ok('failed pages say so');
  if (process.argv.includes('--web')) {
    await main(({ wc }) => { wc.loadURL('https://en.wikipedia.org/wiki/Cat').catch(() => {}); });
    await until(async () => (await url()).includes('wikipedia') && !(await main(({ wc }) => wc.isLoading())), 'Wikipedia');
    await wait(500);
    await shot('web.png');
  }
  let quit = false;
  app.process().once('exit', () => { quit = true; });
  await press('page', 'w', ['meta']).catch(() => {});
  // On Windows closing the last window also quits Perch.
  await until(async () => (WIN ? quit : app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().length === 0)), 'closing');
  ok('Cmd+W closes the window');
} finally {
  await app.close().catch(() => {});
  server.close();
}
