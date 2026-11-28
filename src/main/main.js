'use strict';
// Jarvis PC — main process. Window, tray, hotkey, settings, AI calls, phone link.
const { app, BrowserWindow, Tray, Menu, ipcMain, protocol, net, safeStorage, shell, globalShortcut, nativeImage, session, Notification } = require('electron');
const path = require('node:path');
const fs = require('node:fs');
const { dataDirFor } = require('./paths');

// ---- data folder first (before anything touches app.getPath('userData')) ----
const DATA = dataDirFor(process.execPath, process.platform, app.getPath('appData'));
app.setPath('userData', DATA);                      // Chromium storage (also the wake-word model cache) stays on D:
app.setPath('crashDumps', path.join(DATA, 'crashes'));

const { Log } = require('./log');
const log = new Log(path.join(DATA, 'logs'));
const { Store, readJson, writeAtomic } = require('./store');
const ai = require('./ai');
const { Link } = require('./link');
const update = require('./update');

const ROOT = path.join(__dirname, '..', '..');      // app root (inside app.asar when installed)
const RENDERER = path.join(__dirname, '..', 'renderer');
const MODELS = app.isPackaged ? path.join(process.resourcesPath, 'models') : path.join(ROOT, 'build', 'models');
const ASSETS = path.join(__dirname, '..', 'assets');
const VERSION = app.getVersion();
const HOTKEY = 'Control+Alt+J';

// The "listening" tone and Jarvis's voice must play even when the answer comes from a wake word (no click).
app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required');

process.on('uncaughtException', (e) => log.error('uncaught', e));
process.on('unhandledRejection', (e) => log.error('unhandled', e));

protocol.registerSchemesAsPrivileged([{
  scheme: 'app',
  privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true, stream: true },
}]);

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  start();
}

