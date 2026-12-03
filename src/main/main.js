'use strict';
// Jarvis PC — main process. Window, tray, hotkey, settings, AI calls, phone link, running the laptop (phase 2).
const { app, BrowserWindow, Tray, Menu, ipcMain, protocol, net, safeStorage, shell, globalShortcut, nativeImage, session, Notification, desktopCapturer, screen, dialog } = require('electron');
const path = require('node:path');
const fs = require('node:fs');
const os = require('node:os');
const { execFile } = require('node:child_process');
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
const { WinHelper } = require('./winhelper');
const { Pc } = require('./pc');
const { Gate } = require('./confirm');
const { makeJobs, toolError } = require('./jobs');
const { Turns } = require('./turn');
const quick = require('./quick');
const modeltest = require('./modeltest');
const { Sync } = require('./sync');
const { Studio } = require('./studio');
const { Viewers } = require('./studioview');
const { Money } = require('./money');
const { StudioJobs } = require('./studiojobs');
const { Builds } = require('./studiobuild');

const ROOT = path.join(__dirname, '..', '..');      // app root (inside app.asar when installed)
const RENDERER = path.join(__dirname, '..', 'renderer');
const MODELS = app.isPackaged ? path.join(process.resourcesPath, 'models') : path.join(ROOT, 'build', 'models');
const ASSETS = path.join(__dirname, '..', 'assets');
const HELPER_PS = app.isPackaged ? path.join(process.resourcesPath, 'ps', 'helper.ps1') : path.join(ROOT, 'build', 'ps', 'helper.ps1');
const VERSION = app.getVersion();
const HOTKEY = 'Control+Alt+J';

// The "listening" tone and Jarvis's voice must play even when the answer comes from a wake word (no click).
app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required');
// Jarvis PC's own voice must never become Windows' "now playing" app: then the media keys and "పాట ఆపు"
// would reach Jarvis instead of YouTube. (Pause / play goes to the right app through Windows' sessions.)
app.commandLine.appendSwitch('disable-features', 'HardwareMediaKeyHandling,MediaSessionService');

process.on('uncaughtException', (e) => log.error('uncaught', e));
process.on('unhandledRejection', (e) => log.error('unhandled', e));

