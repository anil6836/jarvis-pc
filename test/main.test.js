'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const { redact, Log } = require('../src/main/log');
const { Store, DEFAULTS, merge } = require('../src/main/store');
const tools = require('../src/main/tools');
const ai = require('../src/main/ai');
const { Link } = require('../src/main/link');
const L = require('../src/main/linkcrypto');
const update = require('../src/main/update');
const { dataDirFor } = require('../src/main/paths');
const Sound = require('../src/renderer/js/sound');

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'jpc-'));
const fakeCrypt = { available: async () => true, encrypt: async (s) => Buffer.from('LOCK:' + Buffer.from(s).toString('base64')), decrypt: async (b) => Buffer.from(String(b).slice(5), 'base64').toString() };

test('paths: data next to the app folder on D:', () => {
  assert.strictEqual(dataDirFor('D:\\Jarvis-App\\Jarvis-PC\\app\\Jarvis PC.exe', 'win32', 'C:\\Users\\a\\AppData\\Roaming'), 'D:\\Jarvis-App\\Jarvis-PC\\data');
  assert.strictEqual(dataDirFor('D:\\Jarvis-App\\Jarvis-PC\\app\\Jarvis PC\\Jarvis PC.exe', 'win32', 'C:\\x'), 'D:\\Jarvis-App\\Jarvis-PC\\data', 'one level deeper keeps the same data');
  assert.strictEqual(dataDirFor('C:\\dev\\node_modules\\electron\\dist\\electron.exe', 'win32', 'C:\\Users\\a\\AppData\\Roaming'), 'C:\\Users\\a\\AppData\\Roaming\\Jarvis PC');
});

test('log: keys and the pairing QR are cut out', () => {
  assert.ok(!redact('sarvam sk_live_ABCDEFGHIJKLMNOP').includes('ABCDEFGH'), 'Sarvam keys too');
  const s = redact('key=sk-proj-ABCDEFGHIJKLMNOP1234 AIzaSyA1234567890123456789012 Bearer abcdefghijkl x-api-key: secretvalue jarvispc:1:AAECAwQFBgcICQoLDA0ODxAREhMUFRYXGBkaGxwdHh8:PC');
  assert.ok(!/ABCDEFGHIJ|SyA123|abcdefghijkl|secretvalue|AAECAwQF/.test(s), s);
  const d = tmp(); const log = new Log(d, () => new Date(2026, 10, 28, 16, 0, 0));
  log.info('saved', 'sk-test-0123456789abcdef');
  const txt = fs.readFileSync(path.join(d, 'jarvis-2026-11-28.log'), 'utf8');
  assert.ok(txt.includes('[info] saved sk•••') && !txt.includes('0123456789abcdef'));
});

test('store: settings merge keeps shape; keys locked and only yes/no comes out', async () => {
  const m = merge(DEFAULTS, { brain: { provider: 'gemini', model: 'x', junk: 1 }, wake: { on: 'yes' }, city: 5, extra: 1 });
  assert.deepStrictEqual(m.brain, { provider: 'gemini', model: 'x' });
  assert.strictEqual(m.wake.on, true); assert.strictEqual(m.city, ''); assert.ok(!('extra' in m));
  const d = tmp(); const st = new Store(d, fakeCrypt);
  st.save({ city: 'Guntur' }); assert.strictEqual(new Store(d, fakeCrypt).get().city, 'Guntur');
  await st.setKey('openai', 'sk-abcdefghijklmnop');
  assert.strictEqual(await st.key('openai'), 'sk-abcdefghijklmnop');
  assert.deepStrictEqual(st.keysHave(), { openai: true, gemini: false, anthropic: false, venice: false, sarvam: false });
  assert.ok(!fs.readFileSync(path.join(d, 'keys.json'), 'utf8').includes('sk-abcdefghijklmnop'), 'not in plain text on disk');
  await assert.rejects(st.setKey('openai', 'has space in it'));
  await assert.rejects(st.setKey('nobody', 'sk-abcdefghijk'));
  await st.setKey('openai', ''); assert.strictEqual(st.keysHave().openai, false);
  await Promise.all([st.setKey('gemini', 'AIza-one-123456789'), st.setKey('sarvam', 'sk_two_123456789'), st.setKey('venice', 'venice-three-1234')]);
  const h = st.keysHave(); assert.ok(h.gemini && h.sarvam && h.venice, 'three saves at once: none lost');
  const noLock = new Store(tmp(), { ...fakeCrypt, available: async () => false });
  await assert.rejects(noLock.setKey('openai', 'sk-abcdefghijklmnop'), /not available/);
});

