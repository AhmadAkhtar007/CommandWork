const { contextBridge, ipcRenderer, webUtils } = require('electron');

contextBridge.exposeInMainWorld('commandwork', {
  browser: (payload) => ipcRenderer.invoke('commandwork:browser', payload),
  onBrowser: (receive) => { const listener = (_event, data) => receive(data); ipcRenderer.on('commandwork:browser-state', listener); return () => ipcRenderer.removeListener('commandwork:browser-state', listener); },
  files: (payload) => ipcRenderer.invoke('commandwork:files', payload),
  request: (action, payload) => ipcRenderer.invoke('commandwork:dispatch', action, payload),
  onEvent: (receive) => {
    ipcRenderer.on('commandwork:event', (_event, data) => receive(data));
  },
  dictation: (action, language) => ipcRenderer.invoke('commandwork:dictation', action, language),
  onDictation: (receive) => {
    const listener = (_event, data) => receive(data);
    ipcRenderer.on('commandwork:dictation-event', listener);
    return () => ipcRenderer.removeListener('commandwork:dictation-event', listener);
  },
  chooseAttachments: () => ipcRenderer.invoke('commandwork:attachments', 'pick'),
  attachmentPath: (file) => webUtils.getPathForFile(file),
  stageAttachments: (paths, cwd) => ipcRenderer.invoke('commandwork:attachments', 'stage', { paths, cwd }),
  pickFolder: () => ipcRenderer.invoke('commandwork:pick-folder'),
  setPowerSave: (active) => ipcRenderer.invoke('commandwork:power-save', Boolean(active)),
});
