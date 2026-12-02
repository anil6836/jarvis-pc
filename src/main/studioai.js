'use strict';
// 🎨 3.3C: the studios' own AI, on the laptop, with the laptop's own keys — the same rules as the phone's studios
// (jarvis-android Workshop / Pcb / CircuitLab): the model is always the one Anil picked (🎨 స్టూడియో మెదడు; a studio's own
// box empty = the 🛠️ workshop box; both empty = an honest "not picked", never a model chosen for him), the cost is said
// before his tap, one streamed request per job with the phone's token caps, the same price list, and what it really cost is
// counted in the phone's monthly limit (money.js). The briefs are the phone's own, copied word for word (studioprompts.json).
// Nothing here ever picks a model, switches company, or sends a key anywhere but that company's own API.

const P = require('./studioprompts.json');

// ------------------------------------------------------------ prices (USD per million tokens: input, cached input, output)
// The same list as the phone (jarvis-android Usage.PRICES, 29 Nov 2026); first match by name start wins.
const INR = 95;   // rupees per dollar for the estimates (the phone's Usage.INR)
const PRICES = [
  ['gemini-3.1-pro', 2.00, 0.20, 12.00], ['gemini-3.5-flash-lite', 0.30, 0.03, 2.50], ['gemini-3.1-flash-lite', 0.25, 0.025, 1.50],
  ['gemini-3.8-flash', 0.75, 0.075, 3.75], ['gemini-3.7-flash', 0.75, 0.075, 3.75], ['gemini-3.6-flash', 0.75, 0.075, 3.75],
  ['gemini-3.5-flash', 1.50, 0.15, 9.00], ['gemini-3-flash', 0.50, 0.05, 3.00], ['gemini-2.5-pro', 1.25, 0.125, 10.00],
  ['gemini-2.5-flash-lite', 0.10, 0.01, 0.40], ['gemini-2.5-flash', 0.30, 0.03, 2.50], ['gemini', 0.50, 0.05, 3.00],
  ['gpt-6-astra', 10.00, 1.00, 50.00], ['gpt-6-sol', 2.00, 0.20, 10.00], ['gpt-6-luna', 0.10, 0.01, 0.50],
  ['gpt-4o-mini-transcribe', 1.25, 1.25, 5.00], ['gpt-', 2.00, 0.20, 10.00], ['o', 2.00, 0.20, 10.00],
  ['claude-fable-5-2', 8.00, 0.20, 40.00], ['claude-fable-5-1', 10.00, 0.25, 50.00], ['claude-fable', 10.00, 1.00, 50.00], ['claude-opus-5-5', 4.00, 0.20, 20.00],
  ['claude-opus-4-1', 15.00, 1.50, 75.00], ['claude-opus-4-2025', 15.00, 1.50, 75.00],
  ['claude-opus', 5.00, 0.50, 25.00], ['claude-sonnet-5-5', 2.00, 0.10, 10.00], ['claude-sonnet-5', 2.00, 0.20, 10.00], ['claude-sonnet', 3.00, 0.30, 15.00],
  ['claude-haiku-5-5', 0.10, 0.01, 0.50], ['claude-haiku-4-5', 1.00, 0.10, 5.00], ['claude-haiku', 1.00, 0.10, 5.00], ['claude', 3.00, 0.30, 15.00],
];

