// The page lock: pages move only when someone pressed something. Runs the app from
// source with a throwaway profile, like test.mjs. A press counts for five seconds.
import { createRequire } from 'node:module';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { WIN, capture } from './screen.mjs';
const require = createRequire(import.meta.url);
const npx = path.join(os.homedir(), WIN ? 'AppData/Local/npm-cache/_npx' : '.npm/_npx');
const pw = process.env.PLAYWRIGHT_CORE || fs.readdirSync(npx)
  .map((d) => path.join(npx, d, 'node_modules/playwright-core')).find((d) => fs.existsSync(d));
const { _electron } = require(pw);
const root = path.resolve(import.meta.dirname, '..');
const data = fs.mkdtempSync(path.join(os.tmpdir(), 'perch-stay-'));
const shots = process.argv[2] || data;
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const until = async (fn, what, ms = 6000) => {
  for (let i = 0; i < ms / 50; i++) { if (await fn().catch(() => false)) return; await wait(50); }
  throw new Error('timed out: ' + what);
};
const ok = (s) => console.log('ok  ' + s);
const server = http.createServer((q, r) => {
  const { pathname } = new URL(q.url, 'http://x');
  if (pathname === '/server-hop') return r.writeHead(302, { location: other + '/landed' }).end();
  r.setHeader('content-type', 'text/html');
  if (pathname === '/hop') return r.end(`<script>setTimeout(() => { location.href = '${other}/landed' }, 300)</script>One moment`);
  if (pathname === '/late') return r.end(`<title>Late</title><script>setTimeout(() => { location.href = '${other}/ad' }, 5600)</script>A stream`);
  if (pathname === '/meta') return r.end(`<meta http-equiv=refresh content="6;url=${other}/ad">A stream`);
  if (pathname !== '/page') return r.end('<title>Other</title>' + pathname);
  r.end(`<title>Game</title><style>body{margin:0;font:18px system-ui}#rows>*{position:absolute;left:20px;width:300px;height:30px}</style><div id=rows>
    <a id=link style="top:20px" href="${other}/link">Highlights</a><a id=near style="top:60px" href="/near">Schedule</a>
    <button id=button style="top:100px" onclick="setTimeout(() => { location.href = '${other}/button' }, 200)">Open the store</button>
    <form style="top:140px" action="${other}/form"><input id=field name=q style="width:200px"></form>
    <a id=hop style="top:180px" href="/hop">Short link</a><a id=blank style="top:220px" target=_blank href="${other}/blank">New tab</a>
    <a id=server style="top:260px" href="/server-hop">Moved</a></div>
    <div id=player style="position:absolute;left:360px;top:20px;width:300px;height:200px;background:#345"><button id=play style="margin:80px 120px;width:60px;height:40px"><svg width=20 height=20><path d="M0 0L20 10L0 20z"/></svg></button></div>`);
}).listen(0, '127.0.0.1');
await new Promise((r) => server.on('listening', r));
const base = `http://127.0.0.1:${server.address().port}`, other = base.replace('127.0.0.1', 'shop.example');
fs.writeFileSync(path.join(data, 'window.json'), JSON.stringify({ url: base + '/page', home: base + '/page', bounds: { x: 120, y: 120, width: 1000, height: 640 } }));
const app = await _electron.launch({ executablePath: require(path.join(root, 'node_modules/electron')), args: [root, '--host-resolver-rules=MAP *.example 127.0.0.1'],
  env: { ...process.env, PERCH_DATA: data, PERCH_PING: '127.0.0.1:' + server.address().port, PERCH_MESSENGER: base + '/m', PERCH_YOUTUBE: base + '/y', PERCH_UPDATES: base + '/none' } });
const main = (fn, arg) => app.evaluate(({ BrowserWindow }, [src, arg]) => {
  const win = BrowserWindow.getAllWindows().find((w) => w.contentView.children.length > 0);
  const wc = win.contentView.children.find((v) => v.webContents && v.webContents !== win.webContents && v.getVisible() && /^http/.test(v.webContents.getURL())).webContents;
  return (0, eval)('(' + src + ')')({ BrowserWindow, win, wc }, arg);
}, [fn.toString(), arg]);
const bar = (code) => main(({ win }, c) => win.webContents.executeJavaScript(c), code);
const js = (code) => main(({ wc }, c) => wc.executeJavaScript(c), code);
const url = () => main(({ wc }) => wc.getURL());
const open = async (p) => { await main(({ wc }, u) => { wc.loadURL(u).catch(() => {}); }, base + p); await until(async () => (await url()) === base + p && js("document.readyState === 'complete'"), p); await wait(150); };
const click = (x, y) => main(({ wc }, [x, y]) => { for (const type of ['mouseDown', 'mouseUp']) wc.sendInputEvent({ type, x, y, button: 'left', clickCount: 1 }); }, [x, y]);
const on = async (id) => click(...await js(`(() => { const r = document.getElementById('${id}').getBoundingClientRect(); return [Math.round(r.x + 25), Math.round(r.y + r.height / 2)]; })()`));
const goes = async (from, act, to, what) => { await open(from); await act(); await until(async () => (await url()).startsWith(to), what); };
const go = (to) => js(`setTimeout(() => { location.href = '${to}' }, 50); 0`);
const lock = async (want) => { await bar("document.getElementById('stay').click()"); await until(() => bar(`document.getElementById('stay').getAttribute('aria-pressed') === '${want}'`), 'the lock ' + want); };
const EXPIRED = 5300;

