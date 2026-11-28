'use strict';
// 🗂️ Phase 3.2: what he made in the phone's studios — 🛠️ 3D models, 🎮 games, ⚡ circuits, 🔌 PCBs — opened big on the
// laptop. The phone sends one with the link kind "show" (his tap on 💻 in the phone's studio shelf); it is kept here
// (data\studio, newest 300) and opened in a viewer window that runs the phone's OWN studio page (src/studios, copied by
// tools/copy-studios.js). The AI-written code of a 3D model or a game runs only inside the stage's sealed frame, exactly as on
// the phone, and the viewer windows have no network at all (studioview.js). Changes made on the laptop are not sent back
// (that is phase 3.3). Pure Node: tested on a desk.
const path = require('node:path');

// The files each phone screen serves (WorkshopActivity / GameStudioActivity / CircuitLabActivity / PcbActivity FILES).
const FILES = {
  workshop: ['harness.html', 'harness.js', 'stage.html', 'stage.js', 'three.module.min.js', 'OrbitControls.js', 'RoundedBoxGeometry.js', 'THREE-LICENSE.txt'],
  games: ['harness.html', 'harness.js', 'stage.html', 'stage.js'],
  circuit: ['lab.html', 'lab.js', 'sim.js', 'labkit.js', 'view3d.js'],
  pcb: ['pcb.html', 'pcb.js', 'pcbparts.js', 'pcbcore.js', 'pcbfab.js', 'pcbprojects.js', 'pcbbuy.js', 'pcbai.js', 'pcb3d.js', 'pcbsim.js',
    'pcbkicad.js', 'pcbmake.js', 'pcbclass.js', 'pcbcam.js', 'pcblab.js'],
  host: ['viewer.html', 'viewer.js', 'viewer.css'],   // (the laptop's own viewer page around them)
};
// The circuit lab's and the PCB studio's 3D views use the workshop's three.js, served under their own folder (as on the phone).
const SHARED = new Set(['three.module.min.js', 'OrbitControls.js']);

const KINDS = {
  '3d': { te: '🛠️ 3D బొమ్మ', page: 'jstudio://workshop/harness.html' },
  game: { te: '🎮 ఆట', page: 'jstudio://games/harness.html' },
  lab: { te: '⚡ సర్క్యూట్', page: 'jstudio://circuit/lab.html' },
  pcb: { te: '🔌 PCB బోర్డ్', page: 'jstudio://pcb/pcb.html' },
};
const MAX_ITEMS = 300;
const FRESH_S = 120;   // a show older than this (the laptop was off) goes on the shelf but does not pop up by itself
const ID = /^[A-Za-z0-9_.:-]{1,48}$/;
const B64 = /^[A-Za-z0-9+/]+={0,2}$/;
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.txt': 'text/plain; charset=utf-8' };

class Bad extends Error {}

/** jstudio://<host>/<rel> → "<folder>/<name>" when it is one of the files that place serves, else null. */
function studioFile(host, rel) {
  const name = String(rel || '').replace(/^\/+/, '');
  if (!/^[A-Za-z0-9_.-]{1,40}$/.test(name) || name.startsWith('.')) return null;
  if (!Object.prototype.hasOwnProperty.call(FILES, host)) return null;
  if ((host === 'circuit' || host === 'pcb') && SHARED.has(name)) return 'workshop/' + name;
  return FILES[host].includes(name) ? host + '/' + name : null;
}
function typeOf(name) { return TYPES[path.extname(name).toLowerCase()] || 'application/octet-stream'; }

const str = (v, max) => (typeof v === 'string' ? v : '').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '').slice(0, max);
const num = (v) => (typeof v === 'number' && isFinite(v) ? v : 0);

