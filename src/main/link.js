'use strict';
// Phone <-> PC link over ntfy.sh with our own end-to-end lock (see linkcrypto.js).
// ntfy only carries locked text: it cannot read it. The key K is made here and leaves this PC
// ONLY inside the pairing QR on the screen. The QR is never sent to any AI.
//
// Message kinds:
//   phone -> PC : hello {name, app}   ping {}   bye {}   cmd {cid, action, args, confirmed}   ask {cid, text}
//                 sync {seq, base, full, put, del, diaryOn, done, fail, off?}            (phase 3.1, see sync.js)
//   PC -> phone : hello_ok {name, app}  pong {name, app}  bye {}   result {cid, ok, te, code?, data?}
//                 sync_req {have}  sync_ack {seq}  edit {edits}                         (phase 3.1)
// A message bigger than 4096 bytes is kept by the relay as a file (still locked with our key; gone after 3 hours).
// Sync messages may wait on the relay while the other side is off: they are taken up to a day old (never twice).

const os = require('node:os');
const L = require('./linkcrypto');

const RELAY = 'https://ntfy.sh';
const STALL_MS = 100e3;   // ntfy sends keepalives every ~45 s; nothing for 100 s = reconnect
const ANY_AGE = new Set(['bye', 'sync', 'show', 'put_ok', 'money']);   // may be read late; still locked, still never twice
const FILE_MAX = 16 * 1024 * 1024;
const WINDOW_S = 300;   // (the normal freshness window, as in linkcrypto.fresh)

class Link {
  // deps: { fetch, secret: {get(), set(str|'')}, state: {read(), write(obj)}, log, emit(event, data), version, now(),
  //         onCommand(m), onSync(m), onPhoneHello(), onPhoneSeen(kind), onForget(why), relay?, wait? }
  constructor(deps) {
    this.d = deps;
    this.relay = deps.relay || RELAY;
    this.seen = new L.IdCache(200);
    this.st = Object.assign({ status: 'none', phoneName: '', pairedAt: 0, lastId: '' }, deps.state.read() || {});
    this.K = null; this.keys = null;
    this.stopped = true; this.ctl = null; this.backoff = 2000; this.timer = null; this.wake = null; this.gen = 0;
    this.jobs = new Set(); this.askChain = Promise.resolve();
  }

  // Waits until every phone job that has started is answered (used by tests).
  async idle() { while (this.jobs.size) await Promise.all([...this.jobs]); }

  // Loads the locked key (if any). Call once before start().
  async init() {
    const k = await this.d.secret.get();
    if (k) { try { this.K = Buffer.from(k, 'base64'); this.keys = L.derive(this.K); } catch { this.K = null; this.keys = null; } }
    if (!this.keys && this.st.status !== 'none') { this.st.status = 'none'; this.save(); }
    return this;
  }

  now() { return this.d.now ? this.d.now() : Date.now(); }
  pcName() { return (os.hostname() || 'PC').slice(0, 40); }
  status() { return { status: this.st.status, phoneName: this.st.phoneName, pairedAt: this.st.pairedAt }; }
  save() { this.d.state.write({ status: this.st.status, phoneName: this.st.phoneName, pairedAt: this.st.pairedAt, lastId: this.st.lastId }); }
  tell() { this.d.emit('link', this.status()); }

  // A new QR (forgets any old pairing). Returns the QR text for the screen only.
  async newPairing() {
    if (this.keys && this.st.status === 'paired') await this.sendSafe('bye', {});
    if (this.d.onForget) await this.d.onForget('a new pairing QR');
    const K = L.newKey();
    await this.d.secret.set(K.toString('base64'));   // throws if the Windows lock is missing: nothing changes then
    this.K = K; this.keys = L.derive(K);
    this.st = { status: 'waiting', phoneName: '', pairedAt: 0, lastId: '' };
    this.seen = new L.IdCache(200);
    this.save(); this.tell();
    this.restart();
    this.d.log.info('link: new pairing QR made (waiting for the phone)');
    return L.qrText(this.K, this.pcName());
  }

  // Shows the current QR again while still waiting (same key).
  currentQr() { return this.K && this.st.status === 'waiting' ? L.qrText(this.K, this.pcName()) : ''; }