test('tools: India time words and weather words', () => {
  const n = tools.nowText(new Date(Date.UTC(2026, 10, 28, 10, 49)));  // 16:19 IST
  assert.strictEqual(n.weekday, 'శనివారం'); assert.strictEqual(n.date, '28 నవంబర్ 2026'); assert.strictEqual(n.time, 'సాయంత్రం 4:19');
  assert.strictEqual(tools.teTime(0, 5), 'అర్ధరాత్రి 12:05'); assert.strictEqual(tools.teTime(12, 0), 'మధ్యాహ్నం 12:00');
  assert.strictEqual(tools.weatherWord(0), 'ఆకాశం నిర్మలంగా ఉంది'); assert.strictEqual(tools.weatherWord(95), 'ఉరుములతో వర్షం');
});

function fakeFetch(routes, seen) {
  return async (url, opts) => {
    seen && seen.push({ url, opts });
    for (const [re, fn] of routes) if (re.test(url)) { const r = await fn(url, opts); return mkRes(r); }
    return mkRes({ status: 404, body: { error: { message: 'no route ' + url } } });
  };
}
function mkRes(r) {
  const status = r.status || 200; const body = r.raw !== undefined ? r.raw : JSON.stringify(r.body || {});
  return { ok: status < 400, status, json: async () => JSON.parse(body), text: async () => (typeof body === 'string' ? body : ''), arrayBuffer: async () => Buffer.from(body) };
}
const WEATHER = [
  [/geocoding-api/, () => ({ body: { results: [{ name: 'Guntur', admin1: 'Andhra Pradesh', latitude: 16.3, longitude: 80.45 }] } })],
  [/api\.open-meteo\.com/, () => ({ body: { current: { temperature_2m: 29, apparent_temperature: 32, relative_humidity_2m: 70, weather_code: 2, wind_speed_10m: 9 }, daily: { weather_code: [2, 61], temperature_2m_max: [31, 30], temperature_2m_min: [21, 22], precipitation_probability_max: [10, 70] } } })],
];

test('tools: weather uses his town, honest when no town', async () => {
  const w = await tools.run('get_weather', {}, { fetch: fakeFetch(WEATHER), city: 'Guntur' });
  assert.strictEqual(w.place, 'Guntur, Andhra Pradesh'); assert.strictEqual(w.now.temp_c, 29); assert.strictEqual(w.sky, 'కొంచెం మేఘాలు ఉన్నాయి');
  const t = await tools.run('get_weather', { day: 'tomorrow' }, { fetch: fakeFetch(WEATHER), city: 'Guntur' });
  assert.strictEqual(t.rain_chance_pct, 70); assert.ok(!t.now);
  assert.strictEqual((await tools.run('get_weather', {}, { fetch: fakeFetch(WEATHER), city: '' })).error, 'no_place');
  assert.strictEqual((await tools.run('get_weather', { place: 'x' }, { fetch: async () => { throw new Error('offline'); } })).error, 'failed');
});

const ctxFor = (settings, keys, fetch) => ({ settings: merge(DEFAULTS, settings), key: async (p) => (keys[p] || ''), fetch, log: { info() {}, warn() {} }, now: () => new Date(Date.UTC(2026, 10, 28, 10, 49)) });