function parts(list, maxParts, maxCode, maxAll) {
  if (!Array.isArray(list) || !list.length) throw new Bad('భాగాలు లేవు');
  if (list.length > maxParts) throw new Bad('భాగాలు చాలా ఎక్కువ');
  let all = 0;
  const seen = new Set();
  const out = [];
  for (const p of list) {
    if (!p || !ID.test(p.id) || seen.has(p.id) || typeof p.code !== 'string') throw new Bad('ఒక భాగం సరిగ్గా లేదు');
    if (p.code.length > maxCode) throw new Bad('ఒక భాగం చాలా పెద్దది');
    all += p.code.length;
    if (all > maxAll) throw new Bad('బొమ్మ చాలా పెద్దది');
    seen.add(p.id);
    out.push({ id: p.id, status: str(p.status, 120), label: str(p.label, 40), code: p.code });   // (label: the phone's short part name)
  }
  return out;
}

function picture(b64, max) {
  if (typeof b64 !== 'string' || !b64 || b64.length > max || !B64.test(b64)) return null;
  const buf = Buffer.from(b64, 'base64');
  if (buf.length > 8 && buf[0] === 0xff && buf[1] === 0xd8) return { buf, mime: 'image/jpeg' };
  if (buf.length > 8 && buf[0] === 0x89 && buf.slice(1, 4).toString() === 'PNG') return { buf, mime: 'image/png' };
  return null;
}

function jsonSize(o) { try { return JSON.stringify(o).length; } catch { return Infinity; } }

/** One thing from the phone, cleaned: only the fields its page uses. Throws Bad (Telugu) when it is not right. */
function clean(kind, it) {
  if (!it || typeof it !== 'object') throw new Bad('ఖాళీగా వచ్చింది');
  const title = str(it.title, 120).trim();
  if (kind === '3d') {
    const ps = parts(it.parts, 400, 200000, 6_000_000);
    const ids = new Set(ps.map((p) => p.id));
    const gone = (Array.isArray(it.gone) ? it.gone : []).slice(0, 200).filter((g) => g && ids.has(g.id)).map((g) => ({ id: g.id, label: str(g.label, 60) }));
    const paints = (Array.isArray(it.paints) ? it.paints : []).slice(0, 300).filter((x) => x && ids.has(x.id))
      .map((x) => ({ id: x.id, label: str(x.label, 60), kind: str(x.kind, 30), color: str(x.color, 30) }));
    return { title: title || '3D బొమ్మ', what: str(it.what, 600), model: str(it.model, 80), cost: Math.max(0, num(it.cost)), parts: ps, gone, paints };
  }
  if (kind === 'game') {
    const ps = parts(it.parts, 120, 200000, 3_000_000);
    const hero = it.heroPng ? picture(it.heroPng, 2_800_000) : null;
    if (hero && hero.mime !== 'image/png') throw new Bad('ఆట బొమ్మ సరిగ్గా లేదు');
    return { title: title || 'ఆట', how: str(it.how, 1200), screen: it.screen === 'landscape' ? 'landscape' : 'portrait',
      best: Math.max(0, Math.round(num(it.best))), hero: str(it.hero, 40), heroPng: hero ? it.heroPng : '', cost: Math.max(0, num(it.cost)), parts: ps };
  }
  if (kind === 'lab') {
    const b = it.board;
    if (!b || typeof b !== 'object' || Array.isArray(b) || !(Array.isArray(b.parts) || (b.sld && typeof b.sld === 'object'))) throw new Bad('సర్క్యూట్ బోర్డ్ లేదు');
    if (jsonSize(b) > 2_000_000) throw new Bad('సర్క్యూట్ చాలా పెద్దది');
    return { title: title || 'సర్క్యూట్', board: b, cost: Math.max(0, num(it.cost)) };   // (the lab page cleans the board itself)
  }
  if (kind === 'pcb') {
    const d = it.design;
    if (!d || typeof d !== 'object' || Array.isArray(d) || !Array.isArray(d.parts) || !/^[A-Za-z0-9_-]{1,48}$/.test(String(d.id || ''))) throw new Bad('PCB డిజైన్ సరిగ్గా లేదు');
    if (jsonSize(d) > 3_000_000) throw new Bad('PCB డిజైన్ చాలా పెద్దది');
    return { title: title || str(d.name, 120) || 'PCB బోర్డ్', design: d };   // (the PCB page cleans a design itself)
  }
  throw new Bad('ఇది ల్యాప్‌టాప్‌కి తెలియని రకం');
}

