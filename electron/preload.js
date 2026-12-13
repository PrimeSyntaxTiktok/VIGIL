const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('vigilDesktop', {
  info: () => ipcRenderer.invoke('vigil:info'),
  settings: () => ipcRenderer.invoke('vigil:settings'),
  setSetting: (key, value) => ipcRenderer.invoke('vigil:set', key, value),
  openExternal: url => ipcRenderer.invoke('vigil:open', url),
  saveFile: (name, text) => ipcRenderer.invoke('vigil:save', name, text),
  update: action => ipcRenderer.invoke('vigil:update', action),
  onUpdate: cb => {
    ipcRenderer.on('vigil:update', (_e, state) => cb(state));
    ipcRenderer.invoke('vigil:update', 'state').then(cb);
  },
  onGoto: cb => ipcRenderer.on('vigil:goto', (_e, where) => cb(where)),
});
