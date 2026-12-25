// Runs the ad blocker's page scripts before any of the page's own, which is
// the only moment they work on sites like YouTube. Exposes nothing to the page.
const { ipcRenderer, webFrame } = require('electron');
if (/^https?:/.test(location.href)) {
  // Each in its own scope: they declare the same names and would break each other.
  for (const code of ipcRenderer.sendSync('adblock-scripts', location.href) || []) webFrame.executeJavaScript(`(() => {${code}\n})()`).catch(() => {});
}
