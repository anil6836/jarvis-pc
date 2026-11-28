'use strict';
// One question from Anil (window: typed / voice; phone: "ల్యాప్‌టాప్‌కి: …"), start to answer.
// Order: wrong-letter words → a waiting yes / no → ⚡ quick words (no AI) → his chosen brain.
// The answer is always the REAL result: after a laptop job, the job's own line; a brain that says "done"
// without doing anything gets an honest "ఆ పని జరగలేదు" instead (no second AI call, nothing guessed).
const quick = require('./quick');

const ODD = 'సారీ Anil, సరిగ్గా వినపడలేదు (మాటలు వేరే భాష అక్షరాల్లో వచ్చాయి) — అందుకే ఏ పనీ చేయలేదు. మళ్ళీ చెప్పండి.';
const FAKE = 'ఆ పని జరగలేదు Anil — మోడల్ పని చేయకుండానే "చేశాను" అనబోయింది. మళ్ళీ చెప్పండి.';
const EMPTY = 'మెదడు నుంచి జవాబు రాలేదు. మళ్ళీ అడగండి.';
const NOT_SAVED = 'అది సేవ్ అవ్వలేదు Anil — మోడల్ సేవ్ చేయకుండానే "గుర్తుంచుకున్నాను" అనబోయింది. మళ్ళీ చెప్పండి.';
// "I saved it" words (memories / notes / missions) — true only when the notes tool really saved something.
const SAVED = /(గుర్తుంచుకున్నాను|గుర్తు పెట్టుకున్నాను|గుర్తుపెట్టుకున్నాను|గుర్తుపెట్టుకుంటాను|గుర్తుంచుకుంటాను|నోట్ చేశాను|నోట్ చేసుకున్నాను|నోట్ రాశాను|రాసుకున్నాను|డైరీలో రాశాను|మిషన్ జోడించాను|మిషన్ పూర్తి చేశాను|\b(saved|noted|remembered)\b)/i;

// "I did it" words: Telugu past / ongoing action, and the English ones some models slip into.
const CLAIM = /(చేశాను|చేసాను|చేసేశాను|చేసేసాను|పెట్టాను|పెట్టేశాను|తెరిచాను|తెరిచేశాను|ఆపాను|ఆపేశాను|ఆపేసాను|పెంచాను|తగ్గించాను|మూసేశాను|మూసేసాను|మూశాను|మార్చాను|ప్లే అవుతోంది|ప్లే అవుతుంది|ప్లే చేస్తున్నాను|ప్లే చేశాను|ప్లే చేసాను|తెరుస్తున్నాను|ఆపుతున్నాను|పెడుతున్నాను|పెంచుతున్నాను|తగ్గిస్తున్నాను|తెరిచి ఉంది|లాక్ అయింది|తెరుస్తాను|ఆపుతాను|ఆపేస్తాను|పెడతాను|పెడుతాను|పెంచుతాను|తగ్గిస్తాను|మూసేస్తాను|ప్లే చేస్తాను|చేస్తాను|\b(done|opened|closed|paused|resumed|muted|unmuted|increased|decreased|locked|playing now|now playing|turned (up|down)|set the volume|volume set)\b)/i;
// … about something on the laptop
const LAPTOPISH = /(పాట|వీడియో|యూట్యూబ|వాల్యూ|వాల్యు|శబ్ద|సౌండ్|మ్యూట్|వెలుగు|వెలుతురు|బ్రైట్|స్క్రీన్|నోట్|క్రోమ్|యాప్|ఫైల్|ల్యాప్|లాప్|బ్యాటరీ|లాక్|స్లీప్|షట్|తెర|మూస|మూయ|ఆప|పెంచ|తగ్గ|ప్లే|ఓపెన్|youtube|volume|sound|song|music|video|brightness|screen|notepad|chrome|app\b|file|laptop|lock|sleep|shutdown|restart|play|pause|open|close|mute)/i;
const ACK_ONLY = /^(సరే|ok|okay|ఓకే|అలాగే|తప్పకుండా|హా|sure)[\s,.!]*(anil|అనిల్)?[\s,.!]*$/i;

function fakeDone(question, reply) {
  const r = String(reply || '').trim();
  if (!r) return false;
  if (CLAIM.test(r) && (LAPTOPISH.test(r) || LAPTOPISH.test(question))) return true;
  return ACK_ONLY.test(r) && LAPTOPISH.test(question);   // "సరే Anil" to "పాట ఆపు" — nothing happened
}

class Turns {
  // d: { settings(), aiCtx(), think(ctx, past, q), jobs: {run}, gate, doPower(action), chat: {all(), push(m), drop(m), save()},
  //      send(type, data), log, now() }
  constructor(d) { this.d = d; this.no = 0; this.last = null; }

