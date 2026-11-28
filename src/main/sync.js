'use strict';
// Phase 3.1: Anil's 🧠 memories, 🎯 missions, 📝 notes and 📔 diary on the laptop too.
// The PHONE keeps the one true copy. This laptop keeps a mirror, locked with Windows' own lock, and every change
// made here (add, delete, mission done) is a request to the phone; the phone does it and sends the new state back.
// So the two can never disagree for long, and nothing is lost if the laptop is off for days.
//
// Messages (on the existing locked link; see jarvis-pc-plan.md "దశ 3.1"):
//   phone -> PC  sync {seq, base, full, put:{list:[items]}, del:{list:[ids]}, diaryOn, done:[eid], fail:[{eid, why}], off?}
//   PC -> phone  sync_req {have}   sync_ack {seq}   edit {edits:[{eid, list, op, id?, text?, date?}]}
// Never synced: keys, OTPs, call details, money SMS digits, Amma's talk, other people's places, car cam details, faces.

const crypto = require('node:crypto');

const LISTS = ['mem', 'mis', 'note', 'diary'];
const CAP = { mem: 400, mis: 300, note: 3000, diary: 20000 };
const TEXT_MAX = { mem: 400, mis: 300, note: 2000, diary: 8000 };
const OPS = { mem: ['add', 'del'], mis: ['add', 'del', 'done', 'undone'], note: ['add', 'del'], diary: ['add', 'del'] };
const ID = /^[A-Za-z0-9_.:-]{1,48}$/;
const NAME = { mem: '🧠 జ్ఞాపకం', mis: '🎯 మిషన్', note: '📝 నోట్', diary: '📔 డైరీ' };

function blank() {
  return { v: 1, seq: 0, at: 0, diaryOn: false, off: false, lists: { mem: {}, mis: {}, note: {}, diary: {} }, outbox: [], failed: [], reqAt: 0 };
}

function cleanItem(list, o) {
  if (!o || typeof o !== 'object' || typeof o.id !== 'string' || !ID.test(o.id)) return null;
  const out = { id: o.id, text: typeof o.text === 'string' ? o.text.slice(0, TEXT_MAX[list]) : '', t: Number.isFinite(o.t) ? o.t : 0 };
  if (list === 'mis') { out.done = o.done === true; if (Number.isFinite(o.doneAt)) out.doneAt = o.doneAt; }
  if (list === 'diary') out.date = typeof o.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(o.date) ? o.date : '';
  return out;
}

function trimText(s, max) { return String(s == null ? '' : s).replace(/[\u0000-\u0009\u000b-\u001f\u007f]/g, '').trim().slice(0, max); }

class Sync {
  // d: { load(): Promise<obj|null>, save(obj): Promise, send(kind, fields): Promise<bool>, paired(): bool, log, emit(type, data), now(),
  //      flushDelay?: ms — edits made close together go in ONE message (the free relay allows 250 a day) }
  constructor(d) { this.d = d; this.s = blank(); this.chain = Promise.resolve(); this.ft = null; }
  now() { return this.d.now ? this.d.now() : Date.now(); }

  async init() {
    try {
      const o = await this.d.load();
      if (o && o.v === 1 && o.lists) this.s = Object.assign(blank(), o, { lists: Object.assign(blank().lists, o.lists) });
    } catch (e) { this.d.log.warn('sync: the mirror could not be opened; starting empty (' + e.message + ')'); }
    return this;
  }

  // One thing at a time (a phone batch, a laptop edit, a clear): the mirror never sees two at once.
  run(fn) { const p = this.chain.then(fn, fn); this.chain = p.catch(() => {}); return p; }
  async save() { try { await this.d.save(this.s); } catch (e) { this.d.log.warn('sync: mirror not saved: ' + e.message); } }
  changed() { this.d.emit('notes', this.view()); }

  // ---------- from the phone ----------
  onSync(m) { return this.run(() => this.applySync(m)); }

