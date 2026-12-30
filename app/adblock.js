// Blocks ads and trackers with Ghostery's engine and the usual public filter
// lists. The lists are kept in the profile folder and refreshed once a day.
const { app, ipcMain, net, session } = require('electron');
const fs = require('node:fs');
const path = require('node:path');
const { ElectronBlocker, Request } = require('@ghostery/adblocker-electron');
const { parse } = require('tldts-experimental');
const twitch = require('./twitch');

const DAY = 24 * 60 * 60 * 1000;
const cachePath = () => path.join(app.getPath('userData'), 'filters.bin');
let blocker = null;
let wanted = true;
let loading = null;

// Private sessions. The library can only fully serve one session, so these are
// given the same request rules, and its page script, by hand.
const extra = new Map(); // session -> its page script's id
function applyTo(ses) {
  const on = wanted && !!blocker;
  const ours = session.defaultSession.getPreloadScripts().find((p) => p.filePath.includes('adblocker-electron-preload'));
  if (extra.get(ses)) ses.unregisterPreloadScript(extra.get(ses));
  extra.set(ses, on && ours ? ses.registerPreloadScript({ type: 'frame', filePath: ours.filePath }) : null);
  ses.webRequest.onHeadersReceived(on ? { urls: ['<all_urls>'] } : null, ...(on ? [(d, done) => blocker.onHeadersReceived(d, done)] : []));
  ses.webRequest.onBeforeRequest(on ? { urls: ['<all_urls>'] } : null, ...(on ? [(d, done) => blocker.onBeforeRequest(d, done)] : []));
}
function join(ses) {
  ses.registerPreloadScript({ type: 'frame', filePath: path.join(__dirname, 'adblock-preload.js') });
  applyTo(ses);
}
function apply() {
  if (!blocker) return;
  const ses = session.defaultSession;
  const on = blocker.isBlockingEnabled(ses);
  if (wanted && !on) blocker.enableBlockingInSession(ses);
  if (!wanted && on) blocker.disableBlockingInSession(ses);
  for (const other of extra.keys()) applyTo(other);
}
// The library sends page scripts too late, so it only gets to do the hiding;
// adblock-preload.js asks for the scripts itself.
function use(next) {
  const filters = next.getCosmeticsFilters.bind(next);
  next.getCosmeticsFilters = (o) => filters({ ...o, getInjectionRules: false });
  next.pageScripts = (o) => filters({ ...o, getInjectionRules: true }).scripts;
  if (blocker?.isBlockingEnabled(session.defaultSession)) blocker.disableBlockingInSession(session.defaultSession);
  blocker = next;
  apply();
}
// An error page must not pass for a list.
async function get(url) {
  const res = await net.fetch(url);
  if (!res.ok) throw new Error(`${res.status} from ${new URL(url).host}`);
  return res;
}
let retry = 5000; // doubles up to a minute, while there are no lists at all
function refresh() {
  loading ||= (async () => {
    try {
      const next = await ElectronBlocker.fromPrebuiltAdsAndTracking(get);
      use(next);
      const tmp = cachePath() + '.tmp';
      fs.writeFileSync(tmp, next.serialize());
      fs.renameSync(tmp, cachePath());
    } catch (e) {
      console.error('Could not update the ad filters:', e.message);
      if (!blocker) setTimeout(refresh, retry);
      retry = Math.min(retry * 2, 60000);
    } finally { loading = null; }
  })();
  return loading;
}
function age() {
  try { return Date.now() - fs.statSync(cachePath()).mtimeMs; } catch { return Infinity; }
}

ipcMain.on('adblock-scripts', (e, url) => {
  let scripts = [];
  try {
    const { hostname, domain } = parse(url);
    if (wanted && blocker) scripts = blocker.pageScripts({
      url, hostname: hostname || '', domain: domain || '',
      getBaseRules: false, getExtendedRules: false, getRulesFromHostname: true, getRulesFromDOM: false,
    });
    if (wanted) scripts = [...scripts, ...twitch.scriptsFor(hostname || '')];
  } catch (err) { console.error(err); }
  e.returnValue = scripts; // setting this replies at once, so only set it once
});

// Resolves once blocking is running, or after 5 seconds on a slow first start.
async function start(enabled) {
  wanted = enabled;
  session.defaultSession.registerPreloadScript({ type: 'frame', filePath: path.join(__dirname, 'adblock-preload.js') });
  try { use(ElectronBlocker.deserialize(fs.readFileSync(cachePath()))); } catch { /* none yet, or an old format */ }
  const update = age() > DAY ? refresh() : null;
  setInterval(() => { if (age() > DAY) refresh(); }, DAY / 24);
  if (!blocker) await Promise.race([update || refresh(), new Promise((r) => setTimeout(r, 5000))]);
}
function setEnabled(on) { wanted = on; apply(); }
// Whether the lists know this address as an ad, for pages trying to open it.
function isAd(url, from) {
  try { return !!blocker?.match(Request.fromRawDetails({ url, sourceUrl: from, type: 'sub_frame' })).match; } catch { return false; }
}
module.exports = { start, setEnabled, isAd, join, leave: (ses) => extra.delete(ses) };
