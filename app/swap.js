// Puts a downloaded Perch in place of this one and opens it. The download is only
// used if it is exactly the file GitHub lists for the release, and is really Perch.
const { app } = require('electron');
const { execFile } = require('node:child_process');
const { promisify } = require('node:util');
const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const run = promisify(execFile);

const MAC = process.platform === 'darwin';
const possible = app.isPackaged; // from source there is no app to replace
const here = MAC ? path.resolve(app.getPath('exe'), '../../..') : path.dirname(app.getPath('exe'));
const idOf = (bundle, key) => run('/usr/bin/plutil', ['-extract', key, 'raw', path.join(bundle, 'Contents/Info.plist')]).then((r) => r.stdout.trim(), () => '');

async function check(file, digest) {
  const hash = crypto.createHash('sha256');
  for await (const part of fs.createReadStream(file)) hash.update(part);
  if (!/^sha256:[0-9a-f]{64}$/.test(digest || '') || 'sha256:' + hash.digest('hex') !== digest) throw new Error('The download is not the file GitHub lists.');
}
// Where the new one goes. A Mac runs an app that was never moved out of Downloads
// from a hidden copy, which can't be replaced, so that one goes to Applications.
async function placeOf() {
  if (!here.includes('/AppTranslocation/')) return here;
  for (const folder of ['/Applications', path.join(os.homedir(), 'Applications')]) {
    const to = path.join(folder, 'Perch.app');
    try {
      fs.mkdirSync(folder, { recursive: true });
      fs.accessSync(folder, fs.constants.W_OK);
      if (!fs.existsSync(to) || await idOf(to, 'CFBundleIdentifier') === 'ca.dezc.perch') return to;
    } catch { /* the next one */ }
  }
  throw new Error('There is nowhere to put the new version.');
}
async function mac(file, version, work) {
  await run('/usr/bin/ditto', ['-x', '-k', file, work]);
  const fresh = path.join(work, 'Perch.app'), old = path.join(work, 'old.app');
  if (await idOf(fresh, 'CFBundleIdentifier') !== 'ca.dezc.perch' || await idOf(fresh, 'CFBundleShortVersionString') !== version) throw new Error('The download is not this version of Perch.');
  await run('/usr/bin/codesign', ['--verify', '--deep', '--strict', fresh]);
  const to = await placeOf(), had = fs.existsSync(to);
  // mv, as the two can be on different disks. It is put back if anything fails.
  if (had) await run('/bin/mv', [to, old]);
  try { await run('/bin/mv', [fresh, to]); } catch (e) {
    await run('/bin/rm', ['-rf', to]).catch(() => {});
    if (had) await run('/bin/mv', [old, to]);
    throw e;
  }
  app.relaunch({ execPath: path.join(to, 'Contents/MacOS/Perch'), args: process.argv.slice(1) });
}
// Windows can't move a program that is running, so this waits until Perch has quit.
const LATER = `
$ErrorActionPreference = 'Stop'
$to = $env:PERCH_TO; $new = $env:PERCH_NEW; $old = "$to.old"
Wait-Process -Id $env:PERCH_PID -Timeout 60 -ErrorAction SilentlyContinue
function Move-Soon($a, $b) { for ($i = 0; ; $i++) { try { Move-Item -LiteralPath $a $b; return } catch { if ($i -ge 40) { throw }; Start-Sleep -Milliseconds 500 } } }
try {
  if (Test-Path -LiteralPath $old) { Remove-Item -LiteralPath $old -Recurse -Force }
  Move-Soon $to $old
  try { Move-Soon $new $to } catch { if (Test-Path -LiteralPath $to) { Remove-Item -LiteralPath $to -Recurse -Force }; Move-Soon $old $to }
} catch { $_ | Out-String | Set-Content -LiteralPath (Join-Path ([IO.Path]::GetTempPath()) 'perch-update-error.txt') }
Remove-Item Env:PERCH_TO, Env:PERCH_NEW, Env:PERCH_PID
$more = @{}; if ($env:PERCH_ARGS) { $more.ArgumentList = $env:PERCH_ARGS }
Start-Process -FilePath (Join-Path $to 'Perch.exe') @more
if (Test-Path -LiteralPath $old) { Remove-Item -LiteralPath $old -Recurse -Force -ErrorAction SilentlyContinue }
`;
async function windows(file, _version, work) {
  await run(path.join(process.env.SystemRoot, 'System32/tar.exe'), ['-xf', file, '-C', work], { windowsHide: true });
  const fresh = path.join(work, 'Perch');
  if (!fs.existsSync(path.join(fresh, 'Perch.exe'))) throw new Error('The download is not Perch.');
  fs.accessSync(path.dirname(here), fs.constants.W_OK);
  // What Perch starts itself is closed along with it, and PowerShell does nothing
  // when detached. One that is started by another PowerShell outlives them both.
  const coded = (script) => Buffer.from(script, 'utf16le').toString('base64');
  await run('powershell.exe', ['-NoProfile', '-NonInteractive', '-EncodedCommand', coded(`Start-Process powershell.exe -WindowStyle Hidden -ArgumentList '-NoProfile -NonInteractive -EncodedCommand ${coded(LATER)}'`)], {
    windowsHide: true, cwd: os.tmpdir(),
    env: { ...process.env, PERCH_TO: here, PERCH_NEW: fresh, PERCH_PID: String(process.pid), PERCH_ARGS: process.argv.slice(1).join(' ') },
  });
}
async function swap(file, version, digest) {
  await check(file, digest);
  const work = fs.mkdtempSync(path.join(app.getPath('temp'), 'perch-new-'));
  await (MAC ? mac : windows)(file, version, work);
  app.quit();
}
// What an update left behind, at the next launch.
function tidy() {
  const temp = app.getPath('temp');
  const stale = (dir) => fs.stat(dir, (e, s) => { if (!e && Date.now() - s.mtimeMs > 3600000) fs.rm(dir, { recursive: true, force: true }, () => {}); }); // a newer one may be in use
  fs.readdir(temp, (_e, names) => { for (const n of names || []) if (/^perch-(new|get)-/.test(n)) stale(path.join(temp, n)); });
}
module.exports = { possible, swap, tidy };
