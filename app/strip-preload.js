// Only the toolbar gets this. Web pages have no access to the app.
const { contextBridge, ipcRenderer } = require('electron');
require('electron-chrome-extensions/browser-action').injectBrowserAction(); // <browser-action-list>
contextBridge.exposeInMainWorld('perch', {
  onDraw: (fn) => ipcRenderer.on('draw', (_e, data) => fn(data)),
  onBlanks: (fn) => ipcRenderer.on('blanks', (_e, list) => fn(list)),
  onMemory: (fn) => ipcRenderer.on('memory', (_e, text) => fn(text)),
  onPing: (fn) => ipcRenderer.on('ping', (_e, text) => fn(text)),
  onType: (fn) => ipcRenderer.on('type', () => fn()),
  onPick: (fn) => ipcRenderer.on('pick', (_e, item) => fn(item)),
  onMenuClosed: (fn) => ipcRenderer.on('menu-closed', () => fn()),
  send: (name, value) => {
    if (['fold', 'ads', 'add', 'visit', 'mark-menu', 'dot-menu', 'back', 'forward', 'reload', 'type', 'leave',
      'home', 'menu', 'incognito', 'side', 'side-menu', 'wake', 'screens', 'screen', 'swap', 'enlarge', 'close-screen', 'screen-menu', 'sound', 'hear', 'sidebar', 'scores-open', 'scores-refresh', 'close', 'minimize', 'fill', 'over', 'tip', 'pin', 'mute', 'popups', 'stay', 'overlay', 'chat', 'update', 'settings'].includes(name)) {
      ipcRenderer.send(name, value);
    }
  },
});
