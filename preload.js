// AllesOeffner - Preload-Bruecke
// Stellt dem Renderer eine schmale, sichere API zur Verfuegung (contextBridge).
// Kein direkter Node-Zugriff im Frontend - nur diese Funktionen.

const { contextBridge, ipcRenderer, webUtils } = require('electron');

contextBridge.exposeInMainWorld('api', {
  openDialog: () => ipcRenderer.invoke('dialog:open'),
  saveDialog: (opts) => ipcRenderer.invoke('dialog:save', opts),
  readFile: (filePath, encoding) => ipcRenderer.invoke('file:read', filePath, encoding),
  writeFile: (args) => ipcRenderer.invoke('file:write', args),
  formatCode: (args) => ipcRenderer.invoke('code:format', args),
  exportAs: (args) => ipcRenderer.invoke('export:as', args),
  zipExtract: (args) => ipcRenderer.invoke('zip:extract', args),
  appInfo: () => ipcRenderer.invoke('app:info'),
  checkUpdate: () => ipcRenderer.invoke('app:checkUpdate'),
  downloadUpdate: () => ipcRenderer.invoke('app:downloadUpdate'),
  onOpenFile: (callback) => ipcRenderer.on('open-file', (_e, p) => callback(p)),
  onUpdateAvailable: (callback) => ipcRenderer.on('update-available', (_e, v) => callback(v)),
  // Liefert den echten Dateipfad einer per Drag-and-Drop fallengelassenen Datei.
  getPathForFile: (file) => {
    try { return webUtils.getPathForFile(file); } catch (e) { return null; }
  },
  // Menue-Aktionen aus dem Hauptprozess empfangen.
  onMenu: (callback) => ipcRenderer.on('menu', (_e, action) => callback(action))
});