function subOf(kind, it) {
  if (kind === '3d') return `🛠️ 3D · ${it.parts.length} భాగాలు`;
  if (kind === 'game') return `🎮 ఆట · ${it.screen === 'landscape' ? 'అడ్డం' : 'నిలువు'}${it.best ? ' · 🏆 ' + it.best : ''}`;
  if (kind === 'lab') return `⚡ సర్క్యూట్ · ${Array.isArray(it.board.parts) ? it.board.parts.length : 0} భాగాలు`;
  const d = it.design;
  const w = Math.round(num(d.board && d.board.w)), h = Math.round(num(d.board && d.board.h));
  return `🔌 PCB${w && h ? ` · ${w} × ${h} mm` : ''} · ${d.parts.length} భాగాలు`;
}

class Studio {
  /**
   * d: { dir, fs (node:fs/promises-like: readFile, writeFile, rename, unlink, mkdir, readdir), log, now, open(id) → Promise<bool>,
   *      allowOpen() → bool (his PC switch "📱 ఫోన్ / ⌚ వాచ్ నుంచి ల్యాప్‌టాప్ పనులు"), emit(type, data) }
   */
  constructor(d) { this.d = d; this.index = []; this.chain = Promise.resolve(); }

  file(id, ext) { return path.join(this.d.dir, id + ext); }

  async init() {
    await this.d.fs.mkdir(this.d.dir, { recursive: true });
    try {
      const t = JSON.parse(await this.d.fs.readFile(path.join(this.d.dir, 'index.json'), 'utf8'));
      this.index = Array.isArray(t) ? t.filter((x) => x && typeof x.id === 'string' && KINDS[x.kind]) : [];
    } catch { this.index = []; }
  }

  run(fn) { const p = this.chain.then(fn, fn); this.chain = p.catch(() => {}); return p; }

  async write(name, data) {
    const f = path.join(this.d.dir, name), tmp = f + '.part';
    await this.d.fs.writeFile(tmp, data);
    await this.d.fs.rename(tmp, f);
  }

  async saveIndex() { await this.write('index.json', JSON.stringify(this.index)); }

