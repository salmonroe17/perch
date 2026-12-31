// Only the settings window gets this. Web pages have no access to the app.
const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('perch', {
  onDraw: (fn) => ipcRenderer.on('draw', (_e, data) => fn(data)),
  onWidth: (fn) => ipcRenderer.on('width', (_e, width) => fn(width)),
  apply: (values) => ipcRenderer.invoke('apply-settings', values),
  readSite: (text) => ipcRenderer.invoke('read-site', text),
  openStore: () => ipcRenderer.send('open-store'),
  openOptions: (id) => ipcRenderer.send('extension-options', id),
  removeExtension: (id) => ipcRenderer.send('remove-extension', id),
  addMark: (text) => ipcRenderer.invoke('add-mark', text),
  remove: (index) => ipcRenderer.send('remove-mark', index),
});