function bare(model) { return String(model || '').trim().replace(/^models\//, ''); }
function price(model) {
  const m = bare(model).toLowerCase();
  for (const p of PRICES) if (m.startsWith(p[0])) return p.slice(1);
  return [2.00, 0.20, 10.00];
}
/** Dollars for a request of this size on this model. */
function cost(model, inp, cached, out) {
  const p = price(model);
  return (Math.max(0, inp) * p[0] + Math.max(0, cached) * p[1] + Math.max(0, out) * p[2]) / 1e6;
}
function rupees(model, inp, cached, out) { return cost(model, inp, cached, out) * INR; }

// ------------------------------------------------------------ which AI (his pick)

const STUDIOS = { workshop: '🛠️ వర్క్‌షాప్', pcb: '🔌 PCB స్టూడియో', lab: '⚡ సర్క్యూట్ ల్యాబ్', game: '🎮 గేమ్ స్టూడియో' };

class Problem extends Error {}
class ApiError extends Error { constructor(status, msg) { super(msg); this.status = status || 0; } }

function provider(model) {
  const m = bare(model).toLowerCase();
  if (m.startsWith('claude')) return 'anthropic';
  if (m.startsWith('gemini')) return 'gemini';
  return 'openai';
}
function company(prov) { return prov === 'anthropic' ? 'Anthropic (Claude)' : prov === 'gemini' ? 'Google (Gemini)' : 'OpenAI'; }
/** claude-fable-5-2 → "FABLE 5.2" (the phone's WorkshopActivity.label). */
function label(model) { return bare(model).replace(/^claude-/, '').replace(/(\d)-(\d)/g, '$1.$2').replace(/-/g, ' ').toUpperCase(); }

/** The studio's own pick, else the workshop's (both his); '' when neither (Jarvis never picks). */
function modelFor(settings, which) {
  const s = (settings && settings.studio) || {};
  const own = which && which !== 'workshop' ? bare(s[which]) : '';
  return own || bare(s.workshop);
}

/** The studio's AI with its key; an honest reason when it can't be used (never another model). keyOf(provider) → Promise<key>. */
async function engine(settings, keyOf, which) {
  const m = modelFor(settings, which);
  if (!m) {
    const zero = which === 'pcb' ? ' (రెడీ బోర్డ్‌లు, చేతితో మార్పులు, చెక్, ఫ్యాక్టరీ ఫైల్స్: AI లేకుండానే, ₹0.)'
      : which === 'lab' ? ' (చేతితో కట్టడం, లెక్కలు, ఛాలెంజ్‌లు: AI లేకుండానే, ₹0.)' : '';
    throw new Problem(`${STUDIOS[which] || STUDIOS.workshop} కి AI ఇంకా ఎంచుకోలేదు. ⚙️ Settings → 🎨 స్టూడియో మెదడు లో ఎంచుకోండి (లేదా ఇక్కడ 🔁 మార్చు).${zero}`);
  }
  const prov = provider(m);
  const key = String((await keyOf(prov)) || '').trim();
  if (!key) throw new Problem(`${m} కి ${company(prov)} API key ఈ ల్యాప్‌టాప్‌లో లేదు. ⚙️ Settings → 🔑 Keys లో పెట్టండి, లేదా 🎨 స్టూడియో మెదడు మార్చండి.`);
  return { provider: prov, model: m, key };
}

// ------------------------------------------------------------ money words (the phone's Workshop.fine / money / asks)

function amt(v, up) {
  v = Math.max(0, v);
  if (v < 1) return Math.max(0.01, up ? Math.ceil(v * 100) / 100 : Math.floor(v * 100) / 100).toFixed(2);
  if (v < 10) return (up ? Math.ceil(v * 10) / 10 : Math.floor(v * 10) / 10).toFixed(1);
  return String(up ? Math.ceil(v) : Math.floor(v));
}
/** "₹0.12–0.35", "₹2.4–6.8", "₹46–108". */
function fine(r) { return '₹' + amt(r[0], false) + '–' + amt(r[1], true); }
function money(r) { return r < 10 ? '₹' + Math.max(0, r).toFixed(2) : '₹' + Math.round(r); }
/** How many things he asked for in these words (commas, new lines, "మరియు", "and"; a bracket is one thing). */
function asks(words) {
  if (words == null) return 0;
  const w = String(words).replace(/\([^)]*\)/g, ' ');
  let n = 0;
  for (const piece of w.split(/[,،;\n]|\s+మరియు\s+|\s+and\s+|\s+&\s+/)) if (piece.replace(/[^\p{L}\p{N}]/gu, '').length >= 2) n++;
  return n;
}
function cap(s, n) { s = String(s == null ? '' : s); return s.length > n ? s.slice(0, n) : s; }

// ------------------------------------------------------------ asking the AI (streamed), the phone's Workshop.stream

const IDLE_MS = 150e3;    // no word for this long: given up (the phone's long wait)
const TOTAL_MS = 15 * 60e3;

function errText(t) {
  try { const j = JSON.parse(t); const e = Array.isArray(j) ? j[0] && j[0].error : j.error || j.detail || j; return typeof e === 'string' ? e : String((e && e.message) || JSON.stringify(e)).slice(0, 300); }
  catch { return String(t || '').slice(0, 300); }
}

/** One SSE POST: each "data:" JSON piece to onPiece. Throws ApiError on an HTTP error. */
async function sse(fetchFn, url, body, headers, onPiece, signal) {
  const r = await fetchFn(url, { method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body: JSON.stringify(body), signal });
  if (!r.ok) { let t = ''; try { t = await r.text(); } catch { /* */ } throw new ApiError(r.status, errText(t) || `HTTP ${r.status}`); }
  if (!r.body || !r.body.getReader) throw new ApiError(0, 'no stream in the answer');
  const reader = r.body.getReader(), dec = new TextDecoder();
  let buf = '';
  const line = (l) => {
    l = l.replace(/\r$/, '');
    if (!l.startsWith('data:')) return;
    const d = l.slice(5).trim();
    if (!d || d === '[DONE]') return;
    let o; try { o = JSON.parse(d); } catch { return; }
    onPiece(o);
  };
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    buf += dec.decode(value, { stream: true });
    let i;
    while ((i = buf.indexOf('\n')) >= 0) { const l = buf.slice(0, i); buf = buf.slice(i + 1); line(l); }
  }
  buf += dec.decode();
  if (buf) line(buf);
}

