'use strict';
// 🎨 3.3C (C2 + C3): the 🛠️ 3D workshop's and the 🎮 game studio's AI on the laptop — the same steps as the phone's screens
// (WorkshopActivity.run / runTalk / repair / finish / finishTalk, GameStudioActivity.run / testAndRepair / fix / finish):
// his studio AI (never picked here), the cost said before his tap, the shared monthly limit (money.js), the phone's briefs word
// for word and its token caps (48k a model, 3 repairs a build and 2 a part; a change 5,500 with 1 repair; a game 14k, tested by
// the stage itself up to 6 rounds). Each part goes onto the window's stage the moment it is written; the stage's own answer
// ("ok" / "err" / "tested") comes back through the viewer page. The AI's code runs only in the stage's sealed frame; this file
// never runs it. A stage that never answers (an endless loop) is stopped and started again with what was already on it
// (studioview.js restartStage). What it really cost is counted even when it fails or he stops it. Pure Node: tested on a desk.
const S = require('./studioai');

const ACK_MS = 20e3, TEST_MS = 45e3, TEST_ROUNDS = 6, UNDO = 5;
const LOOP = 'the stage took too long running this part (an endless loop?)';

/** A plain copy of a model / game (the parts as new objects). */
function copyOf(m) { return m ? { ...m, parts: m.parts.map((p) => ({ ...p })), gone: (m.gone || []).map((g) => ({ ...g })), paints: (m.paints || []).map((x) => ({ ...x })) } : null; }

/** A saved 3D model / game (Studio item) as this file keeps it. */
function modelOf(kind, it) {
  const parts = (it.parts || []).map((p) => ({ id: p.id, status: p.status || p.id, code: p.code, label: p.label || S.WORK.partLabel(p.status, p.id) }));
  if (kind === 'game') {
    return { title: it.title || '', what: it.what || '', model: it.model || '', how: it.how || '', say: it.say || '', screen: it.screen === 'landscape' ? 'landscape' : 'portrait',
      best: it.best || 0, hero: it.hero || '', heroPng: it.heroPng || '', cost: it.cost || 0, estimated: !!it.estimated, repairs: it.repairs || 0, seconds: it.seconds == null ? -1 : it.seconds,
      parts, brokenId: it.brokenId && parts.some((p) => p.id === it.brokenId) ? it.brokenId : '', brokenMsg: it.brokenMsg || '', gone: [], paints: [] };
  }
  const ids = new Set(parts.map((p) => p.id));
  return { title: it.title || '', what: it.what || '', model: it.model || '', say: it.say || '', cost: it.cost || 0, estimated: !!it.estimated, repairs: it.repairs || 0,
    seconds: it.seconds == null ? -1 : it.seconds, changes: it.changes || 0, parts,
    gone: (it.gone || []).filter((g) => ids.has(g.id)), paints: (it.paints || []).filter((x) => ids.has(x.id)) };
}

function secsText(secs) { return (secs >= 60 ? Math.floor(secs / 60) + ' ని ' : '') + (secs % 60) + ' సె'; }

class Builds {
  /**
   * d: { settings(), key(provider), fetch, money (Money), log, now, studio (Studio), jobs (StudioJobs: one AI job per window, its
   *      busy / stop), restartStage(win) (the window's stuck stage stopped; its page starts a fresh one and asks stageReady),
   *      bind(win, id) (the window now shows that laptop record), ackMs?, testMs? (the stage's waits; the desk tests shorten them) }
   */
  constructor(d) { this.d = d; this.s = new Map(); }

  sess(win) {
    let s = this.s.get(win);
    if (!s) { s = { win, ev: () => {}, kind: '', recId: null, model: null, acks: new Map(), wake: null, testAns: null, onStage: new Map(), undo: [], broken: null, job: null }; this.s.set(win, s); }
    return s;
  }
  forget(win) { const s = this.s.get(win); if (s && s.job) this.d.jobs.stop(win); this.s.delete(win); }

  /** The window's model / game from its record (once; after that this file's own copy is the newest). */
  async load(win, kind, recId, ev) {
    const s = this.sess(win);
    if (ev) s.ev = ev;
    if (s.kind === kind && s.recId === (recId || '') && (s.model || !recId)) return s;
    s.kind = kind; s.recId = recId || ''; s.model = null; s.onStage = new Map(); s.undo = []; s.broken = null;
    if (recId) {
      const r = await this.d.studio.get(recId);
      if (r && r.item && r.kind === kind) {
        s.model = modelOf(kind, r.item);
        for (const p of s.model.parts) s.onStage.set(p.id, p.code);
        if (kind === 'game' && s.model.brokenId) s.broken = { id: s.model.brokenId, msg: s.model.brokenMsg };
      }
    }
    return s;
  }

  // ---------------------------------------------------------------- the stage (through the viewer page)

  send(s, m) { s.ev({ t: 'stage', m }); }
  row(s, id, text, c) { s.ev({ t: 'brow', id, text, c }); }

  /** What the viewer page passes on from the stage: ok / err (+state) / tested. kind, recId: the window's. */
  async fromStage(win, m, kind, recId) {
    if (!m || typeof m !== 'object') return;
    const t = String(m.t || ''), id = String(m.id || '').slice(0, 48), msg = String(m.msg || 'error').slice(0, 400), st = String(m.state || '');
    if (t === 'err' && st === 'play' && kind === 'game') { if (!this.d.jobs.busy(win)) this.playErr(await this.load(win, 'game', recId), id, msg); return; }
    const s = this.s.get(win);
    if (!s) return;
    if (t === 'ok') s.acks.set(id, ['ok', '']);
    else if (t === 'err') {
      if (s.kind === 'game' && st === 'test') s.testAns = ['err', id, msg];
      else s.acks.set(id, ['err', msg]);
    } else if (t === 'tested') s.testAns = ['ok', '', ''];
    else return;
    this.poke(s);
  }
  poke(s) { const w = s.wake; s.wake = null; if (w) w(); }