  async unpair() {
    if (this.keys && this.st.status === 'paired') await this.sendSafe('bye', {});
    await this.forget('unpaired here');
  }

  async forget(why) {
    this.stop();
    this.K = null; this.keys = null;
    try { await this.d.secret.set(''); } catch (e) { this.d.log.warn('link: could not clear the key: ' + e.message); }
    this.st = { status: 'none', phoneName: '', pairedAt: 0, lastId: '' };
    this.save(); this.tell();
    this.d.log.info(`link: forgotten (${why})`);
    if (this.d.onForget) await this.d.onForget(why);
  }

  // A result that fits one ntfy message (≤ 4096 bytes after locking): data first, then the text, gets shorter.
  fit(cid, r) {
    const out = { cid, ok: !!(r && r.ok), te: String((r && r.te) || '').slice(0, 600) };
    if (r && r.code) out.code = String(r.code);
    if (r && r.data) { const j = JSON.stringify(r.data); if (j.length <= 1500) out.data = r.data; }
    const size = () => Buffer.byteLength(JSON.stringify(out), 'utf8') * 4 / 3 + 120;   // base64 + IV / tag / envelope
    if (size() > 3800) delete out.data;
    while (size() > 3800 && out.te.length > 40) out.te = out.te.slice(0, Math.floor(out.te.length * 0.8)) + '…';
    return out;
  }

  // ---------- sending ----------
  async send(kind, fields) {
    if (!this.keys) throw new Error('not paired');
    const msg = Object.assign({ v: 1, id: L.newId(), t: Math.floor(this.now() / 1000), k: kind }, fields || {});
    const body = L.seal(this.keys, L.DIR_TO_PHONE, msg);
    const post = () => this.d.fetch(`${this.relay}/${this.keys.topicToPhone}`, { method: 'POST', headers: { 'Content-Type': 'text/plain' }, body });
    let r = await post();
    if (r.status === 429) {   // the free relay says "too many, slow down" (many quick taps): wait once, send the same message again
      this.d.log.warn(`link: relay busy (429) — sending ${kind} again in 3 s`);
      await (this.d.wait || ((ms) => new Promise((res) => setTimeout(res, ms))))(3000);
      r = await post();
    }
    if (!r.ok) throw new Error(`relay HTTP ${r.status}`);
    this.d.log.info(`link: sent ${kind}`);
  }
  async sendSafe(kind, fields) {
    try { await this.send(kind, fields); return true; } catch (e) { this.d.log.warn(`link: send ${kind} failed: ${e.message}`); return false; }
  }