/**
 * One streamed request to his chosen AI. Returns the bill {in, cached, out, estimated, rupees} — filled even when the request
 * fails or is stopped part-way (what was used still costs): on a failure the error carries it as err.bill.
 * onText(piece) gets the answer's words as they come.
 */
async function stream(fetchFn, e, system, user, maxOut, onText, signal) {
  const bill = { in: 0, cached: 0, out: 0, estimated: false, rupees: 0 };
  const seen = [0];
  const t0 = Date.now();
  const ctl = new AbortController();
  let idle = null, why = '';
  const kick = () => { clearTimeout(idle); idle = setTimeout(() => { why = 'idle'; ctl.abort(); }, IDLE_MS); };
  const total = setTimeout(() => { why = 'total'; ctl.abort(); }, TOTAL_MS);
  const onStop = () => { why = 'stopped'; ctl.abort(); };
  if (signal) { if (signal.aborted) onStop(); else signal.addEventListener('abort', onStop, { once: true }); }
  const text = (t) => { if (!t) return; seen[0] += t.length; kick(); onText(t); };
  const think = (n) => { seen[0] += n; kick(); };
  kick();
  try {
    if (e.provider === 'anthropic') await anthropic(fetchFn, e, system, user, maxOut, bill, text, think, ctl.signal, true);
    else if (e.provider === 'gemini') await gemini(fetchFn, e, system, user, maxOut, bill, text, think, ctl.signal, true);
    else await openai(fetchFn, e, system, user, maxOut, bill, text, think, ctl.signal, true);
  } catch (err) {
    let x = err;
    if (why === 'stopped') { x = new Error('stopped'); x.stopped = true; }
    else if (why) x = new ApiError(0, 'timeout');
    else if (!(err instanceof ApiError)) x = new ApiError(-1, String((err && err.message) || err));
    x.bill = finish();
    throw x;
  } finally {
    clearTimeout(idle); clearTimeout(total);
    if (signal) signal.removeEventListener('abort', onStop);
  }
  return finish();

  function finish() {
    if (bill.out === 0 && (seen[0] > 0 || bill.in > 0)) {   // (cut off before the AI's own count came: what it had written, roughly)
      bill.estimated = true;
      const secs = Math.floor((Date.now() - t0) / 1000);
      bill.out = Math.min(maxOut, Math.max(Math.round(seen[0] / 3.0), secs * 60));
    }
    if (bill.in === 0 && (bill.out > 0 || seen[0] > 0)) { bill.estimated = true; bill.in = Math.round((system.length + user.length) / 3.5); }
    bill.rupees = rupees(e.model, bill.in, bill.cached, bill.out);
    return bill;
  }
}

