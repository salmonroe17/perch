// Only the toolbar gets this. Web pages have no access to the app.
const { contextBridge, ipcRenderer } = require('electron');
require('electron-chrome-extensions/browser-action').injectBrowserAction(); // <browser-action-list>
contextBridge.exposeInMainWorld('perch', {
  onDraw: (fn) => ipcRenderer.on('draw', (_e, data) => fn(data)),
  onType: (fn) => ipcRenderer.on('type', () => fn()),
  send: (name, value) => {
    if (['fold', 'ads', 'add', 'visit', 'mark-menu', 'back', 'forward', 'type', 'leave',
      'home', 'tip', 'pin', 'mute', 'popups', 'chat', 'settings'].includes(name)) {
      ipcRenderer.send(name, value);
    }
  },
});
