// The one-click update, on a built app: a copy of it is offered a newer version,
// which must take its place, open, and leave no warning. Run with the built app's
// path (on Windows its folder) and, if wanted, an empty folder to put the copy in,
// such as one in Applications, which is left for you to delete.
import { execFileSync, spawn } from 'node:child_process';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
const WIN = process.platform === 'win32';
const [built, where] = process.argv.slice(2);
const work = fs.mkdtempSync(path.join(os.tmpdir(), 'perch-update-test-')), data = path.join(work, 'data');
const home = where || path.join(work, 'installed');
fs.mkdirSync(home, { recursive: true });
fs.mkdirSync(data);
const run = (c, ...a) => execFileSync(c, a, { encoding: 'utf8' }).trim();
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const until = async (fn, what, s = WIN ? 90 : 30) => { for (let i = 0; i < s * 4; i++) { try { const v = await fn(); if (v) return v; } catch {} await wait(250); } throw new Error('timed out: ' + what); };
const old = path.join(home, WIN ? 'My Perch' : 'Perch.app'), fresh = path.join(work, WIN ? 'Perch' : 'Perch.app');
const copy = (a, b) => (WIN ? fs.cpSync(a, b, { recursive: true }) : run('/usr/bin/ditto', a, b));
copy(built, old);
copy(built, fresh);
const plist = path.join(fresh, 'Contents/Info.plist'), zip = path.join(work, 'new.zip');
if (WIN) {
  fs.writeFileSync(path.join(fresh, 'new.txt'), 'new');
  run(path.join(process.env.SystemRoot, 'System32/tar.exe'), '-a', '-cf', zip, '-C', work, 'Perch');
} else {
  run('/usr/bin/plutil', '-replace', 'CFBundleShortVersionString', '-string', '9.10.0', plist);
  run('/usr/bin/codesign', '--force', '--deep', '--sign', '-', fresh);
  run('/usr/bin/ditto', '-c', '-k', '--keepParent', fresh, zip);
  run('/usr/bin/xattr', '-w', 'com.apple.quarantine', '01c1;65000000;Safari;', old); // approved once, like a downloaded one
}
fs.rmSync(fresh, { recursive: true });
const digest = 'sha256:' + crypto.createHash('sha256').update(fs.readFileSync(zip)).digest('hex');
let said = 'sha256:' + '0'.repeat(64);
const server = http.createServer((q, r) => {
  if (q.url === '/latest') return r.end(JSON.stringify({ tag_name: 'v9.10.0', assets: ['Perch-Mac.zip', 'Perch-Mac-Intel.zip', 'Perch-Windows.zip'].map((name) => ({ name, digest: said })) }));
  if (!q.url.startsWith('/v9.10.0/')) { r.setHeader('content-type', 'text/html'); return r.end('<title>Page</title>page'); }
  r.writeHead(200, { 'content-type': 'application/octet-stream', 'content-length': fs.statSync(zip).size });
  if (q.method === 'HEAD') r.end(); else fs.createReadStream(zip).pipe(r);
}).listen(0, '127.0.0.1');
await new Promise((r) => server.on('listening', r));
const base = `http://127.0.0.1:${server.address().port}`, port = 9300 + Math.floor(Math.random() * 500);
fs.writeFileSync(path.join(data, 'window.json'), JSON.stringify({ url: base + '/page', home: base, bookmarks: [], theme: 'site', bounds: { x: 200, y: 200, width: 640, height: 480 } }));
const env = { PERCH_DATA: data, PERCH_UPDATES: base };
// Opened the way a person does, as macOS judges what an app may do by who opened it.
const open = () => (WIN ? spawn(path.join(old, 'Perch.exe'), ['--remote-debugging-port=' + port], { env: { ...process.env, ...env }, detached: true, stdio: 'ignore' }).unref()
  : run('/usr/bin/open', '-n', ...Object.entries(env).flatMap(([k, v]) => ['--env', `${k}=${v}`]), old, '--args', '--remote-debugging-port=' + port));
