// Mutes every app except Perch by running the mute-others helper, which
// lets go as soon as its stdin closes, even if Perch crashes.
const { app } = require('electron');
const { spawn } = require('node:child_process');
const path = require('node:path');

// Packaged, app files sit in an archive that programs can't run from, so the
// helper is shipped beside it.
const HELPER = path.join(app.isPackaged ? process.resourcesPath : __dirname, process.platform === 'win32' ? 'mute-others.exe' : 'mute-others');
let helper = null;
function set(on, changed, failed) {
  if (!on) {
    helper?.stdin.end();
    helper = null;
    return changed(false);
  }
  if (helper) return;
  let child;
  try {
    child = helper = spawn(HELPER, [String(process.pid)], { stdio: ['pipe', 'pipe', 'inherit'], windowsHide: true });
  } catch (e) { return failed(e.message); }
  let said = '';
  const gone = (why) => {
    if (helper !== child) return;
    helper = null;
    changed(false);
    failed(why);
  };
  child.stdin.on('error', () => {});
  child.stdout.on('data', (d) => {
    said = (said + d).slice(-500);
    if (helper === child && said.includes('ready')) changed(true);
  });
  child.on('error', (e) => gone(e.message));
  child.on('close', () => gone(said.trim()));
}
// Macs can only do this since macOS 14.2. Tests set PERCH_MACOS to act older.
const [major, minor] = (process.env.PERCH_MACOS || process.getSystemVersion()).split('.').map(Number);
const possible = process.platform !== 'darwin' || major > 14 || (major === 14 && minor >= 2);
module.exports = { possible, set, isOn: () => !!helper };
