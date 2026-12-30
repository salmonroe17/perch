// The button that clears what covers a page. Runs the app from source with a throwaway profile, like test.mjs.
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
const data = fs.mkdtempSync(path.join(os.tmpdir(), 'perch-overlay-'));
const shots = process.argv[2] || data;
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const until = async (fn, what, ms = 6000) => {
  for (let i = 0; i < ms / 50; i++) { if (await fn().catch(() => false)) return; await wait(50); }
  throw new Error('timed out: ' + what);
};
const ok = (s) => console.log('ok  ' + s);
const COVER = 'position:fixed;inset:0;z-index:99999;background:';
const server = http.createServer((q, r) => {
  r.setHeader('content-type', 'text/html');
  const words = '<p>Some words about the game tonight.</p>'.repeat(60);
  if (q.url === '/player') return r.end(`<body style="margin:0"><div style="position:relative;width:700px;height:390px"><video id=keep style="width:100%;height:100%"></video><div id=controls style="position:absolute;inset:0;z-index:5000">Play</div></div><a id=wall style="${COVER}transparent"></a>`);
  if (q.url === '/dialog') return r.end('<div id=keep>Game</div><dialog id=wall>Sign up now</dialog><script>wall.showModal()</script>');
  if (q.url === '/shell') return r.end(`<div id=keep style="position:fixed;inset:0;overflow:auto">${words}</div>`);
  r.end(`<body style="overflow:hidden"><div id=keep>${words}</div><div id=wall style="${COVER}#000a">Turn off your ad blocker</div><iframe allowfullscreen src="/player" width=720 height=400></iframe>`);
}).listen(0, '127.0.0.1');
await new Promise((r) => server.on('listening', r));
const base = `http://127.0.0.1:${server.address().port}`;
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
const seen = (id) => js(`(() => { const el = document.getElementById('${id}'); return !!el && el.getClientRects().length > 0; })()`);
const press = () => bar("document.getElementById('overlay').click()");

try {
  await until(async () => (await url()) === base + '/page' && seen('wall'), 'start');
  if (process.argv[2]) capture(await main(({ win }) => ({ id: win.getMediaSourceId().split(':')[1], ...win.getBounds() })), path.join(shots, 'overlay.png'));
  await press();
  await until(async () => !(await seen('wall')), 'the cover goes');
  assert.ok(await seen('keep'));
  assert.notEqual(await js('getComputedStyle(document.body).overflowY'), 'hidden');
  const frame = "(() => { const d = document.querySelector('iframe').contentDocument; return ['keep', 'controls', 'wall'].map((id) => d.getElementById(id).getClientRects().length > 0).join(); })()";
  await until(async () => (await js(frame)) === 'true,true,false', 'a clear layer over a player in a frame goes, its controls stay');
  await open('/dialog');
  await press();
  await until(async () => !(await seen('wall')) && seen('keep'), 'a dialog goes');
  await open('/shell');
  await press();
  await wait(300);
  assert.ok(await seen('keep'), 'a page kept in a box of its own stays');
  ok('the button clears what covers a page, and leaves the page and its video');
} catch (e) { console.error(e); process.exitCode = 1; }
await app.close();
server.close();
if (shots !== data) fs.rmSync(data, { recursive: true, force: true });
