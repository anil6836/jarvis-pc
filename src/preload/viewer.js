'use strict';
// 🗂️ 3.2: the viewer window's small bridge (our viewer page only; the studio page and its sealed stage never get it —
// they are frames, and preloads run in the main frame alone). It can read the one thing this window shows, save a picture
// or a factory file into Jarvis PC's own files folder, keep his changes (3.3A) and send them to his phone, and go full
// screen. Nothing else.
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('jv', {
  item: () => ipcRenderer.invoke('viewer:item'),
  save: (name, data, enc) => ipcRenderer.invoke('viewer:save', String(name || ''), String(data || ''), enc === 'text' ? 'text' : 'b64'),
  showFile: (where) => ipcRenderer.invoke('viewer:showfile', String(where || '')),
  full: (on) => ipcRenderer.invoke('viewer:full', !!on),
  close: () => ipcRenderer.invoke('viewer:close'),
  pcbList: () => ipcRenderer.invoke('viewer:pcblist'),
  pcb: (key) => ipcRenderer.invoke('viewer:pcb', String(key || '')),
  screen: () => ipcRenderer.invoke('viewer:screen'),
  changed: (patch) => ipcRenderer.invoke('viewer:changed', patch && typeof patch === 'object' ? patch : {}),
  toPhone: () => ipcRenderer.invoke('viewer:tophone'),
  onState: (cb) => { ipcRenderer.on('viewer:state', (_e, s) => cb(s || {})); },
  onFull: (cb) => { ipcRenderer.on('viewer:full', (_e, on) => cb(!!on)); },
  onKey: (cb) => { ipcRenderer.on('viewer:key', (_e, k) => cb({ key: String(k && k.key || ''), down: !!(k && k.down) })); },
});