protocol.registerSchemesAsPrivileged([{
  scheme: 'app',
  privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true, stream: true },
}, {
  // 3.2: the phone's studio pages in the viewer windows (their own session, no network; studioview.js)
  scheme: 'jstudio',
  privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true },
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
  let store = null, link = null, helper = null, pc = null, jobs = null, turns = null, sync = null, studio = null, viewers = null, money = null, studioAi = null;
  const SYNC_FILE = path.join(DATA, 'sync.lock.json');   // 3.1: his notes / memories / missions / diary mirror, Windows-locked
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
    helper = new WinHelper({ script: HELPER_PS, log });
    pc = new Pc({ helper, openExternal: (u) => shell.openExternal(u), openPath: (p) => shell.openPath(p), showInFolder: (p) => shell.showItemInFolder(p), fetch: fetchFn, log, home: os.homedir(), fsp: fs.promises });
    jobs = makeJobs({ pc, doPower, lookScreen, gate, send, notify, settings: () => store.get(), log });
    sync = new Sync({
      load: async () => { const t = await store.getSecret(SYNC_FILE, 's'); return t ? JSON.parse(t) : null; },
      save: (o) => store.setSecret(SYNC_FILE, 's', JSON.stringify(o)),
      send: (k, f) => (link ? link.sendSafe(k, f) : Promise.resolve(false)),
      paired: () => !!link && link.status().status === 'paired',
      log, emit: (t, d) => send(t, d), flushDelay: 1500,
    });
    await sync.init();
    // 3.2: 🛠️ 3D / 🎮 games / ⚡ circuits / 🔌 PCBs from the phone's studio shelf, kept here and opened big
    studio = new Studio({
      dir: path.join(DATA, 'studio'), fs: fs.promises, log, now: () => Date.now(), emit: (t, d) => { send(t, d); if (t === 'studio' && viewers) viewers.notify(d); },
      open: (id) => (viewers ? viewers.open(id) : false),
      allowOpen: () => { const s = store.get(); return !s.pc || s.pc.allowPhone !== false; },
      // 3.3A: circuits / PCBs made or changed here go to the phone (link kind "put"; the phone answers "put_ok")
      send: (k, f) => (link ? link.sendSafe(k, f) : Promise.resolve(false)),
      paired: () => !!link && link.status().status === 'paired',
      showpieces: path.join(__dirname, '..', 'studios', 'showpieces'), newId: () => require('./linkcrypto').newId(),
    });
    await studio.init();
    // 🎨 3.3C: the studios' AI on the laptop (his own keys, his pick) — one monthly limit with the phone (money.js)
    money = new Money({
      dir: path.join(DATA, 'studio'), fs: fs.promises, log, now: () => Date.now(), newId: () => require('./linkcrypto').newId(),
      send: (k, f) => (link ? link.sendSafe(k, f) : Promise.resolve(false)),
      paired: () => !!link && link.status().status === 'paired',
      emit: (t, d) => send(t, d),
    });
    await money.init();
    studioAi = new StudioJobs({
      settings: () => store.get(), key: (p) => store.key(p), fetch: fetchFn, money, log, now: () => Date.now(),
      listModels: (prov) => ai.listModels(aiCtx(), prov, 'brain'),
    });
    // 🎨 3.3C (C2 + C3): 🛠️ 3D / 🎮 game AI — each part onto the window's sealed stage, the stage's own answer back
    const builds = new Builds({
      settings: () => store.get(), key: (p) => store.key(p), fetch: fetchFn, money, log, now: () => Date.now(), studio, jobs: studioAi,
      restartStage: (win) => viewers.restartStage(win), bind: (win, id) => viewers.bind(win, id),
    });
    viewers = new Viewers({
      electron: { BrowserWindow, session, ipcMain, shell, screen, dialog }, studio, log, fsp: fs.promises, packaged: app.isPackaged,
      paired: () => !!link && link.status().status === 'paired',
      ai: studioAi, builds, kill: (pid) => process.kill(pid),
      setStudioModel: (which, id) => { const s = store.save({ studio: { ...store.get().studio, [which]: id } }); log.info(`settings: studio AI ${which} = ${id || '(none)'}`); send('settings', s); return s; },
      studiosDir: path.join(__dirname, '..', 'studios'), preload: path.join(__dirname, '..', 'preload', 'viewer.js'),
      icon: iconPath('icon.png'), saveDir: path.join(path.dirname(DATA), 'files'),
    });
    viewers.setup();
    turns = new Turns({
      settings: () => store.get(), aiCtx, think: ai.think, jobs, gate, doPower, send, log,
      notes: { tool: (a, args) => sync.tool(a, args), context: () => sync.context() },
      chat: { all: () => chat, push: (m) => chat.push(m), drop: (m) => { const i = chat.lastIndexOf(m); if (i >= 0) chat.splice(i, 1); }, save: saveChat },
    });

    link = new Link({
      fetch: fetchFn,
      secret: { get: () => store.getSecret(path.join(DATA, 'link.key.json'), 'k'), set: (v) => store.setSecret(path.join(DATA, 'link.key.json'), 'k', v) },   // async
      state: { read: () => readJson(path.join(DATA, 'link.json'), {}), write: (o) => writeAtomic(path.join(DATA, 'link.json'), JSON.stringify(o)) },
      log, version: VERSION,
      onCommand: (m) => phoneCommand(m),
      onSync: (m) => sync.onSync(m),
      onPhoneHello: () => sync.request(true),
      onPhoneSeen: () => Promise.all([sync.onPhoneSeen(), studio.onPhoneSeen(), money.onPhoneSeen()]),
      onPutOk: (m) => studio.onPutOk(m),
      onMoney: (m) => money.onMoney(m),
      onForget: (why) => { money.forget().catch(() => {}); return sync.clear(why); },
      onShow: async (m, age) => {   // (kept but not opened — late, or his switch off: a small Windows note so he knows)
        const r = await studio.onShow(m, age);
        if (r.ok && !r.opened) notify('🗂️ ' + r.te);
        return r;
      },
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
    // 3.1: once a while after start, ask the phone what is new; waiting laptop changes are retried now and then.
    setTimeout(() => sync.request(false).catch((e) => log.warn('sync: ' + e.message)), 8e3);
    setTimeout(() => money.ask(false).catch((e) => log.warn('money: ' + e.message)), 10e3);   // 🎨 the phone's month and limit
    setInterval(() => {
      sync.flush().catch((e) => log.warn('sync: ' + e.message));
      studio.flush().catch((e) => log.warn('studio: ' + e.message));
      money.flush().catch((e) => log.warn('money: ' + e.message));
    }, 30 * 60e3);

    setTimeout(checkUpdate, 20e3);
    setInterval(checkUpdate, 24 * 3600e3);
  });

  app.on('before-quit', () => { quitting = true; });
  // quitting Jarvis PC also drops a pending shutdown countdown (nothing happens then)
  app.on('will-quit', () => { globalShortcut.unregisterAll(); if (link) link.stop(); if (helper) helper.stop(); log.info('Jarvis PC stopped'); });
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
      else if (rel.startsWith('studio-thumb/')) {   // 3.2: a small picture of something on the studio shelf
        const t = studio && studio.thumbOf(rel.slice(13));
        if (!t) return new Response('not found', { status: 404 });
        try { return new Response(await fs.promises.readFile(t.file), { headers: { 'Content-Type': t.mime, 'Cache-Control': 'no-store' } }); }
        catch { return new Response('not found', { status: 404 }); }
      }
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
      { label: '🗂️ ఫోన్ స్టూడియో నుంచి వచ్చినవి', click: () => { show(); send('open-sheet', 'studio'); } },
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

  // ---------- running the laptop (jobs.js does the jobs; these are the parts that need Electron) ----------
  const gate = new Gate();   // a sleep / shutdown / restart waiting for his yes

  function runWin(cmd, args) { return new Promise((res) => execFile(cmd, args, { windowsHide: true }, (err) => res(err))); }

  // Shutdown / restart: Jarvis PC's own 60 s countdown (cancellable), then a NORMAL Windows shutdown
  // (shutdown /t 0, no force: apps with unsaved work still ask). "shutdown /t 60" would force-close apps.
  let powerJob = null;
  function startCountdown(action) {
    if (powerJob) clearTimeout(powerJob.timer);
    const until = Date.now() + 60e3;
    powerJob = {
      action, until,
      timer: setTimeout(async () => {
        powerJob = null; send('power', null);
        log.info(`pc: ${action} now`);
        const err = await runWin('shutdown.exe', [action === 'shutdown' ? '/s' : '/r', '/t', '0']);
        if (err) log.warn(`pc: ${action} refused by Windows: ${err.message}`);
      }, 60e3),
    };
    send('power', { action, until });
    notify(`⏻ 60 సెకన్లలో ల్యాప్‌టాప్ ${action === 'shutdown' ? 'ఆగిపోతుంది' : 'restart అవుతుంది'}. ఆపాలంటే Jarvis PC లో ❌ రద్దు లేదా "shutdown ఆపు".`);
  }

  async function doPower(action) {
    if (process.platform !== 'win32') return { ok: false, te: 'ఈ పని Windows లో మాత్రమే.' };
    if (action === 'lock') {
      const err = await runWin('rundll32.exe', ['user32.dll,LockWorkStation']);
      log.info('pc: lock' + (err ? ' failed ' + err.message : ''));
      return err ? { ok: false, te: 'లాక్ కాలేదు.' } : { ok: true, te: 'ల్యాప్‌టాప్ లాక్ చేశాను.' };
    }
    if (action === 'cancel') {
      if (powerJob) {
        clearTimeout(powerJob.timer); const was = powerJob.action; powerJob = null; send('power', null);
        log.info(`pc: ${was} cancelled`);
        return { ok: true, te: `సరే, ${was === 'shutdown' ? 'shutdown' : 'restart'} ఆపేశాను.` };
      }
      const err = await runWin('shutdown.exe', ['/a']);   // also stops one Windows itself had planned
      send('power', null);
      log.info('pc: shutdown cancel' + (err ? ' (none was waiting)' : ' (a Windows one)'));
      return err ? { ok: false, te: 'ఆపడానికి ఏ shutdown / restart ఎదురుచూడటం లేదు.' } : { ok: true, te: 'సరే, shutdown / restart ఆపేశాను.' };
    }
    if (action === 'sleep') {
      log.info('pc: sleep in 6 s');
      setTimeout(() => {
        // One-off PowerShell (it only returns after waking). Laptops with Modern Standby may refuse: then screen off.
        execFile('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', "Add-Type -AssemblyName System.Windows.Forms; if ([System.Windows.Forms.Application]::SetSuspendState('Suspend', $false, $false)) { exit 0 } else { exit 3 }"], { windowsHide: true }, (err) => {
          if (err && err.code === 3) { log.warn('pc: this laptop refused sleep; turning the screen off instead'); helper.call('screen_off', {}).catch((e) => log.warn('pc: screen off ' + e.message)); }
          else if (err) log.warn('pc: sleep ' + err.message);
          else log.info('pc: back from sleep');
        });
      }, 6000);
      return { ok: true, te: 'సరే Anil, కొన్ని సెకన్లలో sleep లోకి వెళ్తుంది (ఈ ల్యాప్‌టాప్ sleep ఒప్పుకోకపోతే స్క్రీన్ ఆఫ్ చేస్తాను).' };
    }
    if (action === 'shutdown' || action === 'restart') {
      startCountdown(action);
      log.info(`pc: ${action} in 60 s (own countdown)`);
      return { ok: true, te: action === 'shutdown' ? 'సరే, 60 సెకన్లలో ల్యాప్‌టాప్ ఆగిపోతుంది. ఆపాలంటే "shutdown ఆపు" అనండి.' : 'సరే, 60 సెకన్లలో restart అవుతుంది. ఆపాలంటే "shutdown ఆపు" అనండి.' };
    }
    return { ok: false, te: 'ఆ పని అర్థం కాలేదు.' };
  }

  function wait(ms) { return new Promise((r) => setTimeout(r, ms)); }

  async function lookScreen(question) {
    const ours = win && !win.isDestroyed() && win.isVisible() && win.isFocused() && !win.isMinimized();
    if (ours) { win.minimize(); await wait(500); }
    try {
      const safe = await pc.screenSafe();
      if (!safe.ok) return safe;
      const d = screen.getPrimaryDisplay();
      const scale = Math.min(1, 1600 / (d.size.width * d.scaleFactor));
      const size = { width: Math.round(d.size.width * d.scaleFactor * scale), height: Math.round(d.size.height * d.scaleFactor * scale) };
      const srcs = await desktopCapturer.getSources({ types: ['screen'], thumbnailSize: size });
      const s = srcs.find((x) => String(x.display_id) === String(d.id)) || srcs[0];
      if (!s || s.thumbnail.isEmpty()) return { ok: false, te: 'స్క్రీన్ ఫోటో తీయలేకపోయాను.' };
      var jpeg = s.thumbnail.toJPEG(80);
    } finally {
      if (ours) win.restore();
    }
    const answer = await ai.see(aiCtx(), question, jpeg);
    log.info(`pc: screen looked at (${Math.round(jpeg.length / 1024)} KB, not saved)`);
    send('note', '📸 స్క్రీన్ ఫోటో ఒక్కసారి మీ మెదడుకి పంపాను (ఎక్కడా సేవ్ చేయలేదు).');
    return { ok: true, te: answer || 'స్క్రీన్‌లో ఏమీ స్పష్టంగా కనిపించలేదు.' };
  }

  // phone -> laptop (W83 buttons and "ల్యాప్‌టాప్‌కి: …"). The phone asks Anil itself before its sleep / shutdown / restart buttons.
  async function phoneCommand(m) {
    const s = store.get().pc;
    if (!s.allowPhone) return { ok: false, code: 'not_allowed', te: 'Jarvis PC Settings లో "ఫోన్ / వాచ్ నుంచి పనులు" ఆఫ్ లో ఉంది.' };
    if (m.k === 'ask') {
      const r = await turns.handle(String(m.text || '').slice(0, 500), 'phone', 'phone');
      return r.ok ? { ok: true, te: r.text } : { ok: false, code: 'failed', te: r.error };
    }
    log.info(`phone cmd: ${m.action}`);
    const r = await jobs.run(m.action, m.args || {}, { source: 'phone', button: true, confirmed: m.confirmed === true });
    if (m.action === 'status' && r.ok) r.data = { ...(r.data || {}), app: VERSION };
    return r;
  }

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
      power: powerJob ? { action: powerJob.action, until: powerJob.until } : null,
    }));

    handle('settings:save', (partial) => {
      const s = store.save(partial || {});
      applyLogin(s);
      if (tray && tray.refreshMenu) tray.refreshMenu();
      log.info('settings saved', JSON.stringify({ brain: s.brain, ears: s.ears, voice: s.voice, wake: s.wake, city: !!s.city, startWithWindows: s.startWithWindows, pc: s.pc }));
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

    handle('ask', (text, via) => turns.handle(text, via, 'window'));
    handle('quick:list', () => quick.LIST);
    // 3.1 notes sheet
    handle('notes:view', () => sync.view());
    handle('notes:edit', (list, op, f) => sync.edit(String(list || ''), String(op || ''), f && typeof f === 'object' ? { id: f.id, text: f.text, date: f.date } : {}));
    handle('notes:sync', async () => {
      if (!link || link.status().status !== 'paired') return { ok: false, te: 'ఫోన్ జత లేదు.' };
      const ok = await sync.request(true);
      return ok ? { ok: true, te: 'ఫోన్‌ని అడిగాను. ఫోన్‌లో Jarvis తెరిస్తే వెంటనే, లేకపోతే అరగంటలో వస్తుంది.' } : { ok: false, te: 'ఇప్పుడు ఫోన్‌కి చేరలేదు (ఇంటర్నెట్ చూడండి).' };
    });

    // 3.2 studio shelf
    handle('studio:list', () => studio.list());
    handle('studio:open', async (id) => {
      const ok = await viewers.open(String(id || '')).catch((e) => { log.warn('studio: open ' + e.message); return false; });
      return ok ? { ok: true } : { ok: false, te: 'ఇది ల్యాప్‌టాప్‌లో దొరకలేదు.' };
    });
    handle('studio:remove', (id) => studio.remove(String(id || '')));
    // 3.3A: made on the laptop (₹0)
    handle('studio:new', async (kind) => {
      try {
        if (kind === 'lab') { const id = await studio.newLab(); return { ok: await viewers.open(id) }; }
        if (kind === 'pcb') return { ok: await viewers.openNewPcb() };
        if (kind === '3d' || kind === 'game') return { ok: await viewers.openNew(kind) };   // 🎨 3.3C: made by his studio AI
      } catch (e) { log.warn('studio: new ' + e.message); }
      return { ok: false, te: 'తెరవలేకపోయాను.' };
    });
    handle('studio:showpieces', () => studio.showpieces());
    handle('studio:tophone', (id) => studio.toPhone(String(id || '')));
    // 🎨 3.3C: the studios' AI (Settings → 🎨 స్టూడియో మెదడు)
    handle('studio:money', () => ({ view: money.view(), line: money.line() }));
    handle('studio:ask', async () => {
      if (!link || link.status().status !== 'paired') return { ok: false, te: 'ఫోన్ జత లేదు.' };
      return (await money.ask(true)) ? { ok: true, te: 'ఫోన్‌ని అడిగాను. ఫోన్‌లో Jarvis తెరిస్తే వెంటనే, లేకపోతే అరగంటలో వస్తుంది.' } : { ok: false, te: 'ఇప్పుడు ఫోన్‌కి చేరలేదు (ఇంటర్నెట్ చూడండి).' };
    });
    handle('studio:models', (which) => studioAi.models(['workshop', 'pcb', 'lab', 'game'].includes(which) ? which : 'workshop', 'new', '', 0));

    handle('confirm:answer', async (id, yes) => {
      const action = gate.answer(id);
      if (!action) return { ok: false, te: 'ఆ ప్రశ్న పాతబడిపోయింది.' };
      send('confirm-gone', {});
      if (!yes) { log.info(`pc: ${action} — he said no`); return { ok: true, te: 'సరే, చేయలేదు.' }; }
      return doPower(action);
    });
    handle('files:open', (n) => pc.openFound(n).catch(toolError));
    handle('power:cancel', () => doPower('cancel'));

    handle('hear', async (wav) => {
      const t0 = Date.now();
      try {
        const ears = store.get().ears;
        let text = await ai.hear(aiCtx(), Buffer.from(wav));
        let odd = quick.isOdd(text), again = false;
        // Telugu came back in Urdu / Arabic letters: never acted on. Only with his 🔁 switch on, the SAME sound goes once more.
        if (odd && ears.retry) {
          again = true;
          const t2 = await ai.hear(aiCtx(), Buffer.from(wav), true);
          if (t2 && !quick.isOdd(t2)) { text = t2; odd = false; }
        }
        log.info(`ears ${ears.provider}/${ears.model}: ${Date.now() - t0} ms, ${text ? text.length + ' letters' : 'nothing'}${odd ? ' (other letters — not acted on)' : ''}${again ? ' (asked twice)' : ''}`);
        return { ok: true, text, odd, again };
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

    // 🧪 model test: practice only (nothing happens on the laptop, nothing saved in the chat)
    let testing = false, testStop = false;
    handle('modeltest:plan', () => modeltest.plan(store.get()));
    handle('modeltest:stop', () => { testStop = true; return true; });
    handle('modeltest:run', async () => {
      if (testing) return { ok: false, error: 'పరీక్ష ఇప్పటికే నడుస్తోంది.' };
      testing = true; testStop = false;
      const b = store.get().brain;
      log.info(`model test: ${b.provider}/${b.model} start (practice, nothing done)`);
      try {
        const r = await modeltest.run({ aiCtx }, (step) => send('modeltest', step), () => testStop);
        log.info(`model test: ${b.provider}/${b.model} → ${r.pass}/${r.done} right, ${r.lies} "done" without doing, ${r.errors} errors`);
        return { ok: true, ...r, provider: b.provider, model: b.model };
      } finally { testing = false; }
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