async function anthropic(fetchFn, e, system, user, maxOut, bill, text, think, signal, effort) {
  const body = { model: e.model, max_tokens: maxOut, stream: true, system, messages: [{ role: 'user', content: user }] };
  if (effort) body.output_config = { effort: 'low' };
  let any = false;
  try {
    await sse(fetchFn, 'https://api.anthropic.com/v1/messages', body, { 'x-api-key': e.key, 'anthropic-version': '2023-06-01' }, (p) => {
      if (p.type === 'message_start') {
        const u = p.message && p.message.usage;
        if (u) { bill.in = (u.input_tokens || 0) + Math.round((u.cache_creation_input_tokens || 0) * 1.25); bill.cached = u.cache_read_input_tokens || 0; }
      } else if (p.type === 'content_block_delta' && p.delta) {
        any = true;
        if (p.delta.type === 'text_delta') text(p.delta.text || ''); else think(String(p.delta.thinking || '').length);
      } else if (p.type === 'message_delta') {
        if (p.usage && p.usage.output_tokens != null) bill.out = p.usage.output_tokens;
      } else if (p.type === 'error') throw new ApiError(0, (p.error && p.error.message) || 'Anthropic error');
    }, signal);
  } catch (x) {   // an older Claude without the effort setting: the same model again without it (never another model)
    if (effort && !any && x instanceof ApiError && x.status === 400 && /effort/i.test(x.message)) return anthropic(fetchFn, e, system, user, maxOut, bill, text, think, signal, false);
    throw x;
  }
}

async function openai(fetchFn, e, system, user, maxOut, bill, text, think, signal, reasoning) {
  const body = { model: e.model, instructions: system, input: user, stream: true, max_output_tokens: maxOut, store: false };
  if (reasoning) body.reasoning = { effort: 'low' };
  let any = false;
  try {
    await sse(fetchFn, 'https://api.openai.com/v1/responses', body, { Authorization: `Bearer ${e.key}` }, (p) => {
      const type = String(p.type || '');
      if (type === 'response.output_text.delta') { any = true; text(p.delta || ''); }
      else if (type.startsWith('response.reasoning')) { any = true; think(0); }
      else if (type === 'response.completed' || type === 'response.incomplete') {
        const u = p.response && p.response.usage;
        if (u) { bill.cached = (u.input_tokens_details && u.input_tokens_details.cached_tokens) || 0; bill.in = (u.input_tokens || 0) - bill.cached; bill.out = u.output_tokens || 0; }
      } else if (type === 'error' || type === 'response.failed') {
        const er = p.error || (p.response && p.response.error);
        throw new ApiError(0, (er && er.message) || 'OpenAI error');
      }
    }, signal);
  } catch (x) {   // a model without reasoning: the same model without the setting
    if (reasoning && !any && x instanceof ApiError && x.status === 400 && /reasoning/i.test(x.message)) return openai(fetchFn, e, system, user, maxOut, bill, text, think, signal, false);
    throw x;
  }
}

async function gemini(fetchFn, e, system, user, maxOut, bill, text, think, signal, thinking) {
  const m = bare(e.model);
  const gen = { maxOutputTokens: maxOut };
  if (thinking && m.startsWith('gemini-3')) gen.thinkingConfig = { thinkingLevel: 'low' };
  const body = { systemInstruction: { parts: [{ text: system }] }, contents: [{ role: 'user', parts: [{ text: user }] }], generationConfig: gen };
  let any = false;
  try {
    await sse(fetchFn, `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(m)}:streamGenerateContent?alt=sse`, body, { 'x-goog-api-key': e.key }, (p) => {
      const c0 = p.candidates && p.candidates[0];
      const ps = (c0 && c0.content && c0.content.parts) || [];
      for (const pt of ps) {
        any = true;
        if (pt.thought) think(String(pt.text || '').length); else if (pt.text) text(pt.text);
      }
      const u = p.usageMetadata;
      if (u) { bill.cached = u.cachedContentTokenCount || 0; bill.in = (u.promptTokenCount || 0) - bill.cached; bill.out = (u.candidatesTokenCount || 0) + (u.thoughtsTokenCount || 0); }
    }, signal);
  } catch (x) {
    if (thinking && !any && x instanceof ApiError && x.status === 400 && /think/i.test(x.message)) return gemini(fetchFn, e, system, user, maxOut, bill, text, think, signal, false);
    throw x;
  }
}