  async handle(text, via, source) {
    const d = this.d;
    const q = String(text || '').trim().slice(0, 4000);
    if (!q) return { ok: false, error: 'ఖాళీ ప్రశ్న' };
    const turn = ++this.no;
    const now = d.now ? d.now() : Date.now();
    const user = { role: 'user', text: q, via: via || 'typed', at: now, v: 3 };
    d.chat.push(user);
    if (source === 'phone') d.send('chat-add', user);
    const t = { turn, source, text: q, via };
    const reply = (answer, extra) => {
      const a = Object.assign({ role: 'assistant', text: answer, at: d.now ? d.now() : Date.now(), v: 3 }, extra || {});
      d.chat.push(a); d.chat.save();
      if (source === 'phone') d.send('chat-add', a);
      return Object.assign({ ok: true, text: answer }, extra || {});
    };

    // 1. words in the wrong letters (Urdu / Arabic): never guessed at, never sent to the brain
    if (quick.isOdd(q)) { user.skip = true; d.log.info(`turn ${turn}: words came in other letters — nothing done`); return reply(ODD, { odd: true, skip: true }); }

    // 2. a waiting sleep / shutdown / restart question: his plain yes / no
    const g = d.gate.reply(source, turn, q);
    if (g) {
      d.send('confirm-gone', {});
      if (!g.yes) { d.log.info(`pc: ${g.action} — he said no`); return reply('సరే, చేయలేదు.', { quick: true }); }
      const r = await d.doPower(g.action);
      return reply(r.te, { quick: true, jobs: [{ job: g.action, ok: r.ok }] });
    }

    // 3. ⚡ quick words (no AI)
    const s = d.settings();
    if (!s.quick || s.quick.on !== false) {
      const j = quick.parse(q, this.last, now);
      if (j) {
        const r = await d.jobs.run(j.job, j.args, { ...t, via: 'quick' });
        this.last = j.noun ? { noun: j.noun, at: now } : null;
        d.log.info(`turn ${turn}: ⚡ ${j.job} → ${r.ok ? 'ok' : r.code || 'not ok'}`);
        return reply(r.te, { quick: true, jobs: [{ job: j.job, ok: !!r.ok }] });
      }
    }
    this.last = null;

    // 4. his chosen brain (only real outcomes from earlier turns go with it — never v1.0.2's old "done" lines)
    const past = d.chat.all().filter((m) => m !== user && m.v === 3 && !m.skip && (m.role === 'user' || m.role === 'assistant'))
      .map((m) => ({ role: m.role, text: m.text }));
    const t0 = Date.now();
    let r;
    try {
      const ctx = { ...d.aiCtx(), pc: (job, args) => d.jobs.run(job, args, { ...t, via: 'brain' }) };
      if (d.notes) { ctx.notes = (action, args) => d.notes.tool(action, args); ctx.memory = d.notes.context(); }
      r = await d.think(ctx, past, q);
    } catch (e) {
      d.chat.drop(user);
      d.log.warn('brain failed:', e.message);
      return { ok: false, error: require('./ai').teError(e, 'brain') };
    }
    const b = s.brain || {};
    const isWrite = (c) => c.name === 'notes' && c.args && ['remember', 'add_note', 'add_mission', 'complete_mission'].includes(c.args.action);
    const jobsRan = r.calls.filter((c) => c.name === 'laptop' || isWrite(c));
    d.log.info(`brain ${b.provider}/${b.model}: ${Date.now() - t0} ms${r.calls.length ? ' tools ' + r.calls.map((c) => (c.name === 'laptop' ? 'laptop:' + (c.args && c.args.job) : c.name)).join(',') : ''}${source === 'phone' ? ' (from the phone)' : ''}`);
    if (jobsRan.length) {
      const lines = [];
      for (const c of r.calls) { const te = c.result && c.result.te; if (te && !lines.includes(te)) lines.push(te); }
      return reply(lines.join(' ') || EMPTY, { jobs: jobsRan.map((c) => ({ job: c.name === 'notes' ? 'notes:' + c.args.action : c.args && c.args.job, ok: !!(c.result && c.result.ok) })) });
    }
    if (r.text) {
      if (SAVED.test(r.text) && d.notes) {
        d.log.warn(`brain ${b.provider}/${b.model} said it saved a note without saving — not passed on`);
        return reply(NOT_SAVED, { fake: true });
      }
      if (fakeDone(q, r.text)) {
        d.log.warn(`brain ${b.provider}/${b.model} said it did a laptop job without doing it — not passed on`);
        return reply(FAKE, { fake: true });
      }
      return reply(r.text);
    }
    const info = r.calls.map((c) => c.result && c.result.te).filter(Boolean);
    return reply(info.length ? info.join(' ') : EMPTY);
  }
}

module.exports = { Turns, fakeDone, ODD, FAKE, NOT_SAVED };
