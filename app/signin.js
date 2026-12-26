// Google turns away browsers that pose as another one, so on its sign-in pages
// Perch adds its own name, in what it sends and in what the page can read.
const { app, ipcMain } = require('electron');
const path = require('path');
const HOST = process.env.PERCH_SIGNIN || 'accounts.google.com';
const name = () => `${app.userAgentFallback} Perch/${app.getVersion()}`;

ipcMain.on('sign-in-name', (e) => {
  let host = '';
  try { host = new URL(e.senderFrame.url).hostname; } catch { /* a frame already gone */ }
  e.returnValue = host === HOST ? name() : null;
});
function join(ses) {
  ses.webRequest.onBeforeSendHeaders({ urls: [`*://${HOST}/*`] }, (d, done) => done({ requestHeaders: { ...d.requestHeaders, 'User-Agent': name() } }));
  ses.registerPreloadScript({ type: 'frame', filePath: path.join(__dirname, 'signin-preload.js') });
}
module.exports = { join };
