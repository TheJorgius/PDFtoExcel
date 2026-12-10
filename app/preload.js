'use strict';

const { contextBridge, ipcRenderer, webUtils } = require('electron');

const listeners = {
  progress: new Set(),
  addFiles: new Set(),
  chooseFolder: new Set(),
};

function subscribe(channel, callback) {
  if (typeof callback !== 'function') return () => {};
  listeners[channel].add(callback);
  return () => listeners[channel].delete(callback);
}

for (const [channel, handlers] of Object.entries(listeners)) {
  const eventName = channel === 'progress' ? 'convert:progress'
    : channel === 'addFiles' ? 'app:add-files'
      : 'app:choose-folder';

  ipcRenderer.on(eventName, (_event, data) => {
    for (const handler of handlers) {
      try {
        handler(data);
      } catch (error) {
        console.error('Error en listener de renderer:', error);
      }
    }
  });
}

contextBridge.exposeInMainWorld('api', {
  openPdfs: () => ipcRenderer.invoke('dialog:open-pdfs'),
  chooseFolder: () => ipcRenderer.invoke('dialog:choose-folder'),
  inspectFiles: (paths) => ipcRenderer.invoke('files:inspect', paths),
  convert: (options) => ipcRenderer.invoke('convert:run', options),
  openPath: (target) => ipcRenderer.invoke('shell:open-path', target),
  showItemInFolder: (target) => ipcRenderer.invoke('shell:show-item', target),
  pathForFile: (file) => {
    if (!file) return '';
    try {
      if (webUtils && typeof webUtils.getPathForFile === 'function') {
        const filePath = webUtils.getPathForFile(file);
        if (filePath) return filePath;
      }
    } catch {
      // Electron antiguo o archivo sintético: se intenta la propiedad path.
    }
    return typeof file.path === 'string' ? file.path : '';
  },
  onProgress: (callback) => subscribe('progress', callback),
  onAddFiles: (callback) => subscribe('addFiles', callback),
  onChooseFolder: (callback) => subscribe('chooseFolder', callback),
});