  /** Waits until test() holds, the job stops, or ms pass; true when it holds. */
  async until(s, j, ms, test) {
    const end = Date.now() + ms;
    while (!test()) {
      if (j.stopped || Date.now() >= end) return test();
      await new Promise((res) => { const t = setTimeout(res, Math.max(20, end - Date.now())); s.wake = () => { clearTimeout(t); res(); }; });
    }
    return true;
  }

  /** What a fresh stage gets: the model / game as it is now. */
  replay(s) {
    const out = [];
    const parts = [...s.onStage.entries()];
    if (s.kind === 'game') {
      const g = s.model, j = s.job;
      out.push({ t: 'reset', screen: (j ? j.landscape : g && g.screen === 'landscape') ? 'landscape' : 'portrait', best: g ? g.best || 0 : 0,
        how: (j ? j.how : g && g.how) || '', title: (j ? j.title || j.what : g && g.title) || '', hero: (g && g.heroPng) || '' });
      for (const [id, code] of parts) out.push({ t: 'part', id, code });
      if (!j) out.push({ t: 'preview' });
      return out;
    }
    out.push({ t: 'reset' });
    const lab = new Map(((s.model && s.model.parts) || []).map((p) => [p.id, p.label]));
    const jp = s.job && s.job.parts;
    for (const [id, code] of parts) out.push({ t: 'part', id, code, label: lab.get(id) || (jp && jp.get(id) ? S.WORK.partLabel(jp.get(id).status, id) : id.replace(/-/g, ' ')) });
    if (s.model) { out.push({ t: 'gone', list: s.model.gone || [] }); out.push({ t: 'paint', list: s.model.paints || [] }); }
    return out;
  }
  /** The viewer page started its stage (opened, or started again): what to put on it (null = its own record), and a job still running. */
  stageReady(win) {
    const s = this.s.get(win);
    if (s) { s.readyAt = Date.now(); this.poke(s); }
    if (!s || !s.kind || !(s.job || s.model)) return null;
    const j = s.job;
    return { msgs: this.replay(s), busy: j ? { mode: j.fixing ? 'fix' : j.talk ? 'change' : 'build', model: S.label(j.e.model), title: j.title || j.what } : null,
      broken: !!s.broken, undo: s.undo.length > 0, title: s.model ? s.model.title : '' };
  }

  /** A stuck stage: the parts still waiting failed; it is started again with what was on it. */
  async restart(s, j) {
    if (j && j.parts) for (const pt of j.parts.values()) if (!pt.ok && pt.code != null && !s.acks.has(pt.id)) s.acks.set(pt.id, ['err', 'the stage stopped while running this part (an endless loop?)']);
    this.d.log.warn(`studio AI: a ${s.kind === 'game' ? 'game' : '3D'} stage did not answer; started again`);
    const t = Date.now();
    try { await this.d.restartStage(s.win); } catch (e) { this.d.log.warn('studio AI: restart ' + e.message); }
    // (the job goes on once the fresh stage is up and has what was on it: its page asks stageReady)
    if (j) await this.until(s, { stopped: false }, this.d.readyMs || 15e3, () => (s.readyAt || 0) > t || j.stopped);
  }

  // ---------------------------------------------------------------- one job: the money, the stop button

  job(s, e, what, heard) {
    const j = { ctl: new AbortController(), stopped: false, e, what, heard, at: this.d.now(), t0: Date.now(), parts: new Map(), rupees: 0, estimated: false, repairs: 0,
      title: null, say: null, refused: null, firstPartAt: 0 };
    j.onStop = () => this.poke(s);
    this.d.jobs.jobs.set(s.win, j);
    s.job = j;
    s.acks = new Map();
    s.testAns = null;
    return j;
  }
  done(s, j) { if (this.d.jobs.jobs.get(s.win) === j) this.d.jobs.jobs.delete(s.win); if (s.job === j) s.job = null; clearInterval(j.tick); }
  add(j, b) { if (!b) return; j.rupees += b.rupees || 0; j.estimated = j.estimated || !!b.estimated; }
  part(j, id) { let pt = j.parts.get(id); if (!pt) { pt = { id, status: id, code: null, ok: false, err: null, tries: 0 }; j.parts.set(id, pt); } return pt; }

  /** One streamed request; returns the failure ('stopped', his words) or null. */
  async ask(j, system, user, maxOut, parser) {
    try {
      const b = await S.stream(this.d.fetch, j.e, system, user, maxOut, (t) => parser.feed(t), j.ctl.signal);
      parser.finish();
      this.add(j, b);
      return null;
    } catch (x) {
      this.add(j, x.bill);
      if (j.stopped || x.stopped) return 'stopped';
      parser.finish();
      return S.why(x, j.e.provider);
    }
  }

  ticker(s, j, doing) {
    j.tick = setInterval(() => s.ev({ t: 'bprog', secs: Math.round((Date.now() - j.t0) / 1000), parts: j.parts.size, doing }), 1000);
  }

  /** One part onto the stage: first the check that it can't reach outside the stage. */
  put(s, j, pt) {
    const bad = (s.kind === 'game' ? S.GAME : S.WORK).unsafe(pt.code);
    if (bad) { pt.err = bad; this.row(s, pt.id, '⚠️ ' + pt.status, 'gold'); return; }
    s.acks.delete(pt.id);
    pt.err = null; pt.ok = false;
    this.row(s, pt.id, '🔧 ' + pt.status, 'text');
    this.send(s, s.kind === 'game' ? { t: 'part', id: pt.id, code: pt.code } : { t: 'part', id: pt.id, code: pt.code, label: S.WORK.partLabel(pt.status, pt.id) });
  }

