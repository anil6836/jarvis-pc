'use strict';
// Brain (think), ears (speech -> text) and voice (text -> speech) through Anil's OWN keys.
// Rules: the provider and model are always the ones he picked in Settings. Nothing here ever
// picks a model or switches to another company; any failure comes back as an honest error.

const tools = require('./tools');

class AiError extends Error {
  constructor(code, detail, status) { super(detail || code); this.code = code; this.status = status || 0; }
}

const TIMEOUT = { brain: 60e3, ears: 40e3, voice: 45e3, list: 20e3 };
const MAX_TOOL_ROUNDS = 3;
const HISTORY_TURNS = 12;

// ---------- HTTP helpers ----------
// One request with a time limit that also covers reading the answer. as: 'json' (default) | 'buffer'.
async function call(fetchFn, url, opts, ms, provider, as) {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), ms);
  try {
    const r = await fetchFn(url, { ...opts, signal: ctl.signal });
    if (!r.ok) {
      let detail = '';
      try { const t = await r.text(); detail = errText(t); } catch { /* ignore */ }
      const code = r.status === 401 || r.status === 403 ? 'key' : r.status === 404 ? 'model' : r.status === 429 ? 'limit'
        : r.status === 402 ? 'credits' : r.status >= 500 ? 'server' : 'request';
      throw new AiError(code, `${provider} HTTP ${r.status}: ${detail}`.slice(0, 300), r.status);
    }
    if (as === 'buffer') return Buffer.from(await r.arrayBuffer());
    try { return await r.json(); } catch (e) { if (e && e.name === 'AbortError') throw e; throw new AiError('empty', `${provider}: answer was not JSON`); }
  } catch (e) {
    if (e instanceof AiError) throw e;
    if (e && e.name === 'AbortError') throw new AiError('timeout', `${provider}: no answer in ${Math.round(ms / 1000)} s`);
    throw new AiError('network', `${provider}: ${String(e && e.message || e).slice(0, 160)}`);
  } finally {
    clearTimeout(timer);
  }
}

function errText(t) {
  try {
    const j = JSON.parse(t);
    const e = j.error || j.detail || j;
    return typeof e === 'string' ? e : (e.message || JSON.stringify(e)).slice(0, 220);
  } catch { return String(t).slice(0, 220); }
}

const jsonHeaders = (extra) => ({ 'Content-Type': 'application/json', ...extra });

function multipart(fields, file) {
  const boundary = '----JarvisPC' + Math.random().toString(16).slice(2);
  const parts = [];
  for (const [k, v] of Object.entries(fields)) {
    parts.push(Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="${k}"\r\n\r\n${v}\r\n`, 'utf8'));
  }
  parts.push(Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="${file.field}"; filename="${file.name}"\r\nContent-Type: ${file.type}\r\n\r\n`, 'utf8'));
  parts.push(Buffer.from(file.data));
  parts.push(Buffer.from(`\r\n--${boundary}--\r\n`, 'utf8'));
  return { body: Buffer.concat(parts), type: `multipart/form-data; boundary=${boundary}` };
}

