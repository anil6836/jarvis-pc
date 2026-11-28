'use strict';
// Phase 2: Jarvis PC runs the laptop. Every action answers with a short Telugu line (te) for Anil.
// Never: typing passwords / OTP / PIN, opening banking or payment apps and sites, deleting files,
// sending or posting anything. Sleep / shutdown / restart only after Anil says yes (see main.js confirm).
const path = require('node:path');

const BLOCK = /\b(bank|banking|netbanking|net banking|pay|payment|payments|upi|phonepe|phone pe|paytm|gpay|google pay|bhim|wallet|yono|sbi|hdfc|icici|axis|kotak|canara|baroda|pnb|idfc|indusind|federal bank|credit card|loan|demat|zerodha|kite|groww|upstox|angel one|trading|crypto|binance|wazirx|coinswitch|cred|mobikwik|amazon pay|razorpay)\b/i;
const SECRET_SCREEN = /password|passcode|\botp\b|\bpin\b|sign[ -]?in|log[ -]?in|పాస్‌?వర్డ్|ఓటీపీ/i;

const APP_ALIAS = {
  chrome: 'google chrome', 'google chrome': 'google chrome', edge: 'microsoft edge', browser: 'microsoft edge',
  'file explorer': 'file explorer', explorer: 'file explorer', files: 'file explorer', folder: 'file explorer',
  'vs code': 'visual studio code', vscode: 'visual studio code', code: 'visual studio code',
  calculator: 'calculator', calc: 'calculator', settings: 'settings', notepad: 'notepad', paint: 'paint',
  camera: 'camera', photos: 'photos', word: 'word', excel: 'excel', powerpoint: 'powerpoint', ppt: 'powerpoint',
  'task manager': 'task manager', 'control panel': 'control panel', whatsapp: 'whatsapp', spotify: 'spotify',
  vlc: 'vlc media player', telegram: 'telegram', clock: 'clock', 'snipping tool': 'snipping tool', terminal: 'terminal',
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
const NEVER_OPEN = /\.(exe|msi|bat|cmd|ps1|psm1|vbs|vbe|js|jse|wsf|wsh|scr|com|lnk|reg|hta|jar|cpl|msc|dll|sys)$/i;
const SKIP_DIRS = new Set(['node_modules', '.git', '$recycle.bin', 'system volume information', 'appdata', 'windows', 'program files', 'program files (x86)', 'programdata', '.cache', '.gradle', '.android', '.jdks']);

function norm(s) { return String(s || '').toLowerCase().replace(/\s+/g, ' ').trim(); }
function squash(s) { return norm(s).replace(/[^a-z0-9\u0C00-\u0C7F]/g, ''); }
const BLOCK_TE = /బ్యాంక్|బ్యాంకు|పేమెంట్|చెల్లింపు|ఫోన్‌?పే|పేటీఎం|గూగుల్ ?పే|యూపీఐ|వాలెట్|లోన్|ట్రేడింగ్/;
function blocked(s) { const t = String(s || ''); return BLOCK.test(t) || BLOCK_TE.test(t); }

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
      this.apps = (r.apps || []).filter((a) => a && a.name && a.id);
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

  async closeApp(name) {
    if (!name) return { ok: false, te: 'ఏ app మూయాలో చెప్పండి.' };
    const w0 = norm(name); const w = APP_ALIAS[w0] || w0; const ws = squash(w);
    const procAlias = { 'google chrome': 'chrome', 'microsoft edge': 'msedge', 'file explorer': 'explorer', 'visual studio code': 'code', 'vlc media player': 'vlc' };
    const pn = squash(procAlias[w] || w);
    const r = await this.d.helper.call('windows', {});
    const list = (r.windows || []).filter((x) => !/jarvis pc|electron/i.test(x.name + ' ' + x.title));
    const hits = list.filter((x) => squash(x.name) === pn || squash(x.name).startsWith(pn) || (ws.length >= 3 && squash(x.title).includes(ws)));
    if (!hits.length) return { ok: false, code: 'not_found', te: `"${name}" ఇప్పుడు తెరిచి లేదు.` };
    for (const h of hits.slice(0, 6)) { try { await this.d.helper.call('close', { pid: h.pid }); } catch (e) { this.d.log.warn('pc: close ' + e.message); } }
    this.d.log.info(`pc: asked ${hits.length} window(s) to close (${hits[0].name})`);
    return { ok: true, te: `${name} మూసేశాను. సేవ్ చేయని పని ఉంటే ఆ app నే అడుగుతుంది.` };
  }

  async openSite(site) {
    const url = siteUrl(site);
    if (!url) return { ok: false, te: 'ఆ site చిరునామా అర్థం కాలేదు.' };
    if (blocked(url) || blocked(site)) return { ok: false, code: 'not_allowed', te: 'బ్యాంక్ / payment sites నేను తెరవను — అవి మీరే తెరవండి.' };
    await this.d.openExternal(url);
    this.d.log.info(`pc: opened site ${new URL(url).hostname}`);
    return { ok: true, te: `${new URL(url).hostname.replace(/^www\./, '')} తెరిచాను.` };
  }

  async search(query) {
    const q = String(query || '').trim();
    if (!q) return { ok: false, te: 'ఏమి వెతకాలో చెప్పండి.' };
    if (blocked(q)) return { ok: false, code: 'not_allowed', te: 'బ్యాంక్ / payment విషయాలు నేను browser లో వెతకను.' };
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
    const found = []; let seen = 0;
    const start = Date.now(); const LIMIT_MS = 5000, LIMIT_ENTRIES = 80000;
    const walk = async (dir, depth) => {
      if (depth > 7 || Date.now() - start > LIMIT_MS || seen > LIMIT_ENTRIES) return;
      let list;
      try { list = await fsp.readdir(dir, { withFileTypes: true }); } catch { return; }
      for (const e of list) {
        seen++;
        const lower = e.name.toLowerCase();
        const full = path.join(dir, e.name);
        if (e.isDirectory()) {
          if (SKIP_DIRS.has(lower) || lower.startsWith('.')) continue;
          if (/^[a-z]:\\$/i.test(dir) && lower === 'jarvis') continue;   // D:\JARVIS: his old separate project
          await walk(full, depth + 1);
        } else if (e.isFile() && fileMatches(e.name, words, exts)) {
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
    if (NEVER_OPEN.test(f.name)) return { ok: false, code: 'not_allowed', te: 'ఇది program / script file — భద్రత కోసం నేను తెరవను.' };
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
    if (level == null) { const cur = await this.d.helper.call('brightness_get', {}); level = cur.level + (Number(a && a.change) || 0); }
    const r = await this.d.helper.call('brightness_set', { level: Math.max(5, Math.min(100, Math.round(level))) });
    return { ok: true, te: `స్క్రీన్ వెలుగు ${r.level}% పెట్టాను.`, data: r };
  }

  async media(key) {
    const k = { play: 'play_pause', pause: 'play_pause', play_pause: 'play_pause', next: 'next', previous: 'previous', prev: 'previous', stop: 'stop' }[norm(key)];
    if (!k) return { ok: false, te: 'ఆ పాట బటన్ అర్థం కాలేదు.' };
    await this.d.helper.call('key', { key: k });
    return { ok: true, te: { play_pause: 'పాట ఆపాను / మళ్ళీ మొదలుపెట్టాను.', next: 'తర్వాతి పాట.', previous: 'ముందు పాట.', stop: 'పాట ఆపేశాను.' }[k] };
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
    return { ok: true, front: f };
  }
}

module.exports = { Pc, matchApp, firstVideoId, siteUrl, blocked, fileMatches, BLOCK, SECRET_SCREEN, NEVER_OPEN, KINDS, SITES };