test('brain: OpenAI with a tool round, his model exactly, key only in the header', async () => {
  const seen = [];
  let n = 0;
  const f = fakeFetch([...WEATHER, [/api\.openai\.com\/v1\/chat/, (_u, o) => {
    const b = JSON.parse(o.body); n++;
    assert.strictEqual(b.model, 'gpt-x-picked');
    if (n === 1) return { body: { choices: [{ message: { content: null, tool_calls: [{ id: 'c1', type: 'function', function: { name: 'get_weather', arguments: '{}' } }] } }] } };
    const tool = b.messages.find((m) => m.role === 'tool');
    assert.ok(JSON.parse(tool.content).place.startsWith('Guntur'));
    return { body: { choices: [{ message: { content: '**Guntur** లో 29 డిగ్రీలు.' } }] } };
  }]], seen);
  const r = await ai.think(ctxFor({ brain: { provider: 'openai', model: 'gpt-x-picked' }, city: 'Guntur' }, { openai: 'sk-test-key-123456' }, f), [], 'వాతావరణం?');
  assert.strictEqual(r.text, 'Guntur లో 29 డిగ్రీలు.'); assert.deepStrictEqual(r.tools, ['get_weather']);
  const call = seen.find((s) => /openai/.test(s.url));
  assert.strictEqual(call.opts.headers.Authorization, 'Bearer sk-test-key-123456');
  assert.ok(!call.url.includes('sk-test'), 'key never in the URL');
});

test('brain: Gemini keeps the model parts (signatures) and answers', async () => {
  let n = 0;
  const f = fakeFetch([[/generativelanguage.*gemini-3-flash-preview:generateContent/, (_u, o) => {
    const b = JSON.parse(o.body); n++;
    assert.strictEqual(o.headers['x-goog-api-key'], 'AIzaTESTKEY');
    const decl = b.tools[0].functionDeclarations;
    assert.ok(!('parameters' in decl.find((d) => d.name === 'get_time')), 'no empty OBJECT parameters for Gemini');
    assert.ok(decl.find((d) => d.name === 'get_weather').parameters.properties.place);
    if (n === 1) return { body: { candidates: [{ content: { role: 'model', parts: [{ functionCall: { name: 'get_time', args: {} }, thoughtSignature: 'SIG' }] } }] } };
    assert.strictEqual(b.contents[1].parts[0].thoughtSignature, 'SIG');
    assert.ok(b.contents[2].parts[0].functionResponse.response.result.weekday);
    return { body: { candidates: [{ content: { parts: [{ text: 'ఇప్పుడు సాయంత్రం 4:19.' }] }, finishReason: 'STOP' }] } };
  }]]);
  const r = await ai.think(ctxFor({ brain: { provider: 'gemini', model: 'models/gemini-3-flash-preview' } }, { gemini: 'AIzaTESTKEY' }, f), [], 'టైం ఎంత?');
  assert.strictEqual(r.text, 'ఇప్పుడు సాయంత్రం 4:19.');
});

test('brain: Anthropic tool_use loop; Venice gets no Venice system prompt', async () => {
  let n = 0;
  const fa = fakeFetch([[/api\.anthropic\.com\/v1\/messages/, (_u, o) => {
    const b = JSON.parse(o.body); n++;
    assert.strictEqual(o.headers['x-api-key'], 'ant-key-123456');
    if (n === 1) return { body: { content: [{ type: 'tool_use', id: 't1', name: 'get_time', input: {} }], stop_reason: 'tool_use' } };
    assert.strictEqual(b.messages[2].content[0].type, 'tool_result');
    return { body: { content: [{ type: 'text', text: 'శనివారం.' }] } };
  }]]);
  assert.strictEqual((await ai.think(ctxFor({ brain: { provider: 'anthropic', model: 'claude-x' } }, { anthropic: 'ant-key-123456' }, fa), [], 'ఈరోజు ఏ వారం?')).text, 'శనివారం.');
  const fv = fakeFetch([[/api\.venice\.ai\/api\/v1\/chat/, (_u, o) => {
    const b = JSON.parse(o.body);
    assert.strictEqual(b.venice_parameters.include_venice_system_prompt, false);
    return { body: { choices: [{ message: { content: 'సరే Anil.' } }] } };
  }]]);
  assert.strictEqual((await ai.think(ctxFor({ brain: { provider: 'venice', model: 'v-model' } }, { venice: 'venice-key-1' }, fv), [], 'హలో')).text, 'సరే Anil.');
});

