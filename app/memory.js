// How much memory all of Perch uses, as Activity Monitor (or Task Manager) counts it.
const { app } = require('electron');
const { spawn } = require('node:child_process');
const path = require('node:path');

const HELPER = path.join(app.isPackaged ? process.resourcesPath : __dirname, 'memory-use');
let helper = null, tell = null;
function ask(done) {
  const all = app.getAppMetrics();
  if (process.platform !== 'darwin') return done(all.reduce((sum, p) => sum + (p.memory.privateBytes || p.memory.workingSetSize) * 1024, 0));
  tell = done;
  if (!helper) {
    const child = helper = spawn(HELPER, { stdio: ['pipe', 'pipe', 'inherit'] });
    const gone = () => { if (helper === child) helper = null; }; // started again next time
    child.on('error', gone);
    child.on('close', gone);
    child.stdin.on('error', () => {});
    child.stdout.on('data', (d) => { const bytes = Number(String(d).trim().split('\n').at(-1)); if (bytes) tell(bytes); });
  }
  helper.stdin.write(all.map((p) => p.pid).join(' ') + '\n');
}
const text = (bytes) => { const mb = bytes / 2 ** 20; return mb < 1000 ? `${Math.round(mb)} MB` : `${(mb / 1024).toFixed(2)} GB`; };
module.exports = { ask, text };
