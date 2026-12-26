// Makes a sign-in page read the same name that signin.js sends. Exposes nothing.
const { ipcRenderer, webFrame } = require('electron');
if (/^accounts\./.test(location.hostname)) {
  const name = ipcRenderer.sendSync('sign-in-name');
  if (name) webFrame.executeJavaScript(`Object.defineProperty(Navigator.prototype, 'userAgent', { get: () => ${JSON.stringify(name)}, configurable: true, enumerable: true });
    Object.defineProperty(Navigator.prototype, 'appVersion', { get: () => ${JSON.stringify(name.replace(/^Mozilla\//, ''))}, configurable: true, enumerable: true });`).catch(() => {});
}