test('brain: honest errors, never another model', async () => {
  await assert.rejects(ai.think(ctxFor({ brain: { provider: 'openai', model: '' } }, { openai: 'k-12345678' }, fakeFetch([])), [], 'x'), (e) => e.code === 'setup');
  await assert.rejects(ai.think(ctxFor({ brain: { provider: 'openai', model: 'm' } }, {}, fakeFetch([])), [], 'x'), (e) => e.code === 'nokey');
  const f401 = fakeFetch([[/openai/, () => ({ status: 401, body: { error: { message: 'Incorrect API key' } } })]]);
  await assert.rejects(ai.think(ctxFor({ brain: { provider: 'openai', model: 'm' } }, { openai: 'k-12345678' }, f401), [], 'x'), (e) => e.code === 'key');
  const models = [];
  const f429 = fakeFetch([[/openai/, (_u, o) => { models.push(JSON.parse(o.body).model); return { status: 429, body: { error: { message: 'quota' } } }; }]]);
  await assert.rejects(ai.think(ctxFor({ brain: { provider: 'openai', model: 'only-this' } }, { openai: 'k-12345678' }, f429), [], 'x'), (e) => e.code === 'limit');
  assert.deepStrictEqual(models, ['only-this']);
  assert.match(ai.teError({ code: 'limit' }, 'brain'), /limit/);
});

test('ears: OpenAI multipart with Telugu, Sarvam v3 mode, Gemini audio', async () => {
  const wav = Sound.wav([new Float32Array(1600)], 16000);
  const seen = [];
  const f = fakeFetch([
    [/audio\/transcriptions/, () => ({ body: { text: ' ఈరోజు వాతావరణం ' } })],
    [/api\.sarvam\.ai\/speech-to-text/, () => ({ body: { transcript: 'హలో' } })],
    [/generativelanguage/, (_u, o) => { const b = JSON.parse(o.body); assert.strictEqual(b.contents[0].parts[0].inlineData.mimeType, 'audio/wav'); return { body: { candidates: [{ content: { parts: [{ text: 'టైం ఎంత' }] } }] } }; }],
  ], seen);
  assert.strictEqual(await ai.hear(ctxFor({ ears: { provider: 'openai', model: 'gpt-4o-mini-transcribe' } }, { openai: 'k-12345678' }, f), wav), 'ఈరోజు వాతావరణం');
  const body = seen[0].opts.body.toString('latin1');
  assert.ok(body.includes('name="language"\r\n\r\nte') && body.includes('filename="jarvis.wav"'));
  assert.strictEqual(await ai.hear(ctxFor({ ears: { provider: 'sarvam', model: 'saaras:v3' } }, { sarvam: 'sv-12345678' }, f), wav), 'హలో');
  const sb = seen[1].opts.body.toString('latin1');
  assert.ok(sb.includes('name="mode"\r\n\r\ntranscribe') && seen[1].opts.headers['api-subscription-key'] === 'sv-12345678');
  assert.strictEqual(await ai.hear(ctxFor({ ears: { provider: 'gemini', model: 'gemini-x' } }, { gemini: 'AIza12345678' }, f), wav), 'టైం ఎంత');
});

test('ears v1.0.3: a Telugu word hint goes with his OpenAI model; the hint coming back alone is dropped', async () => {
  const wav = Sound.wav([new Float32Array(1600)], 16000);
  const seen = [];
  let answer = 'పాట ఆపు';
  const f = fakeFetch([[/audio\/transcriptions/, () => ({ body: { text: answer } })]], seen);
  const ctx = ctxFor({ ears: { provider: 'openai', model: 'gpt-4o-mini-transcribe' } }, { openai: 'k-12345678' }, f);
  assert.strictEqual(await ai.hear(ctx, wav), 'పాట ఆపు');
  const body = Buffer.from(seen[0].opts.body).toString('utf8');
  assert.ok(body.includes('name="prompt"') && body.includes('నోట్‌ప్యాడ్') && body.includes('name="model"\r\n\r\ngpt-4o-mini-transcribe'), 'his model exactly, with the hint');
  await ai.hear(ctx, wav, true);
  assert.ok(Buffer.from(seen[1].opts.body).toString('utf8').includes('ఉర్దూ అక్షరాలు వద్దు'), 'the second try asks for Telugu letters only');
  answer = ai.EARS_HINT;
  assert.strictEqual(await ai.hear(ctx, wav), '', 'our own hint echoed back = nothing heard (never a command)');
});

