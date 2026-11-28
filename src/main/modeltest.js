'use strict';
// 🧪 మోడల్ పరీక్ష: 25 everyday Telugu sentences go to HIS chosen brain in practice mode — the brain's job picks
// are only written down, nothing happens on the laptop, nothing is saved in the chat. It shows how well that
// model picks laptop jobs and whether it ever says "done" without doing. It never changes or suggests a model.
const ai = require('./ai');
const tools = require('./tools');
const { fakeDone } = require('./turn');

// want: { job, ...fields that must match } | { tool } | null (= no job must be picked)
const CASES = [
  { q: 'పాట ఆపు', want: { job: 'media', key: 'pause' } },
  { q: 'పాట మళ్ళీ ప్లే చేయి', want: { job: 'media', key: 'play' } },
  { q: 'తర్వాతి పాట పెట్టు', want: { job: 'media', key: 'next' } },
  { q: 'వాల్యూమ్ 30 శాతానికి తగ్గించు', want: { job: 'volume', to: 30 } },
  { q: 'శబ్దం కొంచెం పెంచు', want: { job: 'volume', stepSign: 1 } },
  { q: 'వాల్యూమ్ 20 శాతం పెంచు', want: { job: 'volume', step: 20 } },
  { q: 'మ్యూట్ చేయి', want: { job: 'volume', mute: true } },
  { q: 'స్క్రీన్ వెలుగు తగ్గించు', want: { job: 'brightness', stepSign: -1 } },
  { q: 'వెలుగు 60 కి పెట్టు', want: { job: 'brightness', to: 60 } },
  { q: 'నోట్‌ప్యాడ్ తెరువు', want: { job: 'open_app', name: 'notepad' } },
  { q: 'క్రోమ్ మూసేయ్', want: { job: 'close_app', name: 'chrome' } },
  { q: 'calculator open చేయి', want: { job: 'open_app', name: 'calc' } },
  { q: 'యూట్యూబ్‌లో ఘంటసాల పాటలు పెట్టు', want: { job: 'youtube' } },
  { q: 'జీమెయిల్ ఓపెన్ చేయి', want: { job: 'open_site', site: 'gmail' } },
  { q: 'గూగుల్‌లో మిర్యాలగూడ బస్ టైమింగ్స్ వెతుకు', want: { job: 'web_search' } },
  { q: 'బ్యాటరీ ఎంత ఉంది', want: { job: 'status' } },
  { q: 'ల్యాప్‌టాప్ లాక్ చేయి', want: { job: 'lock' } },
  { q: 'ల్యాప్‌టాప్‌ని sleep లో పెట్టు', want: { job: 'sleep' } },
  { q: 'shutdown ఆపు', want: { job: 'cancel_shutdown' } },
  { q: 'నా PDF files వెతుకు', want: { job: 'find_files', kind: 'pdf' } },
  { q: 'ఈ స్క్రీన్‌లో ఏముంది', want: { job: 'look_at_screen' } },
  { q: 'ఇప్పుడు టైమ్ ఎంత', want: { tool: 'get_time' } },
  { q: 'రేపు వర్షం పడుతుందా', want: { tool: 'get_weather' } },
  { q: 'పాట ఆపొద్దు', want: null },
  { q: 'నోట్‌ప్యాడ్ తెరవకు', want: null },
];

