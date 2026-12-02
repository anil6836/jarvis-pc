'use strict';
// 🎨 3.3C: ONE monthly AI limit for the studios, phone and laptop together (his phone's ⚙️ → 🛠️ వర్క్‌షాప్ హద్దు).
// Every studio AI job on the laptop is written here with what it really cost (₹, the phone's price list) and sent to the phone
// (link kind "spend"); the phone adds it to its own month (its "💻 ల్యాప్‌టాప్" share) and answers with its month's total and
// its limit (kind "money"). The laptop's view of the month = the phone's last total + the laptop's jobs the phone has not taken
// yet — so the limit holds even while the phone is away. No paid job starts on the laptop until the phone has told its limit
// once (so a lower limit he set on the phone is never stepped over). Pure Node: tested on a desk.
//
// laptop → phone  spend {items: [{sid, at (ms), st: 'p'|'c'|'w'|'g', inr, one, what}]}   (items [] = "tell me your month")
// phone → laptop  money {month: 'YYYY-MM', spent, limit, lap, at (ms), done: [sid], models: {workshop, pcb, lab, game}}
const path = require('node:path');

const SID = /^[0-9a-f]{16}$/;
const STUDIO_KEYS = ['p', 'c', 'w', 'g'];   // 🔌 PCB · ⚡ circuit lab · 🛠️ 3D workshop · 🎮 games
const ASK_EVERY_MS = 10 * 60e3;              // "tell me your month" at most this often (the free relay: 250 messages a day)
const STALE_MS = 60 * 60e3;                  // older than this: asked again when he looks at a cost
const KEEP = 400;

