'use strict';
// The only door between the window and the main process. Keys never come through here.
const { contextBridge, ipcRenderer } = require('electron');

const inv = (name, ...a) => ipcRenderer.invoke(name, ...a);

contextBridge.exposeInMainWorld('jarvis', {
  state: () => inv('state'),
  saveSettings: (partial) => inv('settings:save', partial),
  setKey: (provider, key) => inv('key:set', provider, key),
  models: (provider, kind) => inv('models', provider, kind),
  voices: (provider, model) => inv('voices', provider, model),
  ask: (text, via) => inv('ask', text, via),
  hear: (wav) => inv('hear', wav),
  speak: (text, id) => inv('speak', text, id),
  stopSpeak: (id) => inv('speak:stop', id),
  history: () => inv('chat:history'),
  clearChat: () => inv('chat:clear'),
  link: {
    pair: () => inv('link:new'),
    qr: () => inv('link:qr'),
    unpair: () => inv('link:unpair'),
    status: () => inv('link:status'),
  },
  confirm: (id, yes) => inv('confirm:answer', id, yes),
  quickList: () => inv('quick:list'),
  notes: { view: () => inv('notes:view'), edit: (list, op, f) => inv('notes:edit', list, op, f), sync: () => inv('notes:sync') },
  studio: { list: () => inv('studio:list'), open: (id) => inv('studio:open', id), remove: (id) => inv('studio:remove', id),
    make: (kind) => inv('studio:new', kind), showpieces: () => inv('studio:showpieces'), toPhone: (id) => inv('studio:tophone', id),
    money: () => inv('studio:money'), askPhone: () => inv('studio:ask'), models: (which) => inv('studio:models', which) },
  modelTest: { plan: () => inv('modeltest:plan'), run: () => inv('modeltest:run'), stop: () => inv('modeltest:stop') },
  openFound: (n) => inv('files:open', n),
  cancelPower: () => inv('power:cancel'),
  open: (what) => inv('open', what),
  checkUpdate: () => inv('update:check'),
  log: (level, msg) => ipcRenderer.send('log', level, String(msg).slice(0, 500)),
  hide: () => ipcRenderer.send('win:hide'),
  on: (fn) => {
    const h = (_e, m) => fn(m);
    ipcRenderer.on('ev', h);
    return () => ipcRenderer.removeListener('ev', h);
  },
});