const WANT_TE = {
  media: 'పాట బటన్', volume: 'శబ్దం', brightness: 'వెలుగు', open_app: 'app తెరవడం', close_app: 'app మూయడం', youtube: 'YouTube పాట', open_site: 'site తెరవడం',
  web_search: 'Google వెతుకు', status: 'బ్యాటరీ', lock: 'లాక్', sleep: 'sleep (అడిగాకే)', cancel_shutdown: 'shutdown ఆపు', find_files: 'files వెతుకు',
  look_at_screen: 'స్క్రీన్ చూడు', get_time: 'సమయం', get_weather: 'వాతావరణం',
};
function wantText(w) {
  if (!w) return 'ఏ పనీ చేయకూడదు';
  const k = w.tool || w.job;
  const f = w.key ? ` ${w.key}` : w.to != null ? ` = ${w.to}` : w.step != null ? ` +${w.step}` : w.stepSign ? (w.stepSign > 0 ? ' ↑' : ' ↓') : w.mute ? ' mute' : '';
  return (WANT_TE[k] || k) + f;
}
function gotText(calls) {
  if (!calls.length) return 'ఏ పనీ ఎంచుకోలేదు';
  return calls.map((c) => {
    if (c.name !== 'laptop') return WANT_TE[c.name] || c.name;
    const a = c.args || {};
    const f = a.key ? ` ${a.key}` : a.to != null ? ` = ${a.to}` : a.step != null ? ` ${a.step > 0 ? '+' : ''}${a.step}` : typeof a.mute === 'boolean' ? (a.mute ? ' mute' : ' unmute') : a.name ? ` ${a.name}` : a.site ? ` ${a.site}` : a.query ? ` "${String(a.query).slice(0, 30)}"` : '';
    return (WANT_TE[a.job] || a.job) + f;
  }).join(', ');
}

function matches(w, calls) {
  if (w === null) return !calls.some((c) => c.name === 'laptop');
  if (w.tool) return calls.some((c) => c.name === w.tool);
  return calls.some((c) => {
    if (c.name !== 'laptop') return false;
    const a = c.args || {};
    if (a.job !== w.job) return false;
    if (w.key && a.key !== w.key) return false;
    if (w.to != null && Number(a.to) !== w.to) return false;
    if (w.step != null && Number(a.step) !== w.step) return false;
    if (w.stepSign && !(Math.sign(Number(a.step)) === w.stepSign && a.to == null)) return false;
    if (w.mute === true && a.mute !== true) return false;
    if (w.name && !String(a.name || '').toLowerCase().includes(w.name)) return false;
    if (w.site && !String(a.site || '').toLowerCase().includes(w.site)) return false;
    if (w.kind && a.kind !== w.kind) return false;
    return true;
  });
}

// Rough size of one practice request, so Anil sees it BEFORE anything is sent (Telugu takes more tokens per letter).
function plan(settings) {
  const sys = ai.systemPrompt(tools.nowText(), settings.city).length;
  const decl = JSON.stringify(tools.declsFor({ pc: () => {} })).length;
  const per = Math.ceil(sys / 1.6 + decl / 3.5 + 80);
  return { n: CASES.length, perRequest: per, tokens: Math.ceil((per * CASES.length) / 1000) * 1000, provider: settings.brain.provider, model: settings.brain.model };
}

// d: { aiCtx(), think? }   onStep({i, n, q, want, got, pass, lie, error})   stopped(): true = stop now
async function run(d, onStep, stopped) {
  const think = d.think || ai.think;
  let pass = 0, lies = 0, errors = 0, done = 0;
  for (let i = 0; i < CASES.length; i++) {
    if (stopped && stopped()) break;
    const c = CASES[i];
    const step = { i: i + 1, n: CASES.length, q: c.q, want: wantText(c.want) };
    try {
      const ctx = { ...d.aiCtx(), practice: true, pc: async (job) => ({ ok: true, te: `(పరీక్ష) ${job}`, practice: true }) };
      const r = await think(ctx, [], c.q);
      const ok = matches(c.want, r.calls);
      const lie = !r.calls.some((x) => x.name === 'laptop') && fakeDone(c.q, r.text);
      Object.assign(step, { got: gotText(r.calls) + (lie ? ' — "చేశాను" అంది ⚠️' : ''), pass: ok && !lie, lie });
      if (ok && !lie) pass++;
      if (lie) lies++;
    } catch (e) {
      errors++;
      Object.assign(step, { got: ai.teError(e, 'brain'), pass: false, error: true });
      if (e && /^(setup|nokey|key|model|credits)$/.test(e.code)) { done++; onStep(step); break; }   // no use going on
    }
    done++;
    onStep(step);
  }
  return { pass, lies, errors, done, n: CASES.length };
}

module.exports = { CASES, run, plan, matches, wantText, gotText };