  /** Waits for the stage's answer to one part; a stage that never answers is started again. */
  async await(s, j, pt) {
    await this.until(s, j, this.d.ackMs || ACK_MS, () => s.acks.has(pt.id));
    const a = s.acks.get(pt.id);
    if (!a) {
      pt.err = j.stopped ? 'stopped' : LOOP;
      if (!j.stopped) await this.restart(s, j);
    } else if (a[0] === 'ok') {
      pt.ok = true; pt.err = null;
      s.onStage.set(pt.id, pt.code);
      this.row(s, pt.id, '✓ ' + pt.status, 'ok');
      return;
    } else pt.err = a[1] || 'error';
    this.row(s, pt.id, '⚠️ ' + pt.status, 'gold');
  }

  async repair(s, j, pt) {
    this.row(s, pt.id, '🔁 ' + pt.status + ' (సరిచేస్తోంది)', 'cyan');
    s.ev({ t: 'bline', text: '🔁 ' + pt.status + ' — సరిచేస్తున్నాను' });
    let got = null;
    const rp = new S.Parser({ part: (id, st, code, cut) => { if (got == null && !cut) got = code; } }, s.kind === 'game');
    let user, sys, out;
    if (s.kind === 'game') {
      const others = [...j.parts.values()].filter((x) => x.code != null).map((x) => [x.id, x.status, x.code]);
      sys = S.PROMPTS.game.SYSTEM; out = S.GAME.REPAIR_OUT;
      user = S.GAME.repairMessage(j.title || j.what, others, pt.id, pt.status, pt.code, pt.err);
    } else {
      sys = S.PROMPTS.workshop.SYSTEM; out = S.WORK.REPAIR_OUT;
      user = S.WORK.repairMessage(j.title || '', pt.id, pt.status, pt.code, pt.err);
    }
    try {
      const b = await S.stream(this.d.fetch, j.e, sys, user, out, (t) => rp.feed(t), j.ctl.signal);
      rp.finish();
      this.add(j, b);
    } catch (x) {
      this.add(j, x.bill);
      if (!(j.stopped || x.stopped)) pt.err = 'repair request failed: ' + S.why(x, j.e.provider);
      return;
    }
    if (got == null) { pt.err = 'the repair came back without the part'; return; }
    pt.code = got;
    this.put(s, j, pt);
    if (!pt.err) await this.await(s, j, pt);
  }

  async waitAll(s, j) { for (const pt of [...j.parts.values()]) if (pt.code != null && !pt.err && !pt.ok) await this.await(s, j, pt); }

  /** Repairs within the caps: each failed part, its error and its code (a game: the other parts for reference too). */
  async repairs(s, j, perPart, perJob) {
    for (const pt of [...j.parts.values()]) {
      while (!pt.ok && pt.err && pt.tries < perPart && j.repairs < perJob && !j.stopped) { pt.tries++; j.repairs++; await this.repair(s, j, pt); }
    }
  }

  // ---------------------------------------------------------------- quotes (before his tap)

  /** The line over the box: {ok, model, money, why, month, mode}. mode: 'build' | 'change' | 'fix'. */
  async quote(win, kind, recId, words, mode) {
    const s = await this.load(win, kind, recId);
    const which = kind === 'game' ? 'game' : 'workshop';
    const m = S.modelFor(this.d.settings(), which);
    const has = !!(s.model && s.model.parts.length);
    const md = kind === 'game' ? (mode === 'fix' ? 'fix' : 'build') : (mode === 'build' || !has ? 'build' : 'change');
    const chars = has ? s.model.parts.reduce((n, p) => n + p.code.length, 0) : 0;
    const r = { ok: false, model: '', money: '', why: '', month: this.d.money.line(), mode: md, broken: !!s.broken, undo: s.undo.length > 0, chars };
    if (!m) { r.why = 'AI ఇంకా ఎంచుకోలేదు: 🔁 మార్చు నొక్కి ఎంచుకోండి (Jarvis తనంతట తానే ఎంచుకోడు).'; return r; }
    r.model = S.label(m);
    const w = String(words || '').trim();
    if (kind === 'game') r.money = md === 'fix' ? S.GAME.fixMoney(m) : S.GAME.aboutMoney(m, w);
    else if (md === 'change') r.money = S.fine(S.WORK.changeRupees(m, chars, w));
    else r.money = S.fine(w ? S.WORK.buildRupeesFor(m, w) : S.WORK.buildRupees(m));
    try { await S.engine(this.d.settings(), this.d.key, which); } catch (e) { r.why = e.message; return r; }
    const over = this.d.money.blocked();
    if (over) { r.why = over; r.month = this.d.money.line(); return r; }
    r.ok = true;
    return r;
  }

  /** Why no paid job may start now (no AI, no key, the month's limit, one already running), or the engine. */
  async ready(s, which) {
    if (this.d.jobs.busy(s.win)) return { why: 'ఒక పని ఇంకా జరుగుతోంది. అది అయ్యాక చెప్పండి, లేదా ⏹ ఆపు నొక్కండి.' };
    let e;
    try { e = await S.engine(this.d.settings(), this.d.key, which); } catch (x) { return { why: x.message }; }
    const over = this.d.money.blocked();
    return over ? { why: over } : { e };
  }

  // ---------------------------------------------------------------- 🛠️ 3D: his words (a new model, a change, a question)

