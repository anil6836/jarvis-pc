'use strict';
// 🎨 3.3C: one studio AI job at a time per viewer window — 🔌 the PCB studio (a new board from his idea, a change to the board,
// help with the checks, the senior engineer's review) and ⚡ the circuit lab (a new board, a change). The same steps as the
// phone's screens (PcbActivity.quote / ask / run, CircuitLabActivity.ask / run): his studio AI (never picked here), the cost
// said before his tap, the shared monthly limit (money.js), one streamed request with the phone's token caps, what it really
// cost counted even when it fails or he stops it. 📷 photo jobs stay on the phone (its camera). Pure Node: tested on a desk.
const S = require('./studioai');

const WHICH = { pcb: 'pcb', lab: 'lab' };
const ST = { pcb: 'p', lab: 'c' };
const PHOTO_ONLY = '📷 ఫోటో పనులు ఫోన్ కెమెరాతోనే — ఫోన్ PCB స్టూడియోలో చేయండి.';

class StudioJobs {
  /** d: { settings() → current settings, key(provider) → Promise<key>, fetch, money (Money), log, now, listModels(provider) → Promise<[ids]> } */
  constructor(d) { this.d = d; this.jobs = new Map(); }

  busy(win) { return this.jobs.has(win); }

  /** ⏹ (a 3D / game job also stops waiting for its stage: studiobuild.js) */
  stop(win) { const j = this.jobs.get(win); if (!j) return false; j.stopped = true; j.ctl.abort(); if (j.onStop) j.onStop(); return true; }

  /** The cost of one job on his studio AI, for the page's line beside its button: {kind, ok, model, money, why, month}. */
  async quote(which, kind, words, chars) {
    const s = this.d.settings();
    const m = S.modelFor(s, which);
    const r = { kind, ok: false, model: '', money: '', why: '', month: this.d.money.line() };
    if (which === 'pcb' && S.PCB.PHOTO_KINDS.includes(kind)) { r.model = m ? S.label(m) : ''; r.why = PHOTO_ONLY; return r; }
    if (!m) { r.why = 'AI ఇంకా ఎంచుకోలేదు: 🔁 మార్చు నొక్కి ఎంచుకోండి (Jarvis తనంతట తానే ఎంచుకోడు).'; return r; }
    r.model = S.label(m);
    r.money = which === 'pcb' ? S.fine(S.PCB.quote(m, kind, words, Math.max(0, chars | 0)))
      : S.fine(String(words || '').trim() ? S.LAB.boardRupeesFor(m, words, Math.max(0, chars | 0)) : S.LAB.aboutRupees(m, Math.max(0, chars | 0)));
    try { await S.engine(s, this.d.key, which); } catch (e) { r.why = e.message; return r; }
    const over = this.d.money.blocked();
    if (over) { r.why = over; r.month = this.d.money.line(); return r; }
    r.ok = true;
    return r;
  }

  /** The models his laptop keys can use, each with this job's cost (cheapest first), for the 🔁 picker. */
  async models(which, kind, words, chars) {
    const out = [], notes = [];
    for (const prov of ['openai', 'anthropic', 'gemini']) {
      if (!(await this.d.key(prov))) { notes.push(`${S.company(prov)}: key లేదు`); continue; }
      try {
        for (const id of await this.d.listModels(prov)) {
          if (S.provider(id) !== prov) continue;   // (a name that would go to another company: not offered)
          const w = String(words || '').trim();
          const r = which === 'pcb' ? S.PCB.quote(id, kind, words, Math.max(0, chars | 0))
            : which === 'workshop' ? (kind === 'edit' ? S.WORK.changeRupees(id, Math.max(0, chars | 0), w) : w ? S.WORK.buildRupeesFor(id, w) : S.WORK.buildRupees(id))
            : which === 'game' ? (kind === 'fix' ? S.GAME.fixRupees(id) : w ? S.GAME.aboutRupeesFor(id, w) : S.GAME.aboutRupees(id))
            : w ? S.LAB.boardRupeesFor(id, words, Math.max(0, chars | 0)) : S.LAB.aboutRupees(id, Math.max(0, chars | 0));
          out.push({ id, label: S.label(id), money: S.fine(r), most: r[1] });
        }
      } catch (e) { notes.push(`${S.company(prov)}: లిస్ట్ రాలేదు (${String(e && e.message || e).slice(0, 60)})`); }
    }
    out.sort((a, b) => a.most - b.most || a.id.localeCompare(b.id));
    const s = this.d.settings(), v = this.d.money.view();
    return { list: out.map(({ id, label, money }) => ({ id, label, money })), cur: S.modelFor(s, which), phone: (v.models && (v.models[which] || v.models.workshop)) || '', notes };
  }

