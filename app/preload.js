// Only the address/find box gets this. Web pages have no access to the app.
const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('perch', {
  onOpen: (fn) => ipcRenderer.on('open', (_e, data) => fn(data)),
  go: (text) => ipcRenderer.send('go', text),
  find: (text, forward, fresh) => ipcRenderer.send('find', text, forward, fresh),
  pick: (id, right, stay) => ipcRenderer.send('menu-pick', id, right, stay),
  close: () => ipcRenderer.send('close-box'),
});