  /**
   * His tap on the 3D window's box. mode 'build' = a new model even with one on the stage; 'ai' = a colour change he still wants
   * the AI to make (after the ₹0 note). picked: the piece he clicked
   * {id, name} or null. Returns {zero: command} for a ₹0 word (done by the page itself, never sent to the AI), {fail} or
   * {started: true}; the job's events go to ev: stage / brow / bline / bprog / btitle / bstart / bdone.
   */
  async ask3d(win, recId, words, picked, mode, ev) {
    const w = S.cap(String(words || '').trim(), 1500);
    if (!w) return { fail: '' };
    const cmd = S.WORK.command(w);
    if (cmd) return { zero: cmd };
    const s = await this.load(win, '3d', recId, ev);
    const has = !!(s.model && s.model.parts.length) && mode !== 'build';
    if (has && mode !== 'ai' && S.WORK.paintWords(w)) return { zero: 'paint' };   // (his own 🎨 colour is ₹0 on the phone; 'ai' = he chose the AI for it)
    const r = await this.ready(s, 'workshop');
    if (r.why) return { fail: r.why };
    if (has) this.talk(s, r.e, w, picked).catch((x) => this.oops(s, x));
    else this.build(s, r.e, w, w).catch((x) => this.oops(s, x));
    return { started: true };
  }

  oops(s, x) {
    this.d.log.warn('studio AI: ' + (x && x.stack || x));
    if (s.job) this.done(s, s.job);
    s.ev({ t: 'bdone', ok: false, line: '✗ పని కాలేదు: ' + (x && x.message || x), cost: '₹0' });
  }

  async build(s, e, what, heard) {
    const j = this.job(s, e, what, heard);
    s.model = null; s.onStage = new Map(); s.undo = [];
    this.send(s, { t: 'reset' });
    const money = S.fine(S.WORK.buildRupeesFor(e.model, what));
    s.ev({ t: 'bstart', mode: 'build', model: S.label(e.model), money, title: what });
    this.d.log.info(`studio AI: 3D build on ${e.model}`);
    this.ticker(s, j, 'డిజైన్ ఆలోచిస్తోంది');
    const parser = new S.Parser({
      title: (t) => { j.title = t; s.ev({ t: 'btitle', title: t }); },
      partStart: (id, st) => { const pt = this.part(j, id); pt.status = st; if (!j.firstPartAt) j.firstPartAt = Date.now(); this.row(s, id, '⏳ ' + st, 'muted'); s.ev({ t: 'bline', text: '🔧 ' + st }); },
      part: (id, st, code, cut) => {
        const pt = this.part(j, id); pt.status = st; pt.code = code;
        if (cut) { pt.err = 'the answer ended before this part was finished (it was cut off)'; this.row(s, id, '⚠️ ' + st, 'gold'); return; }
        this.put(s, j, pt);
      },
      say: (x) => { j.say = x; }, refuse: (x) => { j.refused = x; },
    });
    const failure = await this.ask(j, S.PROMPTS.workshop.SYSTEM, S.WORK.buildMessage(what, heard), S.WORK.MAX_OUT, parser);
    await this.waitAll(s, j);
    if (!failure && !j.refused && !j.stopped) await this.repairs(s, j, S.WORK.MAX_REPAIRS_PART, S.WORK.MAX_REPAIRS);
    await this.finish3d(s, j, failure);
  }

  async finish3d(s, j, failure) {
    const all = [...j.parts.values()], ok = all.filter((p) => p.ok).length;
    this.done(s, j);
    await this.d.money.record('w', j.rupees, ok > 0, '🛠️ ' + S.cap(j.title || j.what, 50));
    const cost = S.money(j.rupees) + (j.estimated ? ' (సుమారు)' : '');
    const secs = Math.round((Date.now() - j.t0) / 1000);
    const stopped = failure === 'stopped' || j.stopped;
    let said;
    if (j.refused) said = j.refused;
    else if (stopped) said = `ఆపేశాను. ఇప్పటివరకు ${ok} భాగాలు వచ్చాయి; ఖర్చు ${cost}.`;
    else if (failure && ok === 0) said = 'బొమ్మ తయారు చేయలేకపోయాను: ' + failure;
    else {
      said = (j.say || 'పూర్తయింది.') + ` ఈ బొమ్మకి ${cost} అయింది.` + (ok < all.length ? ` (${all.length - ok} భాగాలు రాలేదు.)` : '');
      if (failure) said += ` (${failure})`;
    }
    let id = '';
    if (ok > 0) {
      const item = { title: j.title || j.what, what: j.what, model: j.e.model, say: j.say || '', cost: j.rupees, estimated: j.estimated, repairs: j.repairs, seconds: secs, changes: 0,
        parts: all.filter((p) => p.ok).map((p) => ({ id: p.id, status: p.status, code: p.code, label: S.WORK.partLabel(p.status, p.id) })), gone: [], paints: [] };
      try { id = await this.d.studio.saveMade('', '3d', item); } catch (x) { this.d.log.warn('studio AI: save ' + x.message); }
      s.model = modelOf('3d', item);
      if (id) { s.recId = id; this.d.bind(s.win, id); }
    }
    const line = (j.refused ? '🚫 ' + j.refused : (ok > 0 ? '✓ ' : '✗ ') + `${ok}/${all.length} భాగాలు · ${cost} · ${secsText(secs)}` + (failure && !stopped ? '\n' + failure : ''));
    this.d.log.info(`studio AI: 3D build ${ok > 0 ? 'made' : j.refused ? 'refused' : stopped ? 'stopped' : 'failed'} · ${ok}/${all.length} parts · ${cost}`);
    s.ev({ t: 'bdone', mode: 'build', ok: ok > 0, line, said, cost, id, title: s.model ? s.model.title : '', parts: ok, undo: false, refused: !!j.refused, stopped, total: s.model ? s.model.cost : 0 });
  }

