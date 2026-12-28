// Looks on GitHub for a newer Perch, and downloads it when asked. It can't put
// itself in place of the old one: macOS only allows that for signed apps.
const { app, net, session, shell } = require('electron');
const fs = require('node:fs');
const path = require('node:path');
const downloads = require('./downloads');

const TEST = process.env.PERCH_UPDATES;
const LATEST = TEST ? TEST + '/latest' : 'https://api.github.com/repos/salmonroe17/perch/releases/latest';
const FILES = TEST || 'https://github.com/salmonroe17/perch/releases/download';
const NAME = process.platform !== 'darwin' ? 'Perch-Windows.zip' : process.arch === 'x64' ? 'Perch-Mac-Intel.zip' : 'Perch-Mac.zip';

const now = { version: null, state: 'new', done: 0 }; // state: new, busy, ready or failed
let file = null, tell = () => {};
function newer(a, b) {
  const [x, y] = [a, b].map((v) => v.split('.').map(Number));
  const i = x.findIndex((n, k) => n !== y[k]);
  return i >= 0 && x[i] > y[i];
}
async function check(changed) {
  if (now.state === 'busy') return;
  try {
    const res = await net.fetch(LATEST, { credentials: 'omit', cache: 'no-store', signal: AbortSignal.timeout(10000) });
    if (!res.ok) throw new Error('GitHub answered ' + res.status);
    const release = await res.json();
    const version = /^v(\d+\.\d+\.\d+)$/.exec(release.tag_name)?.[1];
    if (!version || !newer(version, now.version || app.getVersion()) || !release.assets?.some((a) => a.name === NAME)) return;
    Object.assign(now, { version, state: 'new', done: 0 });
    changed();
  } catch (e) { console.error('Update check:', e.message); }
}
function freeName(version) {
  const [name, ext] = [`Perch-${version}`, '.zip'];
  for (let i = 1; ; i++) {
    const to = path.join(app.getPath('downloads'), name + (i > 1 ? ` (${i})` : '') + ext);
    if (!fs.existsSync(to)) return to;
  }
}
let own = null; // a session of its own, so no cookies are sent and no page can use it
function download(changed) {
  if (!now.version || now.state === 'busy') return;
  if (now.state === 'ready' && fs.existsSync(file)) return void shell.showItemInFolder(file);
  if (!own) {
    own = session.fromPartition('update');
    downloads.watch(own);
    own.on('will-download', (_e, item) => {
      file = freeName(now.version);
      item.setSavePath(file);
      item.on('updated', () => {
        const done = item.getTotalBytes() ? Math.floor(item.getReceivedBytes() / item.getTotalBytes() * 20) * 5 : 0;
        if (done !== now.done) { now.done = done; tell(); }
      });
      item.once('done', (_e2, how) => {
        now.state = how === 'completed' ? 'ready' : 'failed';
        tell();
        if (how === 'completed') shell.showItemInFolder(file);
      });
    });
  }
  tell = changed;
  Object.assign(now, { state: 'busy', done: 0 });
  changed();
  // An error page never becomes a download, so ask first.
  const url = `${FILES}/v${now.version}/${NAME}`;
  net.fetch(url, { method: 'HEAD', credentials: 'omit', signal: AbortSignal.timeout(10000) })
    .then((res) => { if (!res.ok) throw new Error('GitHub answered ' + res.status); own.downloadURL(url); })
    .catch((e) => { console.error('Update:', e.message); now.state = 'failed'; changed(); });
}
module.exports = { now, check, download };