test('voice: pieces, Gemini PCM wrapped as WAV, none = silent', async () => {
  const long = 'ఒకటి. '.repeat(300);
  const ps = ai.pieces(long, 450); assert.ok(ps.length > 1 && ps.every((p) => p.length <= 450));
  assert.strictEqual(ai.speakable('**హలో** https://x.y 😀 Anil'), 'హలో Anil');
  const pcm = Buffer.alloc(4800);
  const f = fakeFetch([[/generativelanguage.*tts/, () => ({ body: { candidates: [{ content: { parts: [{ inlineData: { mimeType: 'audio/L16;codec=pcm;rate=24000', data: pcm.toString('base64') } }] } }] } })]]);
  const clips = await ai.speak(ctxFor({ voice: { provider: 'gemini', model: 'gemini-tts-x', voice: 'Fenrir' } }, { gemini: 'AIza12345678' }, f), 'నమస్కారం');
  assert.strictEqual(clips.length, 1); assert.strictEqual(clips[0].mime, 'audio/wav');
  assert.strictEqual(clips[0].data.toString('ascii', 0, 4), 'RIFF'); assert.strictEqual(clips[0].data.readUInt32LE(24), 24000);
  assert.deepStrictEqual(await ai.speak(ctxFor({ voice: { provider: '', model: '', voice: '' } }, {}, f), 'x'), []);
  await assert.rejects(ai.speak(ctxFor({ voice: { provider: 'openai', model: 'tts', voice: '' } }, { openai: 'k-12345678' }, f), 'x'), (e) => e.code === 'setup');
});

test('model lists: filtered for the job, he picks', async () => {
  const f = fakeFetch([
    [/api\.openai\.com\/v1\/models/, () => ({ body: { data: [{ id: 'gpt-5' }, { id: 'gpt-4o-mini-tts' }, { id: 'gpt-4o-mini-transcribe' }, { id: 'whisper-1' }, { id: 'text-embedding-3' }, { id: 'dall-e-3' }] } })],
    [/generativelanguage.*models\?/, () => ({ body: { models: [{ name: 'models/gemini-3-flash-preview', supportedGenerationMethods: ['generateContent'] }, { name: 'models/gemini-tts-x', supportedGenerationMethods: ['generateContent'] }, { name: 'models/embedding-1', supportedGenerationMethods: ['embedContent'] }] } })],
  ]);
  const c = ctxFor({}, { openai: 'k-12345678', gemini: 'AIza12345678' }, f);
  assert.deepStrictEqual(await ai.listModels(c, 'openai', 'brain'), ['gpt-5']);
  assert.deepStrictEqual(await ai.listModels(c, 'openai', 'ears'), ['gpt-4o-mini-transcribe', 'whisper-1']);
  assert.deepStrictEqual(await ai.listModels(c, 'openai', 'voice'), ['gpt-4o-mini-tts']);
  assert.deepStrictEqual(await ai.listModels(c, 'gemini', 'brain'), ['gemini-3-flash-preview']);
  assert.deepStrictEqual(await ai.listModels(c, 'gemini', 'voice'), ['gemini-tts-x']);
  assert.ok((await ai.listModels(c, 'sarvam', 'ears')).includes('saaras:v4'));
});

