'use strict';
// Phase 2: Jarvis PC runs the laptop. Every action answers with a short Telugu line (te) for Anil.
// Never: typing passwords / OTP / PIN, opening banking or payment apps and sites, deleting files,
// sending or posting anything. Sleep / shutdown / restart only after Anil says yes (see main.js confirm).
const path = require('node:path');

// Apps and window titles: whole words (so "Spotify" or "Display" never match).
const BLOCK = /\b(bank|banking|netbanking|net banking|pay|payment|payments|upi|phonepe|phone pe|paytm|gpay|google pay|bhim|wallet|yono|sbi|hdfc|icici|axis bank|axis mobile|kotak|canara|baroda|pnb|idfc|indusind|federal bank|credit card|loan|demat|zerodha|groww|upstox|angel one|crypto|binance|wazirx|coinswitch|cred|mobikwik|amazon pay|razorpay|paypal|bharatpe|freecharge|navi)\b/i;
// Web addresses: host names are written joined-up (hdfcbank.com, onlinesbi.sbi), so no word edges here.
const BLOCK_HOST = /bank|banking|hdfc|icici|sbi|axis|kotak|canara|baroda|pnbindia|idfc|indusind|federal|yono|paytm|phonepe|paypal|bharatpe|freecharge|mobikwik|razorpay|upi|bhimupi|npci|zerodha|groww|upstox|angelone|binance|wazirx|coinswitch|cred\.club|policybazaar\.com\/pay/i;
const BLOCK_URL_PATH = /pay\.google|wallet\.google|amazon\.[a-z.]+\/(gp\/sva|pay|amazonpay)|\/netbanking|\/upi/i;
// Searches: only when it is about logging in / paying with a bank or payment app.
const SEARCH_BLOCK = /(bank|sbi|hdfc|icici|axis|kotak|paytm|phonepe|gpay|google pay|upi|paypal|బ్యాంక్|బ్యాంకు).*(login|log in|sign in|netbanking|net banking|password|otp|pin|లాగిన్|పాస్‌?వర్డ్)|(login|log in|sign in|netbanking|net banking|password|otp|లాగిన్).*(bank|sbi|hdfc|icici|axis|kotak|paytm|phonepe|gpay|upi|paypal|బ్యాంక్)/i;
const SECRET_SCREEN = /password|passcode|\botp\b|\bpin\b|sign[ -]?in|log[ -]?in|పాస్‌?వర్డ్|ఓటీపీ|bitwarden|keepass|lastpass|1password|dashlane|vault|authenticator/i;

const APP_ALIAS = {
  chrome: 'google chrome', 'google chrome': 'google chrome', edge: 'microsoft edge', browser: 'microsoft edge',
  'file explorer': 'file explorer', explorer: 'file explorer', files: 'file explorer', folder: 'file explorer',
  'vs code': 'visual studio code', vscode: 'visual studio code', code: 'visual studio code',
  calculator: 'calculator', calc: 'calculator', settings: 'settings', notepad: 'notepad', paint: 'paint',
  camera: 'camera', photos: 'photos', word: 'word', excel: 'excel', powerpoint: 'powerpoint', ppt: 'powerpoint',
  'task manager': 'task manager', 'control panel': 'control panel', whatsapp: 'whatsapp', spotify: 'spotify',
  vlc: 'vlc media player', telegram: 'telegram', clock: 'clock', 'snipping tool': 'snipping tool', terminal: 'terminal',
};
// Program (process) names of the common apps, for closing by exact name.
const PROC = {
  notepad: ['notepad'], 'google chrome': ['chrome'], 'microsoft edge': ['msedge'], 'file explorer': ['explorer'], 'visual studio code': ['code'],
  'vlc media player': ['vlc'], calculator: ['calculatorapp', 'calculator'], settings: ['systemsettings'], paint: ['mspaint'], word: ['winword'],
  excel: ['excel'], powerpoint: ['powerpnt'], 'task manager': ['taskmgr'], terminal: ['windowsterminal'], 'snipping tool': ['snippingtool'],
  camera: ['windowscamera'], photos: ['photos', 'microsoft.photos'], whatsapp: ['whatsapp', 'whatsapp.root'], telegram: ['telegram'],
  spotify: ['spotify'], clock: ['time'], 'control panel': ['control'],
};
const SITES = {
  youtube: 'https://www.youtube.com', google: 'https://www.google.com', gmail: 'https://mail.google.com',
  maps: 'https://maps.google.com', 'google maps': 'https://maps.google.com', whatsapp: 'https://web.whatsapp.com',
  'whatsapp web': 'https://web.whatsapp.com', news: 'https://news.google.com/?hl=te&gl=IN&ceid=IN:te',
  github: 'https://github.com', wikipedia: 'https://te.wikipedia.org', drive: 'https://drive.google.com',
  'google drive': 'https://drive.google.com', translate: 'https://translate.google.com', weather: 'https://www.google.com/search?q=weather',
};
const KINDS = {
  photo: ['jpg', 'jpeg', 'png', 'heic', 'webp', 'gif', 'bmp'], video: ['mp4', 'mkv', 'avi', 'mov', 'wmv', 'webm'],
  pdf: ['pdf'], document: ['doc', 'docx', 'odt', 'txt', 'rtf', 'md'], excel: ['xls', 'xlsx', 'csv', 'ods'],
  music: ['mp3', 'wav', 'm4a', 'flac', 'aac', 'ogg'], slides: ['ppt', 'pptx', 'odp'], zip: ['zip', 'rar', '7z'],
};
// Only these file types are opened from a search (photos, videos, documents, music, slides, zip).
// Anything else (programs, scripts, shortcuts, disk images …) is shown in its folder instead.
const OPEN_OK = new Set(Object.values(KINDS).flat());
function canOpen(name) { return OPEN_OK.has(path.extname(String(name)).slice(1).toLowerCase()); }
const SKIP_DIRS = new Set(['node_modules', '.git', '$recycle.bin', 'system volume information', 'appdata', 'windows', 'program files', 'program files (x86)', 'programdata', '.cache', '.gradle', '.android', '.jdks']);

