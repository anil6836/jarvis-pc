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

// ------------------------------------------------------------ the part stream (the phone's Workshop.Parser / GameStudio.Parser)

/** The phone's Workshop.cleanId: a part id the stage and the saved file both take. */
function cleanId(s) {
  let x = String(s == null ? '' : s).toLowerCase().replace(/[^a-z0-9-]+/g, '-').replace(/^-+|-+$/g, '');
  if (x.length > 40) x = x.slice(0, 40);
  return x || 'part';
}

/**
 * Reads the AI's answer as it arrives: //@title, //@part id | status … //@end, //@say, //@refuse; the workshop's //@remove,
 * //@answer (several lines), //@about, //@new; the game studio's //@screen, //@how. out: {title, partStart, part(id, status,
 * code, cut), say, refuse, remove, answer, about, newBuild, screen, how} (any may be left out). game = the game studio's rules.
 */
class Parser {
  constructor(out, game) { this.out = out || {}; this.game = !!game; this.buf = ''; this.id = null; this.status = null; this.code = null; this.count = 0; this.ans = null; }
  call(name, ...a) { if (typeof this.out[name] === 'function') this.out[name](...a); }
  feed(text) {
    if (!text) return;
    this.buf += text;
    let nl;
    while ((nl = this.buf.indexOf('\n')) >= 0) { const l = this.buf.slice(0, nl); this.buf = this.buf.slice(nl + 1); this.line(l); }
  }
  finish() {
    if (this.buf.length) { const l = this.buf; this.buf = ''; this.line(l); }
    if (this.id != null) this.close(true);
    this.flushAnswer();
  }
  flushAnswer() {
    if (this.ans == null) return;
    const a = this.ans.replace(/\s+/g, ' ').trim();
    this.ans = null;
    if (a) this.call('answer', cap(a, WORK.ANSWER_MAX));
  }
  line(raw) {
    const l = raw.replace(/\r/g, ''), t = l.trim();
    if (!this.game && this.ans != null && this.id == null) {   // (an answer written over several lines)
      if (!t.startsWith('//@')) { if (t && !t.startsWith('```')) this.ans += ' ' + t; return; }
      this.flushAnswer();
    }
    if (t.startsWith('//@part')) {
      if (this.id != null) this.close(false);
      const rest = t.slice(7).trim(), bar = rest.indexOf('|');
      const pid = bar >= 0 ? rest.slice(0, bar).trim() : rest, st = bar >= 0 ? rest.slice(bar + 1).trim() : '';
      this.id = cleanId(pid);
      this.status = st ? cap(st, 60) : this.id;
      this.code = '';
      this.call('partStart', this.id, this.status);
      return;
    }
    if (t.startsWith('//@end')) { if (this.id != null) this.close(false); return; }
    if (this.id != null) {
      if (t.startsWith('```')) return;   // (a fence the AI added anyway)
      this.code += l + '\n';
      return;
    }
    if (t.startsWith('//@title')) this.call('title', cap(t.slice(8).trim(), this.game ? 40 : 60));
    else if (this.game && t.startsWith('//@screen')) this.call('screen', t.slice(9).trim().toLowerCase().startsWith('land'));
    else if (this.game && t.startsWith('//@how')) this.call('how', cap(t.slice(6).trim(), 160));
    else if (t.startsWith('//@say')) this.call('say', cap(t.slice(6).trim(), 240));
    else if (t.startsWith('//@refuse')) this.call('refuse', cap(t.slice(9).trim(), 240));
    else if (this.game) return;
    else if (t.startsWith('//@remove')) { const id = t.slice(9).trim(); if (id) this.call('remove', cleanId(id)); }
    else if (t.startsWith('//@answer')) this.ans = t.slice(9).trim();
    else if (t.startsWith('//@about')) { const a = t.slice(8).trim(); if (a) this.call('about', cleanId(a)); }
    else if (t.startsWith('//@new')) this.call('newBuild', cap(t.slice(6).trim(), 300));
  }
  close(cut) {
    const i = this.id, s = this.status, c = this.code;
    this.id = null; this.status = null; this.code = null;
    this.count++;
    this.call('part', i, s, c, cut);
  }
}

// ------------------------------------------------------------ what the AI's code may not use (the phone's Workshop.unsafe / GameStudio.unsafe)