function geminiModel(m) { return String(m || '').replace(/^models\//, ''); }

// ---------- system prompt ----------
function systemPrompt(now, city, memory) {
  return [
    'నువ్వు Jarvis PC — Anil ల్యాప్‌టాప్‌లో ఉండే Jarvis. అతని ఫోన్‌లో ఇంకో Jarvis ఉంది; నువ్వు దాని తోడు.',
    'ఎప్పుడూ తెలుగులో జవాబు ఇవ్వు (Anil ఇంగ్లీష్‌లో అడిగినా తెలుగులోనే). చిన్నగా, సింపుల్‌గా: మాట్లాడేందుకు 1–3 వాక్యాలు, అవసరమైతేనే ఎక్కువ.',
    'అతన్ని "Anil" అని పిలువు, "సార్" అనకు. "ఒక్క నిమిషం", "చూస్తాను" లాంటి filler మాటలు వద్దు — నేరుగా జవాబు.',
    'Markdown, *, #, బుల్లెట్లు, emoji వాడకు — నీ జవాబు గొంతుతో చదవబడుతుంది.',
    'తెలియని విషయం ఊహించి చెప్పకు; తెలియదని నిజాయితీగా చెప్పు. సమయం, తేదీ, వారం, వాతావరణం కోసం tools వాడు.',
    'ల్యాప్‌టాప్‌లో ఏ పని అడిగినా (పాట, శబ్దం, స్క్రీన్ వెలుగు, apps, websites, Google, YouTube, files, బ్యాటరీ, లాక్, sleep / shutdown / restart, స్క్రీన్‌లో ఏముంది) తప్పకుండా laptop tool పిలువు — ఒక్కో పనికి ఒకసారి. పని జరిగిందో లేదో Jarvis PC నే Anil కి చెబుతుంది.',
    'laptop tool పిలవకుండా "చేశాను", "పెట్టాను", "తెరిచాను", "ఆపాను", "ప్లే అవుతోంది" అని ఎప్పుడూ అనకు — అది అబద్ధం. పాత మాటల్లో అలా ఉన్నా ఇప్పుడు మళ్ళీ tool పిలువు.',
    'వాక్యంలో వద్దు / -ొద్దు / ఆపకు / చేయకు / don\'t / not ఉంటే ఆ పని చేయకు.',
    '"20 శాతం పెంచు / తగ్గించు" = step +20 / -20. "20 కి", "20 శాతానికి", "to 20" = to 20. "ఫుల్" = to 100. నంబర్ లేకపోతే శబ్దం step ±10, వెలుగు step ±20.',
    '"పాట ఆపు" = media pause, "పాట ప్లే చేయి / మళ్ళీ పెట్టు" = media play; ఒక పాట పేరు చెబితే = youtube.',
    'Sleep / shutdown / restart: laptop tool పిలువు చాలు; Jarvis PC నే Anil ని అడిగి, అతను "అవును" అంటేనే చేస్తుంది.',
    'App / file పేర్లు tool కి ఇంగ్లీష్ అక్షరాల్లో ఇవ్వు (నోట్‌ప్యాడ్ → Notepad).',
    'మాటలు అర్థం కాకపోతే (వేరే భాష అక్షరాలు, అర్థం లేని మాటలు) ఊహించి ఏ పనీ చేయకు; "సరిగ్గా వినపడలేదు Anil, మళ్ళీ చెప్పండి" అను.',
    'ఎప్పుడూ: పాస్‌వర్డ్ / OTP / PIN టైప్ చేయవు, బ్యాంక్ / payment apps లేదా sites తెరవవు, files తీసేయవు, ఎవరికీ ఏదీ పంపవు / పోస్ట్ చేయవు.',
    'పాస్‌వర్డ్, OTP, PIN, బ్యాంక్ వివరాలు ఎప్పుడూ అడగకు, చెప్పకు.',
    `ఇప్పుడు భారత సమయం: ${now.weekday}, ${now.date}, ${now.time}.`,
    city ? `Anil ఊరు (Settings): ${city}.` : 'Anil ఊరు Settings లో ఇంకా పెట్టలేదు.',
  ].concat(memory === undefined ? [] : [
    'Anil "గుర్తుంచుకో" అంటే notes tool (remember) పిలువు; నోట్ / మిషన్ కి add_note / add_mission. ఇంతకు ముందు చెప్పిన విషయం అడిగితే ముందు కింది జ్ఞాపకాలు చూడు, అక్కడ లేకపోతే notes find. notes tool పిలవకుండా "గుర్తుంచుకున్నాను" / "నోట్ చేశాను" అని ఎప్పుడూ అనకు. ఏదీ తీసేయలేవు.',
  ].concat(memory ? [memory] : [])).join('\n');
}

// ---------- brain ----------
// history: [{role:'user'|'assistant', text}]  (old turns, without the new question)
// Returns { text, tools: [names], calls: [{name, args, result}] }.
// After a laptop job the brain gets NO second turn: Jarvis PC says the job's own result (no "done" without doing).
// Only time / weather go back to the brain once, so it can answer in its own words.
// ctx.practice (🧪 model test): tools are only recorded, never run, and there is never a second turn.
async function think(ctx, history, question) {
  const { provider, model } = ctx.settings.brain;
  if (!provider) throw new AiError('setup', 'no brain provider chosen');
  if (!model) throw new AiError('setup', 'no brain model chosen');
  const key = await ctx.key(provider);
  if (!key) throw new AiError('nokey', `no ${provider} key`);
  const sys = systemPrompt(tools.nowText(ctx.now ? ctx.now() : new Date()), ctx.settings.city, ctx.notes ? (ctx.memory || '') : undefined);
  const past = history.slice(-HISTORY_TURNS * 2);
  const toolCtx = { fetch: ctx.fetch, city: ctx.settings.city, now: ctx.now, pc: ctx.pc, notes: ctx.notes, practice: !!ctx.practice };
  const calls = [];
  const runTool = async (name, args) => {
    ctx.log && ctx.log.info('tool', name === 'laptop' ? `laptop ${args && args.job}` : name === 'notes' ? `notes ${args && args.action}` : name);
    const result = await tools.run(name, args, toolCtx);
    calls.push({ name, args: args || {}, result });
    return result;
  };
  // a laptop job or a saved note ends the turn: its own result is said (find goes back to the brain to answer)
  const done = () => !!ctx.practice || calls.some((c) => c.name === 'laptop' || (c.name === 'notes' && tools.NOTE_WRITES.has(c.args && c.args.action)));
  let text;
  if (provider === 'openai' || provider === 'venice') text = await thinkOpenAI(ctx, provider, model, key, sys, past, question, runTool, done);
  else if (provider === 'gemini') text = await thinkGemini(ctx, model, key, sys, past, question, runTool, done);
  else if (provider === 'anthropic') text = await thinkAnthropic(ctx, model, key, sys, past, question, runTool, done);
  else throw new AiError('setup', `brain provider ${provider} is not supported`);
  return { text: clean(text), tools: calls.map((c) => c.name), calls };
}

function clean(t) {
  return String(t || '').replace(/\*\*|__|`/g, '').replace(/^#+\s*/gm, '').trim();
}

const OPENAI_URL = { openai: 'https://api.openai.com/v1', venice: 'https://api.venice.ai/api/v1' };

async function thinkOpenAI(ctx, provider, model, key, sys, past, q, runTool, done) {
  const messages = [{ role: 'system', content: sys }];
  for (const h of past) messages.push({ role: h.role, content: h.text });
  messages.push({ role: 'user', content: q });
  const toolDefs = tools.declsFor(ctx).map((d) => ({ type: 'function', function: d }));
  let withTools = true;
  for (let round = 0; round <= MAX_TOOL_ROUNDS; round++) {
    const body = { model, messages };
    if (withTools) body.tools = toolDefs;
    if (provider === 'venice') body.venice_parameters = { include_venice_system_prompt: false };
    let j;
    try {
      j = await call(ctx.fetch, `${OPENAI_URL[provider]}/chat/completions`,
        { method: 'POST', headers: jsonHeaders({ Authorization: `Bearer ${key}` }), body: JSON.stringify(body) }, TIMEOUT.brain, provider);
    } catch (e) {
      // Same model, same company, just without tools (some models can't take tools). Logged, never silent.
      if (withTools && e.code === 'request' && /tool|function/i.test(e.message)) {
        ctx.log && ctx.log.warn(`${provider} model ${model} refused tools; asking again without tools`);
        withTools = false; round--; continue;
      }
      throw e;
    }
    const m = j.choices && j.choices[0] && j.choices[0].message;
    if (!m) throw new AiError('empty', `${provider}: empty answer`);
    const calls = (m.tool_calls || []).slice(0, 4);
    if (!calls.length || round === MAX_TOOL_ROUNDS) return m.content || '';
    messages.push({ role: 'assistant', content: m.content || null, tool_calls: calls });
    for (const c of calls) {
      let args = {};
      try { args = JSON.parse(c.function && c.function.arguments || '{}'); } catch { /* empty args */ }
      const out = await runTool(c.function && c.function.name, args);
      messages.push({ role: 'tool', tool_call_id: c.id, content: JSON.stringify(out) });
    }
    if (done()) return '';
  }
  return '';
}

// Gemini has refused empty OBJECT parameters before: tools without inputs are sent without "parameters".
const geminiDecls = (decls) => decls.map((d) => (Object.keys((d.parameters && d.parameters.properties) || {}).length ? d : { name: d.name, description: d.description }));

async function thinkGemini(ctx, model, key, sys, past, q, runTool, done) {
  const contents = [];
  for (const h of past) contents.push({ role: h.role === 'assistant' ? 'model' : 'user', parts: [{ text: h.text }] });
  contents.push({ role: 'user', parts: [{ text: q }] });
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(geminiModel(model))}:generateContent`;
  for (let round = 0; round <= MAX_TOOL_ROUNDS; round++) {
    const body = { systemInstruction: { parts: [{ text: sys }] }, contents, tools: [{ functionDeclarations: geminiDecls(tools.declsFor(ctx)) }] };
    const j = await call(ctx.fetch, url, { method: 'POST', headers: jsonHeaders({ 'x-goog-api-key': key }), body: JSON.stringify(body) }, TIMEOUT.brain, 'gemini');
    const cand = j.candidates && j.candidates[0];
    const parts = (cand && cand.content && cand.content.parts) || [];
    const fcs = parts.filter((p) => p.functionCall);
    const text = parts.filter((p) => typeof p.text === 'string' && !p.thought).map((p) => p.text).join('');
    if (!fcs.length || round === MAX_TOOL_ROUNDS) {
      if (!text && cand && cand.finishReason && cand.finishReason !== 'STOP') throw new AiError('empty', `gemini stopped: ${cand.finishReason}`);
      return text;
    }
    contents.push({ role: 'model', parts }); // keep the model's parts exactly (thought signatures)
    const replies = [];
    for (const p of fcs.slice(0, 4)) {
      const out = await runTool(p.functionCall.name, p.functionCall.args || {});
      replies.push({ functionResponse: { name: p.functionCall.name, response: { result: out } } });
    }
    if (done()) return '';
    contents.push({ role: 'user', parts: replies });
  }
  return '';
}

async function thinkAnthropic(ctx, model, key, sys, past, q, runTool, done) {
  const messages = [];
  for (const h of past) messages.push({ role: h.role, content: h.text });
  messages.push({ role: 'user', content: q });
  const toolDefs = tools.declsFor(ctx).map((d) => ({ name: d.name, description: d.description, input_schema: d.parameters }));
  for (let round = 0; round <= MAX_TOOL_ROUNDS; round++) {
    const body = { model, max_tokens: 1024, system: sys, messages, tools: toolDefs };
    const j = await call(ctx.fetch, 'https://api.anthropic.com/v1/messages', {
      method: 'POST', headers: jsonHeaders({ 'x-api-key': key, 'anthropic-version': '2023-06-01' }), body: JSON.stringify(body),
    }, TIMEOUT.brain, 'anthropic');
    const content = j.content || [];
    const uses = content.filter((c) => c.type === 'tool_use');
    const text = content.filter((c) => c.type === 'text').map((c) => c.text).join('');
    if (!uses.length || round === MAX_TOOL_ROUNDS) return text;
    messages.push({ role: 'assistant', content });
    const results = [];
    for (const u of uses.slice(0, 4)) results.push({ type: 'tool_result', tool_use_id: u.id, content: JSON.stringify(await runTool(u.name, u.input || {})) });
    if (done()) return '';
    messages.push({ role: 'user', content: results });
  }
  return '';
}

// ---------- eyes (phase 2: "ఈ స్క్రీన్‌లో ఏముంది?") ----------
// One screen picture goes once to his chosen brain company / model; nothing is saved.
async function see(ctx, question, jpeg) {
  const { provider, model } = ctx.settings.brain;
  if (!provider || !model) throw new AiError('setup', 'no brain chosen');
  const key = await ctx.key(provider);
  if (!key) throw new AiError('nokey', `no ${provider} key`);
  const prompt = 'This is a picture of Anil\'s laptop screen right now. Answer his question in simple Telugu, 2-4 short sentences, no markdown. ' +
    'Never read out passwords, OTPs, PINs, card or account numbers even if they are visible. Question: ' + String(question || 'ఈ స్క్రీన్‌లో ఏముంది?').slice(0, 300);
  const b64 = Buffer.from(jpeg).toString('base64');
  if (provider === 'openai' || provider === 'venice') {
    const body = { model, messages: [{ role: 'user', content: [{ type: 'text', text: prompt }, { type: 'image_url', image_url: { url: 'data:image/jpeg;base64,' + b64 } }] }] };
    if (provider === 'venice') body.venice_parameters = { include_venice_system_prompt: false };
    const j = await call(ctx.fetch, `${OPENAI_URL[provider]}/chat/completions`, { method: 'POST', headers: jsonHeaders({ Authorization: `Bearer ${key}` }), body: JSON.stringify(body) }, TIMEOUT.brain, provider);
    return clean(j.choices && j.choices[0] && j.choices[0].message && j.choices[0].message.content);
  }
  if (provider === 'gemini') {
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(geminiModel(model))}:generateContent`;
    const body = { contents: [{ role: 'user', parts: [{ inlineData: { mimeType: 'image/jpeg', data: b64 } }, { text: prompt }] }] };
    const j = await call(ctx.fetch, url, { method: 'POST', headers: jsonHeaders({ 'x-goog-api-key': key }), body: JSON.stringify(body) }, TIMEOUT.brain, 'gemini');
    const parts = (j.candidates && j.candidates[0] && j.candidates[0].content && j.candidates[0].content.parts) || [];
    return clean(parts.filter((p) => typeof p.text === 'string' && !p.thought).map((p) => p.text).join(''));
  }
  if (provider === 'anthropic') {
    const body = { model, max_tokens: 600, messages: [{ role: 'user', content: [{ type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data: b64 } }, { type: 'text', text: prompt }] }] };
    const j = await call(ctx.fetch, 'https://api.anthropic.com/v1/messages', { method: 'POST', headers: jsonHeaders({ 'x-api-key': key, 'anthropic-version': '2023-06-01' }), body: JSON.stringify(body) }, TIMEOUT.brain, 'anthropic');
    return clean((j.content || []).filter((c) => c.type === 'text').map((c) => c.text).join(''));
  }
  throw new AiError('setup', `brain provider ${provider} is not supported`);
}

// ---------- ears ----------
const SARVAM_STT = ['saaras:v4', 'saaras:v3', 'saarika:v2.5'];

// A Telugu hint for the ears: a WORD LIST (not ready-made commands) of what Anil says most, in Telugu letters.
// Without it some models wrote his Telugu in Urdu letters ("پاٹنر آپسے" for "పాటని ఆపేయ్") or in English letters.
// A list, so that if a model ever "echoes" the hint on near-silence it is not a command — and that echo is dropped.
const EARS_HINT = 'జార్విస్, ల్యాప్‌టాప్, పాట, పాటని, యూట్యూబ్, వాల్యూమ్, శబ్దం, మ్యూట్, స్క్రీన్, వెలుగు, నోట్‌ప్యాడ్, క్రోమ్, బ్యాటరీ, ' +
  'తెరువు, మూసేయ్, ఆపు, ఆపేయ్, ప్లే, పెంచు, తగ్గించు, పెట్టు, చేయి, శాతం, శాతానికి, ఫుల్, లాక్, తర్వాతి, ముందు, ఏముంది';
const EARS_STRONG = 'ఇది తెలుగు మాట; తెలుగు అక్షరాల్లో మాత్రమే, ఉర్దూ అక్షరాలు వద్దు. ' + EARS_HINT;
const HINT_WORDS = new Set(EARS_HINT.replace(/[\u200c\u200d]/g, '').split(/[,\s]+/).filter(Boolean));
// true when the "heard" text is just our own hint coming back (no real speech).
function hintEcho(text) {
  const w = String(text || '').replace(/[\u200c\u200d]/g, '').replace(/[.,!?।]/g, ' ').split(/\s+/).filter(Boolean);
  if (w.length < 5) return false;
  return w.filter((x) => HINT_WORDS.has(x)).length / w.length >= 0.8;
}

// strong: the second try after an answer in the wrong letters (only when his 🔁 switch is on).
async function hear(ctx, wav, strong) {
  const { provider, model } = ctx.settings.ears;
  if (!provider) throw new AiError('setup', 'no ears provider chosen');
  if (!model) throw new AiError('setup', 'no ears model chosen');
  const key = await ctx.key(provider);
  if (!key) throw new AiError('nokey', `no ${provider} key`);
  if (provider === 'openai') {
    const fields = { model, language: 'te', response_format: 'json' };
    if (!/diarize/.test(model)) fields.prompt = strong ? EARS_STRONG : EARS_HINT;
    const mp = multipart(fields, { field: 'file', name: 'jarvis.wav', type: 'audio/wav', data: wav });
    const j = await call(ctx.fetch, 'https://api.openai.com/v1/audio/transcriptions',
      { method: 'POST', headers: { Authorization: `Bearer ${key}`, 'Content-Type': mp.type }, body: mp.body }, TIMEOUT.ears, 'openai');
    const text = String(j.text || '').trim();
    if (hintEcho(text)) { ctx.log && ctx.log.warn('ears: the answer was only our own word hint (no real speech) — dropped'); return ''; }
    return text;
  }
  if (provider === 'gemini') {
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(geminiModel(model))}:generateContent`;
    const body = {
      contents: [{ role: 'user', parts: [
        { inlineData: { mimeType: 'audio/wav', data: Buffer.from(wav).toString('base64') } },
        { text: 'Write down exactly what is said in this audio. It is usually Telugu: write Telugu in Telugu script (never Urdu / Arabic or Latin letters); English words may stay in English. Output only the words, nothing else. If nothing is said, output nothing.' +
          (strong ? ' The last try came back in the wrong letters: this time write the Telugu words in Telugu script only.' : '') },
      ] }],
    };
    const j = await call(ctx.fetch, url, { method: 'POST', headers: jsonHeaders({ 'x-goog-api-key': key }), body: JSON.stringify(body) }, TIMEOUT.ears, 'gemini');
    const parts = (j.candidates && j.candidates[0] && j.candidates[0].content && j.candidates[0].content.parts) || [];
    return parts.filter((p) => typeof p.text === 'string' && !p.thought).map((p) => p.text).join('').trim();
  }
  if (provider === 'sarvam') {
    const fields = { model, language_code: 'te-IN' };
    if (/^saaras:v3/.test(model)) fields.mode = 'transcribe';
    const mp = multipart(fields, { field: 'file', name: 'jarvis.wav', type: 'audio/wav', data: wav });
    const j = await call(ctx.fetch, 'https://api.sarvam.ai/speech-to-text',
      { method: 'POST', headers: { 'api-subscription-key': key, 'Content-Type': mp.type }, body: mp.body }, TIMEOUT.ears, 'sarvam');
    return String(j.transcript || '').trim();
  }
  throw new AiError('setup', `ears provider ${provider} is not supported`);
}

// ---------- voice ----------
const OPENAI_VOICES = ['alloy', 'ash', 'ballad', 'cedar', 'coral', 'echo', 'fable', 'marin', 'nova', 'onyx', 'sage', 'shimmer', 'verse'];
const GEMINI_VOICES = ['Zephyr', 'Puck', 'Charon', 'Kore', 'Fenrir', 'Leda', 'Orus', 'Aoede', 'Callirrhoe', 'Autonoe', 'Enceladus', 'Iapetus', 'Umbriel', 'Algieba', 'Despina', 'Erinome', 'Algenib', 'Rasalgethi', 'Laomedeia', 'Achernar', 'Alnilam', 'Schedar', 'Gacrux', 'Pulcherrima', 'Achird', 'Zubenelgenubi', 'Vindemiatrix', 'Sadachbia', 'Sadaltager', 'Sulafat'];
const SARVAM_TTS = ['bulbul:v3', 'bulbul:v2', 'bulbul:v4-flash'];
const SARVAM_VOICES = {
  'bulbul:v3': ['shubh', 'tarun'],
  'bulbul:v4-flash': ['tarun_te_narration', 'kavitha', 'pooja'],
  'bulbul:v2': ['abhilash', 'karun', 'hitesh', 'anushka', 'manisha', 'vidya', 'arya'],
};

function speakable(text) {
  return String(text || '')
    .replace(/https?:\/\/\S+/g, ' ')
    .replace(/[*_#`>|]/g, ' ')
    .replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/gu, ' ')
    .replace(/\s+/g, ' ').trim();
}

// Splits long text at sentence ends so each piece stays under `max` letters.
function pieces(text, max) {
  const out = []; let cur = '';
  for (const s of String(text).split(/(?<=[.!?।॥\n])\s+/)) {
    if ((cur + ' ' + s).trim().length > max && cur) { out.push(cur.trim()); cur = ''; }
    if (s.length > max) { for (let i = 0; i < s.length; i += max) out.push(s.slice(i, i + max)); continue; }
    cur += ' ' + s;
  }
  if (cur.trim()) out.push(cur.trim());
  return out;
}

function pcmToWav(pcm, rate, channels = 1) {
  const h = Buffer.alloc(44);
  h.write('RIFF', 0); h.writeUInt32LE(36 + pcm.length, 4); h.write('WAVE', 8);
  h.write('fmt ', 12); h.writeUInt32LE(16, 16); h.writeUInt16LE(1, 20); h.writeUInt16LE(channels, 22);
  h.writeUInt32LE(rate, 24); h.writeUInt32LE(rate * channels * 2, 28); h.writeUInt16LE(channels * 2, 32); h.writeUInt16LE(16, 34);
  h.write('data', 36); h.writeUInt32LE(pcm.length, 40);
  return Buffer.concat([h, pcm]);
}

// Returns [{mime, data: Buffer}] in order. Empty list when the voice is set to "none".
// stopped(): true when he talked over Jarvis — no more pieces are fetched (no paying for unheard sound).
async function speak(ctx, text, onPiece, stopped) {
  const { provider, model, voice } = ctx.settings.voice;
  const say = speakable(text);
  if (!provider || provider === 'none' || !say) return [];
  if (!model) throw new AiError('setup', 'no voice model chosen');
  if (!voice) throw new AiError('setup', 'no voice chosen');
  const key = await ctx.key(provider);
  if (!key) throw new AiError('nokey', `no ${provider} key`);
  const out = [];
  const push = (clip) => { out.push(clip); if (onPiece) onPiece(clip, out.length - 1); };
  if (provider === 'openai') {
    for (const p of pieces(say, 900)) {
      if (stopped && stopped()) break;
      const body = { model, voice, input: p, response_format: 'mp3' };
      if (/^gpt-4o/.test(model)) body.instructions = 'Speak Telugu naturally, clear and calm, like a friendly male assistant. Not like a phone call.';
      const audio = await call(ctx.fetch, 'https://api.openai.com/v1/audio/speech',
        { method: 'POST', headers: jsonHeaders({ Authorization: `Bearer ${key}` }), body: JSON.stringify(body) }, TIMEOUT.voice, 'openai', 'buffer');
      push({ mime: 'audio/mpeg', data: audio });
    }
    return out;
  }
  if (provider === 'gemini') {
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(geminiModel(model))}:generateContent`;
    for (const p of pieces(say, 600)) {
      if (stopped && stopped()) break;
      const body = {
        contents: [{ role: 'user', parts: [{ text: p }] }],
        generationConfig: { responseModalities: ['AUDIO'], speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: voice } } } },
      };
      const j = await call(ctx.fetch, url, { method: 'POST', headers: jsonHeaders({ 'x-goog-api-key': key }), body: JSON.stringify(body) }, TIMEOUT.voice, 'gemini');
      const part = ((j.candidates && j.candidates[0] && j.candidates[0].content && j.candidates[0].content.parts) || []).find((x) => x.inlineData);
      if (!part) throw new AiError('empty', 'gemini: no sound came back');
      const m = /rate=(\d+)/.exec(part.inlineData.mimeType || '');
      push({ mime: 'audio/wav', data: pcmToWav(Buffer.from(part.inlineData.data, 'base64'), m ? Number(m[1]) : 24000) });
    }
    return out;
  }
  if (provider === 'sarvam') {
    for (const p of pieces(say, 450)) {
      if (stopped && stopped()) break;
      const body = { text: p, target_language_code: 'te-IN', speaker: voice, model, speech_sample_rate: 24000 };
      const j = await call(ctx.fetch, 'https://api.sarvam.ai/text-to-speech',
        { method: 'POST', headers: jsonHeaders({ 'api-subscription-key': key }), body: JSON.stringify(body) }, TIMEOUT.voice, 'sarvam');
      const b64 = j.audios && j.audios[0];
      if (!b64) throw new AiError('empty', 'sarvam: no sound came back');
      push({ mime: 'audio/wav', data: Buffer.from(b64, 'base64') });
    }
    return out;
  }
  throw new AiError('setup', `voice provider ${provider} is not supported`);
}

// ---------- model lists (he picks from these; nothing is ever chosen for him) ----------
async function listModels(ctx, provider, kind) {
  if (provider === 'sarvam') return kind === 'ears' ? SARVAM_STT.slice() : kind === 'voice' ? SARVAM_TTS.slice() : [];
  const key = await ctx.key(provider);
  if (!key) throw new AiError('nokey', `no ${provider} key`);
  let ids = [];
  if (provider === 'openai' || provider === 'venice') {
    const j = await call(ctx.fetch, `${OPENAI_URL[provider]}/models`, { headers: { Authorization: `Bearer ${key}` } }, TIMEOUT.list, provider);
    ids = (j.data || []).map((m) => m.id);
    if (provider === 'openai') {
      if (kind === 'ears') ids = ids.filter((i) => /transcribe|whisper/.test(i));
      else if (kind === 'voice') ids = ids.filter((i) => /tts/.test(i));
      else ids = ids.filter((i) => /^(gpt|o\d|chatgpt)/.test(i) && !/transcribe|tts|audio|realtime|image|search|embedding/.test(i));
    }
  } else if (provider === 'gemini') {
    const j = await call(ctx.fetch, 'https://generativelanguage.googleapis.com/v1beta/models?pageSize=1000', { headers: { 'x-goog-api-key': key } }, TIMEOUT.list, 'gemini');
    const ms = (j.models || []).filter((m) => (m.supportedGenerationMethods || []).includes('generateContent'));
    ids = ms.map((m) => geminiModel(m.name));
    if (kind === 'voice') ids = ids.filter((i) => /tts/.test(i));
    else ids = ids.filter((i) => !/tts|embedding|image|imagen|veo|aqa/.test(i));
  } else if (provider === 'anthropic') {
    const j = await call(ctx.fetch, 'https://api.anthropic.com/v1/models?limit=100', { headers: { 'x-api-key': key, 'anthropic-version': '2023-06-01' } }, TIMEOUT.list, 'anthropic');
    ids = (j.data || []).map((m) => m.id);
  }
  return Array.from(new Set(ids)).sort();
}

function voicesFor(provider, model) {
  if (provider === 'openai') return OPENAI_VOICES.slice();
  if (provider === 'gemini') return GEMINI_VOICES.slice();
  if (provider === 'sarvam') return (SARVAM_VOICES[model] || []).slice();
  return [];
}

// Plain Telugu for an error, shown and spoken to Anil.
function teError(e, what) {
  const part = what === 'ears' ? 'వినడం (ears)' : what === 'voice' ? 'గొంతు' : 'మెదడు';
  const code = e && e.code;
  if (code === 'setup') return `⚙️ Settings లో ${part} కోసం కంపెనీ, మోడల్ ఇంకా ఎంచుకోలేదు.`;
  if (code === 'nokey') return `🔑 ${part} కోసం ఎంచుకున్న కంపెనీ key Settings లో లేదు.`;
  if (code === 'key') return `🔑 ${part}: key పని చేయడం లేదు (తప్పు key లేదా అనుమతి లేదు).`;
  if (code === 'model') return `${part}: ఆ మోడల్ దొరకలేదు. Settings లో "📋 మోడల్స్" నుంచి మళ్ళీ ఎంచుకోండి.`;
  if (code === 'limit') return `${part}: ఇప్పుడు limit దాటింది (చాలా requests లేదా credits). కొంచెంసేపు ఆగి మళ్ళీ అడగండి.`;
  if (code === 'credits') return `${part}: ఆ account లో credits అయిపోయాయి.`;
  if (code === 'timeout') return `${part}: సమయానికి జవాబు రాలేదు. ఇంటర్నెట్ చూడండి.`;
  if (code === 'network') return `${part}: ఇంటర్నెట్ అందడం లేదు.`;
  if (code === 'server') return `${part}: ఆ కంపెనీ server లో సమస్య. కొంచెంసేపు తర్వాత ప్రయత్నించండి.`;
  return `${part}: పని కాలేదు (${String(e && e.message || e).slice(0, 80)}).`;
}

module.exports = {
  TIMEOUT, AiError, think, see, hear, speak, listModels, voicesFor, teError, speakable, pieces, pcmToWav, multipart, systemPrompt, EARS_HINT, hintEcho,
  OPENAI_VOICES, GEMINI_VOICES, SARVAM_TTS, SARVAM_STT, SARVAM_VOICES,
};