  // ---------------------------------------------------------------- 🔌 the PCB studio

  /**
   * His tap on the PCB page (aiask). ev(msg) gets the page's own messages: aistart {kind, model, money}, aiprog {n},
   * aidone {kind, ok, cost, model, ans, cut | fail | refuse | stopped}.
   */
  async pcb(win, kind, words, design, ev) {
    const fail = (why) => { ev({ t: 'aidone', kind, ok: false, fail: why, cost: '₹0', voice: false }); return false; };
    if (S.PCB.PHOTO_KINDS.includes(kind)) return fail(PHOTO_ONLY);
    if (!S.PCB.KINDS.includes(kind)) return false;
    if (this.jobs.has(win)) return fail('ఒక AI పని ఇంకా నడుస్తోంది. అది అయ్యాక అడగండి, లేదా ⏹ ఆపు నొక్కండి.');
    const w = S.cap(String(words || '').trim(), 3000);
    if ((kind === 'new' || kind === 'edit') && !w) return false;
    if (kind !== 'new' && (typeof design !== 'string' || !design || design.length > 120_000)) return fail('ఈ బోర్డ్ AI కి పంపలేనంత పెద్దది.');
    let e;
    try { e = await S.engine(this.d.settings(), this.d.key, 'pcb'); } catch (x) { return fail(x.message); }
    const over = this.d.money.blocked();
    if (over) return fail(over);
    const j = { ctl: new AbortController(), stopped: false };
    this.jobs.set(win, j);
    const money = S.fine(S.PCB.quote(e.model, kind, w, design ? design.length : 0));
    ev({ t: 'aistart', kind, model: S.label(e.model), money });
    this.d.log.info(`studio AI: pcb ${kind} on ${e.model}`);
    let text = '', told = 0, failure = null, bill = null;
    try {
      bill = await S.stream(this.d.fetch, e, S.PCB.brief(kind), S.PCB.message(kind, w, design), S.PCB.maxOut(kind), (t) => {
        if (text.length < 200_000) text += t;
        const now = Date.now();
        if (now - told > 700) { told = now; ev({ t: 'aiprog', n: text.length }); }
      }, j.ctl.signal);
    } catch (x) {
      bill = x.bill || { rupees: 0, estimated: true, out: 0 };
      failure = j.stopped || x.stopped ? 'stopped' : S.why(x, e.provider);
    } finally { this.jobs.delete(win); }
    const a = failure ? null : S.PCB.parse(text);
    const made = !failure && S.PCB.made(kind, a);
    await this.d.money.record('p', bill.rupees, made, '🔌 ' + ({ new: 'కొత్త బోర్డ్', edit: 'మార్పు', help: 'చెక్ సహాయం', review: 'రివ్యూ' }[kind] || kind) + (w ? ': ' + w.slice(0, 40) : ''));
    const cost = S.money(bill.rupees) + (bill.estimated ? ' (సుమారు)' : '');
    const capped = (bill.out || 0) >= S.PCB.maxOut(kind) - 20;
    const r = { t: 'aidone', kind, cost, voice: false, model: S.label(e.model) };
    if (failure === 'stopped') Object.assign(r, { ok: false, stopped: true, fail: 'ఆపేశాను. ఇప్పటిదాకా ఖర్చు ' + cost + '.' });
    else if (failure) Object.assign(r, { ok: false, fail: 'AI జవాబు రాలేదు: ' + failure });
    else if (!a) Object.assign(r, { ok: false, fail: capped ? 'AI జవాబు చాలా పొడవై హద్దు దగ్గర మధ్యలోనే ఆగిపోయింది, పూర్తిగా ఏదీ రాలేదు.' : 'AI జవాబు సరిగా రాలేదు, ఇంకోసారి కొంచెం వేరేగా చెప్పండి.' });
    else if (a.refuse) Object.assign(r, { ok: false, refuse: a.refuse });
    else Object.assign(r, { ok: true, ans: a.json, cut: !!a.cut });
    this.d.log.info(`studio AI: pcb ${kind} ${r.ok ? 'done' : r.stopped ? 'stopped' : r.refuse ? 'refused' : 'failed'} · ${cost}`);
    ev(r);
    return r.ok;
  }

  // ---------------------------------------------------------------- ⚡ the circuit lab

