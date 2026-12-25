// Runs in extensions' own pages and background workers, never in web pages.
// The extension library fills in the parts of `chrome` that Electron lacks, but
// not `browser`, the other name for it. uBlock Origin Lite uses that one.
const { contextBridge } = require('electron');
if (process.type === 'service-worker' || location.protocol === 'chrome-extension:') {
  contextBridge.executeInMainWorld({
    func: () => {
      if (typeof chrome === 'object') Object.defineProperty(globalThis, 'browser', { value: chrome, configurable: true, writable: true });
    },
  });
}