  // ---------- receiving ----------
  async handle(ev) {
    if (!ev || ev.event !== 'message' || typeof ev.message !== 'string') return;
    if (ev.id) { this.st.lastId = ev.id; }
    let obj = L.open(this.keys, L.DIR_TO_PC, ev.message);
    if (!obj && ev.attachment && typeof ev.attachment.url === 'string') obj = await this.openFile(ev.attachment);
    if (!obj) { this.d.log.warn('link: a message that is not ours (dropped)'); return; }
    let ok = L.fresh(obj, Number(ev.time) || Math.floor(this.now() / 1000), Math.floor(this.now() / 1000), this.seen);
    // A "bye" or a "sync" may be read late (the other side was offline). Accept it up to a day old: it is still
    // locked with our key and never accepted twice. After a bye the key is gone, so an old bye can never end a NEW
    // pairing; a late sync only ever brings the phone's own notes (and an out-of-order one just asks for all again).
    const age = Math.abs(Math.floor(this.now() / 1000) - Number(obj.t));
    if (ok === 'old' && ANY_AGE.has(obj.k) && (obj.k === 'bye' || age <= 86400) && /^[0-9a-f]{16}$/.test(obj.id) && !this.seen.has(obj.id)) { this.seen.add(obj.id); ok = 'ok'; }
    if (ok !== 'ok') { this.d.log.warn(`link: ${obj.k || '?'} dropped (${ok})`); return; }
    const me = { name: this.pcName(), app: this.d.version };
    if (obj.k === 'hello') {
      const name = String(obj.name || 'ఫోన్').slice(0, 40);
      const first = this.st.status !== 'paired';
      this.st.status = 'paired'; this.st.phoneName = name; this.st.pairedAt = this.st.pairedAt || this.now();
      this.save(); this.tell();
      this.d.log.info(`link: hello from the phone (${first ? 'paired now' : 'again'})`);
      await this.sendSafe('hello_ok', me);
      if (first) this.d.emit('link-paired', this.status());
      if (this.d.onPhoneHello) { try { await this.d.onPhoneHello(first); } catch (e) { this.d.log.warn('link: ' + e.message); } }
    } else if (obj.k === 'ping') {
      if (this.st.status !== 'paired') { this.d.log.warn('link: ping before hello (ignored)'); return; }
      await this.sendSafe('pong', me);
      this.d.emit('link-ping', {});
    } else if (obj.k === 'cmd' || obj.k === 'ask') {
      if (this.st.status !== 'paired') { this.d.log.warn(`link: ${obj.k} before hello (ignored)`); return; }
      const cid = typeof obj.cid === 'string' && /^[0-9a-f]{16}$/.test(obj.cid) ? obj.cid : null;
      if (!cid) { this.d.log.warn(`link: ${obj.k} without a good cid (ignored)`); return; }
      this.d.emit('link-cmd', { k: obj.k, action: obj.action || '' });
      // Jobs run beside the stream, never inside it: a long brain question must not hold up a "lock" or a
      // "cancel_shutdown" that comes after it. Brain questions (ask) still take turns among themselves.
      const run = async () => {
        let r;
        try { r = this.d.onCommand ? await this.d.onCommand(obj) : { ok: false, code: 'unknown', te: 'ఈ పని ఇంకా రాలేదు.' }; }
        catch (e) { r = { ok: false, code: 'failed', te: 'ల్యాప్‌టాప్‌లో ఆ పని కాలేదు.' }; this.d.log.warn('link: command failed ' + e.message); }
        await this.sendSafe('result', this.fit(cid, r));
      };
      const job = obj.k === 'ask' ? (this.askChain = this.askChain.then(run, run)) : run();
      this.jobs.add(job);
      job.catch(() => {}).finally(() => this.jobs.delete(job));
    } else if (obj.k === 'sync') {
      if (this.st.status !== 'paired') { this.d.log.warn('link: sync before hello (ignored)'); return; }
      try { if (this.d.onSync) await this.d.onSync(obj); } catch (e) { this.d.log.warn('link: sync failed ' + e.message); }
    } else if (obj.k === 'show') {
      // 3.2: a 3D model / game / circuit / PCB from the phone's studio shelf, to keep and open big here
      if (this.st.status !== 'paired') { this.d.log.warn('link: show before hello (ignored)'); return; }
      const sid = typeof obj.sid === 'string' && /^[0-9a-f]{16}$/.test(obj.sid) ? obj.sid : null;
      if (!sid) { this.d.log.warn('link: show without a good sid (ignored)'); return; }
      let r;
      try { r = this.d.onShow ? await this.d.onShow(obj, age) : { ok: false, code: 'unknown', te: 'ఈ ల్యాప్‌టాప్‌కి ఇది ఇంకా రాదు.' }; }
      catch (e) { r = { ok: false, code: 'failed', te: 'ల్యాప్‌టాప్‌లో తెరవలేకపోయాను.' }; this.d.log.warn('link: show failed ' + e.message); }
      // (the phone waits about half a minute for this; a show read late — the laptop was off — needs no answer)
      if (age <= WINDOW_S) await this.sendSafe('shown', { sid, ok: !!r.ok, te: String(r.te || '').slice(0, 400), ...(r.code ? { code: r.code } : {}) });
    } else if (obj.k === 'put_ok') {
      // 3.3A: the phone saved (or could not save) circuits / PCBs made or changed here
      if (this.st.status !== 'paired') { this.d.log.warn('link: put_ok before hello (ignored)'); return; }
      try { if (this.d.onPutOk) await this.d.onPutOk(obj); } catch (e) { this.d.log.warn('link: put_ok failed ' + e.message); }
    } else if (obj.k === 'money') {
      // 🎨 3.3C: the phone's studio month (spent, its limit) and which laptop studio jobs it has counted
      if (this.st.status !== 'paired') { this.d.log.warn('link: money before hello (ignored)'); return; }
      try { if (this.d.onMoney) await this.d.onMoney(obj); } catch (e) { this.d.log.warn('link: money failed ' + e.message); }
    } else if (obj.k === 'bye') {
      await this.forget('the phone said bye');
      this.d.emit('link-bye', {});
    } else {
      this.d.log.info(`link: kind "${obj.k}" is not known here (ignored)`);
    }
    // The phone is reachable right now: laptop note changes still waiting go again.
    if (this.st.status === 'paired' && obj.k !== 'bye' && this.d.onPhoneSeen) { try { await this.d.onPhoneSeen(obj.k); } catch (e) { this.d.log.warn('link: ' + e.message); } }
    this.save();
  }

