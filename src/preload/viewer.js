'use strict';
// 🗂️ 3.2: the viewer window's small bridge (our viewer page only; the studio page and its sealed stage never get it —
// they are frames, and preloads run in the main frame alone). It can read the one thing this window shows, save a picture
// or a factory file into Jarvis PC's own files folder, keep his changes (3.3A) and send them to his phone, and go full
// screen. 🎨 3.3C: ask Jarvis PC for this studio's AI (the cost first, his tap) — the keys never come here; for a 3D model /
// a game, pass the stage's "ok / err / tested" back to Jarvis PC. Nothing else.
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
  aiQuote: (kind, words, chars) => ipcRenderer.invoke('viewer:aiquote', String(kind || ''), String(words || ''), Number(chars) || 0),
  aiAsk: (kind, words, design) => ipcRenderer.invoke('viewer:aiask', String(kind || ''), String(words || ''), typeof design === 'string' ? design : null),
  labQuote: (words, board) => ipcRenderer.invoke('viewer:labquote', String(words || ''), board && typeof board === 'object' ? board : null),
  labAsk: (words, board) => ipcRenderer.invoke('viewer:labask', String(words || ''), board && typeof board === 'object' ? board : null),
  aiStop: () => ipcRenderer.invoke('viewer:aistop'),
  aiModels: (kind, words, chars) => ipcRenderer.invoke('viewer:aimodels', String(kind || ''), String(words || ''), Number(chars) || 0),
  setModel: (id) => ipcRenderer.invoke('viewer:setmodel', String(id || '')),
  onAi: (cb) => { ipcRenderer.on('viewer:ai', (_e, m) => cb(m && typeof m === 'object' ? m : {})); },
  // 🎨 3.3C (C2 + C3): 🛠️ 3D / 🎮 game AI — the stage's own answers go back to Jarvis PC (it never runs the AI's code itself)
  bQuote: (words, mode) => ipcRenderer.invoke('viewer:bquote', String(words || ''), String(mode || '')),
  bAsk: (words, picked, mode) => ipcRenderer.invoke('viewer:bask', String(words || ''), picked && typeof picked === 'object' ? { id: String(picked.id || ''), name: String(picked.name || '') } : null, String(mode || '')),
  bFix: (hint) => ipcRenderer.invoke('viewer:bfix', hint && typeof hint === 'object' ? { id: String(hint.id || ''), msg: String(hint.msg || '') } : null),
  bUndo: () => ipcRenderer.invoke('viewer:bundo'),
  stageSaid: (m) => ipcRenderer.invoke('viewer:stagesaid', m && typeof m === 'object' ? { t: String(m.t || ''), id: String(m.id || ''), msg: String(m.msg || ''), state: String(m.state || '') } : null),
  stageReady: () => ipcRenderer.invoke('viewer:stageready'),
  thumb: (b64) => ipcRenderer.invoke('viewer:thumb', String(b64 || '')),
});