/** Why a request failed, in his words (a used-up balance / limit said plainly; anything else as the AI said it). */
function why(x, prov) {
  if (x && x.stopped) return 'ఆపేశాను';
  if (x instanceof ApiError) {
    const m = String(x.message || ''), low = m.toLowerCase();
    if (x.status === -1) return /fetch failed|enotfound|econnrefused|eai_again|network/i.test(m) ? 'ఇంటర్నెట్ అందలేదు.' : m.slice(0, 200);
    if (x.status === 0 && m === 'timeout') return 'AI చాలాసేపు జవాబు ఇవ్వలేదు (టైమ్‌అవుట్).';
    if (prov === 'gemini' && (x.status === 429 || /quota|resource_exhausted/.test(low))) {
      if (low.includes('limit: 0')) return 'ఈ Gemini మోడల్ ఉచిత ప్లాన్‌లో లేదు (billing ఆన్ చేస్తేనే పనిచేస్తుంది). 🎨 స్టూడియో మెదడు లో వేరే మోడల్ ఎంచుకోండి.';
      if (/perday|per day/.test(low)) return 'ఈ Gemini మోడల్‌కి ఈ రోజు లిమిట్ అయిపోయింది (ఇది డబ్బు బ్యాలెన్స్ కాదు). రేపు మళ్ళీ, లేదా వేరే మోడల్ ఎంచుకోండి.';
      return 'Gemini లిమిట్ దాటింది (429). ఒక నిమిషం ఆగి మళ్ళీ అడగండి.';
    }
    if (x.status === 429) return `${company(prov)} లిమిట్ దాటింది (429). ఒక నిమిషం ఆగి మళ్ళీ అడగండి.`;
    if (/credit|billing|balance|insufficient_quota|quota/.test(low)) return `${company(prov)} అకౌంట్‌లో బ్యాలెన్స్ అయిపోయింది. ఆ కంపెనీ Billing పేజీలో క్రెడిట్ జోడించండి, లేదా 🎨 స్టూడియో మెదడు మార్చండి.`;
    if (x.status === 401 || x.status === 403) return `API key పనిచేయలేదు (${x.status}). ⚙️ Settings → 🔑 Keys లో ${company(prov)} key సరిచూడండి.`;
    if (x.status === 404) return 'ఈ AI పేరు ఆ కంపెనీ దగ్గర లేదు (404): ' + m.slice(0, 160);
    return 'AI జవాబు ఇవ్వలేదు' + (x.status > 0 ? ` (${x.status})` : '') + ': ' + m.slice(0, 200);
  }
  return String((x && x.message) || x).slice(0, 200);
}

// ------------------------------------------------------------ a JSON answer (the phone's CircuitLab.mend / parse)

/** A JSON answer cut off part-way: closed right after the last whole object or list inside it; null when nothing whole came. */
function mend(t) {
  const st = [];
  let str = false, esc = false, cutAt = -1, closers = null, prev = '';
  for (let i = 0; i < t.length; i++) {
    const c = t[i];
    if (str) { if (esc) esc = false; else if (c === '\\') esc = true; else if (c === '"') { str = false; prev = '"'; } continue; }
    if (c === '"') { str = true; continue; }
    if (c === '{' || c === '[') st.push(c);
    else if (c === '}' || c === ']') { if (!st.length) return null; st.pop(); if (!st.length) return null; }
    else if (c === ',' && st.length && (prev === '}' || prev === ']')) { cutAt = i; closers = st.slice().reverse().map((o) => (o === '{' ? '}' : ']')).join(''); }
    if (!/\s/.test(c)) prev = c;
  }
  return cutAt < 0 ? null : t.slice(0, cutAt) + closers;
}

/** The one JSON object in an answer (a fence or words around it skipped); {o, cut} or null. */
function jsonIn(text) {
  if (text == null) return null;
  const a = text.indexOf('{'), z = text.lastIndexOf('}');
  if (a < 0) return null;
  if (z > a) { try { const o = JSON.parse(text.slice(a, z + 1)); if (o && typeof o === 'object' && !Array.isArray(o)) return { o, cut: false }; } catch { /* */ } }
  const m = mend(text.slice(a));
  if (m) { try { const o = JSON.parse(m); if (o && typeof o === 'object' && !Array.isArray(o)) return { o, cut: true }; } catch { /* */ } }
  return null;
}