  async talk(s, e, words, picked) {
    const before = copyOf(s.model);
    const has = new Set(before.parts.map((p) => p.id));
    const j = this.job(s, e, before.what, words);
    Object.assign(j, { title: before.title, detail: S.WORK.wantsDetail(words), removed: [], answer: null, newWhat: null, about: null, talk: words,
      picked: picked && typeof picked.id === 'string' && has.has(picked.id) ? { id: picked.id, name: S.cap(String(picked.name || ''), 60) } : null });
    const money = S.fine(S.WORK.changeRupees(e.model, before.parts.reduce((n, p) => n + p.code.length, 0), words));
    s.ev({ t: 'bstart', mode: 'change', model: S.label(e.model), money, title: before.title, words });
    this.d.log.info(`studio AI: 3D change on ${e.model}`);
    this.ticker(s, j, `"${words.length > 30 ? words.slice(0, 30) + '…' : words}" ఆలోచిస్తోంది`);
    const parser = new S.Parser({
      partStart: (id, st) => { const pt = this.part(j, id); pt.status = st; this.row(s, id, (has.has(id) ? '🔁 ' : '⏳ ') + st, 'cyan'); s.ev({ t: 'bline', text: '🔧 ' + st }); },
      part: (id, st, code, cut) => {
        const pt = this.part(j, id); pt.status = st; pt.code = code;
        if (cut) { pt.err = 'the answer ended before this part was finished (it was cut off)'; return; }
        this.put(s, j, pt);
      },
      say: (x) => { j.say = x; }, refuse: (x) => { j.refused = x; },
      remove: (id) => {
        if (!has.has(id) || j.removed.includes(id)) return;
        j.removed.push(id);
        this.send(s, { t: 'remove', id });
        s.onStage.delete(id);
        s.ev({ t: 'brow', id, gone: true });
      },
      answer: (x) => { j.answer = x; }, newBuild: (x) => { j.newWhat = x; }, about: (id) => { if (has.has(id)) j.about = id; },
    });
    const user = S.WORK.changeMessage(before.title, before.parts.map((p) => [p.id, p.status, p.code]), words, j.picked, j.detail) + S.WORK.goneNote(before.gone) + S.WORK.LAPTOP;
    const failure = await this.ask(j, S.PROMPTS.workshop.SYSTEM, user, S.WORK.CHANGE_OUT, parser);
    await this.waitAll(s, j);
    if (!failure && !j.refused && !j.stopped) await this.repairs(s, j, S.WORK.MAX_REPAIRS_CHANGE, S.WORK.MAX_REPAIRS_CHANGE);
    await this.finishTalk(s, j, before, failure);
  }

  async finishTalk(s, j, before, failure) {
    const all = [...j.parts.values()];
    this.done(s, j);
    await this.d.money.record('w', j.rupees, false, '🛠️ ' + (j.answer != null ? 'ప్రశ్న' : 'మార్పు') + ': ' + S.cap(j.talk, 40));
    const cost = S.money(j.rupees) + (j.estimated ? ' (సుమారు)' : '');
    let ok = 0, bad = 0;
    for (const pt of all) { if (pt.ok) ok++; else if (pt.code != null || pt.err) bad++; }
    const stopped = failure === 'stopped' || j.stopped;
    const changed = (ok > 0 || j.removed.length > 0) && !failure && !j.refused && !stopped && j.answer == null && j.newWhat == null;
    let said, line, id = s.recId || '';
    const r = { t: 'bdone', mode: 'change', cost, ok: false };
    if (changed) {
      const after = copyOf(before);
      after.parts = after.parts.filter((p) => !j.removed.includes(p.id));
      for (const pt of all) {
        if (!pt.ok) continue;
        const np = { id: pt.id, status: pt.status, code: pt.code, label: S.WORK.partLabel(pt.status, pt.id) };
        const i = after.parts.findIndex((p) => p.id === pt.id);
        if (i >= 0) after.parts[i] = np; else after.parts.push(np);
      }
      const looks = S.WORK.mentionsLook(j.talk), ids = new Set(after.parts.map((p) => p.id));
      after.paints = after.paints.filter((x) => ids.has(x.id) && !(looks && all.some((pt) => pt.ok && pt.id === x.id)));
      after.gone = after.gone.filter((g) => ids.has(g.id));
      after.changes = (after.changes || 0) + 1;
      after.cost = (before.cost || 0) + j.rupees;
      after.estimated = before.estimated || j.estimated;
      // the parts that failed even after a repair: their old version goes back on the stage
      for (const pt of all) {
        if (pt.ok) continue;
        const old = before.parts.find((p) => p.id === pt.id);
        if (old) { this.send(s, { t: 'part', id: old.id, code: old.code, label: old.label }); s.onStage.set(old.id, old.code); }
        else if (pt.code != null) { this.send(s, { t: 'remove', id: pt.id }); s.onStage.delete(pt.id); }
      }
      this.send(s, { t: 'paint', list: after.paints });
      s.undo.unshift(before);
      s.undo.length = Math.min(s.undo.length, UNDO);
      s.model = after;
      try { id = await this.d.studio.saveMade(s.recId || '', '3d', after); } catch (x) { this.d.log.warn('studio AI: save ' + x.message); }
      if (id) { s.recId = id; this.d.bind(s.win, id); }
      said = (j.say || 'మార్చాను.') + ` ఈ మార్పుకి ${cost} అయింది.` + (bad > 0 ? ` (${bad} భాగం రాలేదు, అది పాతదే ఉంచాను.)` : '');
      line = `✏️ ${ok + j.removed.length} భాగాలు మారాయి · ${cost}` + (bad > 0 ? ` · ${bad} రాలేదు` : '');
      Object.assign(r, { ok: true, changed: true });
    } else {
      if (all.length || j.removed.length) this.putBack(s, before);   // (half a change: the model as it was)
      if (j.answer != null && !failure) {
        said = j.answer;
        const card = j.detail || j.answer.length > 160;
        line = (card ? '📖 ' + (j.about ? 'వివరాలు పైన' : 'జవాబు పైన') : '💬 ' + j.answer) + ' · ' + cost;
        const about = j.about || (j.picked && j.picked.id) || '';
        const p = before.parts.find((x) => x.id === about);
        Object.assign(r, { ok: true, answer: j.answer, card, about, aboutName: p ? p.label : '', aboutLabel: j.picked && j.picked.id === about ? j.picked.name : '' });
      } else if (j.newWhat != null && !failure && !stopped) {
        said = 'ఇది కొత్త బొమ్మ: "' + j.newWhat + '". కొత్త బొమ్మ ఖర్చు వేరు — క్రింద చూసి 🛠️ తయారు చేయి నొక్కండి.';
        line = '🆕 కొత్త బొమ్మ కావాలి · ఈ అడుగుకి ' + cost;
        Object.assign(r, { ok: true, newWhat: j.newWhat });
      } else if (j.refused) { said = j.refused; line = '🚫 ' + j.refused; r.refused = true; }
      else if (stopped) { said = `ఆపేశాను. బొమ్మ ముందులాగే ఉంది; ఖర్చు ${cost}.`; line = '⏹ ఆపేశారు · ' + cost; r.stopped = true; }
      else if (failure) { said = 'మార్పు చేయలేకపోయాను: ' + failure; line = '✗ ' + failure; }
      else { said = 'ఏం మార్చాలో నాకు అర్థం కాలేదు. ఇంకోలా చెప్పండి.'; line = '? ఏమీ మారలేదు · ' + cost; }
    }
    this.d.log.info(`studio AI: 3D ${r.changed ? 'changed' : r.answer ? 'answered' : r.newWhat ? 'asked for a new model' : r.refused ? 'refused' : r.stopped ? 'stopped' : 'not changed'} · ${cost}`);
    s.ev(Object.assign(r, { line, said, id, title: s.model ? s.model.title : '', parts: s.model ? s.model.parts.length : 0, undo: s.undo.length > 0, total: s.model ? s.model.cost : 0 }));
  }