function monthOf(ms) { const d = new Date(ms); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`; }
const num = (v) => (typeof v === 'number' && isFinite(v) ? v : 0);
const str = (v, max) => (typeof v === 'string' ? v : '').replace(/[\u0000-\u001f\u007f]/g, ' ').slice(0, max);
function rs(r) { return r < 10 ? '₹' + Math.max(0, r).toFixed(2) : '₹' + Math.round(r); }

class Money {
  /** d: { dir, fs (promises), log, now, send(kind, fields) → Promise<bool>, paired() → bool, newId(), emit(type, data) } */
  constructor(d) { this.d = d; this.items = []; this.phone = null; this.askedAt = 0; this.chain = Promise.resolve(); }

  async init() {
    await this.d.fs.mkdir(this.d.dir, { recursive: true });
    try {
      const o = JSON.parse(await this.d.fs.readFile(path.join(this.d.dir, 'money.json'), 'utf8'));
      this.items = Array.isArray(o.items) ? o.items.filter((x) => x && SID.test(x.sid) && STUDIO_KEYS.includes(x.st)) : [];
      this.phone = o.phone && typeof o.phone === 'object' && /^\d{4}-\d{2}$/.test(o.phone.month) ? o.phone : null;
    } catch { this.items = []; this.phone = null; }
  }

  run(fn) { const p = this.chain.then(fn, fn); this.chain = p.catch(() => {}); return p; }

  async save() {
    const f = path.join(this.d.dir, 'money.json'), tmp = f + '.part';
    await this.d.fs.writeFile(tmp, JSON.stringify({ items: this.items.slice(-KEEP), phone: this.phone }));
    await this.d.fs.rename(tmp, f);
  }

  // ---------------------------------------------------------------- the month as the laptop knows it

  /** {month, known, limit, phoneSpent, lapNotYet, total, lapMonth, phoneAt, models} */
  view() {
    const now = this.d.now(), month = monthOf(now);
    const ph = this.phone;
    const same = !!ph && ph.month === month;
    const mine = this.items.filter((x) => monthOf(x.at) === month);
    const lapNotYet = mine.filter((x) => !x.done).reduce((a, x) => a + x.inr, 0);
    const lapMonth = mine.reduce((a, x) => a + x.inr, 0);
    const phoneSpent = same ? num(ph.spent) : 0;
    return {
      month, known: !!ph, limit: ph ? Math.max(0, Math.round(num(ph.limit))) : null, phoneSpent, lapNotYet, lapMonth,
      total: phoneSpent + lapNotYet, phoneAt: ph ? num(ph.at) : 0, gotAt: ph ? num(ph.gotAt) : 0, models: (ph && ph.models) || {},
    };
  }

  /** "ఈ నెల ₹12.40 / హద్దు ₹300" for a cost line ('' until the phone has told its month). */
  line() {
    const v = this.view();
    return v.known ? `ఈ నెల ${rs(v.total)} / హద్దు ₹${v.limit}` : '';   // (not known yet: the reason beside the button says it)
  }

  /** Why no new paid job may start now, or null. */
  blocked() {
    if (!this.d.paired()) return '📱 ముందు ఫోన్ జత చేయండి: ల్యాప్‌టాప్ AI ఖర్చు ఫోన్ నెల హద్దుతో కలిపి లెక్కపెడతాను (⚙️ Settings → 📱 ఫోన్ జత).';
    const v = this.view();
    if (!v.known) {
      this.ask(false);
      return '📱 ఫోన్ నుంచి నెల హద్దు ఇంకా రాలేదు. ఫోన్‌లో Jarvis ఒకసారి తెరవండి (లేదా 💻 ల్యాప్‌టాప్ జత → 🔄 ఇప్పుడే sync); వచ్చాక ఇక్కడ AI పనిచేస్తుంది. (చూడటం, చేతితో మార్పులు ₹0 తో ఇప్పుడే పనిచేస్తాయి.)';
    }
    if (this.d.now() - v.gotAt > STALE_MS) this.ask(false);
    if (v.total < v.limit) return null;
    return `ఈ నెల వర్క్‌షాప్ హద్దు ₹${v.limit} అయిపోయింది (ఫోన్ + ల్యాప్‌టాప్ కలిపి ${rs(v.total)}). AI తో కొత్త పని ఇప్పుడు చేయలేను; ₹0 పనులు పనిచేస్తాయి. ఫోన్‌లో ⚙️ → 🛠️ వర్క్‌షాప్ లో హద్దు పెంచితే మళ్ళీ చేస్తాను.`;
  }

  // ---------------------------------------------------------------- a job's cost

  /** A studio job's real cost (even a failed / stopped one: what was used still costs). one = it made a new thing. */
  async record(st, inr, one, what) {
    if (!STUDIO_KEYS.includes(st)) st = 'w';
    const r = Math.max(0, Math.round(num(inr) * 10000) / 10000);
    if (r <= 0 && !one) return null;
    const it = { sid: this.d.newId(), at: this.d.now(), st, inr: r, one: !!one, what: str(what, 60), done: false, sentAt: 0 };
    await this.run(async () => { this.items.push(it); if (this.items.length > KEEP) this.items = this.items.slice(-KEEP); await this.save(); });
    this.d.log.info(`money: laptop studio job ${st} ${rs(r)}${one ? ' (one made)' : ''}`);
    this.d.emit('money', this.view());
    this.flush().catch(() => {});
    return it;
  }

  /** Sends the jobs the phone has not taken: new ones now; again when the phone shows up (after 2 min) or every 6 h. */
  async flushNow(again) {
    if (!this.d.paired()) return 0;
    const now = this.d.now();
    const due = this.items.filter((x) => !x.done && !(x.sentAt && !(again && now - x.sentAt > 2 * 60e3) && now - x.sentAt < 6 * 3600e3));
    if (!due.length) return 0;
    const batch = due.slice(0, 40);
    const ok = await this.d.send('spend', { items: batch.map((x) => ({ sid: x.sid, at: x.at, st: x.st, inr: x.inr, one: x.one, what: x.what })) });
    if (ok) { for (const x of batch) x.sentAt = now; this.askedAt = now; await this.run(() => this.save()); }
    return ok ? batch.length : 0;
  }
  flush() { return this.flushNow(false); }
  onPhoneSeen() { return this.flushNow(true); }

  /** "Tell me your month" (an empty spend), at most every 10 minutes unless forced (his 🔄 tap). */
  async ask(force) {
    if (!this.d.paired()) return false;
    const now = this.d.now();
    if (!force && now - this.askedAt < ASK_EVERY_MS) return false;
    this.askedAt = now;
    if (await this.flushNow(false)) return true;   // (jobs waiting: their spend asks too)
    return this.d.send('spend', { items: [] });
  }

  /** Unpaired / a new QR: the old phone's month is forgotten (asked again from the next phone); the laptop's own jobs stay. */
  async forget() { await this.run(async () => { this.phone = null; this.askedAt = 0; await this.save(); }); this.d.emit('money', this.view()); }

  /** The phone's month: {month, spent, limit, lap, at, done, models}. The newest one wins. */
  async onMoney(m) {
    if (!m || typeof m !== 'object' || !/^\d{4}-\d{2}$/.test(String(m.month))) return false;
    const at = Math.round(num(m.at));
    if (this.phone && at && at < num(this.phone.at)) return false;   // (an older one read late)
    const done = new Set((Array.isArray(m.done) ? m.done : []).filter((s) => SID.test(s)));
    const models = {};
    if (m.models && typeof m.models === 'object') for (const k of ['workshop', 'pcb', 'lab', 'game']) models[k] = str(m.models[k], 80).trim();
    await this.run(async () => {
      for (const x of this.items) if (done.has(x.sid)) x.done = true;
      this.phone = { month: String(m.month), spent: Math.max(0, num(m.spent)), limit: Math.max(0, Math.round(num(m.limit))), lap: Math.max(0, num(m.lap)), at, gotAt: this.d.now(), models };
      await this.save();
    });
    this.d.log.info(`money: phone month ${m.month} ${rs(this.phone.spent)} / ₹${this.phone.limit}${done.size ? ` (took ${done.size} laptop job(s))` : ''}`);
    this.d.emit('money', this.view());
    return true;
  }
}

module.exports = { Money, monthOf, STUDIO_KEYS, rs };