async function bar(expression) {
  const page = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find((t) => t.url.endsWith('/strip.html'));
  const ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((r, no) => { ws.onopen = r; ws.onerror = no; });
  const answer = new Promise((r) => { ws.onmessage = (m) => r(JSON.parse(m.data).result.result.value); });
  ws.send(JSON.stringify({ id: 1, method: 'Runtime.evaluate', params: { expression, returnByValue: true } }));
  const v = await answer;
  ws.close();
  return v;
}
const tip = () => bar("document.getElementById('update').dataset.tip");
const pid = async () => { // of the copy only
  const list = WIN ? run('powershell', '-NoProfile', '-Command', `(Get-CimInstance Win32_Process -Filter "Name='Perch.exe'" | Where-Object { $_.ExecutablePath -like '*My Perch*' -and $_.CommandLine -notlike '*--type=*' }).ProcessId`)
    : run('/usr/bin/pgrep', '-f', path.join(old, 'Contents/MacOS/Perch').replace(/[.]/g, '\\.') + '( --remote.*)?$');
  return list.split(/\s+/)[0];
};
const isNew = () => (WIN ? fs.existsSync(path.join(old, 'new.txt')) : run('/usr/bin/plutil', '-extract', 'CFBundleShortVersionString', 'raw', path.join(old, 'Contents/Info.plist')) === '9.10.0');
try {
  open();
  await until(async () => (await tip()) === 'Update to Perch 9.10.0 and restart', 'the button');
  const first = await pid();
  await bar("document.getElementById('update').click()");
  await until(async () => (await tip()).endsWith('Try again'), 'a wrong download is refused');
  assert.ok(!isNew() && (await pid()) === first);
  console.log('ok  a download that is not the listed file is refused');
  process.kill(Number(first));
  await until(async () => { try { return !(await pid()); } catch { return true; } }, 'closing');
  said = digest;
  await wait(1000);
  open();
  await until(async () => (await tip()) === 'Update to Perch 9.10.0 and restart', 'the button again');
  const second = await pid();
  await bar("document.getElementById('update').click()");
  await until(async () => isNew() && (await pid()) && (await pid()) !== second, 'the new one to take its place and open');
  await until(async () => (await tip()) !== undefined, 'the new one to show its toolbar');
  if (!WIN) {
    assert.ok(!run('/usr/bin/xattr', old).includes('quarantine'));
    run('/usr/bin/codesign', '--verify', '--deep', '--strict', old);
  }
  assert.equal(JSON.parse(fs.readFileSync(path.join(data, 'window.json'), 'utf8')).home, base);
  console.log('ok  one press puts the new version in place and opens it, with the settings kept');
} catch (e) {
  if (WIN) {
    for (const f of [path.join(os.tmpdir(), 'perch-update-error.txt')]) if (fs.existsSync(f)) console.log('helper: ' + fs.readFileSync(f, 'utf8'));
    console.log(fs.readdirSync(work).join(), '| new there:', isNew(), '| running:', run('powershell', '-NoProfile', '-Command', "Get-CimInstance Win32_Process | Where-Object { $_.Name -match 'Perch|powershell' } | ForEach-Object { $_.ProcessId.ToString() + ' ' + $_.Name + ' ' + ([string]$_.CommandLine).Substring(0, [Math]::Min(160, ([string]$_.CommandLine).Length)) }"));
    console.log('button:', await tip().catch((x) => x.message));
  }
  throw e;
} finally {
  await pid().then((p) => p && process.kill(Number(p))).catch(() => {});
  server.close();
  await wait(1500);
  try { fs.rmSync(work, { recursive: true, force: true, maxRetries: 5, retryDelay: 500 }); } catch (e) { console.log('left behind: ' + work, e.code); }
}
process.exit();