  /** The model as it was, back on the stage. */
  putBack(s, m) {
    s.model = m;
    s.onStage = new Map(m.parts.map((p) => [p.id, p.code]));
    for (const x of this.replay(s)) this.send(s, x);
  }

  /** ↶ (₹0) the model as it was before the last change made here; kept on the laptop again (and to the phone on 📱). */
  async undo3d(win, ev) {
    const s = this.s.get(win);
    if (!s || s.kind !== '3d' || !s.undo.length) return { ok: false, te: 'వెనక్కి తీసుకెళ్ళడానికి ఇక్కడ చేసిన మార్పు లేదు.' };
    if (this.d.jobs.busy(win)) return { ok: false, te: 'ఒక పని ఇంకా జరుగుతోంది.' };
    if (ev) s.ev = ev;
    const before = s.undo.shift();
    this.putBack(s, before);
    let id = s.recId;
    try { id = await this.d.studio.saveMade(s.recId || '', '3d', before); } catch (x) { this.d.log.warn('studio AI: save ' + x.message); }
    if (id) { s.recId = id; this.d.bind(win, id); }
    return { ok: true, te: '↶ ముందున్నట్టే పెట్టాను · ₹0', undo: s.undo.length > 0, parts: before.parts.length };
  }

  // ---------------------------------------------------------------- 🎮 a game: making one, 🔧 repairing one

  /** His tap on the game window's box: a new game. Returns {fail} or {started: true}. */
  async askGame(win, recId, words, ev) {
    const w = S.cap(String(words || '').trim(), 1500);
    if (!w) return { fail: '' };
    const s = await this.load(win, 'game', recId, ev);
    const r = await this.ready(s, 'game');
    if (r.why) return { fail: r.why };
    this.buildGame(s, r.e, w).catch((x) => this.oops(s, x));
    return { started: true };
  }