  async applySync(m) {
    const seq = Number.isInteger(m.seq) && m.seq > 0 ? m.seq : null;
    if (!seq) { this.d.log.warn('sync: a batch without a good number (ignored)'); return; }
    if (m.off) {   // he switched sync off on the phone: the laptop copy goes
      const keepOut = this.s.outbox.length;
      this.s = Object.assign(blank(), { off: true, seq, at: this.now() });
      if (keepOut) this.d.log.info(`sync: ${keepOut} laptop change(s) dropped (sync is off on the phone)`);
      await this.save(); this.changed();
      this.d.log.info('sync: the phone switched sync off — laptop copy cleared');
      await this.d.send('sync_ack', { seq });
      return;
    }
    if (!m.full && m.base !== this.s.seq) {   // a change on a state this laptop does not have: ask for everything
      this.d.log.info(`sync: change ${seq} builds on ${m.base}, this laptop has ${this.s.seq} — asking for all`);
      await this.request(true);
      return;
    }
    const put = m.put && typeof m.put === 'object' ? m.put : {};
    const del = m.del && typeof m.del === 'object' ? m.del : {};
    const diaryOn = m.diaryOn === true;
    let n = 0;
    for (const l of LISTS) {
      if (l === 'diary' && !diaryOn) { this.s.lists.diary = {}; continue; }
      if (m.full) this.s.lists[l] = {};
      const into = this.s.lists[l];
      for (const id of Array.isArray(del[l]) ? del[l] : []) if (typeof id === 'string' && into[id]) { delete into[id]; n++; }
      for (const raw of Array.isArray(put[l]) ? put[l] : []) {
        const it = cleanItem(l, raw);
        if (!it) continue;
        if (!into[it.id] && Object.keys(into).length >= CAP[l]) continue;
        into[it.id] = it; n++;
      }
    }
    this.s.off = false; this.s.diaryOn = diaryOn; this.s.seq = seq; this.s.at = this.now();
    // the laptop's own changes the phone has now done (or refused)
    const done = new Set((Array.isArray(m.done) ? m.done : []).filter((x) => typeof x === 'string'));
    const fail = (Array.isArray(m.fail) ? m.fail : []).filter((f) => f && typeof f.eid === 'string');
    for (const f of fail) {
      const e = this.s.outbox.find((x) => x.eid === f.eid);
      this.s.failed.unshift({ eid: f.eid, why: trimText(f.why, 120) || 'ఫోన్ ఒప్పుకోలేదు', text: e ? trimText(e.text, 80) : '', at: this.now() });
      done.add(f.eid);
    }
    this.s.failed = this.s.failed.slice(0, 10);
    const before = this.s.outbox.length;
    this.s.outbox = this.s.outbox.filter((e) => !done.has(e.eid));
    await this.save(); this.changed();
    this.d.log.info(`sync: phone batch ${seq} (${m.full ? 'everything' : 'changes'}) applied — ${n} item(s); ${before - this.s.outbox.length} laptop change(s) done${fail.length ? `, ${fail.length} refused` : ''}`);
    if (fail.length) this.d.emit('note', `📱 ఫోన్ ${fail.length} మార్పు(లు) చేయలేకపోయింది: ${this.s.failed[0].why}`);
    await this.d.send('sync_ack', { seq });
    if (this.s.outbox.some((e) => !e.sentAt)) await this.flushNow(false);
  }

  // Any message from the phone means it is reachable now: laptop changes waiting > 2 min go again.
  onPhoneSeen() { if (this.s.outbox.length) return this.run(() => this.flushNow(true)); return Promise.resolve(); }

  // ---------- to the phone ----------
  // Asks the phone for what is new (or for everything, when this laptop has nothing). force: also within 10 minutes.
  async request(force) {
    if (!this.d.paired()) return false;
    const now = this.now();
    if (!force && now - this.s.reqAt < 10 * 60e3) return false;
    this.s.reqAt = now; await this.save();
    const ok = await this.d.send('sync_req', { have: this.s.seq });
    this.d.log.info(`sync: asked the phone for news (have ${this.s.seq})${ok ? '' : ' — not sent'}`);
    return ok;
  }

  // A change made on the laptop (Settings sheet or the brain). Shown at once with ⏳ until the phone has done it.
  edit(list, op, f) { return this.run(() => this.addEdit(list, op, f || {})); }