function norm(s) { return String(s || '').toLowerCase().replace(/\s+/g, ' ').trim(); }
function squash(s) { return norm(s).replace(/[^a-z0-9\u0C00-\u0C7F]/g, ''); }
const BLOCK_TE = /బ్యాంక్|బ్యాంకు|పేమెంట్|చెల్లింపు|ఫోన్‌?పే|పేటీఎం|గూగుల్ ?పే|యూపీఐ|వాలెట్/;
function blocked(s) { const t = String(s || ''); return BLOCK.test(t) || BLOCK_TE.test(t); }
function blockedUrl(u) {
  try { const x = new URL(u); return BLOCK_HOST.test(x.hostname) || BLOCK_URL_PATH.test(x.hostname + x.pathname); } catch { return true; }
}
function blockedSearch(q) { return SEARCH_BLOCK.test(String(q || '')); }

// Best Start-menu match for a spoken / typed app name. Returns {app, score} or null.
function matchApp(apps, wanted) {
  const w0 = norm(wanted);
  const w = APP_ALIAS[w0] || w0;
  const ws = squash(w);
  if (!ws) return null;
  let best = null;
  for (const a of apps) {
    const n = norm(a.name), ns = squash(a.name);
    let score = 0;
    if (n === w) score = 100;
    else if (ns === ws) score = 95;
    else if (ns.startsWith(ws)) score = 80 - Math.min(20, ns.length - ws.length);
    else if (n.split(' ').some((part) => part === w)) score = 70;
    else if (ns.includes(ws) && ws.length >= 3) score = 60 - Math.min(20, ns.length - ws.length);
    if (score > 0 && (!best || score > best.score)) best = { app: a, score };
  }
  return best;
}

function nearest(apps, wanted, n) {
  const ws = squash(wanted).slice(0, 3);
  return apps.filter((a) => ws && squash(a.name).includes(ws)).slice(0, n).map((a) => a.name);
}