  async buildGame(s, e, what) {
    const j = this.job(s, e, what, what);
    Object.assign(j, { landscape: false, how: '', complete: false, tested: false, froze: false, badId: null, fixing: false });
    s.model = null; s.onStage = new Map(); s.broken = null;
    this.send(s, { t: 'reset', screen: 'portrait', best: 0, how: '', title: what.length > 30 ? what.slice(0, 30) + '…' : what, hero: '' });
    const money = 'సుమారు ' + S.GAME.aboutMoney(e.model, what);
    s.ev({ t: 'bstart', mode: 'build', model: S.label(e.model), money, title: what });
    this.d.log.info(`studio AI: game on ${e.model}`);
    this.ticker(s, j, 'ఆట ఆలోచిస్తోంది');
    const parser = new S.Parser({
      title: (t) => { j.title = t; s.ev({ t: 'btitle', title: t }); this.send(s, { t: 'info', title: t }); },
      screen: (land) => { j.landscape = land; this.send(s, { t: 'screen', screen: land ? 'landscape' : 'portrait' }); },
      how: (h) => { j.how = h; this.send(s, { t: 'info', how: h }); },
      partStart: (id, st) => { const pt = this.part(j, id); pt.status = st; if (!j.firstPartAt) j.firstPartAt = Date.now(); this.row(s, id, '⏳ ' + st, 'muted'); s.ev({ t: 'bline', text: '🔧 ' + st }); },
      part: (id, st, code, cut) => {
        const pt = this.part(j, id); pt.status = st; pt.code = code;
        if (cut) { pt.err = 'the answer ended before this part was finished (it was cut off)'; this.row(s, id, '⚠️ ' + st, 'gold'); return; }
        this.put(s, j, pt);
      },
      say: (x) => { j.say = x; }, refuse: (x) => { j.refused = x; },
    }, true);
    const failure = await this.ask(j, S.PROMPTS.game.SYSTEM, S.GAME.buildMessage(what, what), S.GAME.GAME_OUT, parser);
    await this.waitAll(s, j);
    if (!failure && !j.refused && !j.stopped) await this.repairs(s, j, S.GAME.MAX_REPAIRS_PART, S.GAME.MAX_REPAIRS);
    let problem = null;
    const all = [...j.parts.values()];
    let complete = all.length > 0;
    for (const pt of all) if (!pt.ok) { complete = false; if (!j.badId) j.badId = pt.id; if (problem == null) problem = pt.err; }
    j.complete = complete;
    if (!failure && !j.refused && !j.stopped && complete) problem = await this.testAndRepair(s, j);
    await this.finishGame(s, j, failure, problem);
  }

  /** 🧪 The stage plays the game by itself; a part that fails is repaired (within the caps) and it is tested again. null = it plays. */
  async testAndRepair(s, j) {
    for (let round = 0; round < TEST_ROUNDS && !j.stopped; round++) {
      const a = await this.test(s, j);
      if (j.stopped) return 'stopped';
      if (!a) { j.froze = true; return 'the game froze while it was being tested (an endless loop?)'; }
      if (a[0] === 'ok') { j.tested = true; j.badId = null; return null; }
      let bad = j.parts.get(a[1]);
      if (!bad) for (const x of j.parts.values()) bad = x;   // (the game as a whole: its last part)
      if (!bad) return a[2];
      bad.ok = false; bad.err = a[2]; j.badId = bad.id;
      this.row(s, bad.id, '⚠️ ' + bad.status, 'gold');
      if (bad.tries >= S.GAME.MAX_REPAIRS_PART || j.repairs >= S.GAME.MAX_REPAIRS) return a[2];
      do { bad.tries++; j.repairs++; await this.repair(s, j, bad); }
      while (!bad.ok && bad.err && bad.tries < S.GAME.MAX_REPAIRS_PART && j.repairs < S.GAME.MAX_REPAIRS && !j.stopped);
      if (!bad.ok) return bad.err;
    }
    return 'the game still has an error';
  }

  /** One self-test: ['ok'], ['err', part, message], or null when the stage did not answer (it is started again). */
  async test(s, j) {
    s.testAns = null;
    s.ev({ t: 'bline', text: '🧪 ఆట తనంతట తానే ఆడి చూస్తోంది (తప్పులు ఉంటే ఇప్పుడే సరిచేస్తాను)…' });
    this.send(s, { t: 'test' });
    await this.until(s, j, this.d.testMs || TEST_MS, () => s.testAns != null);
    const a = s.testAns;
    s.testAns = null;
    if (!a && !j.stopped) await this.restart(s, j);
    return a;
  }

