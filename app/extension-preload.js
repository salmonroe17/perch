// Runs in extensions' own pages and background workers, never in web pages.
// The extension library fills in the parts of `chrome` that Electron lacks, but
// not `browser`, the other name for it. uBlock Origin Lite uses that one. It also
// locks `chrome`, and SponsorBlock stops if it can't add to it, so they get one
// on top of it that they can.
const { contextBridge } = require('electron');
if (process.type === 'service-worker' || location.protocol === 'chrome-extension:') {
  contextBridge.executeInMainWorld({
    func: () => {
      if (typeof chrome !== 'object') return;
      const value = Object.isExtensible(chrome) ? chrome : Object.create(chrome);
      for (const name of ['chrome', 'browser']) Object.defineProperty(globalThis, name, { value, configurable: true, writable: true });
    },
  });
}