  /** The phone's "show": kept, and opened when it is fresh and his switch allows. Returns the answer for the phone. */
  async onShow(msg, ageS) {
    const kind = String(msg && msg.kind || '');
    const key = String(msg && msg.key || '');
    if (!KINDS[kind] || !ID.test(key)) return { ok: false, code: 'bad', te: 'ల్యాప్‌టాప్‌కి ఇది అర్థం కాలేదు (పాత ఫోన్ యాప్?).' };
    let item;
    try { item = clean(kind, msg.item); }
    catch (e) {
      if (!(e instanceof Bad)) throw e;
      this.d.log.warn(`studio: a ${kind} from the phone was not right (${e.message})`);
      return { ok: false, code: 'bad', te: `ల్యాప్‌టాప్ దీన్ని తీసుకోలేదు: ${e.message}.` };
    }
    const id = `${kind}-${key.replace(/[^A-Za-z0-9_-]/g, '_')}`;
    const thumb = picture(msg.thumb, 600_000);
    const rec = { id, kind, key, title: item.title, sub: subOf(kind, item), at: Math.max(0, Math.round(num(msg.at))), got: this.d.now(),
      thumb: thumb ? thumb.mime : '' };
    if (kind === 'pcb') {   // (for the PCB page's own list of boards)
      const d = item.design, bd = d.board && typeof d.board === 'object' ? d.board : {};
      rec.pcb = { w: Math.round(num(bd.w) * 10) / 10, h: Math.round(num(bd.h) * 10) / 10, n: d.parts.length, proj: str(d.proj, 40) };
    }
    await this.run(async () => {
      await this.write(id + '.json', JSON.stringify({ v: 1, ...rec, item }));
      if (thumb) await this.write(id + '.thumb', thumb.buf);
      else await this.d.fs.unlink(this.file(id, '.thumb')).catch(() => {});
      this.index = [rec, ...this.index.filter((x) => x.id !== id)];
      for (const old of this.index.splice(MAX_ITEMS)) {
        await this.d.fs.unlink(this.file(old.id, '.json')).catch(() => {});
        await this.d.fs.unlink(this.file(old.id, '.thumb')).catch(() => {});
      }
      await this.saveIndex();
    });
    this.d.log.info(`studio: ${kind} "${item.title}" from the phone kept (${id}; ${Math.round(ageS)} s old)`);
    this.d.emit('studio', this.list());
    const name = `${KINDS[kind].te} "${item.title}"`;
    if (ageS > FRESH_S) return { ok: true, id, te: `${name} ల్యాప్‌టాప్ షెల్ఫ్ 🗂️ లో పెట్టాను (ఆలస్యంగా వచ్చింది కాబట్టి తనంతట తెరవలేదు).` };
    if (!this.d.allowOpen()) return { ok: true, id, te: `${name} ల్యాప్‌టాప్ షెల్ఫ్ 🗂️ లో పెట్టాను. (ల్యాప్‌టాప్ Settings లో "📱 ఫోన్ / ⌚ వాచ్ నుంచి ల్యాప్‌టాప్ పనులు" ఆఫ్ — అందుకే తెరవలేదు.)` };
    let opened = false;
    try { opened = await this.d.open(id); } catch (e) { this.d.log.warn('studio: open failed ' + e.message); }
    return opened ? { ok: true, id, opened: true, te: `💻 ల్యాప్‌టాప్‌లో పెద్దగా తెరిచాను: ${name}` }
      : { ok: true, id, te: `${name} ల్యాప్‌టాప్ షెల్ఫ్ 🗂️ లో పెట్టాను, కానీ తెరవలేకపోయాను.` };
  }

  list() { return this.index.map((x) => ({ ...x })); }

  async get(id) {
    if (!this.index.some((x) => x.id === id)) return null;
    try { return JSON.parse(await this.d.fs.readFile(this.file(id, '.json'), 'utf8')); } catch { return null; }
  }

  thumbOf(id) {
    const r = this.index.find((x) => x.id === id);
    return r && r.thumb ? { file: this.file(id, '.thumb'), mime: r.thumb } : null;
  }

  /** Only the laptop's copy (asked first on the screen); the phone keeps its own. */
  async remove(id) {
    if (!this.index.some((x) => x.id === id)) return false;
    await this.run(async () => {
      this.index = this.index.filter((x) => x.id !== id);
      await this.d.fs.unlink(this.file(id, '.json')).catch(() => {});
      await this.d.fs.unlink(this.file(id, '.thumb')).catch(() => {});
      await this.saveIndex();
    });
    this.d.log.info(`studio: ${id} removed from the laptop shelf`);
    this.d.emit('studio', this.list());
    return true;
  }

  /** The PCB designs on the laptop shelf, in the PCB page's own list shape (its "తెరువు" opens one of these). */
  pcbList() {
    return this.index.filter((x) => x.kind === 'pcb').map((x) => ({ id: x.key, name: x.title, at: x.at, proj: (x.pcb && x.pcb.proj) || '',
      w: (x.pcb && x.pcb.w) || 0, h: (x.pcb && x.pcb.h) || 0, n: (x.pcb && x.pcb.n) || 0 }));
  }
}

module.exports = { Studio, clean, studioFile, typeOf, subOf, FILES, KINDS, FRESH_S, MAX_ITEMS, Bad };