  async addEdit(list, op, f) {
    if (!LISTS.includes(list) || !(OPS[list] || []).includes(op)) return { ok: false, te: 'ఆ మార్పు నాకు తెలియదు.' };
    if (!this.d.paired()) return { ok: false, te: 'ఫోన్ జత లేదు — నోట్స్ ఫోన్‌లోనే ఉంటాయి, అందుకే ఇప్పుడు సేవ్ చేయలేను.' };
    if (this.s.off) return { ok: false, te: 'ఫోన్‌లో నోట్స్ sync ఆఫ్ లో ఉంది (💻 ల్యాప్‌టాప్ జత స్క్రీన్‌లో ఆన్ చేయవచ్చు).' };
    if (list === 'diary' && !this.s.diaryOn) return { ok: false, te: 'ఫోన్‌లో 📔 డైరీ sync ఆఫ్ లో ఉంది.' };
    const e = { eid: crypto.randomBytes(8).toString('hex'), list, op, at: this.now(), sentAt: 0, tries: 0 };
    if (op === 'add') {
      e.text = trimText(f.text, TEXT_MAX[list]);
      if (!e.text) return { ok: false, te: 'ఖాళీగా ఉంది — ఏమి రాయాలో చెప్పండి.' };
      if (list === 'diary' && typeof f.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(f.date)) e.date = f.date;
    } else {
      const id = String(f.id || '');
      if (id.startsWith('p-')) {   // a change still waiting here: just take it back
        this.s.outbox = this.s.outbox.filter((x) => 'p-' + x.eid !== id);
        await this.save(); this.changed();
        return { ok: true, te: 'సరే, అది ఫోన్‌కి వెళ్లకముందే తీసేశాను.' };
      }
      if (!ID.test(id) || !this.s.lists[list][id]) return { ok: false, te: 'అది దొరకలేదు (ఇప్పటికే తీసేశారేమో).' };
      e.id = id;
      e.text = trimText(this.s.lists[list][id].text, 80);
    }
    if (this.s.outbox.length >= 100) return { ok: false, te: 'ఫోన్‌కి వెళ్లాల్సిన మార్పులు చాలా ఉన్నాయి — ముందు ఫోన్‌లో Jarvis ఒకసారి తెరవండి.' };
    this.s.outbox.push(e);
    await this.save(); this.changed();
    if (this.d.flushDelay > 0) { clearTimeout(this.ft); this.ft = setTimeout(() => { this.ft = null; this.flush().catch(() => {}); }, this.d.flushDelay); }
    else await this.flushNow(false);
    return { ok: true, eid: e.eid, te: this.saidLine(list, op) };
  }

  saidLine(list, op) {
    const tail = ' ఫోన్ Jarvis కి కూడా చేరుతుంది (ఫోన్ తర్వాతిసారి చూసినప్పుడు).';
    if (op === 'add') return (list === 'mem' ? 'గుర్తుంచుకున్నాను.' : list === 'mis' ? 'మిషన్ జోడించాను.' : list === 'note' ? 'నోట్ రాశాను.' : 'డైరీలో రాశాను.') + tail;
    if (op === 'done') return 'మిషన్ పూర్తయినట్టు గుర్తుపెట్టాను.' + tail;
    if (op === 'undone') return 'మిషన్ మళ్ళీ తెరిచాను.' + tail;
    return `${NAME[list]} తీసేయమని ఫోన్‌కి చెప్పాను.`;
  }

  flush() { return this.run(() => this.flushNow(false)); }

  // Sends waiting laptop changes (at most 20 in one message). again: also those sent > 2 minutes ago.
  // Not-yet-done changes go again every 6 hours (the relay keeps a message only 12 hours).
  async flushNow(again) {
    if (!this.s.outbox.length || !this.d.paired()) return false;
    const now = this.now();
    const due = this.s.outbox.filter((e) => !e.sentAt || (again && now - e.sentAt > 2 * 60e3) || now - e.sentAt > 6 * 3600e3).slice(0, 20);
    if (!due.length) return false;
    const edits = due.map((e) => { const o = { eid: e.eid, list: e.list, op: e.op }; if (e.op === 'add') { o.text = e.text; if (e.date) o.date = e.date; } else o.id = e.id; return o; });
    const ok = await this.d.send('edit', { edits });
    if (ok) { for (const e of due) { e.sentAt = now; e.tries++; } await this.save(); }
    return ok;
  }

  // Unpaired, a new QR, or the phone said bye: this laptop forgets the copy.
  clear(why) {
    return this.run(async () => {
      const had = Object.values(this.s.lists).reduce((a, l) => a + Object.keys(l).length, 0);
      this.s = blank(); await this.save(); this.changed();
      if (had) this.d.log.info(`sync: laptop copy cleared (${why})`);
    });
  }