// Picks the first normal video id from a YouTube results page.
function firstVideoId(html) {
  const m = /"videoRenderer":\{"videoId":"([A-Za-z0-9_-]{11})"/.exec(html) || /"videoId":"([A-Za-z0-9_-]{11})"/.exec(html);
  return m ? m[1] : null;
}

function siteUrl(site) {
  const s = norm(site);
  if (SITES[s]) return SITES[s];
  let u = String(site || '').trim();
  if (/^[a-z0-9.-]+\.[a-z]{2,}(\/\S*)?$/i.test(u)) u = 'https://' + u;
  try {
    const url = new URL(u);
    if (url.protocol !== 'https:' && url.protocol !== 'http:') return null;
    return url.toString();
  } catch { return null; }
}

function fileMatches(name, words, exts) {
  const n = name.toLowerCase();
  if (exts) { const e = path.extname(n).slice(1); if (!exts.includes(e)) return false; }
  return words.every((w) => n.includes(w));
}

class Pc {
  // d: { helper, openExternal(url), openPath(p) -> '' | error, run(cmd, args), fetch, log, home, roots?, fsp, now() }
  constructor(d) { this.d = d; this.apps = null; this.appsAt = 0; this.lastFiles = []; }

  async appList() {
    const now = this.d.now ? this.d.now() : Date.now();
    if (!this.apps || now - this.appsAt > 10 * 60e3) {
      const r = await this.d.helper.call('apps', {}, 20e3);
      this.apps = (r.apps || []).filter((a) => a && a.name && a.id && !/uninstall|remove|setup|installer|అన్‌?ఇన్‌?స్టాల్/i.test(a.name));
      this.appsAt = now;
    }
    return this.apps;
  }

  async openApp(name) {
    if (!name) return { ok: false, te: 'ఏ app తెరవాలో చెప్పండి.' };
    if (blocked(name)) return { ok: false, code: 'not_allowed', te: 'బ్యాంక్ / payment apps నేను తెరవను — అవి మీరే తెరవండి.' };
    const apps = await this.appList();
    const hit = matchApp(apps, name);
    if (!hit || hit.score < 55) {
      const site = SITES[norm(name)];
      if (site) return this.openSite(name);
      const near = nearest(apps, name, 3);
      return { ok: false, code: 'not_found', te: `"${name}" అనే app ఈ ల్యాప్‌టాప్‌లో దొరకలేదు.` + (near.length ? ` దగ్గరగా ఉన్నవి: ${near.join(', ')}.` : '') };
    }
    if (blocked(hit.app.name) || blocked(hit.app.id)) return { ok: false, code: 'not_allowed', te: 'బ్యాంక్ / payment apps నేను తెరవను — అవి మీరే తెరవండి.' };
    await this.d.helper.call('launch', { id: hit.app.id });
    this.d.log.info(`pc: opened app "${hit.app.name}"`);
    return { ok: true, te: `${hit.app.name} తెరిచాను.`, data: { app: hit.app.name } };
  }

  // Closes ONLY windows whose program name is exactly that app (notepad → notepad.exe). Never by window title:
  // "close YouTube" must not close every Chrome window, and "Notepad" must not close "Notepad++".
  async closeApp(name) {
    if (!name) return { ok: false, te: 'ఏ app మూయాలో చెప్పండి.' };
    const w0 = norm(name); const w = APP_ALIAS[w0] || w0;
    if (SITES[w0] && !PROC[w]) return { ok: false, code: 'not_allowed', te: `${name} browser లో ఒక tab — browser tabs నేను మూయను. పాట ఆపమంటే ఆపుతాను.` };
    const prog = (x) => norm(x).replace(/\.exe$/, '');   // keeps "+" and "." so notepad ≠ notepad++
    const want = new Set((PROC[w] || [w]).map(prog));
    const r = await this.d.helper.call('windows', {});
    const list = (r.windows || []).filter((x) => !/jarvis pc|electron/i.test(x.name + ' ' + x.title));
    const hits = list.filter((x) => want.has(prog(x.name)));
    if (!hits.length) return { ok: false, code: 'not_found', te: `"${name}" ఇప్పుడు తెరిచి లేదు.` };
    for (const h of hits.slice(0, 6)) { try { await this.d.helper.call('close', { pid: h.pid }); } catch (e) { this.d.log.warn('pc: close ' + e.message); } }
    this.d.log.info(`pc: asked ${hits.length} window(s) to close (${hits[0].name})`);
    return { ok: true, te: `${name} మూసేశాను. సేవ్ చేయని పని ఉంటే ఆ app నే అడుగుతుంది.` };
  }

  async openSite(site) {
    const url = siteUrl(site);
    if (!url) return { ok: false, te: 'ఆ site చిరునామా అర్థం కాలేదు.' };
    if (blockedUrl(url) || blocked(site)) return { ok: false, code: 'not_allowed', te: 'బ్యాంక్ / payment sites నేను తెరవను — అవి మీరే తెరవండి.' };
    await this.d.openExternal(url);
    this.d.log.info(`pc: opened site ${new URL(url).hostname}`);
    return { ok: true, te: `${new URL(url).hostname.replace(/^www\./, '')} తెరిచాను.` };
  }

  async search(query) {
    const q = String(query || '').trim();
    if (!q) return { ok: false, te: 'ఏమి వెతకాలో చెప్పండి.' };
    if (blockedSearch(q)) return { ok: false, code: 'not_allowed', te: 'బ్యాంక్ / payment login లాంటివి నేను browser లో వెతకను — అవి మీరే చేయండి.' };
    await this.d.openExternal('https://www.google.com/search?q=' + encodeURIComponent(q));
    return { ok: true, te: `"${q}" Google లో వెతికాను — browser లో ఫలితాలు ఉన్నాయి.` };
  }

  async youtube(query) {
    const q = String(query || '').trim();
    if (!q) return this.openSite('youtube');
    const results = 'https://www.youtube.com/results?search_query=' + encodeURIComponent(q);
    let id = null;
    try {
      const r = await this.d.fetch(results, { headers: { 'Accept-Language': 'te-IN,te;q=0.9,en;q=0.8', 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0 Safari/537.36' } });
      if (r.ok) id = firstVideoId(await r.text());
    } catch (e) { this.d.log.warn('pc: youtube search ' + e.message); }
    if (id) {
      await this.d.openExternal(`https://www.youtube.com/watch?v=${id}`);
      return { ok: true, te: `YouTube లో "${q}" పెట్టాను.` };
    }
    await this.d.openExternal(results);
    return { ok: true, te: `YouTube లో "${q}" ఫలితాలు తెరిచాను — ఒకటి ఎంచుకోండి.` };
  }

  // ---- files ----
  roots() {
    if (this.d.roots) return this.d.roots;
    const h = this.d.home;
    const r = ['Desktop', 'Documents', 'Downloads', 'Pictures', 'Music', 'Videos', 'OneDrive'].map((x) => path.join(h, x));
    if (process.platform === 'win32') r.push('D:\\');
    return r;
  }

  async findFiles(query, kind) {
    const words = norm(query).split(' ').filter((w) => w.length >= 2);
    const exts = kind && KINDS[kind] ? KINDS[kind] : null;
    if (!words.length && !exts) return { ok: false, te: 'ఏ file కావాలో పేరులో ఒక మాట చెప్పండి.' };
    const fsp = this.d.fsp;
    const found = []; let seen = 0; const visited = new Set();
    const start = Date.now(); const LIMIT_MS = 5000, LIMIT_ENTRIES = 80000;
    const walk = async (dir, depth) => {
      if (depth > 7 || Date.now() - start > LIMIT_MS || seen > LIMIT_ENTRIES) return;
      let list;
      try { list = await fsp.readdir(dir, { withFileTypes: true }); } catch { return; }
      for (const e of list) {
        seen++;
        const lower = e.name.toLowerCase();
        const full = path.join(dir, e.name);
        let isDir = e.isDirectory(), isFile = e.isFile();
        if (e.isSymbolicLink()) {   // OneDrive folders / files and old junctions come back as links: look once, by real path
          try {
            const st = await fsp.stat(full);
            if (st.isDirectory()) {
              const real = await fsp.realpath(full);
              if (visited.has(real)) continue;
              visited.add(real); isDir = true;
            } else isFile = st.isFile();
          } catch { continue; }
        }
        if (isDir) {
          if (SKIP_DIRS.has(lower) || lower.startsWith('.')) continue;
          if (/^[a-z]:\\$/i.test(dir) && lower === 'jarvis') continue;   // D:\JARVIS: his old separate project
          await walk(full, depth + 1);
        } else if (isFile && fileMatches(e.name, words, exts)) {
          let st = null; try { st = await fsp.stat(full); } catch { /* */ }
          found.push({ name: e.name, path: full, size: st ? st.size : 0, mtime: st ? st.mtimeMs : 0 });
        }
        if (Date.now() - start > LIMIT_MS) return;
      }
    };
    for (const r of this.roots()) await walk(r, 0);
    found.sort((a, b) => b.mtime - a.mtime);
    this.lastFiles = found.slice(0, 8);
    this.d.log.info(`pc: file search (${words.length} words${exts ? ', ' + kind : ''}) → ${found.length} found, ${seen} looked at`);
    if (!this.lastFiles.length) return { ok: false, code: 'not_found', te: 'అలాంటి file దొరకలేదు.', data: { files: [] } };
    const names = this.lastFiles.slice(0, 3).map((f, i) => `${i + 1}. ${f.name}`).join(', ');
    return { ok: true, te: `${found.length} దొరికాయి. కొత్తవి: ${names}. ఏది తెరవాలో నంబర్ చెప్పండి.`, data: { files: this.lastFiles.map((f) => ({ name: f.name, path: f.path, size: f.size, mtime: f.mtime })) } };
  }

  async openFound(n) {
    const f = this.lastFiles[(Number(n) || 0) - 1];
    if (!f) return { ok: false, te: 'ఆ నంబర్ file లేదు. ముందు వెతకమనండి.' };
    if (!canOpen(f.name)) {
      if (this.d.showInFolder) this.d.showInFolder(f.path);
      return { ok: false, code: 'not_allowed', te: 'ఈ రకం file (program / shortcut లాంటిది) భద్రత కోసం నేను తెరవను — అది ఉన్న folder మాత్రం చూపించాను.' };
    }
    const err = await this.d.openPath(f.path);
    if (err) return { ok: false, te: `తెరవలేకపోయాను: ${err}` };
    return { ok: true, te: `${f.name} తెరిచాను.` };
  }

  // ---- sound, screen, battery, media ----
  async volume(a) {
    let r;
    if (a && typeof a.mute === 'boolean' && a.level == null && a.change == null) r = await this.d.helper.call('mute', { on: a.mute });
    else {
      let level = a && a.level != null ? Number(a.level) : null;
      if (level == null) { const cur = await this.d.helper.call('volume_get', {}); level = cur.level + (Number(a && a.change) || 0); }
      r = await this.d.helper.call('volume_set', { level: Math.max(0, Math.min(100, Math.round(level))) });
    }
    if (r.muted && r.level == null) return { ok: true, te: 'శబ్దం ఆపేశాను (mute).', data: r };
    if (r.level == null) return { ok: true, te: 'శబ్దం మళ్ళీ వస్తుంది.', data: r };
    return { ok: true, te: `శబ్దం ${r.level}% పెట్టాను.`, data: r };
  }

  async brightness(a) {
    let level = a && a.level != null ? Number(a.level) : null;
    let cur = null;
    if (level == null) { cur = (await this.d.helper.call('brightness_get', {})).level; level = cur + (Number(a && a.change) || 0); }
    const want = Math.max(5, Math.min(100, Math.round(level)));
    if (cur != null && cur === want) return { ok: true, te: `స్క్రీన్ వెలుగు ఇప్పటికే ${want}% ఉంది${want === 100 ? ' (ఫుల్)' : want === 5 ? ' (అతి తక్కువ)' : ''}.`, data: { level: want } };
    const r = await this.d.helper.call('brightness_set', { level: want });
    // Read back: some screens take the request and stay the same. Then say so honestly.
    if (typeof r.now === 'number' && r.now >= 0 && Math.abs(r.now - want) > 5) {
      return { ok: false, code: 'failed', te: `వెలుగు ${want}% కి మార్చమని Windows కి చెప్పాను, కానీ స్క్రీన్ ఇంకా ${r.now}% దగ్గరే ఉంది — ఈ స్క్రీన్ Windows నుంచి మారడం లేదు.`, data: r };
    }
    return { ok: true, te: `స్క్రీన్ వెలుగు ${want}% పెట్టాను.`, data: { level: want } };
  }

  // Songs: a REAL pause / play through Windows' own "now playing" sessions (YouTube in Chrome / Edge, Spotify …),
  // so "పాట ఆపు" never starts a song and never reaches Jarvis PC's own voice. Only if Windows can't give those
  // sessions at all, the old media key is pressed once (and the answer says it could not check).
  async media(key) {
    const k = { play: 'play', resume: 'play', pause: 'pause', stop: 'pause', play_pause: 'toggle', toggle: 'toggle', next: 'next', previous: 'previous', prev: 'previous' }[norm(key)];
    if (!k) return { ok: false, te: 'ఆ పాట బటన్ అర్థం కాలేదు.' };
    let r;
    try { r = await this.d.helper.call('media', { act: k }, 15e3); }
    catch (e) {
      if (!/smtc_unavailable/.test(e.message)) throw e;
      const vk = { play: 'play_pause', pause: 'play_pause', toggle: 'play_pause', next: 'next', previous: 'previous' }[k];
      await this.d.helper.call('key', { key: vk });
      this.d.log.warn('pc: media sessions not available; pressed the media key');
      return { ok: true, te: 'పాట బటన్ నొక్కాను (ఏ పాట ప్లే అవుతోందో Windows చెప్పలేదు — ఒకసారి చూడండి).', data: { key: vk } };
    }
    const act = r.act || k;
    this.d.log.info(`pc: media ${act} → ${r.none ? 'no player' : r.nothing ? 'nothing to do' : r.already ? 'already playing' : (r.done || []).length + ' done'}`);
    if (act === 'pause') {
      if (r.none || r.nothing) return { ok: true, te: 'ఇప్పుడు ఏ పాటా ప్లే అవ్వడం లేదు.', data: r };
      if (!(r.done || []).length) return { ok: false, code: 'failed', te: 'పాట ఆపమని చెప్పాను కానీ ఆ app ఒప్పుకోలేదు.', data: r };
      if (r.playingNow > 0) return { ok: true, te: 'పాట ఆపాను, కానీ ఇంకో app లో ఇంకా ఏదో ప్లే అవుతోంది.', data: r };
      return { ok: true, te: 'పాట ఆపాను.', data: r };
    }
    if (act === 'play') {
      if (r.already) return { ok: true, te: 'పాట ఇప్పటికే ప్లే అవుతోంది.', data: r };
      if (r.none || r.nothing) return { ok: false, code: 'not_found', te: 'ఆపి ఉన్న పాట ఏదీ లేదు. ఏ పాట కావాలో చెప్పండి — ఉదా: "తెలుగు పాటలు పెట్టు".', data: r };
      if (!(r.done || []).length) return { ok: false, code: 'failed', te: 'పాట మొదలుపెట్టమని చెప్పాను కానీ ఆ app ఒప్పుకోలేదు.', data: r };
      return { ok: true, te: 'పాట మళ్ళీ మొదలుపెట్టాను.', data: r };
    }
    if (r.none) return { ok: false, code: 'not_found', te: 'ఇప్పుడు ఏ పాటా తెరిచి లేదు.', data: r };
    if (!(r.done || []).length) return { ok: false, code: 'failed', te: 'ఆ app తర్వాతి / ముందు పాటకి ఒప్పుకోలేదు.', data: r };
    return { ok: true, te: act === 'next' ? 'తర్వాతి పాట.' : 'ముందు పాట.', data: r };
  }

  async status() {
    const out = {};
    try { Object.assign(out, { battery: await this.d.helper.call('battery', {}) }); } catch (e) { out.batteryError = e.message; }
    try { Object.assign(out, { sound: await this.d.helper.call('volume_get', {}) }); } catch (e) { out.soundError = e.message; }
    const b = out.battery;
    let te = b && b.present ? `బ్యాటరీ ${b.percent}%${b.charging ? ', ఛార్జ్ అవుతోంది' : ''}.` : 'ఈ PC కి బ్యాటరీ లేదు / కనబడలేదు.';
    if (out.sound) te += ` శబ్దం ${out.sound.level}%${out.sound.muted ? ' (mute)' : ''}.`;
    return { ok: true, te, data: out };
  }

  // What is in front right now; refuses banking / payment / password screens.
  async screenSafe() {
    let f = null;
    try { f = await this.d.helper.call('front', {}); } catch (e) { return { ok: false, te: 'ముందు ఏ window ఉందో చూడలేకపోయాను, అందుకే స్క్రీన్ పంపలేదు.' }; }
    const s = `${f.name} ${f.title}`;
    if (blocked(s)) return { ok: false, code: 'not_allowed', te: 'ముందు బ్యాంక్ / payment window ఉంది — ఆ స్క్రీన్ నేను ఎవరికీ పంపను.' };
    if (SECRET_SCREEN.test(f.title)) return { ok: false, code: 'not_allowed', te: 'ముందు password / OTP / sign-in window ఉంది — ఆ స్క్రీన్ నేను పంపను.' };
    // Other windows can show beside / behind it: any open bank / payment / password window = no picture at all.
    let list = [];
    try { list = (await this.d.helper.call('windows', {})).windows || []; } catch (e) { return { ok: false, te: 'తెరిచి ఉన్న windows చూడలేకపోయాను, అందుకే స్క్రీన్ పంపలేదు.' }; }
    const bad = list.find((w) => !/jarvis pc/i.test(w.name + ' ' + w.title) && (blocked(`${w.name} ${w.title}`) || SECRET_SCREEN.test(w.title)));
    if (bad) return { ok: false, code: 'not_allowed', te: 'తెరిచి ఉన్న windows లో బ్యాంక్ / payment / password window ఒకటి ఉంది — భద్రత కోసం స్క్రీన్ పంపలేదు. అది మూసి మళ్ళీ అడగండి.' };
    return { ok: true, front: f };
  }
}

module.exports = { Pc, matchApp, firstVideoId, siteUrl, blocked, blockedUrl, blockedSearch, canOpen, fileMatches, BLOCK, SECRET_SCREEN, KINDS, SITES, PROC };