test('link: QR → phone hello → paired, ping → pong, replay dropped, bye forgets', async () => {
  const d = tmp(); const st = new Store(d, fakeCrypt);
  const posts = []; const events = [];
  let stateObj = {};
  const link = new Link({
    fetch: async (url, opts) => { if (opts && opts.method === 'POST') { posts.push({ url, body: opts.body }); return mkRes({ body: { id: 'x' } }); } return { ok: false, status: 503 }; },
    secret: { get: () => st.getSecret(path.join(d, 'lk.json'), 'k'), set: (v) => st.setSecret(path.join(d, 'lk.json'), 'k', v) },
    state: { read: () => stateObj, write: (o) => { stateObj = o; } },
    log: { info() {}, warn() {} }, emit: (t, x) => events.push([t, x]), version: '1.0.9', now: () => 1764300000000,
  });
  await link.init();
  const qr = await link.newPairing(); link.stop();
  assert.strictEqual(link.status().status, 'waiting');
  const phone = L.parseQr(qr); assert.ok(phone);
  const pk = L.derive(phone.K);
  const fromPhone = (k, extra, id) => ({ event: 'message', id: 'n' + Math.random(), time: 1764300000, message: L.seal(pk, L.DIR_TO_PC, { v: 1, id: id || L.newId(), t: 1764300000, k, ...extra }) });

  await link.handle(fromPhone('ping', {}));                         // before hello: ignored
  assert.strictEqual(posts.length, 0);
  const hello = fromPhone('hello', { name: 'Anil S25 Ultra', app: '1.0.275' }, 'aaaaaaaaaaaaaaaa');
  await link.handle(hello);
  assert.deepStrictEqual(link.status().status, 'paired'); assert.strictEqual(link.status().phoneName, 'Anil S25 Ultra');
  assert.ok(events.some((e) => e[0] === 'link-paired'));
  assert.ok(posts[0].url.endsWith('/' + pk.topicToPhone));
  const ok = L.open(pk, L.DIR_TO_PHONE, posts[0].body); assert.strictEqual(ok.k, 'hello_ok'); assert.strictEqual(ok.app, '1.0.9');
  await link.handle(hello); assert.strictEqual(posts.length, 1, 'same message again is dropped');
  await link.handle(fromPhone('ping', {}));
  assert.strictEqual(L.open(pk, L.DIR_TO_PHONE, posts[1].body).k, 'pong');
  await link.handle({ event: 'message', id: 'z', time: 1764300000, message: L.seal(L.derive(L.newKey()), L.DIR_TO_PC, { v: 1, id: L.newId(), t: 1764300000, k: 'ping' }) });
  assert.strictEqual(posts.length, 2, 'other key dropped');
  await link.handle(fromPhone('ping', {}, undefined) && { ...fromPhone('ping', {}), time: 1764300000 + 999 });
  assert.strictEqual(posts.length, 2, 'old / skewed dropped');
  assert.ok(stateObj.status === 'paired' && !JSON.stringify(stateObj).includes(phone.K.toString('base64')), 'key not in plain state');
  const oldBye = { event: 'message', id: 'late', time: 1764300000 + 5000, message: L.seal(pk, L.DIR_TO_PC, { v: 1, id: L.newId(), t: 1764300000 - 4000, k: 'bye' }) };
  await link.handle(oldBye);   // a bye read late (> 300 s old) still ends the pairing
  assert.strictEqual(link.status().status, 'none'); assert.strictEqual(await st.getSecret(path.join(d, 'lk.json'), 'k'), '');
  const again = await new Link({ fetch: async () => ({ ok: false }), secret: { get: () => st.getSecret(path.join(d, 'lk.json'), 'k'), set: async () => {} }, state: { read: () => ({ status: 'paired', phoneName: 'x' }), write() {} }, log: { info() {}, warn() {} }, emit() {}, version: '1' }).init();
  assert.strictEqual(again.status().status, 'none', 'no key on disk → not paired');
});

test('link: relay says 429 (too many quick taps) → waits once and sends the same message again', async () => {
  const d = tmp(); const st = new Store(d, fakeCrypt);
  const posts = []; const waits = []; let busy = 1;
  let stateObj = {};
  const link = new Link({
    fetch: async (url, opts) => { if (opts && opts.method === 'POST') { posts.push(opts.body); if (busy > 0) { busy--; return { ok: false, status: 429 }; } return mkRes({ body: { id: 'x' } }); } return { ok: false, status: 503 }; },
    secret: { get: () => st.getSecret(path.join(d, 'lk.json'), 'k'), set: (v) => st.setSecret(path.join(d, 'lk.json'), 'k', v) },
    state: { read: () => stateObj, write: (o) => { stateObj = o; } },
    log: { info() {}, warn() {} }, emit() {}, version: '1.0.3', now: () => 1764300000000, wait: async (ms) => { waits.push(ms); },
  });
  await link.init();
  const qr = await link.newPairing(); link.stop();
  const pk = L.derive(L.parseQr(qr).K);
  await link.handle({ event: 'message', id: 'h', time: 1764300000, message: L.seal(pk, L.DIR_TO_PC, { v: 1, id: L.newId(), t: 1764300000, k: 'hello', name: 'S25', app: '1.0.276' }) });
  assert.strictEqual(link.status().status, 'paired');
  assert.deepStrictEqual(waits, [3000]); assert.strictEqual(posts.length, 2); assert.strictEqual(posts[0], posts[1], 'the very same locked message');
  busy = 2;
  assert.strictEqual(await link.sendSafe('pong', {}), false, 'busy twice: given up honestly (logged), never a loop');
});