const BANNED = /\b(fetch|XMLHttpRequest|WebSocket|EventSource|RTCPeerConnection|webkitRTCPeerConnection|RTCDataChannel|importScripts|sendBeacon|SharedWorker|Worker|ServiceWorker|WebTransport|BroadcastChannel|eval|Function|constructor|__proto__|document|globalThis|postMessage|localStorage|sessionStorage|indexedDB|opener|cookie)\b|\bimport\s*\(/;
const COMMENTS = /\/\*[\s\S]*?\*\/|(^|[\s;{}()])\/\/[^\n]*/g;
const TIMERS = /\b(setTimeout|setInterval|requestAnimationFrame|window|alert)\b/;

/** The first thing in this code that could reach outside the stage (network, the page, other code), or null. */
function unsafeWord(code) {
  if (code == null) return null;
  const m = BANNED.exec(String(code).replace(COMMENTS, '$1'));
  return m ? m[0].replace(/\s/g, '') : null;
}

// ------------------------------------------------------------ 🛠️ the 3D workshop (the phone's Workshop.java)

// Colour and material words (the phone's Workshop.PAINT_COLOURS / PAINT_MATERIALS, the words only): a change that names one
// is about the look, so his own 🎨 colour on those parts gives way to the AI's.
const LOOK_WORDS = ['ముదురు నీలం', 'ముదురు నీలి', 'navy', 'dark blue', 'లేత నీలం', 'ఆకాశ నీలం', 'sky blue', 'light blue', 'నీలం', 'నీలి', 'నీలిరంగు', 'blue',
  'ఎరుపు', 'ఎర్ర', 'ఎర్రని', 'red', 'ఆకుపచ్చ', 'పచ్చ', 'పచ్చని', 'green', 'పసుపు', 'yellow', 'నారింజ', 'ఆరెంజ్', 'orange', 'ఊదా', 'వంకాయ రంగు', 'purple', 'violet',
  'గులాబీ', 'పింక్', 'pink', 'నలుపు', 'నల్ల', 'నల్లని', 'నల్లగా', 'black', 'తెలుపు', 'తెల్ల', 'తెల్లని', 'తెల్లగా', 'white', 'బూడిద', 'గ్రే', 'grey', 'gray',
  'గోధుమ', 'బ్రౌన్', 'brown', 'క్రీమ్', 'cream', 'నెమలి రంగు', 'teal',
  'స్టీల్', 'ఉక్కు', 'steel', 'క్రోమ్', 'chrome', 'ఇత్తడి', 'brass', 'రాగి', 'copper', 'బంగారం', 'బంగారు', 'gold', 'golden', 'అల్యూమినియం', 'aluminium', 'aluminum',
  'నల్ల లోహం', 'black metal', 'ప్లాస్టిక్', 'plastic', 'రబ్బర్', 'రబ్బరు', 'rubber', 'గాజు', 'అద్దం', 'glass', 'చెక్క', 'కర్ర', 'wood', 'wooden', 'పింగాణీ', 'ceramic',
  'గుడ్డ', 'బట్ట', 'fabric', 'cloth', 'పెయింట్ ఫినిష్', 'glossy paint'];
const VERB_WORDS = new Set(['తయారు', 'చేస్తున్నాను', 'పెడుతున్నాను', 'ఇప్పుడు', 'వేస్తున్నాను', 'కలుపుతున్నాను', 'అమరుస్తున్నాను', 'బిగిస్తున్నాను', 'జోడిస్తున్నాను', 'చెక్కుతున్నాను']);
const DETAIL = ['వివరంగా', 'వివరం', 'విపులంగా', 'పూర్తిగా చెప్పు', 'పూర్తి వివరాలు', 'డీటెయిల్', 'డిటైల్', 'detail', 'explain fully'];

const WORK = {
  MAX_OUT: 48000, REPAIR_OUT: 3000, MAX_REPAIRS: 3, MAX_REPAIRS_PART: 2, CHANGE_OUT: 5500, MAX_REPAIRS_CHANGE: 1, ANSWER_MAX: 1600,
  // (on the laptop Jarvis calls him Anil — the brief stays the phone's, word for word; this one line goes with his words)
  LAPTOP: '\n(Anil is at his laptop now: in //@say, //@answer and //@refuse lines call him Anil, not Sir.)',
  /** About what one usual 3D model costs (the phone's buildRupees). */
  buildRupees(model) { return [rupees(model, 4000, 0, 15000), rupees(model, 5000, 0, 28000)]; },
  /** {least, most} rupees of a 3D model of THESE words (the phone's buildRupeesFor). */
  buildRupeesFor(model, words) {
    const a = Math.max(1, asks(words)), len = words == null ? 0 : String(words).trim().length;
    const inp = 4000 + Math.round(len / 1.5);
    return [rupees(model, inp, 0, Math.min(WORK.MAX_OUT, 15000 + 700 * (a - 1))), rupees(model, inp + 1000, 0, Math.min(WORK.MAX_OUT, 28000 + 1400 * (a - 1)))];
  },
  /** {least, most} rupees of one change / question about a model of codeChars (the answer, and its one repair at most). */
  changeRupees(model, codeChars, words) {
    const len = words == null ? 0 : String(words).trim().length;
    const inp = Math.round(P.workshop.SYSTEM.length / 3.2) + 400 + Math.round(Math.max(0, codeChars) / 3.0) + Math.round(len / 1.5);
    return [rupees(model, inp, 0, 300), rupees(model, inp, 0, WORK.CHANGE_OUT) + rupees(model, 1500, 0, WORK.REPAIR_OUT)];
  },
  buildMessage(what, heard) {
    const w = String(what == null ? '' : what).trim(), h = String(heard == null ? '' : heard).trim();
    return 'Build this: ' + w + (h && h !== w ? '\n(Anil\'s own words: ' + h + ')' : '') + WORK.LAPTOP;
  },
  /** (the phone's changeMessage) parts: [[id, status, code]]; picked: {id, name} he clicked, or null; detail: "వివరంగా". */
  changeMessage(title, parts, words, picked, detail) {
    let b = 'The build on the stage now: "' + (title || '') + '". Its parts, in order:\n';
    for (const pt of parts) b += '//@part ' + pt[0] + ' | ' + pt[1] + '\n' + pt[2] + (pt[2].endsWith('\n') ? '' : '\n') + '//@end\n';
    if (picked && picked.id) b += '\nHe has tapped (is pointing at) part "' + picked.id + '"' + (picked.name ? ', the piece named "' + picked.name + '"' : '')
      + '. When he says ఇది / ఈ భాగం / దీని / దీన్ని / this / it, he means exactly that piece.\n';
    b += '\nAnil just said: "' + String(words == null ? '' : words).trim() + '"\n\n'
      + 'Answer in exactly ONE of these ways, and nothing else:\n'
      + '1) A change to this build: write ONLY the parts that change or are new, each part complete (//@part <id> | <short Telugu status> '
      + 'then its code then //@end). The same id replaces that part; a new id adds a part. //@remove <id> takes a part off. '
      + 'Everything you do not write stays exactly as it is. Then //@say <one short Telugu line saying what you changed, calling him Sir>.\n'
      + (detail
        ? '2) A question about this model: //@about <the id of the part it is about> on one line, then //@answer <a DETAILED plain Telugu answer, '
          + '6 to 8 sentences, calling him Sir: what it is, what it does, how it works, what such parts are usually made of, and what commonly '
          + 'goes wrong with them; general knowledge only, no exact factory measurements>.\n'
        : '2) A question about this model (what a part is or does, how it works): //@about <the id of the part it is about> on one line, '
          + 'then //@answer <a short, plain Telugu answer, 1 to 3 sentences, calling him Sir>.\n')
      + '3) He wants a different object altogether: //@new <what to build, in English, with every detail he gave>.\n'
      + 'The same rules as always: only THREE and W, original designs, no weapons (//@refuse <one polite Telugu line> if so).';
    return b;
  },
  /** (the phone's goneNote) gone: [{id, label}]. */
  goneNote(gone) {
    if (!gone || !gone.length) return '';
    let b = '\n\nAnil took these pieces off the model himself (they stay hidden; do not add them back unless he asks):';
    for (const g of gone) b += '\n- part "' + g.id + '", the piece named "' + g.label + '"';
    return b;
  },
  repairMessage(title, id, status, code, error) {
    return 'In the build "' + (title || '') + '" you wrote this part:\n//@part ' + id + ' | ' + status + '\n' + code
      + '//@end\nThe stage reported this error: ' + error + '\n'
      + 'Write this ONE part again, fixed, in the same format (//@part ' + id + ' | ... then the code then //@end) and nothing else.';
  },
  /** (the phone's partLabel) "మోటార్ హౌసింగ్ తయారు చేస్తున్నాను…" → "మోటార్ హౌసింగ్"; nothing left → the id. */
  partLabel(status, id) {
    const t = String(status == null ? '' : status).replace(/[.…!।]+\s*$/, '').replace(/\s+/g, ' ').trim();
    const w = t ? t.split(' ') : [];
    const verb = (x) => x.endsWith('ున్నాను') || x.endsWith('ున్నా') || x.endsWith('స్తాను') || x.endsWith('తాను') || VERB_WORDS.has(x);
    let n = w.length;
    while (n > 1 && verb(w[n - 1])) n--;
    let out = w.slice(0, n).join(' ').replace(/[,:;\-–]+$/, '').trim();
    if (!out || (n === w.length && w.length > 0 && (w[n - 1].endsWith('ున్నాను') || w[n - 1].endsWith('ున్నా')))) out = '';
    if (!out) out = id == null ? '' : String(id).replace(/-/g, ' ');
    return out.length > 40 ? out.slice(0, 40) : out;
  },
  wantsDetail(text) { const t = String(text || '').toLowerCase(); return DETAIL.some((w) => t.includes(w)); },
  /** (the phone's mentionsLook) a colour or a material in his words. */
  mentionsLook(text) {
    const t = ' ' + String(text || '').toLowerCase().replace(/[!-/:-@[-`{-~।॥“”‘’]+/g, ' ') + ' ';
    return LOOK_WORDS.some((w) => t.includes(w)) || t.includes('రంగు') || t.includes('colour') || t.includes('color');
  },
  unsafe(code) { const bad = unsafeWord(code); return bad ? 'it uses ' + bad + ', which the workshop does not allow (only THREE and W)' : null; },
  /** (the phone's Workshop.command) a ₹0 word: the whole sentence is just it — never sent to the AI. null = the AI decides. */
  command(text) {
    const t = WORK.norm(text);
    if (!t) return null;
    for (const c of COMMANDS) for (let i = 1; i < c.length; i++) if (t === c[i]) return c[0];
    return null;
  },
  norm(text) {
    let t = ' ' + String(text == null ? '' : text).toLowerCase().replace(/[!-$&-\-/:-@[-`{-~।॥“”‘’]+/g, ' ').replace(/(?<!\d)\.|\.(?!\d)/g, ' ')
      .replace(/\s+/g, ' ').trim() + ' ';
    for (let round = 0; round < 2; round++) for (const f of FILLERS) t = t.split(' ' + f + ' ').join(' ');   // (twice: fillers side by side)
    return t.replace(/\s+/g, ' ').trim();
  },
  /** (the phone's Workshop.paintWords, the test only) "నీలం చెయ్", "బేస్ చెక్కతో చెయ్": a ₹0 colour / material on the phone. */
  paintWords(text) {
    const raw = String(text == null ? '' : text).toLowerCase();
    if (PAINT_QUESTION.test(raw + ' ')) return false;
    let t = ' ' + raw.replace(/[!-/:-@[-`{-~।॥“”‘’]+/g, ' ').replace(/\s+/g, ' ').trim() + ' ';
    let look = false, verb = false, words = 0, rest = 0;
    for (const w of LOOK_WORDS) if (w.includes(' ') && t.includes(' ' + w + ' ')) { look = true; t = t.split(' ' + w + ' ').join(' '); }
    const one = (w) => LOOK_WORDS.includes(w) && !w.includes(' ');
    for (const w of t.trim().split(' ')) {
      if (!w) continue;
      words++;
      if (PAINT_VERBS.has(w)) { verb = true; continue; }
      if (PAINT_FILLERS.has(w) || PAINT_ALL.has(w)) continue;
      let hit = one(w);
      if (!hit) for (const end of ['రంగులో', 'రంగుతో', 'గా', 'తో', 'లో', 'కి', 'ది', 'ని']) {
        if (w.length > end.length + 1 && w.endsWith(end)) {
          const b = w.slice(0, w.length - end.length);
          hit = one(b) || (b.endsWith('ు') && one(b.slice(0, -1)));
          if (hit) break;
        }
      }
      if (hit) { look = true; continue; }
      rest++;
    }
    if (!look || rest > 3) return false;
    return verb || (rest === 0 && words <= 2);
  },
};

// (the phone's Workshop.COMMANDS: {command, the words after the fillers are taken out…}; FILLERS, the paint words' helpers)
const COMMANDS = [
  ['explode', 'విడదీయి', 'విడదీ', 'విడదీసి', 'విడగొట్టు', 'విప్పు', 'విప్పి', 'భాగాలు', 'భాగాలు విడదీయి', 'భాగాలుగా', 'pull apart', 'pull apart parts', 'explode', 'exploded', 'take apart', 'విడిగా'],
  ['assemble', 'కలుపు', 'కలిపి', 'జోడించు', 'అమర్చు', 'assemble', 'put back', 'put together', 'join', 'together', 'ఒకటిగా'],
  ['top', 'పై నుంచి', 'పైనుంచి', 'పై వైపు', 'పైన నుంచి', 'top', 'from top', 'top view', 'from above'],
  ['front', 'ముందు నుంచి', 'ముందునుంచి', 'ముందు వైపు', 'front', 'from front', 'front view'],
  ['back', 'వెనుక నుంచి', 'వెనక నుంచి', 'వెనుక వైపు', 'వెనక వైపు', 'back', 'from back', 'from behind', 'back view'],
  ['side', 'పక్క నుంచి', 'పక్కనుంచి', 'పక్క వైపు', 'side', 'from side', 'side view'],
  ['zoom_in', 'జూమ్', 'జూమ్ ఇన్', 'దగ్గరగా', 'zoom', 'zoom in', 'closer'],
  ['zoom_out', 'జూమ్ అవుట్', 'దూరంగా', 'zoom out', 'farther', 'further'],
  ['spin_off', 'తిప్పడం ఆపు', 'ఆపు తిప్పడం', 'తిరగడం ఆపు', 'stop spinning', 'stop rotating', 'stop rotation'],
  ['spin_on', 'తిప్పు', 'తిరగనివ్వు', 'తిప్పుతూ ఉండు', 'spin', 'rotate', 'start spinning'],
  ['night', 'రాత్రి లైట్', 'రాత్రి', 'చీకటి', 'night', 'night light', 'dark'],
  ['day', 'మామూలు లైట్', 'పగలు', 'పగలు లైట్', 'day', 'day light', 'normal light', 'light'],
  ['center', 'మధ్యలో', 'మధ్యకి', 'center', 'centre', 'reset view'],
  ['undo', 'వెనక్కి', 'వెనక్కు', 'undo', 'ముందులా', 'ముందు లాగే', 'పాతది', 'మార్పు వద్దు', 'మార్పు తీసేయి'],
  ['cost', 'ఎంత ఖర్చైంది', 'ఖర్చు ఎంత', 'ఎంత అయింది', 'ఖర్చు', 'cost', 'how much'],
  ['saved', 'దాచినవి', 'చివరి', 'చివరి బిల్డ్', 'saved', 'last build', 'last one'],
  ['close', 'మూసేయి', 'మూసెయ్', 'close', 'exit'],
  ['new', 'కొత్తది', 'కొత్త', 'new', 'new build', 'start over'],
  ['alone', 'ఇది ఒక్కటే', 'ఒక్కటే', 'ఇదొక్కటే', 'ఇది మాత్రమే', 'isolate', 'only this', 'this only', 'alone'],
  ['alone_hide', 'మిగతావి దాచు', 'మిగతావి తీసేయి', 'మిగతావి వద్దు', 'hide others', 'hide the rest'],
  ['showall', 'అన్నీ', 'అన్ని', 'మొత్తం', 'అన్నీ కనిపించేలా', 'show all', 'all', 'everything', 'show everything'],
  ['xray', 'ఎక్స్ రే', 'ఎక్స్‌రే', 'ఎక్స్రే', 'x ray', 'xray', 'ఎక్స్ రే లాగా'],
  ['cut', 'లోపల', 'లోపల ఏముంది', 'సగం కోసి', 'కోసి', 'సగానికి కోసి', 'cut', 'inside', 'cut away', 'cutaway', 'section'],
  ['cut_off', 'కోత తీసేయి', 'కోత ఆపు', 'కోత వద్దు', 'cut off', 'close cut'],
  ['hide', 'ఇది దాచు', 'దాచు', 'ఇది దాచేయి', 'hide', 'hide this'],
  ['roof_off', 'పైకప్పు తీసేయి', 'పైకప్పు దాచు', 'పైకప్పు తీయి', 'రూఫ్ తీసేయి', 'roof off', 'remove roof', 'hide roof', 'remove the roof'],
  ['roof_on', 'పైకప్పు పెట్టు', 'పైకప్పు', 'రూఫ్ పెట్టు', 'roof on', 'roof', 'put roof'],
  ['measure', 'కొలతలు', 'సైజు', 'సైజు ఎంత', 'ఎంత పెద్దది', 'కొలత', 'ఇది ఎంత పెద్దది', 'size', 'measure', 'dimensions'],
  ['replay', 'తయారీ', 'ఎలా తయారైందో', 'తయారీ వీడియో', 'replay', 'replay build', 'how it was built'],
  ['tilt_on', 'ఫోన్ వంచి', 'వంచి', 'వంచి చూడు', 'tilt', 'tilt on'],
  ['tilt_off', 'వంచడం ఆపు', 'వంచడం వద్దు', 'tilt off', 'stop tilt'],
  ['photo', 'ఫోటో తీయి', 'ఫోటో', 'ఫోటో దాచు', 'స్క్రీన్‌షాట్', 'స్క్రీన్ షాట్', 'photo', 'take photo', 'save photo', 'screenshot'],
  ['stl', 'ప్రింట్ ఫైల్', '3d ప్రింట్', 'stl', 'stl ఫైల్', 'print file', '3d print'],
  ['studio', 'స్టూడియో ఫోటో', 'స్టూడియో', 'studio photo', 'studio'],
  ['mini', 'మినియేచర్', 'మినియేచర్ ఫోటో', 'miniature', 'miniature photo'],
  ['fromphoto', 'ఫోటో నుంచి 3d', 'ఫోటో నుంచి', 'ఫోటో నుండి 3d', 'photo to 3d', 'from photo'],
  ['plan', 'ఇంటి ప్లాన్', 'ఇంటి ప్లాన్ నుంచి', 'ప్లాన్ నుంచి ఇల్లు', 'floor plan', 'house plan'],
  ['landscape', 'అడ్డంగా', 'ల్యాండ్‌స్కేప్', 'ల్యాండ్ స్కేప్', 'landscape', 'rotate'],
  ['portrait', 'నిలువుగా', 'పోర్ట్రెయిట్', 'portrait'],
  ['full_on', 'ఫుల్ స్క్రీన్', 'ఫుల్‌స్క్రీన్', 'పూర్తి స్క్రీన్', 'పెద్ద స్క్రీన్', 'స్క్రీన్ మొత్తం', 'full screen', 'fullscreen', 'full screen on'],
  ['full_off', 'ఫుల్ స్క్రీన్ ఆపు', 'ఫుల్ స్క్రీన్ వద్దు', 'చిన్న స్క్రీన్', 'మామూలు స్క్రీన్', 'ఫుల్ స్క్రీన్ నుంచి బయటికి', 'exit full screen', 'full screen off', 'normal screen'],
  ['bin', 'ఇది బిన్‌లో వేయి', 'బిన్‌లో వేయి', 'ఇది పారేయి', 'పారేయి', 'ఇది డస్ట్‌బిన్‌లో వేయి', 'డస్ట్‌బిన్‌లో వేయి', 'bin it', 'throw it', 'to the bin'],
  ['bin_others', 'మిగతావి బిన్‌లో వేయి', 'మిగతావి బిన్‌లో', 'మిగతావి పారేయి', 'మిగతావి డస్ట్‌బిన్‌లో వేయి', 'మిగతావన్నీ బిన్‌లో వేయి', 'bin the rest', 'bin others'],
  ['bin_open', 'బిన్', 'డస్ట్‌బిన్', 'బిన్‌లో ఏముంది', 'బిన్ తెరువు', 'open bin', 'bin'],
  ['unbin_all', 'అన్నీ వెనక్కి', 'బిన్ నుంచి అన్నీ', 'బిన్ నుంచి అన్నీ వెనక్కి', 'అన్నీ తిరిగి', 'all back', 'restore all'],
  ['bin_empty', 'బిన్ ఖాళీ చేయి', 'బిన్ ఖాళీ', 'డస్ట్‌బిన్ ఖాళీ చేయి', 'empty bin', 'empty the bin'],
  ['labels_off', 'పేర్లు దాచు', 'పేర్లు వద్దు', 'పేర్లు ఆపు', 'పేర్లు తీసేయి', 'hide names', 'names off', 'labels off'],
  ['labels_on', 'పేర్లు', 'పేర్లు పెట్టు', 'names', 'names on', 'labels on', 'show names'],
  ['show_how', 'ఎలా పనిచేస్తుందో', 'ఎలా పనిచేస్తుంది', 'ఎలా పని చేస్తుంది', 'ఎలా పని చేస్తుందో', 'ఎలా పనిచేస్తుందో షో', 'పనిచేసే విధానం', 'ఎలా వర్క్ అవుతుంది', 'how works', 'how does work', 'how work'],
  ['show_stop', 'షో ఆపు', 'షో ఆపేయి', 'షో వద్దు', 'షో ఆపండి', 'stop show', 'stop the show'],
  ['show_next', 'తర్వాత', 'తరువాత', 'తర్వాతది', 'ముందుకు', 'next', 'next step'],
  ['guide', 'ఎలా తయారు చేయాలి', 'నిజంగా ఎలా తయారు చేయాలి', 'ఇది ఎలా తయారు చేయాలి', 'ఇది నిజంగా ఎలా తయారు చేయాలి', 'ఎలా తయారుచేయాలి', 'తయారీ విధానం', 'తయారు చేసే విధానం', 'నిజంగా తయారు చేయాలంటే', 'build guide', 'how to make', 'how to build', 'how do i make'],
  ['ar_on', 'గదిలో', 'నా గదిలో', 'గదిలో పెట్టు', 'రూమ్‌లో', 'రూమ్ లో', 'కెమెరాలో', 'room view', 'in my room', 'in room', 'ar', 'ar view'],
  ['ar_off', 'గది ఆపు', 'గది వద్దు', 'కెమెరా ఆపు', 'కెమెరా వద్దు', 'గది మూసేయి', 'room off', 'stop camera', 'close room'],
  ['tape_on', 'టేప్', 'కొలత టేప్', 'టేప్ పెట్టు', 'టేప్‌తో కొలువు', 'రెండు చోట్ల కొలువు', 'tape', 'measure tape', 'tape measure'],
  ['tape_off', 'టేప్ ఆపు', 'టేప్ వద్దు', 'టేప్ తీసేయి', 'tape off', 'stop tape'],
  ['weight', 'బరువు', 'బరువు ఎంత', 'ఎంత బరువు', 'ఎంత బరువు ఉంటుంది', 'బరువు చెప్పు', 'ప్రింట్ ఖర్చు', '3d ప్రింట్ ఖర్చు', 'ప్రింట్‌కి ఎంత', 'weight', 'how heavy', 'print cost', '3d print cost'],
  ['drawing', 'డ్రాయింగ్', 'డ్రాయింగ్ షీట్', '2d డ్రాయింగ్', 'ప్లాన్ కాగితం', 'బ్లూప్రింట్', 'drawing', 'drawing sheet', 'blueprint', '2d drawing'],
  ['game_hero', 'ఈ బొమ్మతో ఆట', 'ఈ బొమ్మతో గేమ్', 'బొమ్మతో ఆట', 'దీనితో ఆట', 'దీనితో గేమ్', 'దీంతో ఆట', 'దీంతో గేమ్', 'దీనితో ఒక ఆట', 'game with this', 'make a game with this', 'game with this model'],
  ['cardboard', 'కార్డ్‌బోర్డ్', 'కార్డ్ బోర్డ్', 'కార్డ్‌బోర్డ్ షీట్', 'కార్డ్‌బోర్డ్ తో చేయాలి', 'అట్టతో చేయాలి', 'అట్ట మీద', 'కటింగ్ షీట్', 'కత్తిరించే షీట్', 'పేపర్ మోడల్', 'cardboard', 'cardboard sheet', 'cutting sheet', 'paper model', 'net'],
  ['show_video', 'షో వీడియో', 'వీడియో తీయి', 'వీడియో తీ', 'షో వీడియో తీయి', 'వీడియో', 'show video', 'record show', 'record the show', 'video'],
  ['guest_add', 'రెండో', 'రెండో పెట్టు', 'ఇంకో', 'ఇంకో పెట్టు', 'ఇంకోటి పక్కన పెట్టు', 'రెండు బొమ్మలు', 'two models', 'add another model'],
  ['guest_top', 'పైన పెట్టు', 'దాని మీద పెట్టు', 'మీద పెట్టు', 'put on top', 'on top'],
  ['guest_side', 'పక్కన పెట్టు', 'కింద పెట్టు', 'put beside', 'beside'],
  ['guest_off', 'రెండో తీసేయి', 'రెండో వద్దు', 'రెండోది తీసేయి', 'remove second model'],
  ['hands_on', 'చేతి సైగలు', 'సైగలు', 'చేతితో తిప్పు', 'హ్యాండ్ మోడ్', 'hand signs', 'hand gestures', 'gestures', 'hands'],
  ['hands_off', 'సైగలు ఆపు', 'చేతి సైగలు ఆపు', 'సైగలు వద్దు', 'hands off', 'stop gestures'],
  ['real_on', 'నిజమైన సైజులో', 'నిజమైన సైజు', 'నేల మీద పెట్టు', 'నేల మీద', 'నిజ సైజులో', 'real size', 'on the floor', 'real size view'],
  ['real_off', 'నిజమైన సైజు ఆపు', 'నేల ఆపు', 'real size off'],
];
const FILLERS = ['jarvis', 'జార్విస్', 'జార్వీస్', 'sir', 'సార్', 'please', 'ప్లీజ్', 'ఒకసారి', 'కొంచెం', 'ఇంకా', 'మళ్ళీ', 'మళ్లీ',
  'చూపించు', 'చూపెట్టు', 'చూపు', 'చేయి', 'చెయ్', 'చేయ్', 'చెయ్యి', 'దీన్ని', 'దాన్ని', 'బొమ్మని', 'బొమ్మను', 'బొమ్మ', 'it', 'the', 'now', 'ఇప్పుడు', 'show', 'me', 'view',
  'వర్క్‌షాప్', 'వర్క్‌షాప్‌లో', 'వర్క్ షాప్', 'workshop', 'బొమ్మలో', 'చూడు', 'చూడండి', 'చూపించండి'];
const PAINT_VERBS = new Set(['చెయ్', 'చేయి', 'చెయ్యి', 'చేయండి', 'చెయ్యండి', 'మార్చు', 'మార్చండి', 'మార్చేయి', 'వేయి', 'వెయ్యి', 'వేయండి', 'వెయ్', 'పెయింట్', 'make', 'paint', 'change', 'turn', 'colour', 'color']);
const PAINT_FILLERS = new Set(['రంగు', 'రంగులో', 'రంగుతో', 'రంగుకి', 'రంగులోకి', 'కలర్', 'లోకి', 'తో', 'లో', 'గా', 'కి', 'కు', 'ని', 'ను', 'ఇది', 'ఇదే', 'దీన్ని', 'దీనికి', 'దీని', 'ఈ', 'ఆ', 'భాగం', 'భాగాన్ని',
  'భాగానికి', 'పార్ట్', 'పార్టు', 'పార్ట్‌ని', 'jarvis', 'జార్విస్', 'sir', 'సార్', 'please', 'ప్లీజ్', 'to', 'it', 'this', 'the', 'in',
  'with', 'of', 'బొమ్మ', 'బొమ్మని', 'బొమ్మకి', 'బొమ్మలో', 'ఒకసారి', 'కొంచెం', 'వర్క్‌షాప్', 'వర్క్‌షాప్‌లో', 'workshop']);
const PAINT_ALL = new Set(['మొత్తం', 'అన్నీ', 'అంతా', 'అన్ని', 'all', 'whole', 'everything']);
const PAINT_QUESTION = /[?]|\b(why|what|how|which|when)\b|ఎందుకు|ఏంటి|ఏమిటి|ఎలా|ఏది|ఏ |ఉందా|ఉన్నాయా|ఉంది|ఉన్నాయి|బాగుంటుందా/;

// ------------------------------------------------------------ 🎮 the game studio (the phone's GameStudio.java)

const GAME = {
  GAME_OUT: 14000, REPAIR_OUT: 5000, MAX_REPAIRS: 3, MAX_REPAIRS_PART: 2,
  LAPTOP: '\n(Anil is at his laptop now: in //@say and //@refuse lines call him Anil, not Sir.)',
  aboutRupees(model) {
    const inp = Math.round(P.game.SYSTEM.length / 3.2) + 300;
    return [rupees(model, inp, 0, 3500), rupees(model, inp, 0, 9500) + rupees(model, 9000, 0, 2500)];
  },
  aboutRupeesFor(model, words) {
    const a = Math.max(1, asks(words)), len = words == null ? 0 : String(words).trim().length;
    const inp = Math.round(P.game.SYSTEM.length / 3.2) + 300 + Math.round(len / 1.5);
    return [rupees(model, inp, 0, Math.min(GAME.GAME_OUT, 3000 + 200 * a)), rupees(model, inp, 0, Math.min(GAME.GAME_OUT, 8000 + 500 * a)) + rupees(model, 9000, 0, 2500)];
  },
  /** "₹9–35" (the phone's aboutMoney: whole rupees, at least ₹1–2). */
  aboutMoney(model, words) {
    const r = String(words || '').trim() ? GAME.aboutRupeesFor(model, words) : GAME.aboutRupees(model);
    return '₹' + Math.max(1, Math.floor(r[0])) + '–' + Math.max(2, Math.ceil(r[1]));
  },
  fixRupees(model) { return [rupees(model, 7000, 0, 1500), rupees(model, 12000, 0, GAME.REPAIR_OUT)]; },
  fixMoney(model) { const r = GAME.fixRupees(model); return '₹' + Math.max(1, Math.floor(r[0])) + '–' + Math.max(2, Math.ceil(r[1])); },
  buildMessage(what, heard) {
    const w = String(what == null ? '' : what).trim(), h = String(heard == null ? '' : heard).trim();
    return 'Make this game: ' + w + (h && h !== w ? '\n(Anil\'s own words: ' + h + ')' : '') + GAME.LAPTOP;
  },
  /** (the phone's repairMessage) parts: [[id, status, code]] — the others for reference, at most ~24,000 characters of them. */
  repairMessage(title, parts, id, status, code, error) {
    let b = 'In the game "' + (title || '') + '" you wrote these other parts (for reference only, do not write them again):\n';
    let room = 24000;
    for (const pt of parts) {
      if (pt[0] === id) continue;
      const c = pt[2] == null ? '' : pt[2];
      if (c.length > room) { b += '//@part ' + pt[0] + ' | ' + pt[1] + '\n(… left out for length)\n//@end\n'; continue; }
      room -= c.length;
      b += '//@part ' + pt[0] + ' | ' + pt[1] + '\n' + c + (c.endsWith('\n') ? '' : '\n') + '//@end\n';
    }
    b += '\nThis part failed:\n//@part ' + id + ' | ' + status + '\n' + (code == null ? '' : code);
    if (code != null && !code.endsWith('\n')) b += '\n';
    b += '//@end\nThe phone reported this error: ' + error + '\n'
      + 'Write this ONE part again, fixed, in the same format (//@part ' + id + ' | ... then the code then //@end) and nothing else.'
      + ' If the real cause is that another part does not set something this part needs, make this part safe on its own (check it first, or set it here in G.onStart).';
    return b;
  },
  unsafe(code) {
    if (code == null) return null;
    const bad = unsafeWord(code);
    if (bad) return 'it uses ' + bad + ', which the game studio does not allow (only G, S and plain JavaScript)';
    const m = TIMERS.exec(String(code).replace(COMMENTS, '$1'));
    return m ? 'it uses ' + m[0] + ': use G.after / G.every for timers and G.onTick for every frame (only G, S and plain JavaScript)' : null;
  },
};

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
  amt, fine, money, asks, cap, sse, stream, why, mend, jsonIn, WORK, GAME, PCB, LAB, PROMPTS: P, Parser, cleanId, unsafeWord,
};
