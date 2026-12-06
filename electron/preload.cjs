const { contextBridge, ipcRenderer, webUtils } = require('electron');

contextBridge.exposeInMainWorld('lp', {
  openFile: (opts) => ipcRenderer.invoke('open-file', opts),
  readFile: (p) => ipcRenderer.invoke('read-file', p),
  saveFile: (opts) => ipcRenderer.invoke('save-file', opts),
  printPdf: (opts) => ipcRenderer.invoke('print-pdf', opts),
  setTitle: (t) => ipcRenderer.invoke('set-title', t),
  confirm: (opts) => ipcRenderer.invoke('confirm', opts),
  initialFile: () => ipcRenderer.invoke('initial-file'),
  libLoad: () => ipcRenderer.invoke('lib-load'),
  libSave: (json) => ipcRenderer.invoke('lib-save', json),
  openLum: (opts) => ipcRenderer.invoke('open-lum', opts),
  readLumPaths: (paths) => ipcRenderer.invoke('read-lum-paths', paths),
  watchDownloads: (on) => ipcRenderer.invoke('watch-downloads', on),
  onLumArrived: (cb) => ipcRenderer.on('lum-arrived', (_e, files) => cb(files)),
  pathOf: (file) => { try { return webUtils.getPathForFile(file); } catch { return ''; } },
  onOpenPath: (cb) => ipcRenderer.on('open-path', (_e, p) => cb(p)),
});