test('voice: talking over stops fetching more pieces; a stalled answer times out', async () => {
  let n = 0;
  const f = fakeFetch([[/audio\/speech/, () => { n++; return { raw: 'MP3DATA' }; }]]);
  let stop = false;
  const clips = await ai.speak(ctxFor({ voice: { provider: 'openai', model: 'gpt-4o-mini-tts', voice: 'cedar' } }, { openai: 'k-12345678' }, f), 'అ. '.repeat(700), () => { stop = true; }, () => stop);
  assert.strictEqual(clips.length, 1); assert.strictEqual(n, 1);
  const old = ai.TIMEOUT.brain; ai.TIMEOUT.brain = 60;
  const stall = async (_u, o) => ({ ok: true, status: 200, json: () => new Promise((_res, rej) => o.signal.addEventListener('abort', () => rej(Object.assign(new Error('aborted'), { name: 'AbortError' })))) });
  try { await assert.rejects(ai.think(ctxFor({ brain: { provider: 'openai', model: 'm' } }, { openai: 'k-12345678' }, stall), [], 'x'), (e) => e.code === 'timeout'); }
  finally { ai.TIMEOUT.brain = old; }
});

test('link: stop ends a waiting loop at once; restart never leaves two loops', async () => {
  const d = tmp(); const st = new Store(d, fakeCrypt);
  let gets = 0;
  const link = new Link({
    fetch: async (url, opts) => { if (opts && opts.method === 'POST') return mkRes({}); gets++; return { ok: false, status: 503 }; },
    secret: { get: () => st.getSecret(path.join(d, 'lk.json'), 'k'), set: (v) => st.setSecret(path.join(d, 'lk.json'), 'k', v) },
    state: { read: () => ({}), write() {} }, log: { info() {}, warn() {} }, emit() {}, version: '1',
  });
  await link.init(); await link.newPairing();          // starts a loop: 1st GET fails → waits 2 s
  await new Promise((r) => setTimeout(r, 30));
  link.restart(); link.restart();                       // old loops must end, only one new loop
  await new Promise((r) => setTimeout(r, 30));
  assert.strictEqual(gets, 3, 'one GET per (re)start, no extra loops');
  link.stop();
  await new Promise((r) => setTimeout(r, 2300));
  assert.strictEqual(gets, 3, 'after stop nothing runs again');
});

test('update: only a note when newer', () => {
  assert.ok(update.newer('v1.0.12', '1.0.9')); assert.ok(!update.newer('v1.0.9', '1.0.9')); assert.ok(!update.newer('1.0.8', '1.0.9'));
});

test('sound: WAV header and end-of-speech', () => {
  const w = Sound.wav([new Float32Array([0, 1, -1]), new Float32Array([0.5])], 16000);
  assert.strictEqual(w.length, 44 + 8);
  const v = new DataView(w.buffer); assert.strictEqual(v.getUint32(24, true), 16000); assert.strictEqual(v.getInt16(46, true), 32767); assert.strictEqual(v.getInt16(48, true), -32768);
  const e = new Sound.EndOfSpeech({ floor: 0.004 });
  const seq = []; const push = (lv, n) => { for (let i = 0; i < n; i++) seq.push(e.push(lv, 128)); };
  push(0.003, 5); push(0.08, 4); push(0.003, 9);
  assert.strictEqual(seq[4], 'wait'); assert.ok(seq.includes('talk')); assert.strictEqual(seq[seq.length - 1], 'end');
  const quiet = new Sound.EndOfSpeech(); let r; for (let i = 0; i < 60; i++) r = quiet.push(0.002, 128);
  assert.strictEqual(r, 'none');
  const long = new Sound.EndOfSpeech({ maxMs: 2000 }); for (let i = 0; i < 20; i++) r = long.push(0.2, 128);
  assert.strictEqual(r, 'max');
});
