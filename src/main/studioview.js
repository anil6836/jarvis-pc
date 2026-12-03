'use strict';
// 🗂️ 3.2: the viewer windows — one per thing he opens from the phone. Each runs our viewer page (jstudio://host/viewer.html)
// around the phone's own studio page (jstudio://workshop | games | circuit | pcb), in its own in-memory session with NO
// network: every http / https / ws / file request is cancelled, no permissions (camera, mic, …), no downloads, no new
// windows, no frame may go anywhere but the studio pages themselves. The AI-written code of a 3D model or a game still runs
// only inside the stage's sandboxed frame (the phone's harness), exactly as on the phone; only our viewer page gets the small
// bridge (preload/viewer.js). Saved pictures and factory files go to Jarvis PC's own "files" folder on D:.
// 🎨 3.3C: a PCB / circuit window may ask Jarvis PC for its studio AI (studiojobs.js): the page never sees a key, never
// reaches the network itself — Jarvis PC makes the one request to his chosen company and hands the answer back. A 3D / game
// window too (studiobuild.js): Jarvis PC sends each part the AI writes to the window's sealed stage through its page, and the
// stage's own answer comes back the same way; a stage that never answers (an endless loop) is stopped and started again.
const path = require('node:path');
const { studioFile, typeOf } = require('./studio');

const BLOCK = ['http://*/*', 'https://*/*', 'ws://*/*', 'wss://*/*', 'file://*/*', 'ftp://*/*'];
const SAVE_MAX = 40 * 1024 * 1024;
const B64 = /^[A-Za-z0-9+/]+={0,2}$/;
const FOLDER = { '3d': '3D', game: 'Games', lab: 'Circuits', pcb: 'PCB' };
const MODEL_ID = /^[A-Za-z0-9][A-Za-z0-9._:\/-]{0,79}$/;

/** What a viewer shows: '3d' | 'game' | 'lab' | 'pcb' (a showpiece is '3d'). */
function kindOf(v) { const k = v.fresh || String(v.id || '').split('-')[0]; return k === 'sp' ? '3d' : k; }