// ------------------------------------------------------------ 🛠️ the 3D workshop (the phone's Workshop.buildRupees: the usual 3D model)

const WORK = { buildRupees(model) { return [rupees(model, 4000, 0, 15000), rupees(model, 5000, 0, 28000)]; } };

// ------------------------------------------------------------ 🔌 the PCB studio (the phone's Pcb.java)

const PCB = {
  MAX_OUT: 9000, HELP_OUT: 1200, REVIEW_OUT: 2600,
  /** What the laptop does (📷 photo jobs stay on the phone: its camera). */
  KINDS: ['new', 'edit', 'help', 'review'],
  PHOTO_KINDS: ['photo', 'pins', 'solder', 'scan'],
  brief(kind) { return kind === 'help' ? P.pcb.HELP_SYSTEM : kind === 'review' ? P.pcb.REVIEW_SYSTEM : P.pcb.SYSTEM; },
  maxOut(kind) { return kind === 'help' ? PCB.HELP_OUT : kind === 'review' ? PCB.REVIEW_OUT : PCB.MAX_OUT; },
  message(kind, words, design) {
    const w = String(words || '').trim(), d = design == null ? '{}' : design;
    if (kind === 'help') return 'The board and its problems:\n' + d;
    if (kind === 'review') return 'Review this board before he orders it:\n' + d;
    if (kind === 'edit') return 'The board on the screen now (parts and nets):\n' + d + '\n\nAnil says: ' + w
      + '\nChange it as he says and answer the whole new parts and nets; if it is only a question, answer only "say".';
    return 'Make this board: ' + w;
  },
  rupees(model, words, designChars, photo) {
    const a = Math.max(1, asks(words)), len = words == null ? 0 : String(words).trim().length;
    const inp = Math.round(P.pcb.SYSTEM.length / 3.2) + 150 + Math.round(len / 1.5) + Math.round(designChars / 3.0) + (photo ? 1600 : 0);
    const lo = designChars > 0 ? 900 : 700, hi = Math.min(PCB.MAX_OUT, (designChars > 0 ? 4500 : 3500) + 200 * (a - 1));
    return [rupees(model, inp, 0, lo), rupees(model, inp, 0, hi)];
  },
  quote(model, kind, words, designChars) {
    if (kind === 'help') { const inp = Math.round(P.pcb.HELP_SYSTEM.length / 3.2) + Math.round(designChars / 3.0); return [rupees(model, inp, 0, 150), rupees(model, inp, 0, 700)]; }
    if (kind === 'review') { const inp = Math.round(P.pcb.REVIEW_SYSTEM.length / 3.2) + Math.round(designChars / 3.0); return [rupees(model, inp, 0, 500), rupees(model, inp, 0, PCB.REVIEW_OUT)]; }
    return PCB.rupees(model, words, kind === 'edit' ? designChars : 0, false);
  },
  /** {json, refuse, cut} or null (the phone's Pcb.parse). */
  parse(text) {
    const j = jsonIn(text);
    if (!j) return null;
    const o = j.o, ref = String(o.refuse || '').trim();
    if (ref) return { refuse: cap(ref, 240), cut: j.cut };
    const has = (k) => Array.isArray(o[k]) && o[k].length > 0;
    if (!has('parts') && !has('moves') && !has('pins') && !has('joints') && !has('items') && !String(o.say || '').trim()) return null;
    return { json: o, cut: j.cut };
  },
  /** A new board counts as one made (its parts came). */
  made(kind, a) { return !!(a && !a.refuse && a.json && Array.isArray(a.json.parts)) && kind === 'new'; },
};

// ------------------------------------------------------------ ⚡ the circuit lab (the phone's CircuitLab.java)