try {
  await until(async () => (await url()) === base + '/page', 'start');
  assert.equal(await bar("document.getElementById('stay').offsetWidth > 0 && document.getElementById('stay').getAttribute('aria-pressed')"), 'false');
  await wait(EXPIRED);
  await go(base + '/auto');
  await until(async () => (await url()).endsWith('/auto'), 'moving by itself while the lock is off');
  ok('the lock starts off, and pages can move by themselves');

  await lock(true);
  await open('/page');
  await wait(EXPIRED);
  for (const [what, code] of [['another site', `location.href = '${other}/ad'; 0`], ['the same site', `location.href = '${base}/next'; 0`],
    ['location.replace', `location.replace('${other}/ad'); 0`], ['a scripted click', "document.getElementById('link').click()"],
    ['a scripted form', "document.forms[0].submit()"], ['a scripted new tab, same site', `window.open('${base}/next'); 0`]]) {
    await js(code);
    await wait(400);
    assert.equal(await url(), base + '/page', what);
  }
  ok('a page cannot move by itself, to another site or its own');
  await js('window.was = 1; location.reload(); 0');
  await until(() => js('window.was === undefined'), 'reloading itself');
  ok('a page can still reload itself');
  if (process.argv[2]) capture(await main(({ win }) => ({ id: win.getMediaSourceId().split(':')[1], ...win.getBounds() })), path.join(shots, 'lock.png'));

  await goes('/page', () => on('link'), other + '/link', 'a link to another site');
  await goes('/page', () => on('near'), base + '/near', 'a link on the same site');
  await goes('/page', () => on('button'), other + '/button', 'a button with words');
  await goes('/page', () => on('blank'), other + '/blank', 'a new-tab link');
  await goes('/page', () => on('server'), other + '/landed', 'a moved page');
  await goes('/page', () => on('hop'), other + '/landed', 'a page that only passes you on');
  await goes('/page', async () => { await on('field'); await wait(EXPIRED); await main(({ wc }) => { for (const type of ['keyDown', 'char', 'keyUp']) wc.sendInputEvent({ type, keyCode: 'Return' }); }); }, other + '/form', 'Enter in a search field');
  ok('links, buttons, new-tab links, short links and Enter all still work');

  await open('/page');
  await wait(EXPIRED);
  const hijack = async (what, act) => { await act(); await go(other + '/ad'); await wait(500); assert.equal(await url(), base + '/page', what); };
  await hijack('pressing play', () => on('play'));
  await hijack('pressing empty space', () => click(700, 400));
  await js(`document.body.insertAdjacentHTML('beforeend', '<a id=trap href="${other}/ad" style="position:fixed;inset:0"></a>'); 0`);
  for (let i = 0; i < 12; i++) { // the page may be off before Perch knows what was pressed
    await click(700, 400);
    await wait(150);
    assert.equal(await url(), base + '/page', 'a clear link over the page');
  }
  ok('pressing play, empty space or a clear layer cannot send you to another site');

  for (const p of ['/late', '/meta']) { await open(p); await wait(6600); assert.equal(await url(), base + p, p); }
  ok('a page that waits before moving is held too');

  await main(({ wc }) => wc.navigationHistory.goBack());
  await until(async () => (await url()) !== base + '/meta', 'Back');
  await bar("document.getElementById('home').click()");
  await until(async () => (await url()) === base + '/page', 'Home');
  await bar(`perch.send('type', '${other}/typed')`);
  await until(async () => (await url()) === other + '/typed', 'a typed address');
  ok("Perch's own buttons and the address field are never held");
  await wait(600);
  assert.equal(JSON.parse(fs.readFileSync(path.join(data, 'window.json'), 'utf8')).holdPages, true);
  await lock(false);
  ok('the choice is kept');
} catch (e) { console.error(e); process.exitCode = 1; }
await app.close();
server.close();
if (shots !== data) fs.rmSync(data, { recursive: true, force: true });