  // A big message the relay keeps as a file: fetched only from the relay itself, opened with our key like any other.
  async openFile(att) {
    try {
      const u = new URL(att.url);
      if (u.origin !== new URL(this.relay).origin) { this.d.log.warn('link: a file from another place (ignored)'); return null; }
      if (Number(att.size) > FILE_MAX) { this.d.log.warn('link: a file too big (ignored)'); return null; }
      const r = await this.d.fetch(att.url, {});
      if (!r.ok) { this.d.log.warn(`link: file ${r.status}`); return null; }
      const text = await r.text();
      if (text.length > FILE_MAX) return null;
      return L.open(this.keys, L.DIR_TO_PC, text.trim());
    } catch (e) { this.d.log.warn('link: file not read: ' + e.message); return null; }
  }

  // ---------- the stream ----------
  start() { if (!this.keys) return; if (!this.stopped) return; this.stopped = false; this.loop(++this.gen); }
  stop() {
    this.stopped = true; this.gen++;               // any running loop sees a new number and ends
    if (this.ctl) { try { this.ctl.abort(); } catch { /* */ } }
    if (this.timer) clearTimeout(this.timer);
    if (this.wake) { const w = this.wake; this.wake = null; w(); }   // finish a waiting pause at once
  }
  restart() { this.stop(); this.start(); }

  async loop(gen) {
    while (!this.stopped && this.keys && gen === this.gen) {
      const keys = this.keys;
      const since = this.st.lastId || '12h';
      const ctl = new AbortController(); this.ctl = ctl;
      let stall = setTimeout(() => ctl.abort(), STALL_MS);
      try {
        const r = await this.d.fetch(`${this.relay}/${keys.topicToPc}/json?since=${encodeURIComponent(since)}`, { signal: ctl.signal });
        if (!r.ok) throw new Error(`relay HTTP ${r.status}`);
        this.backoff = 2000;
        this.d.emit('link-net', { up: true });
        const reader = r.body.getReader();
        const dec = new TextDecoder();
        let buf = '';
        for (;;) {
          const { done, value } = await reader.read();
          if (done) break;
          clearTimeout(stall); stall = setTimeout(() => ctl.abort(), STALL_MS);
          buf += dec.decode(value, { stream: true });
          let i;
          while ((i = buf.indexOf('\n')) >= 0) {
            const line = buf.slice(0, i).trim(); buf = buf.slice(i + 1);
            if (!line) continue;
            let ev; try { ev = JSON.parse(line); } catch { continue; }
            if (this.keys !== keys || gen !== this.gen) break;  // pairing changed meanwhile
            await this.handle(ev);
          }
          if (this.stopped || this.keys !== keys || gen !== this.gen) break;
        }
      } catch (e) {
        if (!this.stopped && gen === this.gen) { this.d.log.warn(`link: stream ${e.name === 'AbortError' ? 'quiet too long' : e.message}; again in ${Math.round(this.backoff / 1000)} s`); this.d.emit('link-net', { up: false }); }
      } finally { clearTimeout(stall); }
      if (this.stopped || gen !== this.gen) break;
      await new Promise((res) => { this.wake = res; this.timer = setTimeout(() => { this.wake = null; res(); }, this.backoff); });
      this.backoff = Math.min(this.backoff * 2, 60e3);
    }
  }
}

module.exports = { Link, RELAY };
