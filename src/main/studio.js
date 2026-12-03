'use strict';
// 🗂️ Phase 3.2: what he made in the phone's studios — 🛠️ 3D models, 🎮 games, ⚡ circuits, 🔌 PCBs — opened big on the
// laptop. The phone sends one with the link kind "show" (his tap on 💻 in the phone's studio shelf); it is kept here
// (data\studio, newest 300) and opened in a viewer window that runs the phone's OWN studio page (src/studios, copied by
// tools/copy-studios.js). The AI-written code of a 3D model or a game runs only inside the stage's sealed frame, exactly as on
// the phone, and the viewer windows have no network at all (studioview.js). 3.3A: circuits and PCBs made or changed here go
// back to the phone ("put"); 🎨 3.3C: so do 3D models and games made or changed by the laptop's studio AI (studiobuild.js).
// Pure Node: tested on a desk.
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
    return { title: title || '3D బొమ్మ', what: str(it.what, 600), model: str(it.model, 80), cost: Math.max(0, num(it.cost)), parts: ps, gone, paints,
      // (🎨 3.3C: what the phone keeps with a model, for one made or changed here)
      say: str(it.say, 240), estimated: !!it.estimated, repairs: Math.max(0, Math.round(num(it.repairs))), seconds: Math.round(num(it.seconds)) || -1,
      changes: Math.max(0, Math.round(num(it.changes))) };
  }
  if (kind === 'game') {
    const ps = parts(it.parts, 120, 200000, 3_000_000);
    const hero = it.heroPng ? picture(it.heroPng, 2_800_000) : null;
    if (hero && hero.mime !== 'image/png') throw new Bad('ఆట బొమ్మ సరిగ్గా లేదు');
    const broken = typeof it.brokenId === 'string' && ps.some((p) => p.id === it.brokenId) ? it.brokenId : '';
    return { title: title || 'ఆట', how: str(it.how, 1200), screen: it.screen === 'landscape' ? 'landscape' : 'portrait',
      best: Math.max(0, Math.round(num(it.best))), hero: str(it.hero, 40), heroPng: hero ? it.heroPng : '', cost: Math.max(0, num(it.cost)), parts: ps,
      // (🎨 3.3C: what the phone keeps with a game, for one made or repaired here)
      what: str(it.what, 600), model: str(it.model, 80), say: str(it.say, 240), estimated: !!it.estimated, repairs: Math.max(0, Math.round(num(it.repairs))),
      seconds: Math.round(num(it.seconds)) || -1, brokenId: broken, brokenMsg: broken ? str(it.brokenMsg, 400) : '' };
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

/** What goes to the phone with a "put" (only what its screen keeps; a game's hero picture stays on the phone). */
const SENDS = new Set(['lab', 'pcb', '3d', 'game']);
function putItem(kind, it) {
  if (kind === 'lab') return { title: it.title, board: it.board };
  if (kind === 'pcb') return { title: it.title, design: it.design };
  if (kind === '3d') {
    return { title: it.title, what: it.what || '', model: it.model || '', say: it.say || '', cost: it.cost || 0, estimated: !!it.estimated, repairs: it.repairs || 0,
      seconds: it.seconds == null ? -1 : it.seconds, changes: it.changes || 0, parts: it.parts.map((p) => ({ id: p.id, status: p.status || p.id, code: p.code })),
      gone: it.gone || [], paints: it.paints || [] };
  }
  return { title: it.title, what: it.what || '', model: it.model || '', how: it.how || '', say: it.say || '', screen: it.screen, best: it.best || 0, hero: it.hero || '',
    cost: it.cost || 0, estimated: !!it.estimated, repairs: it.repairs || 0, seconds: it.seconds == null ? -1 : it.seconds,
    parts: it.parts.map((p) => ({ id: p.id, status: p.status || p.id, code: p.code })), broken_id: it.brokenId || '', broken_msg: it.brokenMsg || '' };
}

class Studio {
  /**
   * d: { dir, fs (node:fs/promises-like: readFile, writeFile, rename, unlink, mkdir, readdir, access), log, now,
   *      open(id) → Promise<bool>, allowOpen() → bool (his PC switch "📱 ఫోన్ / ⌚ వాచ్ నుంచి ల్యాప్‌టాప్ పనులు"),
   *      emit(type, data), send(kind, fields) → Promise<bool> (the link), paired() → bool, showpieces (folder), newId() }
   */
  constructor(d) { this.d = d; this.index = []; this.outbox = []; this.chain = Promise.resolve(); this.spCache = null; }

  file(id, ext) { return path.join(this.d.dir, id + ext); }

  async init() {
    await this.d.fs.mkdir(this.d.dir, { recursive: true });
    try {
      const t = JSON.parse(await this.d.fs.readFile(path.join(this.d.dir, 'index.json'), 'utf8'));
      this.index = Array.isArray(t) ? t.filter((x) => x && typeof x.id === 'string' && KINDS[x.kind]) : [];
    } catch { this.index = []; }
    try {
      const o = JSON.parse(await this.d.fs.readFile(path.join(this.d.dir, 'outbox.json'), 'utf8'));
      this.outbox = Array.isArray(o) ? o.filter((x) => x && /^[0-9a-f]{16}$/.test(x.pid) && this.index.some((r) => r.id === x.id)) : [];
    } catch { this.outbox = []; }
  }

  run(fn) { const p = this.chain.then(fn, fn); this.chain = p.catch(() => {}); return p; }

  async write(name, data) {
    const f = path.join(this.d.dir, name), tmp = f + '.part';
    await this.d.fs.writeFile(tmp, data);
    await this.d.fs.rename(tmp, f);
  }

  async saveIndex() { await this.write('index.json', JSON.stringify(this.index)); await this.write('outbox.json', JSON.stringify(this.outbox)); }

  changed() { this.d.emit('studio', this.list()); }

  rec(id) { return this.index.find((x) => x.id === id) || null; }

  /** Writes one record (its item, its picture: a Buffer, null = remove, undefined = keep) and puts it first. */
  async store(rec, item, thumbBuf) {
    if (rec.kind === 'pcb') {   // (for the PCB page's own list of boards)
      const d = item.design, bd = d.board && typeof d.board === 'object' ? d.board : {};
      rec.pcb = { w: Math.round(num(bd.w) * 10) / 10, h: Math.round(num(bd.h) * 10) / 10, n: d.parts.length, proj: str(d.proj, 40) };
    }
    rec.title = item.title;
    rec.sub = subOf(rec.kind, item);
    await this.write(rec.id + '.json', JSON.stringify({ v: 1, ...rec, item }));
    if (thumbBuf) await this.write(rec.id + '.thumb', thumbBuf);
    else if (thumbBuf === null) { await this.d.fs.unlink(this.file(rec.id, '.thumb')).catch(() => {}); rec.thumb = ''; }
    this.index = [rec, ...this.index.filter((x) => x.id !== rec.id)];
    for (const old of this.index.splice(MAX_ITEMS)) {
      this.outbox = this.outbox.filter((x) => x.id !== old.id);
      await this.d.fs.unlink(this.file(old.id, '.json')).catch(() => {});
      await this.d.fs.unlink(this.file(old.id, '.thumb')).catch(() => {});
    }
    await this.saveIndex();
  }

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
    await this.run(async () => {
      const old = this.rec(id);
      if (old && old.dirty) await this.keepLaptopCopy(old);   // (his laptop changes not on the phone yet: never lost)
      const rec = { id, kind, key, origin: 'phone', phoneKey: key, ver: Math.max(0, Math.round(num(msg.ver))), rev: 0, dirty: false, state: 'onphone', stateTe: '',
        at: Math.max(0, Math.round(num(msg.at))), got: this.d.now(), thumb: thumb ? thumb.mime : '' };
      this.outbox = this.outbox.filter((x) => x.id !== id);
      await this.store(rec, item, thumb ? thumb.buf : null);
    });
    this.d.log.info(`studio: ${kind} "${item.title}" from the phone kept (${id}; ${Math.round(ageS)} s old)`);
    this.changed();
    const name = `${KINDS[kind].te} "${item.title}"`;
    if (ageS > FRESH_S) return { ok: true, id, te: `${name} ల్యాప్‌టాప్ షెల్ఫ్ 🗂️ లో పెట్టాను (ఆలస్యంగా వచ్చింది కాబట్టి తనంతట తెరవలేదు).` };
    if (!this.d.allowOpen()) return { ok: true, id, te: `${name} ల్యాప్‌టాప్ షెల్ఫ్ 🗂️ లో పెట్టాను. (ల్యాప్‌టాప్ Settings లో "📱 ఫోన్ / ⌚ వాచ్ నుంచి ల్యాప్‌టాప్ పనులు" ఆఫ్ — అందుకే తెరవలేదు.)` };
    let opened = false;
    try { opened = await this.d.open(id); } catch (e) { this.d.log.warn('studio: open failed ' + e.message); }
    return opened ? { ok: true, id, opened: true, te: `💻 ల్యాప్‌టాప్‌లో పెద్దగా తెరిచాను: ${name}` }
      : { ok: true, id, te: `${name} ల్యాప్‌టాప్ షెల్ఫ్ 🗂️ లో పెట్టాను, కానీ తెరవలేకపోయాను.` };
  }

  /** (inside run) His unsent laptop version, kept beside the phone's new one as its own laptop record. */
  async keepLaptopCopy(old) {
    const r = await this.readRec(old.id);
    if (!r || !r.item) return;
    const t = this.d.now();
    const copy = { ...old, id: `${old.id}-pc${t.toString(36)}`, key: old.kind === 'pcb' ? `${old.key}-pc${t.toString(36)}` : String(t),   // (the phone files a circuit / model / game by its time)
      origin: 'laptop', phoneKey: '', ver: 0, dirty: true, state: '', stateTe: '', got: t };
    const item = { ...r.item, title: r.item.title + ' (ల్యాప్‌టాప్)' };
    if (old.kind === 'pcb') { item.design = { ...item.design, id: `${item.design.id}_pc${t.toString(36)}`.slice(0, 48), name: item.title }; copy.key = item.design.id; copy.id = 'pcb-' + copy.key; }
    let thumb;
    try { thumb = old.thumb ? await this.d.fs.readFile(this.file(old.id, '.thumb')) : null; } catch { thumb = null; }
    await this.store(copy, item, thumb);
    this.d.log.info(`studio: the laptop's unsent changes kept as ${copy.id}`);
  }

  list() { return this.index.map((x) => ({ ...x })); }

  async readRec(id) { try { return JSON.parse(await this.d.fs.readFile(this.file(id, '.json'), 'utf8')); } catch { return null; } }

  async get(id) {
    if (typeof id === 'string' && id.startsWith('sp-')) return this.showpiece(id);
    if (!this.index.some((x) => x.id === id)) return null;
    return this.readRec(id);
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
      this.outbox = this.outbox.filter((x) => x.id !== id);
      await this.d.fs.unlink(this.file(id, '.json')).catch(() => {});
      await this.d.fs.unlink(this.file(id, '.thumb')).catch(() => {});
      await this.saveIndex();
    });
    this.d.log.info(`studio: ${id} removed from the laptop shelf`);
    this.changed();
    return true;
  }

  /** The PCB designs on the laptop shelf, in the PCB page's own list shape (its "తెరువు" opens one of these). */
  pcbList() {
    return this.index.filter((x) => x.kind === 'pcb').map((x) => ({ id: x.key, name: x.title, at: x.at, proj: (x.pcb && x.pcb.proj) || '',
      w: (x.pcb && x.pcb.w) || 0, h: (x.pcb && x.pcb.h) || 0, n: (x.pcb && x.pcb.n) || 0 }));
  }

  // ---------------------------------------------------------------- 3.3A: made / changed on the laptop

  /** ⚡ A new, empty circuit (the lab's own tools and ready boards are on its page). Returns its id. */
  async newLab() {
    const t = this.d.now();
    const rec = { id: `lab-${t}`, kind: 'lab', key: String(t), origin: 'laptop', phoneKey: '', ver: 0, rev: 0, dirty: false, state: '', stateTe: '', at: t, got: t, thumb: '' };
    await this.run(() => this.store(rec, { title: 'నా సర్క్యూట్', board: { parts: [], wires: [] }, cost: 0 }, null));
    this.changed();
    return rec.id;
  }

  /**
   * A change from a viewer page: ⚡ the lab's board, or 🔌 the PCB page's design (a new design id makes a new laptop record —
   * a ready board he opened, or a copy). thumb: base64 PNG (the lab's own picture). Returns the record id now shown.
   */
  async update(id, patch) {
    patch = patch && typeof patch === 'object' ? patch : {};
    return this.run(async () => {
      let rec = this.rec(id);
      if (patch.design && typeof patch.design === 'object') {   // 🔌 the PCB page names the design it saves
        const did = String(patch.design.id || '');
        if (!/^[A-Za-z0-9_-]{1,48}$/.test(did)) throw new Bad('PCB డిజైన్ సరిగ్గా లేదు');
        const pid = 'pcb-' + did;
        rec = this.rec(pid);
        if (!rec) {
          const t = this.d.now();
          rec = { id: pid, kind: 'pcb', key: did, origin: 'laptop', phoneKey: '', ver: 0, rev: 0, dirty: false, state: '', stateTe: '', at: t, got: t, thumb: '' };
        }
      }
      if (!rec || (rec.kind !== 'lab' && rec.kind !== 'pcb')) throw new Bad('ఇది ఇక్కడ మార్చేది కాదు');
      const old = await this.readRec(rec.id);
      const base = old && old.item ? old.item : {};
      const raw = rec.kind === 'lab'
        ? { title: typeof patch.title === 'string' && patch.title.trim() ? patch.title : (patch.board && patch.board.title) || base.title, board: patch.board || base.board, cost: base.cost }
        : { title: patch.design ? patch.design.name : base.title, design: patch.design || base.design };
      const item = clean(rec.kind, raw);
      if (rec.kind === 'lab' && item.board && typeof item.board.title !== 'string') item.board = { ...item.board, title: item.title };
      const same = old && old.item && JSON.stringify(old.item) === JSON.stringify(item);
      const thumb = picture(patch.thumb, 600_000);
      if (same && !thumb) return rec.id;
      if (!same) { rec.rev = (rec.rev || 0) + 1; rec.dirty = true; rec.state = ''; rec.stateTe = ''; }
      rec.at = this.d.now();
      if (thumb) rec.thumb = thumb.mime;
      await this.store(rec, item, thumb ? thumb.buf : undefined);
      return rec.id;
    }).then((rid) => { this.changed(); return rid; });
  }

  /** 📱 One laptop record to the phone (his tap, or its viewer closing with changes). */
  async toPhone(id) {
    const rec = this.rec(id);
    if (!rec || !SENDS.has(rec.kind)) return { ok: false, te: 'ఇది ఫోన్‌కి పంపేది కాదు.' };
    if (!this.d.paired()) return { ok: false, te: 'ఫోన్ జత లేదు — ⚙️ Settings → 📱 ఫోన్ జత.' };
    const r = await this.readRec(id);
    if (!r || !r.item) return { ok: false, te: 'ఇది దొరకలేదు.' };
    if (rec.kind === 'lab' && !(Array.isArray(r.item.board.parts) && r.item.board.parts.length) && !r.item.board.sld) return { ok: false, te: 'సర్క్యూట్ ఖాళీగా ఉంది — ముందు ఏదైనా పెట్టండి.' };
    let thumb = '';
    try { if (rec.thumb) thumb = (await this.d.fs.readFile(this.file(id, '.thumb'))).toString('base64'); } catch { thumb = ''; }
    const pid = this.d.newId();
    await this.run(async () => {
      this.outbox = [...this.outbox.filter((x) => x.id !== id), { pid, id, rev: rec.rev || 0, at: this.d.now(), sentAt: 0, tries: 0 }];
      rec.state = 'sending'; rec.stateTe = '';
      await this.saveIndex();
    });
    this.changed();
    await this.flushNow(false, { [pid]: thumb });
    return { ok: true, te: '📱 ఫోన్‌కి పంపాను. ఫోన్‌లో Jarvis తెరిచినప్పుడు (లేదా అరగంటలో) సేవ్ అవుతుంది.' };
  }

  /** Sends what waits: new ones now; again when the phone shows up (after 2 min) or every 6 h. thumbs: pid → base64. */
  async flushNow(again, thumbs) {
    if (!this.outbox.length || !this.d.paired()) return 0;
    const now = this.d.now();
    let n = 0;
    for (const e of this.outbox.slice()) {
      if (e.sentAt && !(again && now - e.sentAt > 2 * 60e3) && now - e.sentAt < 6 * 3600e3) continue;
      const rec = this.rec(e.id), r = rec && await this.readRec(e.id);
      if (!rec || !r || !r.item) { this.outbox = this.outbox.filter((x) => x !== e); continue; }
      let thumb = thumbs && thumbs[e.pid];
      if (thumb === undefined) { try { thumb = rec.thumb ? (await this.d.fs.readFile(this.file(e.id, '.thumb'))).toString('base64') : ''; } catch { thumb = ''; } }
      const item = putItem(rec.kind, r.item);
      const fields = { pid: e.pid, lid: rec.id, rev: e.rev, kind: rec.kind, key: rec.phoneKey || rec.key, base: rec.ver || 0, item };
      if (thumb && thumb.length <= 600_000 && rec.kind === 'lab') fields.thumb = thumb;   // (the phone draws a 3D model's / game's picture itself)
      const ok = await this.d.send('put', fields);
      if (ok) { e.sentAt = now; e.tries = (e.tries || 0) + 1; n++; }
    }
    await this.run(() => this.saveIndex());
    return n;
  }
  flush() { return this.flushNow(false); }
  onPhoneSeen() { return this.outbox.length ? this.flushNow(true) : Promise.resolve(0); }

  /** The phone's answers to puts: {oks: [{pid, ok, te, key, ver}]}. */
  async onPutOk(m) {
    const list = Array.isArray(m && m.oks) ? m.oks.slice(0, 50) : [];
    let n = 0;
    await this.run(async () => {
      for (const a of list) {
        const e = a && this.outbox.find((x) => x.pid === a.pid);
        if (!e) continue;
        this.outbox = this.outbox.filter((x) => x !== e);
        const rec = this.rec(e.id);
        if (!rec) continue;
        n++;
        if (a.ok) {
          if (typeof a.key === 'string' && ID.test(a.key)) rec.phoneKey = a.key;
          rec.ver = Math.max(0, Math.round(num(a.ver)));
          if ((rec.rev || 0) === e.rev) rec.dirty = false;
          rec.state = rec.dirty ? '' : 'onphone';
          rec.stateTe = str(a.te, 300);
        } else { rec.state = 'failed'; rec.stateTe = str(a.te, 300) || 'ఫోన్ సేవ్ చేయలేకపోయింది.'; }
      }
      if (n) await this.saveIndex();
    });
    if (n) { this.d.log.info(`studio: the phone answered ${n} laptop change(s)`); this.changed(); }
    return n;
  }

  // ---------------------------------------------------------------- 🎨 3.3C: 3D models and games made / changed by the laptop's studio AI

  /** A 🛠️ model or a 🎮 game the AI made or changed here. id '' (or one no longer here) = a new laptop record. Returns its id. */
  async saveMade(id, kind, raw) {
    if (kind !== '3d' && kind !== 'game') throw new Bad('ఇది ఇక్కడ తయారయ్యేది కాదు');
    const item = clean(kind, raw);
    const rid = await this.run(async () => {
      let rec = id ? this.rec(id) : null;
      if (rec && rec.kind !== kind) rec = null;
      if (!rec) {
        let t = this.d.now();
        while (this.rec(`${kind}-${t}`)) t++;
        rec = { id: `${kind}-${t}`, kind, key: String(t), origin: 'laptop', phoneKey: '', ver: 0, rev: 0, dirty: false, state: '', stateTe: '', at: t, got: t, thumb: '' };
      }
      rec.rev = (rec.rev || 0) + 1; rec.dirty = true; rec.state = ''; rec.stateTe = '';
      rec.at = this.d.now();
      await this.store(rec, item, undefined);
      return rec.id;
    });
    this.changed();
    return rid;
  }

  /** A small picture of a 3D model / game for the shelf (its window's stage drew it); it does not count as a change. */
  async setThumb(id, b64) {
    const rec = this.rec(id), t = picture(b64, 600_000);
    if (!rec || !t || (rec.kind !== '3d' && rec.kind !== 'game')) return false;
    await this.run(async () => { await this.write(rec.id + '.thumb', t.buf); rec.thumb = t.mime; await this.saveIndex(); });
    this.changed();
    return true;
  }

  // ---------------------------------------------------------------- 🏆 the hand-made 3D showpieces (₹0, read-only)

  async showpieces() {
    if (this.spCache) return this.spCache;
    const out = [];
    try {
      for (const f of (await this.d.fs.readdir(this.d.showpieces)).filter((n) => /^[a-z0-9_-]{1,40}\.json$/.test(n)).sort()) {
        try {
          const b = JSON.parse(await this.d.fs.readFile(path.join(this.d.showpieces, f), 'utf8'));
          out.push({ id: 'sp-' + f.slice(0, -5), title: str(b.title, 80) || f, what: str(b.what, 200), n: Array.isArray(b.parts) ? b.parts.length : 0 });
        } catch { /* (a bad file is skipped) */ }
      }
    } catch { /* (no folder: none) */ }
    this.spCache = out;
    return out;
  }

  async showpiece(id) {
    const name = String(id).slice(3);
    if (!/^[a-z0-9_-]{1,40}$/.test(name) || !this.d.showpieces) return null;
    try {
      const b = JSON.parse(await this.d.fs.readFile(path.join(this.d.showpieces, name + '.json'), 'utf8'));
      const item = clean('3d', { ...b, parts: (b.parts || []).map((p) => ({ ...p, label: String(p.status || p.id || '').split(' ')[0] })) });
      return { v: 1, id, kind: '3d', key: id, origin: 'showpiece', title: item.title, sub: subOf('3d', item) + ' · 🏆 ₹0', item };
    } catch { return null; }
  }
}

module.exports = { Studio, clean, putItem, studioFile, typeOf, subOf, FILES, KINDS, FRESH_S, MAX_ITEMS, Bad };
