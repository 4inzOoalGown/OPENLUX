const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('lp', {
  openFile: (opts) => ipcRenderer.invoke('open-file', opts),
  readFile: (p) => ipcRenderer.invoke('read-file', p),
  saveFile: (opts) => ipcRenderer.invoke('save-file', opts),
  printPdf: (opts) => ipcRenderer.invoke('print-pdf', opts),
  setTitle: (t) => ipcRenderer.invoke('set-title', t),
  confirm: (opts) => ipcRenderer.invoke('confirm', opts),
  initialFile: () => ipcRenderer.invoke('initial-file'),
  onOpenPath: (cb) => ipcRenderer.on('open-path', (_e, p) => cb(p)),
});