  /** The lab's cost line over the box: {ok, model, money, why, month}. */
  labQuote(words, board) {
    const parts = S.LAB.parts(board) > 0;
    const chars = parts && !S.LAB.wantsNew(words) ? S.LAB.forAi(board).length : 0;
    return this.quote('lab', parts ? 'edit' : 'new', words, chars);
  }

  /**
   * His words the lab page could not do itself (needai): a new board, or a change to the one on the screen. ev(msg): labstart
   * {model, money, change}, labprog {secs}, labdone {ok, change, board, title, say, cut, refuse, fail, stopped, cost}.
   */
  async lab(win, words, board, ev) {
    const w = S.cap(String(words || '').trim(), 3000);
    const fail = (why) => { ev({ t: 'labdone', ok: false, fail: why, cost: '₹0' }); return false; };
    if (!w) return false;
    if (this.jobs.has(win)) return fail('ఒక సర్క్యూట్ ఇంకా తయారవుతోంది. అది అయ్యాక చెప్పండి, లేదా ⏹ ఆపు నొక్కండి.');
    let e;
    try { e = await S.engine(this.d.settings(), this.d.key, 'lab'); } catch (x) { return fail(x.message); }
    const over = this.d.money.blocked();
    if (over) return fail(over);
    const change = S.LAB.parts(board) > 0 && !S.LAB.wantsNew(w);
    const cur = change ? S.LAB.forAi(board) : null;
    const j = { ctl: new AbortController(), stopped: false };
    this.jobs.set(win, j);
    const money = 'సుమారు ' + S.fine(S.LAB.boardRupeesFor(e.model, w, cur ? cur.length : 0));   // (the same as the line he saw before his tap)
    ev({ t: 'labstart', model: S.label(e.model), money, change });
    this.d.log.info(`studio AI: lab ${change ? 'change' : 'new'} on ${e.model}`);
    const t0 = Date.now();
    const tick = setInterval(() => ev({ t: 'labprog', secs: Math.round((Date.now() - t0) / 1000) }), 1000);
    let text = '', failure = null, bill = null;
    try {
      bill = await S.stream(this.d.fetch, e, S.PROMPTS.lab.SYSTEM, change ? S.LAB.editMessage(cur, w) : S.LAB.buildMessage(w), S.LAB.MAX_OUT,
        (t) => { if (text.length < 200_000) text += t; }, j.ctl.signal);
    } catch (x) {
      bill = x.bill || { rupees: 0, estimated: true, out: 0 };
      failure = j.stopped || x.stopped ? 'stopped' : S.why(x, e.provider);
    } finally { clearInterval(tick); this.jobs.delete(win); }
    const a = failure ? null : S.LAB.parse(text);
    const made = !!(a && !a.refuse && a.board) && !change;
    await this.d.money.record('c', bill.rupees, made, '⚡ ' + (change ? 'మార్పు' : 'కొత్త సర్క్యూట్') + ': ' + w.slice(0, 40));
    const cost = S.money(bill.rupees) + (bill.estimated ? ' (సుమారు)' : '');
    const capped = (bill.out || 0) >= S.LAB.MAX_OUT - 20;
    const r = { t: 'labdone', ok: false, change, cost, model: S.label(e.model) };
    if (failure === 'stopped') Object.assign(r, { stopped: true, fail: 'ఆపేశాను. ఇప్పటిదాకా ఖర్చు ' + cost + '.' });
    else if (failure) r.fail = 'సర్క్యూట్ రాలేదు: ' + failure;
    else if (!a) r.fail = (capped ? 'AI జవాబు చాలా పొడవై హద్దు దగ్గర మధ్యలోనే ఆగిపోయింది, పూర్తిగా ఏదీ రాలేదు.' : 'AI జవాబు సరిగా రాలేదు, ఇంకోసారి కొంచెం వేరేగా చెప్పండి.') + ' ఖర్చు ' + cost + '.';
    else if (a.refuse) r.refuse = a.refuse;
    else if (a.cut && change) r.fail = 'మార్పు జవాబు మధ్యలోనే ఆగిపోయింది, అందుకే బోర్డ్ మార్చలేదు. ఖర్చు ' + cost + '.';
    else if (!a.board) Object.assign(r, { ok: true, say: a.say });   // (only an answer to a question)
    else Object.assign(r, { ok: true, board: a.board, title: a.title || S.cap(w, 30), say: a.say, cut: !!a.cut });
    this.d.log.info(`studio AI: lab ${r.ok ? 'done' : r.stopped ? 'stopped' : r.refuse ? 'refused' : 'failed'} · ${cost}`);
    ev(r);
    return r.ok;
  }
}

module.exports = { StudioJobs, WHICH, ST, PHOTO_ONLY };