function start() {
  let win = null, tray = null, quitting = false, toldTray = false, lastUpdate = null;
  const startHidden = process.argv.includes('--hidden');

  // Windows' own lock (DPAPI) through Electron's async safeStorage API.
  const crypt = {
    available: async () => { try { return await safeStorage.isAsyncEncryptionAvailable(); } catch { return false; } },
    encrypt: (s) => safeStorage.encryptStringAsync(s),
    decrypt: async (b) => { const r = await safeStorage.decryptStringAsync(b); return typeof r === 'string' ? r : r.result; },
  };
  let store = null, link = null;
  const CHAT_FILE = path.join(DATA, 'chat.json');
  let chat = [];   // [{role:'user'|'assistant', text, via, at}]

  const fetchFn = (url, opts) => net.fetch(url, opts);
  const send = (type, data) => { if (win && !win.isDestroyed()) win.webContents.send('ev', { type, data }); };
  const aiCtx = () => ({ settings: store.get(), key: (p) => store.key(p), fetch: fetchFn, log });

  app.on('second-instance', () => show());

  app.whenReady().then(async () => {
    app.setAppUserModelId('com.anil.jarvis.pc');
    log.info(`Jarvis PC ${VERSION} starting; data in ${DATA}; packaged=${app.isPackaged}`);
    store = new Store(DATA, crypt);
    if (!(await crypt.available())) log.error('Windows lock (safeStorage) not available: keys cannot be saved');
    chat = readJson(CHAT_FILE, []).slice(-60);

    link = new Link({
      fetch: fetchFn,
      secret: { get: () => store.getSecret(path.join(DATA, 'link.key.json'), 'k'), set: (v) => store.setSecret(path.join(DATA, 'link.key.json'), 'k', v) },   // async
      state: { read: () => readJson(path.join(DATA, 'link.json'), {}), write: (o) => writeAtomic(path.join(DATA, 'link.json'), JSON.stringify(o)) },
      log, version: VERSION,
      emit: (type, data) => {
        send(type, data);
        if (type === 'link-paired') notify(`✅ ఫోన్‌తో జత అయింది: ${data.phoneName}`);
        if (type === 'link-bye') notify('📱 ఫోన్ జత తీసేసింది.');
      },
    });
    await link.init();

    serveAppScheme();
    lockDownSession();
    createWindow();
    createTray();
    registerIpc();
    applyLogin(store.get());

    if (!globalShortcut.register(HOTKEY, () => { show(); send('listen-now', {}); })) log.warn(`hotkey ${HOTKEY} is taken by another app`);

    link.start();

    setTimeout(checkUpdate, 20e3);
    setInterval(checkUpdate, 24 * 3600e3);
  });

  app.on('before-quit', () => { quitting = true; });
  app.on('will-quit', () => { globalShortcut.unregisterAll(); if (link) link.stop(); log.info('Jarvis PC stopped'); });
  app.on('window-all-closed', () => { /* stays in the tray */ });

  // ---------- app:// ----------
  function serveAppScheme() {
    const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.png': 'image/png', '.svg': 'image/svg+xml', '.json': 'application/json', '.gz': 'application/gzip', '.wav': 'audio/wav', '.woff2': 'font/woff2' };
    let voskJs = null;
    try { voskJs = require.resolve('vosk-browser/dist/vosk.js'); } catch { log.warn('vosk-browser is not installed: the "Jarvis" wake word will be off'); }
    const inside = (base, rel) => { const p = path.normalize(path.join(base, rel)); return p.startsWith(base + path.sep) ? p : null; };
    protocol.handle('app', async (req) => {
      const u = new URL(req.url);
      if (u.host !== 'jarvis') return new Response('no', { status: 404 });
      const rel = decodeURIComponent(u.pathname).replace(/^\/+/, '') || 'index.html';
      let file = null;
      if (rel === 'vendor/vosk/vosk.js') file = voskJs;
      else if (rel.startsWith('models/')) file = inside(MODELS, rel.slice(7));
      else if (rel.startsWith('assets/')) file = inside(ASSETS, rel.slice(7));
      else file = inside(RENDERER, rel);
      try {
        if (!file) throw new Error('outside');
        const data = await fs.promises.readFile(file);
        return new Response(data, { headers: { 'Content-Type': TYPES[path.extname(file).toLowerCase()] || 'application/octet-stream', 'Cache-Control': 'no-store' } });
      } catch {
        return new Response('not found', { status: 404 });
      }
    });
  }

  function lockDownSession() {
    const ses = session.defaultSession;
    const ours = (url) => typeof url === 'string' && url.startsWith('app://jarvis/');
    ses.setPermissionRequestHandler((wc, perm, cb, details) => {
      const audioOnly = perm === 'media' && (details.mediaTypes || ['audio']).every((t) => t === 'audio');
      cb(audioOnly && ours(wc.getURL()));
    });
    ses.setPermissionCheckHandler((wc, perm) => perm === 'media' && wc && ours(wc.getURL()));
  }

  // ---------- window + tray ----------
  function iconPath(name) { return path.join(ASSETS, name); }

  function createWindow() {
    win = new BrowserWindow({
      width: 1180, height: 760, minWidth: 900, minHeight: 600,
      backgroundColor: '#040b14', title: 'Jarvis PC', show: false,
      icon: iconPath('icon.png'),
      titleBarStyle: 'hidden',
      titleBarOverlay: { color: '#06121f', symbolColor: '#8fe9ff', height: 40 },
      webPreferences: {
        preload: path.join(__dirname, '..', 'preload', 'preload.js'),
        contextIsolation: true, sandbox: true, nodeIntegration: false, spellcheck: false,
        backgroundThrottling: false,   // keeps the "Jarvis" ear working while the window is hidden
      },
    });
    win.removeMenu();
    win.webContents.on('will-navigate', (e) => e.preventDefault());
    win.webContents.setWindowOpenHandler(({ url }) => { openOutside(url); return { action: 'deny' }; });
    win.webContents.on('render-process-gone', (_e, d) => log.error('window process gone', d && d.reason));
    win.webContents.on('console-message', (e, lvl, msg) => {
      const level = e && e.level !== undefined ? e.level : lvl;     // Electron 45 gives one event object
      const message = e && e.message !== undefined ? e.message : msg;
      if ((level === 'warning' || level === 'error' || level >= 2) && !/ScriptProcessorNode is deprecated|^LOG \(VoskAPI/.test(message)) log.warn('page:', message);
    });
    win.on('close', (e) => {
      if (quitting) return;
      e.preventDefault(); win.hide();
      if (!toldTray && tray) {
        toldTray = true;
        try { tray.displayBalloon({ iconType: 'info', title: 'Jarvis PC', content: 'Jarvis ఇక్కడ tray లో పని చేస్తూనే ఉంటుంది. పూర్తిగా ఆపాలంటే tray icon → ⏻ ఆపు.' }); } catch { /* */ }
      }
    });
    win.once('ready-to-show', () => { if (!startHidden) win.show(); });
    win.loadURL('app://jarvis/index.html');
  }

  function show() { if (!win) return; if (win.isMinimized()) win.restore(); win.show(); win.focus(); }

  function createTray() {
    const img = nativeImage.createFromPath(iconPath('tray.png'));
    tray = new Tray(img.isEmpty() ? nativeImage.createFromPath(iconPath('icon.png')).resize({ width: 16, height: 16 }) : img);
    tray.setToolTip('Jarvis PC');
    const menu = () => Menu.buildFromTemplate([
      { label: '🪟 Jarvis చూపించు', click: show },
      { label: '🎙️ ఇప్పుడే విను (Ctrl+Alt+J)', click: () => { show(); send('listen-now', {}); } },
      { label: store && store.get().wake.on ? '🔇 "Jarvis" పిలుపు ఆపు' : '🔊 "Jarvis" పిలుపు మొదలుపెట్టు', click: () => { const s = store.get(); store.save({ wake: { ...s.wake, on: !s.wake.on } }); send('settings', store.get()); tray.setContextMenu(menu()); } },
      { label: '📱 ఫోన్ జత', click: () => { show(); send('open-sheet', 'pair'); } },
      { label: '⚙️ Settings', click: () => { show(); send('open-sheet', 'settings'); } },
      { type: 'separator' },
      { label: '⏻ ఆపు (Quit)', click: () => { quitting = true; app.quit(); } },
    ]);
    tray.setContextMenu(menu());
    tray.on('double-click', show);
    tray.on('click', show);
    tray.refreshMenu = () => tray.setContextMenu(menu());
  }

  function notify(body) {
    try { if (Notification.isSupported()) new Notification({ title: 'Jarvis PC', body, icon: iconPath('icon.png') }).show(); } catch { /* */ }
  }

  function applyLogin(s) {
    if (process.platform !== 'win32' || !app.isPackaged) return;
    try { app.setLoginItemSettings({ openAtLogin: !!s.startWithWindows, args: s.startHidden ? ['--hidden'] : [] }); } catch (e) { log.warn('login item', e.message); }
  }

  function openOutside(url) {
    if (/^https:\/\/(github\.com|platform\.openai\.com|aistudio\.google\.com|console\.anthropic\.com|venice\.ai|dashboard\.sarvam\.ai)(\/|$)/.test(url)) shell.openExternal(url);
    else log.warn('blocked opening a link outside the allowed list');
  }

  async function checkUpdate() {
    try {
      lastUpdate = await update.check(fetchFn, VERSION);
      log.info(`update check: latest ${lastUpdate.latest}, this ${VERSION}${lastUpdate.isNew ? ' → NEW' : ''}`);
      send('update', lastUpdate);
      if (lastUpdate.isNew) notify(`కొత్త వెర్షన్ v${lastUpdate.latest} వచ్చింది. మీరే install చేయాలి — Jarvis ఏదీ తనంతట తాను డౌన్‌లోడ్ చేయదు.`);
    } catch (e) { log.warn('update check failed:', e.message); }
    return lastUpdate;
  }

  function saveChat() { try { writeAtomic(CHAT_FILE, JSON.stringify(chat.slice(-60))); } catch (e) { log.warn('chat save', e.message); } }

  // ---------- IPC ----------
  function registerIpc() {
    const fromUs = (e) => e.senderFrame && typeof e.senderFrame.url === 'string' && e.senderFrame.url.startsWith('app://jarvis/');
    const handle = (name, fn) => ipcMain.handle(name, async (e, ...args) => {
      if (!fromUs(e)) throw new Error('not allowed');
      return fn(...args);
    });

    handle('state', async () => ({
      settings: store.get(), keys: store.keysHave(), version: VERSION, dataDir: DATA,
      link: link ? link.status() : { status: 'none' }, update: lastUpdate, lockOk: await crypt.available(),
      hotkey: 'Ctrl+Alt+J', voices: { openai: ai.OPENAI_VOICES, gemini: ai.GEMINI_VOICES },
    }));

    handle('settings:save', (partial) => {
      const s = store.save(partial || {});
      applyLogin(s);
      if (tray && tray.refreshMenu) tray.refreshMenu();
      log.info('settings saved', JSON.stringify({ brain: s.brain, ears: s.ears, voice: s.voice, wake: s.wake, city: !!s.city, startWithWindows: s.startWithWindows }));
      return s;
    });

    handle('key:set', async (provider, key) => {
      try { await store.setKey(provider, key); log.info(`key ${key ? 'saved' : 'removed'} for ${provider}`); return { ok: true, keys: store.keysHave() }; }
      catch (e) { log.warn(`key for ${provider} not saved: ${e.message}`); return { ok: false, error: e.message === 'key looks wrong' ? 'ఈ key సరిగ్గా లేనట్టుంది (ఖాళీలు ఉన్నాయా?)' : 'key సేవ్ కాలేదు: Windows lock అందుబాటులో లేదు' }; }
    });

    handle('models', async (provider, kind) => {
      try { return { ok: true, list: await ai.listModels(aiCtx(), provider, kind) }; }
      catch (e) { log.warn('models', provider, kind, e.message); return { ok: false, error: ai.teError(e, kind) }; }
    });
    handle('voices', (provider, model) => ai.voicesFor(provider, model));

    handle('ask', async (text, via) => {
      const q = String(text || '').trim().slice(0, 4000);
      if (!q) return { ok: false, error: 'ఖాళీ ప్రశ్న' };
      const past = chat.filter((m) => m.role === 'user' || m.role === 'assistant').map((m) => ({ role: m.role, text: m.text }));
      chat.push({ role: 'user', text: q, via: via || 'typed', at: Date.now() });
      const t0 = Date.now();
      try {
        const r = await ai.think(aiCtx(), past, q);
        const a = r.text || '…';
        chat.push({ role: 'assistant', text: a, at: Date.now() }); saveChat();
        log.info(`brain ${store.get().brain.provider}/${store.get().brain.model}: ${Date.now() - t0} ms${r.tools.length ? ' tools ' + r.tools.join(',') : ''}`);
        return { ok: true, text: a, ms: Date.now() - t0 };
      } catch (e) {
        chat.pop();
        log.warn('brain failed:', e.message);
        return { ok: false, error: ai.teError(e, 'brain') };
      }
    });

    handle('hear', async (wav) => {
      const t0 = Date.now();
      try {
        const text = await ai.hear(aiCtx(), Buffer.from(wav));
        log.info(`ears ${store.get().ears.provider}/${store.get().ears.model}: ${Date.now() - t0} ms, ${text ? text.length + ' letters' : 'nothing'}`);
        return { ok: true, text };
      } catch (e) {
        log.warn('ears failed:', e.message);
        return { ok: false, error: ai.teError(e, 'ears') };
      }
    });

    let stoppedUpTo = 0;   // answers with a number up to this were talked over
    handle('speak:stop', (sid) => { stoppedUpTo = Math.max(stoppedUpTo, Number(sid) || 0); return true; });
    handle('speak', async (text, sid) => {
      const id = Number(sid) || 0;   // the window's own number for this answer, so clips land in the right queue
      const t0 = Date.now();
      try {
        let first = true;
        const clips = await ai.speak(aiCtx(), text, (clip, i) => {
          if (first) { first = false; log.info(`voice first sound in ${Date.now() - t0} ms`); }
          send('clip', { id, i, mime: clip.mime, data: clip.data });
        }, () => id <= stoppedUpTo);
        if (id <= stoppedUpTo) log.info('voice: talked over, rest not fetched');
        return { ok: true, id, n: clips.length };
      } catch (e) {
        log.warn('voice failed:', e.message);
        return { ok: false, id, error: ai.teError(e, 'voice') };
      }
    });

    handle('chat:history', () => chat.slice(-60));
    handle('chat:clear', () => { chat = []; saveChat(); return true; });

    handle('link:new', async () => {
      try { return { qr: await link.newPairing(), status: link.status() }; }
      catch (e) { log.warn('link: new pairing failed: ' + e.message); return { error: 'QR తయారు కాలేదు: Windows lock అందుబాటులో లేదు (key దాచలేను).', status: link.status() }; }
    });
    handle('link:qr', () => ({ qr: link.currentQr(), status: link.status() }));
    handle('link:unpair', async () => { await link.unpair(); return link.status(); });
    handle('link:status', () => link.status());

    handle('open', (what) => {
      if (what === 'logs') shell.openPath(path.join(DATA, 'logs'));
      else if (what === 'data') shell.openPath(DATA);
      else if (what === 'release' && lastUpdate && lastUpdate.page) openOutside(lastUpdate.page);
      else if (typeof what === 'string' && what.startsWith('https://')) openOutside(what);
      return true;
    });
    handle('update:check', () => checkUpdate());

    ipcMain.on('log', (e, level, msg) => { if (fromUs(e)) (level === 'error' ? log.error : level === 'warn' ? log.warn : log.info).call(log, 'page:', String(msg).slice(0, 500)); });
    ipcMain.on('win:hide', (e) => { if (fromUs(e) && win) win.hide(); });
  }
}