/** A safe Windows file name for a picture / factory file, or null. Pure. */
function safeFile(name) {
  const ext = path.extname(String(name || '')).toLowerCase();
  if (!['.png', '.zip', '.csv'].includes(ext)) return null;
  let base = String(name).slice(0, -ext.length).replace(/[\\/:*?"<>|\u0000-\u001f]+/g, ' ').replace(/\s+/g, ' ').replace(/^[.\s]+|[.\s]+$/g, '').slice(0, 80);
  if (!base) base = 'jarvis';
  if (/^(con|prn|aux|nul|com\d|lpt\d)$/i.test(base)) base = '_' + base;
  return { base, ext };
}

/** May a frame inside a viewer load this address? Only the studio pages themselves. Pure. */
function frameOk(url) {
  let u;
  try { u = new URL(url); } catch { return false; }
  if (u.protocol !== 'jstudio:') return false;
  const f = studioFile(u.host, decodeURIComponent(u.pathname));
  return !!f && f.endsWith('.html') && u.host !== 'host';
}

class Viewers {
  /** d: { electron: { BrowserWindow, session, ipcMain, shell, screen, dialog }, studio, log, studiosDir, preload, icon, saveDir, fsp, packaged,
   *      paired(), ai (StudioJobs), builds (Builds: 3D / game AI), setStudioModel(which, id), kill(pid) } */
  constructor(d) { this.d = d; this.wins = new Map(); this.saved = new Set(); this.ses = null; }

  setup() {
    const ses = this.ses = this.d.electron.session.fromPartition('jarvis-studio');   // (no "persist:": in memory only)
    ses.protocol.handle('jstudio', (req) => this.serve(req));
    let told = false;
    ses.webRequest.onBeforeRequest({ urls: BLOCK }, (_det, cb) => {
      if (!told) { told = true; this.d.log.warn('studio: a page asked for the network (blocked; viewers have none)'); }
      cb({ cancel: true });
    });
    ses.setPermissionRequestHandler((_wc, _perm, cb) => cb(false));
    ses.setPermissionCheckHandler(() => false);
    ses.on('will-download', (e) => e.preventDefault());
    this.ipc();
  }

  async serve(req) {
    let u;
    try { u = new URL(req.url); } catch { return new Response('', { status: 400 }); }
    const rel = studioFile(u.host, decodeURIComponent(u.pathname));
    if (!rel) return new Response('blocked', { status: 403 });
    try {
      const body = await this.d.fsp.readFile(path.join(this.d.studiosDir, rel));
      // (the sealed stage has no origin of its own: it may still read these files, as on the phone)
      return new Response(body, { headers: { 'Content-Type': typeOf(rel), 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', 'Access-Control-Allow-Origin': '*' } });
    } catch { return new Response('not found', { status: 404 }); }
  }

  /** Opens (or brings to the front) the viewer for one thing on the laptop shelf (or a 🏆 showpiece: "sp-…"). */
  async open(id) {
    for (const v of this.wins.values()) if (v.id === id && !v.win.isDestroyed()) { if (v.win.isMinimized()) v.win.restore(); v.win.show(); v.win.focus(); return true; }
    if (!(await this.d.studio.get(id))) return false;
    return this.make(id, null);
  }

  /** 3.3A: 🔌 a new PCB — the PCB studio's own start page (ready boards, ₹0); a design he opens or makes becomes a laptop record. */
  openNewPcb() { return this.make(null, 'pcb'); }

  /** 🎨 3.3C: an empty 🛠️ 3D / 🎮 game window with its AI box; what the AI makes there becomes a laptop record. */
  openNew(kind) { return kind === '3d' || kind === 'game' ? this.make(null, kind) : kind === 'pcb' ? this.openNewPcb() : false; }

  /** (studiobuild.js) the window now shows this laptop record. */
  bind(wcId, id) {
    const v = this.wins.get(wcId);
    if (!v || v.win.isDestroyed()) return;
    v.id = id;
    this.notify(this.d.studio.list());
  }

  /**
   * (studiobuild.js) A 3D / game stage that does not answer (an endless loop in the AI's code): its frame's own process is
   * stopped (never the viewer page's, never Jarvis PC's), and the page starts a fresh stage and asks what to put on it. If the
   * stage shares the page's process, the whole window starts again (the page asks the same on its way back).
   */
  async restartStage(wcId) {
    const v = this.wins.get(wcId);
    if (!v || v.win.isDestroyed()) return false;
    const wc = v.win.webContents;
    let killed = 0, shared = false;
    try {
      const main = wc.mainFrame, mainPid = main.osProcessId;
      for (const f of main.framesInSubtree) {
        if (f === main || !/^jstudio:\/\/(workshop|games)\//.test(String(f.url || ''))) continue;
        const pid = f.osProcessId;
        if (!pid || pid === process.pid) continue;
        if (pid === mainPid) { shared = true; continue; }
        try { (this.d.kill || process.kill)(pid); killed++; } catch (e) { this.d.log.warn('studio: could not stop a stage (' + e.message + ')'); }
      }
    } catch (e) { this.d.log.warn('studio: stage frames ' + e.message); }
    if (killed) { await new Promise((r) => setTimeout(r, 400)); if (!wc.isDestroyed()) wc.send('viewer:ai', { t: 'restage' }); return true; }
    this.d.log.warn(`studio: no stage process of its own${shared ? ' (it shares the page\'s)' : ''}: the window starts again`);
    try { wc.forcefullyCrashRenderer(); } catch { /* */ }
    setTimeout(() => { if (!wc.isDestroyed()) wc.reload(); }, 1500);   // (its frames' processes go first: the page comes back with fresh ones)
    return true;
  }

  /** The state of each open thing (sent to the phone? waiting?) to its window. */
  notify(list) {
    for (const v of this.wins.values()) {
      if (!v.id || v.win.isDestroyed()) continue;
      const r = (list || []).find((x) => x.id === v.id);
      if (r) v.win.webContents.send('viewer:state', { id: r.id, title: r.title, dirty: !!r.dirty, state: r.state || '', te: r.stateTe || '', origin: r.origin || '' });
    }
  }

  async make(id, freshKind) {
    const { BrowserWindow, screen } = this.d.electron;
    const wa = screen.getPrimaryDisplay().workArea;
    const win = new BrowserWindow({
      width: Math.min(1440, Math.round(wa.width * 0.9)), height: Math.min(920, Math.round(wa.height * 0.9)), minWidth: 760, minHeight: 520,
      backgroundColor: '#07080b', title: 'Jarvis PC', icon: this.d.icon, show: false, autoHideMenuBar: true,
      webPreferences: {
        session: this.ses, preload: this.d.preload, sandbox: true, contextIsolation: true, nodeIntegration: false,
        nodeIntegrationInSubFrames: false, spellcheck: false, webSecurity: true, devTools: !this.d.packaged,
      },
    });
    win.removeMenu();
    const wc = win.webContents, wcId = wc.id;
    this.wins.set(wcId, { id, win, fresh: freshKind });
    wc.setWindowOpenHandler(() => ({ action: 'deny' }));
    wc.on('will-navigate', (e) => e.preventDefault());
    wc.on('will-frame-navigate', (e) => {
      if (e.isMainFrame || frameOk(e.url)) return;
      e.preventDefault();
      this.d.log.warn('studio: a frame tried to go somewhere else (stopped)');
    });
    wc.on('before-input-event', (e, input) => {   // (the studio frame has the keys while he plays: Jarvis PC passes the arrows on)
      if (input.type !== 'keyDown' && input.type !== 'keyUp') return;
      if (input.type === 'keyDown' && (input.key === 'F11' || (input.key === 'Escape' && win.isFullScreen()))) {
        win.setFullScreen(input.key === 'F11' ? !win.isFullScreen() : false);
        e.preventDefault();
        return;
      }
      if (/^Arrow(Left|Right|Up|Down)$/.test(input.key)) wc.send('viewer:key', { key: input.key, down: input.type === 'keyDown' });
    });
    win.on('enter-full-screen', () => { if (!wc.isDestroyed()) wc.send('viewer:full', true); });
    win.on('leave-full-screen', () => { if (!wc.isDestroyed()) wc.send('viewer:full', false); });
    wc.on('render-process-gone', (_e, det) => this.d.log.warn('studio: a viewer page stopped: ' + (det && det.reason)));
    win.on('close', (e) => {   // 3.3A: what he changed here goes to the phone when the window closes
      if (this.d.ai && this.d.ai.busy(wcId) && !win.forceClose) {   // 🎨 an AI job still running: asked first (what it used still costs)
        e.preventDefault();
        const r = this.d.electron.dialog.showMessageBoxSync(win, { type: 'question', buttons: ['ఉండు', 'మూసేయి'], defaultId: 0, cancelId: 0, title: 'Jarvis PC',
          message: 'AI తయారీ ఇంకా నడుస్తోంది', detail: 'మూసేస్తే అది ఆగిపోతుంది (ఇప్పటిదాకా అయిన ఖర్చు పడుతుంది). మూసేయాలా?' });
        if (r === 1) { this.d.ai.stop(wcId); win.forceClose = true; setTimeout(() => { if (!win.isDestroyed()) win.close(); }, 50); }
        return;
      }
      const v = this.wins.get(wcId);
      const r = v && v.id && this.d.studio.rec(v.id);
      if (r && r.dirty && ['lab', 'pcb', '3d', 'game'].includes(r.kind) && this.d.paired()) {
        this.d.studio.toPhone(v.id).then((x) => this.d.log.info(`studio: ${v.id} to the phone on close (${x.ok ? 'sent' : x.te})`)).catch(() => {});
      }
    });
    win.on('closed', () => { this.wins.delete(wcId); if (this.d.builds) this.d.builds.forget(wcId); });
    win.once('ready-to-show', () => { win.show(); win.focus(); });
    await win.loadURL('jstudio://host/viewer.html');
    this.d.log.info(`studio: opened ${id || 'a new ' + freshKind} on the laptop`);
    return true;
  }

  ipc() {
    const { ipcMain, shell, screen } = this.d.electron;
    const who = (e) => {
      const v = this.wins.get(e.sender.id);
      const f = e.senderFrame;
      return v && f && !f.parent && typeof f.url === 'string' && f.url.startsWith('jstudio://host/') ? v : null;
    };
    const on = (name, fn) => ipcMain.handle(name, async (e, ...a) => {
      const v = who(e);
      if (!v) throw new Error('not allowed');
      return fn(v, ...a);
    });
    on('viewer:item', async (v) => {
      if (!v.id && v.fresh === 'pcb') return { id: '', kind: 'pcb', title: 'కొత్త PCB', fresh: true, item: null };
      if (!v.id && (v.fresh === '3d' || v.fresh === 'game')) return { id: '', kind: v.fresh, title: v.fresh === '3d' ? 'కొత్త 3D బొమ్మ' : 'కొత్త ఆట', fresh: true, origin: 'laptop', item: null };
      const r = await this.d.studio.get(v.id);
      return r ? { ...r, ...(this.d.studio.rec(v.id) || {}), item: r.item } : null;
    });
    on('viewer:changed', async (v, patch) => {   // 3.3A: kept on the laptop at once; to the phone on 📱 or when the window closes
      const id = await this.d.studio.update(v.id || '', patch && typeof patch === 'object' ? patch : {});
      v.id = id;
      const r = this.d.studio.rec(id);
      return r ? { id, title: r.title, dirty: !!r.dirty, state: r.state || '', te: r.stateTe || '', origin: r.origin || '' } : { id };
    });
    on('viewer:tophone', (v) => (v.id ? this.d.studio.toPhone(v.id) : { ok: false, te: 'ముందు ఏదైనా బోర్డ్ తెరవండి.' }));
    on('viewer:save', (v, name, data, enc) => this.save(v, String(name || ''), String(data || ''), enc === 'text' ? 'text' : 'b64'));
    on('viewer:showfile', (_v, where) => { if (this.saved.has(where)) shell.showItemInFolder(where); return true; });
    on('viewer:full', (v, onOff) => { v.win.setFullScreen(!!onOff); return true; });
    on('viewer:close', (v) => { v.win.close(); return true; });
    on('viewer:pcblist', () => this.d.studio.pcbList());
    on('viewer:pcb', async (v, key) => {   // (the PCB page's own list: "తెరువు" — this window now shows that board)
      if (!/^[A-Za-z0-9_-]{1,48}$/.test(String(key))) return null;
      const r = await this.d.studio.get('pcb-' + key);
      if (r && r.item) { v.id = 'pcb-' + key; this.notify(this.d.studio.list()); }
      return r && r.item ? r.item.design : null;
    });
    // 🎨 3.3C: the studio AI for this window (🔌 PCB / ⚡ circuit lab / 🛠️ 3D / 🎮 games); events come back as 'viewer:ai'
    const STUDIO = { pcb: 'pcb', lab: 'lab', '3d': 'workshop', game: 'game' };
    const showpiece = (v) => String(v.id || '').startsWith('sp-');
    const studioOf = (v) => (showpiece(v) ? null : STUDIO[kindOf(v)] || null);
    const evTo = (v) => (m) => { if (!v.win.isDestroyed()) v.win.webContents.send('viewer:ai', m); };
    on('viewer:aiquote', (v, kind, words, chars) => {
      const w = studioOf(v);
      if (w !== 'pcb') return { kind, ok: false, why: 'ఇక్కడ AI లేదు.' };
      return this.d.ai.quote(w, String(kind || 'new'), String(words || '').slice(0, 3000), Math.max(0, Number(chars) | 0));
    });
    on('viewer:aiask', (v, kind, words, design) => {
      if (studioOf(v) !== 'pcb') return false;
      this.d.ai.pcb(v.win.webContents.id, String(kind || ''), String(words || ''), typeof design === 'string' ? design : null, evTo(v))
        .catch((e) => { this.d.log.warn('studio AI: ' + e.message); evTo(v)({ t: 'aidone', kind, ok: false, fail: 'పని కాలేదు: ' + e.message, cost: '₹0', voice: false }); });
      return true;
    });
    on('viewer:labquote', (v, words, board) => (studioOf(v) === 'lab' ? this.d.ai.labQuote(String(words || '').slice(0, 3000), board && typeof board === 'object' ? board : null) : null));
    on('viewer:labask', (v, words, board) => {
      if (studioOf(v) !== 'lab') return false;
      this.d.ai.lab(v.win.webContents.id, String(words || ''), board && typeof board === 'object' ? board : null, evTo(v))
        .catch((e) => { this.d.log.warn('studio AI: ' + e.message); evTo(v)({ t: 'labdone', ok: false, fail: 'పని కాలేదు: ' + e.message, cost: '₹0' }); });
      return true;
    });
    on('viewer:aistop', (v) => this.d.ai.stop(v.win.webContents.id));
    on('viewer:aimodels', (v, kind, words, chars) => {
      const w = studioOf(v);
      return w ? this.d.ai.models(w, String(kind || 'new'), String(words || '').slice(0, 3000), Math.max(0, Number(chars) | 0)) : { list: [], notes: [] };
    });
    on('viewer:setmodel', (v, id) => {   // (his pick in the 🔁 list: this studio's own box; the workshop's stays as it was)
      const w = studioOf(v), m = String(id || '').trim();
      if (!w || !MODEL_ID.test(m)) return { ok: false };
      this.d.setStudioModel(w, m);
      if (w === 'workshop') return { ok: true, te: `✓ 🛠️ వర్క్‌షాప్ AI: ${m} (మిగతా స్టూడియోలకు సొంత AI లేకపోతే అవీ ఇదే వాడతాయి)` };
      return { ok: true, te: `✓ ${{ pcb: '🔌 PCB స్టూడియో', lab: '⚡ సర్క్యూట్ ల్యాబ్', game: '🎮 గేమ్ స్టూడియో' }[w]} AI: ${m} (వర్క్‌షాప్ AI మారలేదు)` };
    });
    // 🎨 3.3C (C2 + C3): 🛠️ 3D / 🎮 game AI — the cost first, his tap; the stage's answers come back through the page
    const build = (v) => { const k = kindOf(v); return (k === '3d' || k === 'game') && !showpiece(v) ? k : null; };
    const recOf = (v) => (v.id && this.d.studio.rec(v.id) ? v.id : '');
    on('viewer:bquote', (v, words, mode) => {
      const k = build(v);
      if (!k) return { ok: false, why: showpiece(v) ? '🏆 షోపీస్‌లు చూడటానికి మాత్రమే.' : 'ఇక్కడ AI లేదు.' };
      return this.d.builds.quote(v.win.webContents.id, k, recOf(v), String(words || '').slice(0, 1500), String(mode || ''));
    });
    on('viewer:bask', (v, words, picked, mode) => {
      const k = build(v);
      if (!k) return { fail: '🏆 షోపీస్‌లు చూడటానికి మాత్రమే.' };
      const p = picked && typeof picked === 'object' && typeof picked.id === 'string' ? { id: picked.id.slice(0, 48), name: String(picked.name || '').slice(0, 60) } : null;
      const w = String(words || '').slice(0, 3000);
      return k === 'game' ? this.d.builds.askGame(v.win.webContents.id, recOf(v), w, evTo(v))
        : this.d.builds.ask3d(v.win.webContents.id, recOf(v), w, p, String(mode || ''), evTo(v));
    });
    on('viewer:bfix', (v, hint) => {
      if (build(v) !== 'game') return { fail: '' };
      const h = hint && typeof hint === 'object' && typeof hint.id === 'string' ? { id: hint.id.slice(0, 48), msg: String(hint.msg || '').slice(0, 400) } : null;
      return this.d.builds.fix(v.win.webContents.id, recOf(v), h, evTo(v));
    });
    on('viewer:bundo', (v) => (build(v) === '3d' ? this.d.builds.undo3d(v.win.webContents.id, evTo(v)) : { ok: false, te: '' }));
    on('viewer:stagesaid', (v, m) => {
      const k = build(v);
      if (k && m && typeof m === 'object') this.d.builds.fromStage(v.win.webContents.id, m, k, recOf(v)).catch(() => {});
      return true;
    });
    on('viewer:stageready', (v) => (build(v) ? this.d.builds.stageReady(v.win.webContents.id) : null));
    on('viewer:thumb', (v, b64) => (build(v) && v.id && typeof b64 === 'string' ? this.d.studio.setThumb(v.id, b64) : false));
    on('viewer:screen', (v) => {
      const k = (screen.getDisplayMatching(v.win.getBounds()) || {}).scaleFactor || 1;
      return { xdpi: 96 * k, ydpi: 96 * k, density: k, k: 1 };
    });
  }

  /** A picture or a factory file the page made: into files\<kind>, never over an older one. */
  async save(v, name, data, enc) {
    const n = safeFile(name);
    if (!n) return { ok: false, te: 'ఈ రకం ఫైల్ సేవ్ చేయను' };
    let buf = null;
    if (enc === 'text') buf = Buffer.from(data, 'utf8');
    else if (data.length <= SAVE_MAX * 1.4 && B64.test(data)) buf = Buffer.from(data, 'base64');
    if (!buf || !buf.length || buf.length > SAVE_MAX) return { ok: false, te: 'ఫైల్ సరిగ్గా లేదు' };
    if (n.ext === '.png' && !(buf[0] === 0x89 && buf.slice(1, 4).toString() === 'PNG')) return { ok: false, te: 'ఫోటో సరిగ్గా లేదు' };
    if (n.ext === '.zip' && !(buf[0] === 0x50 && buf[1] === 0x4b)) return { ok: false, te: 'zip సరిగ్గా లేదు' };
    const dir = path.join(this.d.saveDir, FOLDER[kindOf(v)] || 'Other');
    await this.d.fsp.mkdir(dir, { recursive: true });
    let f = path.join(dir, n.base + n.ext);
    for (let i = 2; i < 200; i++) {
      try { await this.d.fsp.access(f); } catch { break; }
      f = path.join(dir, `${n.base} (${i})${n.ext}`);
    }
    await this.d.fsp.writeFile(f, buf);
    this.saved.add(f);
    this.d.log.info(`studio: saved ${path.basename(f)} (${Math.round(buf.length / 1024)} KB)`);
    return { ok: true, where: f };
  }
}

module.exports = { Viewers, safeFile, frameOk, kindOf };