const LAB = {
  MAX_OUT: 6000,
  aboutRupees(model, chars) {
    const inp = Math.round(P.lab.SYSTEM.length / 3.2) + 200 + Math.round(chars / 3.0);
    return [rupees(model, inp, 0, 600), rupees(model, inp, 0, chars > 0 ? 4500 : 3500)];
  },
  /** {least, most} rupees of a board of THESE words (a new board, or a change to one of boardChars). */
  boardRupeesFor(model, words, boardChars) {
    const a = Math.max(1, asks(words)), len = words == null ? 0 : String(words).trim().length;
    const inp = Math.round(P.lab.SYSTEM.length / 3.2) + 200 + Math.round(len / 1.5) + Math.round(boardChars / 3.0);
    const lo = 600 + 120 * a, hi = Math.min(LAB.MAX_OUT, (boardChars > 0 ? 4500 : 3500) + 250 * (a - 1));
    return [rupees(model, inp, 0, lo), rupees(model, inp, 0, hi)];
  },
  /** "₹2–9" (the phone's aboutMoney: whole rupees, at least ₹1–2). */
  aboutMoney(model, chars) { const r = LAB.aboutRupees(model, chars); return '₹' + Math.max(1, Math.floor(r[0])) + '–' + Math.max(2, Math.ceil(r[1])); },
  mostMoney(model, chars) { return '₹' + Math.ceil(rupees(model, Math.round(P.lab.SYSTEM.length / 3.2) + 200 + Math.round(chars / 3.0), 0, LAB.MAX_OUT)); },
  // (on the laptop Jarvis calls him Anil — the brief stays the phone's, word for word; this one line goes with his words)
  LAPTOP: '\n(Anil is at his laptop now: in "say" call him Anil, not Sir.)',
  buildMessage(what) { return 'Make this circuit: ' + String(what || '').trim() + LAB.LAPTOP; },
  editMessage(boardJson, words) {
    return 'The board on the screen now:\n' + (boardJson == null ? '{}' : boardJson) + '\n\nAnil says: ' + String(words || '').trim()
      + '\nChange the board as he says and answer with the whole new board; or, if it is only a question, answer it in "say" and leave "board" out.' + LAB.LAPTOP;
  },
  /** The board for the AI: title, parts, wires (its switches and battery levels stay here). */
  forAi(b) { return JSON.stringify({ title: String((b && b.title) || ''), parts: Array.isArray(b && b.parts) ? b.parts : [], wires: Array.isArray(b && b.wires) ? b.wires : [] }); },
  parts(b) { return Array.isArray(b && b.parts) ? b.parts.length : 0; },
  plain(text) {
    let t = ' ' + String(text || '').toLowerCase().replace(/[!-/:-@[-`{-~।]+/g, ' ').replace(/\s+/g, ' ').trim() + ' ';
    for (const f of ['jarvis', 'జార్విస్', 'sir', 'సార్', 'please', 'ప్లీజ్', 'ఒకసారి', 'కొంచెం']) t = t.split(' ' + f + ' ').join(' ');
    return t.trim();
  },
  /** "కొత్త సర్క్యూట్ …": a new board, not a change to the one on the screen. */
  wantsNew(text) {
    const t = LAB.plain(text);
    return /కొత్త|కొత్తగా|\bnew\b/.test(t) && (t.includes('సర్క్యూట్') || t.includes('బోర్డ్') || t.includes('circuit') || t.includes('board'));
  },
  /** {title, say, refuse, board, cut} or null (the phone's CircuitLab.parse; the 📐 drawing jobs stay on the phone). */
  parse(text) {
    const j = jsonIn(text);
    if (!j) return null;
    const o = j.o, ref = String(o.refuse || '').trim();
    if (ref) return { refuse: cap(ref, 240), cut: j.cut, title: '', say: '' };
    const r = { title: cap(String(o.title || '').trim(), 40), say: cap(String(o.say || '').trim(), 300), board: null, cut: j.cut };
    const b = o.board && typeof o.board === 'object' ? o.board : null;
    if (b) { delete b.sld; if (Array.isArray(b.parts) && b.parts.length) r.board = b; }
    return !r.board && !r.say ? null : r;
  },
};

module.exports = {
  INR, PRICES, price, cost, rupees, STUDIOS, Problem, ApiError, provider, company, label, modelFor, engine,
  amt, fine, money, asks, cap, sse, stream, why, mend, jsonIn, WORK, PCB, LAB, PROMPTS: P,
};