  // ---------- reading ----------
  view() {
    const lists = {}, counts = {};
    for (const l of LISTS) {
      const items = Object.values(this.s.lists[l]).map((x) => ({ ...x }));
      for (const e of this.s.outbox.filter((x) => x.list === l)) {
        if (e.op === 'add') items.push({ id: 'p-' + e.eid, text: e.text, date: e.date || '', t: e.at, done: false, pending: 'add' });
        else { const it = items.find((x) => x.id === e.id); if (it) it.pending = e.op; }
      }
      items.sort(l === 'diary' ? (a, b) => (b.date || '').localeCompare(a.date || '') || (b.t || 0) - (a.t || 0) : (a, b) => (b.t || 0) - (a.t || 0));
      lists[l] = items; counts[l] = Object.keys(this.s.lists[l]).length;
    }
    return { paired: this.d.paired(), seq: this.s.seq, at: this.s.at, diaryOn: this.s.diaryOn, off: this.s.off, lists, counts, waiting: this.s.outbox.length, failed: this.s.failed.slice(0, 5) };
  }

  // For the brain: newest memories and the open missions (with ids, so it can mark one done). Never the diary.
  context(maxChars) {
    const max = maxChars || 1800;
    const out = [];
    let size = 0;
    const mems = Object.values(this.s.lists.mem).sort((a, b) => (b.t || 0) - (a.t || 0));
    for (const m of mems) { const line = '- ' + m.text; if (size + line.length > max) break; out.push(line); size += line.length; }
    const open = Object.values(this.s.lists.mis).filter((m) => !m.done).sort((a, b) => (b.t || 0) - (a.t || 0)).slice(0, 12);
    let txt = out.length ? 'Anil గురించి గుర్తున్నవి (అతని ఫోన్ నుంచి, కొత్తవి ముందు):\n' + out.join('\n') : '';
    if (open.length) txt += (txt ? '\n' : '') + 'తెరిచి ఉన్న మిషన్లు [id]:\n' + open.map((m) => `- [${m.id}] ${m.text.slice(0, 120)}`).join('\n');
    return txt;
  }

  // Words search over memories, notes, missions and the diary (for the brain's "find", when he asks).
  find(query, max) {
    const words = String(query || '').toLowerCase().replace(/[​-‍]/g, '').split(/[\s,.!?]+/).filter((w) => w.length >= 2).slice(0, 8);
    if (!words.length) return [];
    const hits = [];
    for (const l of LISTS) {
      for (const it of Object.values(this.s.lists[l])) {
        const t = String(it.text).toLowerCase().replace(/[​-‍]/g, '');
        const score = words.filter((w) => t.includes(w)).length;
        if (score) hits.push({ score, list: l, id: it.id, text: it.text.slice(0, 300), date: it.date || '', done: it.done, t: it.t || 0 });
      }
    }
    hits.sort((a, b) => b.score - a.score || b.t - a.t);
    return hits.slice(0, max || 8).map(({ score, t, ...h }) => h);
  }

  // The brain's "notes" tool. Nothing is ever deleted from here (deleting is only by his tap, asked first).
  async tool(action, a) {
    a = a || {};
    if (action === 'remember') return this.edit('mem', 'add', { text: a.text });
    if (action === 'add_note') return this.edit('note', 'add', { text: a.text });
    if (action === 'add_mission') return this.edit('mis', 'add', { text: a.text });
    if (action === 'complete_mission') {
      let id = String(a.id || '').replace(/^\[|\]$/g, '');
      if (!this.s.lists.mis[id] && a.text) { const hit = this.find(a.text, 3).find((h) => h.list === 'mis' && !h.done); if (hit) id = hit.id; }
      return this.edit('mis', 'done', { id });
    }
    if (action === 'find') {
      const hits = this.find(a.query || a.text);
      if (!this.s.seq) return { ok: false, te: 'ఫోన్ నుంచి నోట్స్ ఇంకా రాలేదు (మొదటి sync కాలేదు).' };
      return { ok: true, te: hits.length ? `${hits.length} దొరికాయి.` : 'అలాంటిది ఏదీ దొరకలేదు.', data: { found: hits } };
    }
    return { ok: false, te: 'ఆ పని నాకు తెలియదు.' };
  }
}

module.exports = { Sync, LISTS, OPS, TEXT_MAX, cleanItem };