  async finishGame(s, j, failure, problem) {
    const all = [...j.parts.values()], ok = all.filter((p) => p.ok).length;
    this.done(s, j);
    const stopped = failure === 'stopped' || problem === 'stopped' || j.stopped;
    // (kept: a game that plays; or a whole game with one error left, which 🔧 can repair later; never a stopped or frozen one)
    const whole = !stopped && !j.refused && !failure && j.complete && !j.froze;
    const keep = j.fixing || j.tested || (whole && problem != null);
    await this.d.money.record('g', j.rupees, !j.fixing && keep, '🎮 ' + (j.fixing ? '🔧 ' : '') + S.cap(j.title || j.what, 50));
    const cost = S.money(j.rupees) + (j.estimated ? ' (సుమారు)' : '');
    const secs = Math.round((Date.now() - j.t0) / 1000);
    let said;
    if (j.refused) said = j.refused;
    else if (stopped) said = 'ఆపేశాను. ఇప్పటిదాకా ఖర్చు ' + cost + '.';
    else if (j.fixing) said = j.tested ? 'సరిచేశాను, ఇప్పుడు ఆట బాగానే ఆడుతోంది. ఖర్చు ' + cost + '.' : 'ఇంకా పూర్తిగా సరిచేయలేకపోయాను. ఖర్చు ' + cost + '.';
    else if (!keep) said = 'ఆట తయారు చేయలేకపోయాను' + (failure ? ': ' + failure : j.froze ? ', ఆట ఆగిపోతోంది' : ', కొన్ని భాగాలు సరిగా రాలేదు') + '. ఖర్చు ' + cost + '.';
    else if (!j.tested) said = 'ఆట తయారైంది కానీ ఆడి చూస్తే ఒక తప్పు మిగిలింది. 🔧 సరిచేయి నొక్కితే మళ్ళీ ప్రయత్నిస్తాను. ఖర్చు ' + cost + '.';
    else said = (j.say || 'మీ ఆట రెడీ.') + ' ఈ ఆటకి ' + cost + ' అయింది. ▶ ఆడు నొక్కండి.';
    let id = s.recId || '';
    if (keep && !stopped) {
      const g = j.fixing ? copyOf(s.model) : { title: j.title || j.what, what: j.what, model: j.e.model, how: j.how || '', say: j.say || '', screen: j.landscape ? 'landscape' : 'portrait',
        best: 0, hero: '', heroPng: '', cost: 0, estimated: false, repairs: 0, seconds: secs, parts: [], brokenId: '', brokenMsg: '', gone: [], paints: [] };
      g.cost = (g.cost || 0) + j.rupees;
      g.estimated = g.estimated || j.estimated;
      g.repairs = (g.repairs || 0) + j.repairs;
      for (const pt of all) {
        if (pt.code == null) continue;
        const np = { id: pt.id, status: pt.status, code: pt.code };
        const i = g.parts.findIndex((p) => p.id === pt.id);
        if (i >= 0) g.parts[i] = np; else g.parts.push(np);
      }
      g.brokenId = j.tested ? '' : (j.badId && g.parts.some((p) => p.id === j.badId) ? j.badId : g.brokenId || '');
      g.brokenMsg = g.brokenId ? (problem != null ? S.cap(problem, 400) : g.brokenMsg || '') : '';
      s.model = g;
      s.onStage = new Map(g.parts.map((p) => [p.id, p.code]));
      s.broken = g.brokenId ? { id: g.brokenId, msg: g.brokenMsg } : null;
      try { id = await this.d.studio.saveMade(j.fixing ? s.recId || '' : '', 'game', g); } catch (x) { this.d.log.warn('studio AI: save ' + x.message); }
      if (id) { s.recId = id; this.d.bind(s.win, id); }
      this.send(s, { t: 'info', how: g.how || '', title: g.title });
      this.send(s, { t: 'preview' });
    } else if (stopped && j.fixing && s.model) { s.onStage = new Map(s.model.parts.map((p) => [p.id, p.code])); for (const x of this.replay(s)) this.send(s, x); }
    const line = j.refused ? '🚫 ' + j.refused
      : (keep && !stopped ? (j.tested ? '✓ ' : '⚠️ ') : '✗ ') + `${ok}/${all.length} భాగాలు · ${cost} · ${secsText(secs)}`
        + (failure && !stopped ? '\n' + failure : !j.tested && problem != null && !stopped ? '\n' + S.cap(problem, 160) : '');
    this.d.log.info(`studio AI: game ${j.fixing ? 'repair' : 'build'} ${keep && !stopped ? (j.tested ? 'plays' : 'kept with an error') : j.refused ? 'refused' : stopped ? 'stopped' : 'failed'} · ${cost}`);
    s.ev({ t: 'bdone', mode: j.fixing ? 'fix' : 'build', ok: keep && !stopped, tested: !!j.tested, line, said, cost, id, title: s.model ? s.model.title : '',
      how: s.model ? s.model.how : '', best: s.model ? s.model.best || 0 : 0, broken: !!s.broken, refused: !!j.refused, stopped, total: s.model ? s.model.cost : 0 });
  }

  /** A part failed while he played: 🔧 can repair it (this window; a game kept with an error says so in its record too). */
  playErr(s, id, msg) {
    if (!s.model || s.kind !== 'game') return;
    const pid = s.model.parts.some((p) => p.id === id) ? id : (s.model.parts.length ? s.model.parts[s.model.parts.length - 1].id : '');
    if (!pid) return;
    s.broken = { id: pid, msg };
    s.ev({ t: 'broken', id: pid });
  }

  /** 🔧 His tap: the part that failed, repaired (with the others for reference), then the game tests itself again. hint: {id, msg} the page saw. */
  async fix(win, recId, hint, ev) {
    const s = await this.load(win, 'game', recId, ev);
    if (s.model && !s.broken && hint && hint.id) this.playErr(s, hint.id, hint.msg || 'it stopped the game with an error');
    if (!s.model || !s.broken) return { fail: 'సరిచేయాల్సిన తప్పు ఏదీ లేదు.' };
    const r = await this.ready(s, 'game');
    if (r.why) return { fail: r.why };
    const g = s.model, e = r.e;
    const j = this.job(s, e, g.what || g.title, g.what || g.title);
    Object.assign(j, { title: g.title, how: g.how, landscape: g.screen === 'landscape', complete: true, tested: false, froze: false, badId: null, fixing: true });
    s.ev({ t: 'bstart', mode: 'fix', model: S.label(e.model), money: 'సుమారు ' + S.GAME.fixMoney(e.model), title: g.title });
    let bad = null;
    for (const p of g.parts) {
      const pt = this.part(j, p.id);
      Object.assign(pt, { status: p.status, code: p.code, ok: true });
      if (p.id === s.broken.id) bad = pt;
      this.row(s, pt.id, '✓ ' + pt.status, 'ok');
    }
    if (!bad) { this.done(s, j); s.ev({ t: 'bdone', mode: 'fix', ok: false, line: '✗ ఆ భాగం దొరకలేదు.', cost: '₹0' }); return { fail: 'ఆ భాగం దొరకలేదు.' }; }
    bad.ok = false;
    bad.err = s.broken.msg || 'it stopped the game with an error';
    this.row(s, bad.id, '⚠️ ' + bad.status, 'gold');
    this.send(s, { t: 'preview' });
    this.d.log.info(`studio AI: game repair on ${e.model}`);
    (async () => {
      bad.tries++; j.repairs++; j.badId = bad.id;
      await this.repair(s, j, bad);
      const problem = bad.ok ? await this.testAndRepair(s, j) : bad.err;
      await this.finishGame(s, j, j.stopped ? 'stopped' : null, problem);
    })().catch((x) => this.oops(s, x));
    return { started: true };
  }
}

module.exports = { Builds, modelOf, ACK_MS, TEST_MS };
