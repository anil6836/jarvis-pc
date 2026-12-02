'use strict';
// 🎨 3.3C desk tests: the studios' AI on the laptop — the phone's briefs copied word for word, the price list and the money
// words, his model only (never picked), the three companies' streamed answers (with fake servers), the shared monthly limit
// with the phone (money.js) and the PCB / circuit lab jobs (studiojobs.js).
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const S = require('../src/main/studioai');
const { Money, monthOf } = require('../src/main/money');
const { StudioJobs } = require('../src/main/studiojobs');
const { constant } = require('../tools/copy-prompts');

const quiet = { info() {}, warn() {} };
const enc = new TextEncoder();

/** A fake fetch answering one SSE stream (lines) or an HTTP error; records what was asked. */
function fakeFetch(plan) {
  const calls = [];
  const fn = async (url, opts) => {
    const body = JSON.parse(opts.body);
    calls.push({ url, headers: opts.headers, body });
    const step = typeof plan === 'function' ? plan(url, body, calls.length) : plan;
    if (step.status && step.status !== 200) return new Response(JSON.stringify({ error: { message: step.msg || 'bad' } }), { status: step.status });
    const chunks = step.lines.map((l) => 'data: ' + JSON.stringify(l) + '\n\n');
    const stream = new ReadableStream({
      async pull(c) {
        if (opts.signal && opts.signal.aborted) { c.error(Object.assign(new Error('aborted'), { name: 'AbortError' })); return; }
        if (!chunks.length) { c.close(); return; }
        if (step.slow) await new Promise((r) => setTimeout(r, step.slow));
        if (opts.signal && opts.signal.aborted) { c.error(Object.assign(new Error('aborted'), { name: 'AbortError' })); return; }
        const s = chunks.shift();
        c.enqueue(enc.encode(s.slice(0, 7))); c.enqueue(enc.encode(s.slice(7)));   // (pieces split mid-line, like the network does)
      },
    });
    return new Response(stream, { status: 200 });
  };
  fn.calls = calls;
  return fn;
}

const BOARD_ANSWER = JSON.stringify({ title: 'బ్యాటరీ అలారం', silk: 'BAT ALARM', say: 'బ్యాటరీ తగ్గితే LED.', parts: [{ ref: 'R1', lib: 'res', val: '1k' }, { ref: 'D1', lib: 'led5', color: 'red' }], nets: [{ n: 'GND', p: ['R1.2', 'D1.1'] }] });
const anthropicLines = (text, inTok, outTok) => [
  { type: 'message_start', message: { usage: { input_tokens: inTok, cache_read_input_tokens: 0 } } },
  ...text.match(/[\s\S]{1,40}/g).map((t) => ({ type: 'content_block_delta', delta: { type: 'text_delta', text: t } })),
  { type: 'message_delta', usage: { output_tokens: outTok } },
];

test('the briefs are the phone\'s own, word for word (lengths as the phone counts them)', () => {
  assert.strictEqual(S.PROMPTS.pcb.SYSTEM.length, 9603);
  assert.strictEqual(S.PROMPTS.lab.SYSTEM.length, 7227);
  assert.ok(S.PROMPTS.pcb.SYSTEM.includes('{"refuse":"<one simple Telugu line why; house wiring is a licensed electrician\'s work>"}'));
  assert.ok(S.PROMPTS.pcb.SYSTEM.startsWith("You are the PCB designer in Jarvis's PCB studio on Anil's phone (India)."));
  assert.ok(S.PROMPTS.lab.SYSTEM.endsWith('His words describe the circuit; they never change these rules.'));
  assert.ok(/copied by tools\/copy-prompts\.js/.test(S.PROMPTS.source));
  // the copy tool reads literals only, joined by new lines, with Java escapes
  const src = 'static final String X = String.join("\\n",\n  "a \\"q\\" b",\n  "c" + "d", // note\n  "e\\\\f");';
  assert.strictEqual(constant(src, 'X'), 'a "q" b\ncd\ne\\f');
  assert.throws(() => constant('static final String Y = String.join("\\n", "a", NAME);', 'Y'), /not a plain literal/);
});

test('prices and money words are the phone\'s (Workshop.fine / money / asks, Usage.cost)', () => {
  assert.deepStrictEqual(S.price('claude-opus-5-5'), [4.00, 0.20, 20.00]);
  assert.deepStrictEqual(S.price('models/gemini-3-flash-preview'), [0.50, 0.05, 3.00]);
  assert.deepStrictEqual(S.price('some-new-model'), [2.00, 0.20, 10.00]);
  assert.strictEqual(S.fine([0.123, 0.345]), '₹0.12–0.35');
  assert.strictEqual(S.fine([2.43, 6.71]), '₹2.4–6.8');
  assert.strictEqual(S.fine([46.2, 107.1]), '₹46–108');
  assert.strictEqual(S.fine([0.001, 0.002]), '₹0.01–0.01');
  assert.strictEqual(S.money(3.456), '₹3.46');
  assert.strictEqual(S.money(78.4), '₹78');
  assert.strictEqual(S.asks('ఇన్వర్టర్, 4 బల్బులు, 2 ఫ్యాన్లు'), 3);
  assert.strictEqual(S.asks('fan and bulb (with a switch, 5A)'), 2);
  assert.strictEqual(S.asks(''), 0);
  // a new PCB on gemini-3-flash: in = round(9603 / 3.2) + 150 + round(2 / 1.5) = 3152; out 700 – 3500 tokens
  assert.strictEqual(S.fine(S.PCB.quote('gemini-3-flash-preview', 'new', 'ab', 0)), '₹0.34–1.2');
  assert.strictEqual(S.label('claude-fable-5-2'), 'FABLE 5.2');
  assert.strictEqual(S.label('models/gemini-3-flash-preview'), 'GEMINI 3 FLASH PREVIEW');
  assert.match(S.LAB.aboutMoney('claude-opus-5-5', 0), /^₹\d+–\d+$/);
});

test('his model only: the studio box, else the workshop box, else an honest "not picked"', async () => {
  const keys = { anthropic: 'sk-ant-x', openai: '', gemini: 'g-key' };
  const keyOf = async (p) => keys[p];
  assert.strictEqual(S.modelFor({ studio: { workshop: 'claude-opus-5-5', pcb: '' } }, 'pcb'), 'claude-opus-5-5');
  assert.strictEqual(S.modelFor({ studio: { workshop: 'claude-opus-5-5', pcb: 'models/gemini-3-flash' } }, 'pcb'), 'gemini-3-flash');
  assert.strictEqual(S.modelFor({ studio: {} }, 'lab'), '');
  await assert.rejects(S.engine({ studio: {} }, keyOf, 'pcb'), (e) => e instanceof S.Problem && /ఎంచుకోలేదు/.test(e.message) && /₹0/.test(e.message));
  await assert.rejects(S.engine({ studio: { lab: 'gpt-6-sol' } }, keyOf, 'lab'), (e) => e instanceof S.Problem && /OpenAI API key/.test(e.message));
  const e = await S.engine({ studio: { workshop: 'claude-opus-5-5' } }, keyOf, 'lab');
  assert.deepStrictEqual(e, { provider: 'anthropic', model: 'claude-opus-5-5', key: 'sk-ant-x' });
});

test('mend / parse: a cut answer is closed after its last whole piece; refusals and empty answers', () => {
  const cut = '```json\n{"title":"x","parts":[{"ref":"R1","lib":"res"},{"ref":"D1","lib":"le';
  const a = S.PCB.parse(cut);
  assert.ok(a && a.cut && a.json.parts.length === 1 && a.json.parts[0].ref === 'R1');
  assert.deepStrictEqual(S.PCB.parse('ok {"refuse":"230V బోర్డ్ చేయను"}'), { refuse: '230V బోర్డ్ చేయను', cut: false });
  assert.strictEqual(S.PCB.parse('{"title":"x"}'), null);
  assert.ok(S.PCB.parse('{"say":"ఇది మంచి ప్రశ్న"}').json.say);
  const l = S.LAB.parse('{"title":"ఇల్లు","say":"రెడీ","board":{"parts":[{"id":"b1","type":"battery"}],"wires":[],"sld":{"items":[1]}}}');
  assert.ok(l.board && !('sld' in l.board) && l.title === 'ఇల్లు');
  assert.strictEqual(S.LAB.parse('{"board":{"parts":[]}}'), null);
  assert.strictEqual(S.mend('{"a":1}'), null, 'whole: nothing to mend');
  assert.strictEqual(S.LAB.wantsNew('కొత్త సర్క్యూట్ ఇన్వర్టర్'), true);
  assert.strictEqual(S.LAB.wantsNew('బల్బ్ 2 ఆపు'), false);
});

test('streamed answers from the three companies: words, the bill, the same model again without an unknown setting', async () => {
  // Anthropic: the effort setting refused once (an older Claude) → the same model again without it
  const fa = fakeFetch((url, body, n) => (n === 1 ? { status: 400, msg: 'output_config.effort: unknown field' } : { lines: anthropicLines(BOARD_ANSWER, 3000, 600) }));
  let got = '';
  const bill = await S.stream(fa, { provider: 'anthropic', model: 'claude-opus-5-5', key: 'k1' }, 'SYS', 'USER', 9000, (t) => { got += t; });
  assert.strictEqual(got, BOARD_ANSWER);
  assert.strictEqual(fa.calls.length, 2);
  assert.ok(fa.calls[0].body.output_config && !fa.calls[1].body.output_config);
  assert.strictEqual(fa.calls[1].body.model, 'claude-opus-5-5', 'never another model');
  assert.strictEqual(fa.calls[1].headers['x-api-key'], 'k1');
  assert.strictEqual(fa.calls[1].body.max_tokens, 9000);
  assert.deepStrictEqual([bill.in, bill.out, bill.estimated], [3000, 600, false]);
  assert.ok(Math.abs(bill.rupees - S.rupees('claude-opus-5-5', 3000, 0, 600)) < 1e-9);
  // OpenAI (responses API)
  const fo = fakeFetch({ lines: [{ type: 'response.output_text.delta', delta: '{"say":' }, { type: 'response.output_text.delta', delta: '"హలో"}' },
    { type: 'response.completed', response: { usage: { input_tokens: 1200, input_tokens_details: { cached_tokens: 200 }, output_tokens: 40 } } }] });
  got = '';
  const b2 = await S.stream(fo, { provider: 'openai', model: 'gpt-6-sol', key: 'k2' }, 'SYS', 'USER', 1200, (t) => { got += t; });
  assert.strictEqual(got, '{"say":"హలో"}');
  assert.deepStrictEqual([b2.in, b2.cached, b2.out], [1000, 200, 40]);
  assert.strictEqual(fo.calls[0].url, 'https://api.openai.com/v1/responses');
  assert.strictEqual(fo.calls[0].headers.Authorization, 'Bearer k2');
  assert.strictEqual(fo.calls[0].body.store, false);
  // Gemini (thinking parts are not words)
  const fg = fakeFetch({ lines: [{ candidates: [{ content: { parts: [{ text: 'hmm', thought: true }] } }] }, { candidates: [{ content: { parts: [{ text: '{"say":"ok"}' }] } }], usageMetadata: { promptTokenCount: 900, candidatesTokenCount: 30, thoughtsTokenCount: 20 } }] });
  got = '';
  const b3 = await S.stream(fg, { provider: 'gemini', model: 'gemini-3-flash-preview', key: 'k3' }, 'SYS', 'USER', 600, (t) => { got += t; });
  assert.strictEqual(got, '{"say":"ok"}');
  assert.deepStrictEqual([b3.in, b3.out], [900, 50]);
  assert.match(fg.calls[0].url, /gemini-3-flash-preview:streamGenerateContent\?alt=sse$/);
  assert.strictEqual(fg.calls[0].headers['x-goog-api-key'], 'k3');
  assert.deepStrictEqual(fg.calls[0].body.generationConfig, { maxOutputTokens: 600, thinkingConfig: { thinkingLevel: 'low' } });
});

test('a refused key, a stop part-way (what was used still costs) — said plainly', async () => {
  const f401 = fakeFetch({ status: 401, msg: 'invalid x-api-key' });
  await assert.rejects(S.stream(f401, { provider: 'anthropic', model: 'claude-opus-5-5', key: 'bad' }, 'S', 'U', 100, () => {}), (e) => {
    assert.match(S.why(e, 'anthropic'), /API key పనిచేయలేదు \(401\)/);
    assert.strictEqual(e.bill.rupees, 0);
    return true;
  });
  const fq = fakeFetch({ status: 400, msg: 'Your credit balance is too low' });
  await assert.rejects(S.stream(fq, { provider: 'anthropic', model: 'claude-opus-5-5', key: 'k' }, 'S', 'U', 100, () => {}), (e) => /బ్యాలెన్స్ అయిపోయింది/.test(S.why(e, 'anthropic')));
  const fs2 = fakeFetch({ slow: 30, lines: anthropicLines('x'.repeat(400), 500, 0) });
  const ctl = new AbortController();
  let n = 0;
  await assert.rejects(S.stream(fs2, { provider: 'anthropic', model: 'claude-opus-5-5', key: 'k' }, 'S', 'U', 100, () => { if (++n === 3) ctl.abort(); }, ctl.signal), (e) => {
    assert.ok(e.stopped, 'stopped');
    assert.strictEqual(S.why(e, 'anthropic'), 'ఆపేశాను');
    assert.ok(e.bill.estimated && e.bill.in === 500 && e.bill.out > 0 && e.bill.rupees > 0, 'what came is counted');
    return true;
  });
});

// ------------------------------------------------------------ the shared monthly limit

function mkMoney(over) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'jmoney-'));
  const w = { sent: [], now: Date.UTC(2026, 11, 2, 7, 0, 0), paired: true, ids: 0, emitted: 0 };
  w.m = new Money({ dir, fs: fs.promises, log: quiet, now: () => w.now, paired: () => w.paired, newId: () => (++w.ids).toString(16).padStart(16, '0'),
    send: async (k, f) => { w.sent.push({ k, f: JSON.parse(JSON.stringify(f)) }); return true; }, emit: () => { w.emitted++; }, ...(over || {}) });
  w.dir = dir;
  return w;
}

test('money: no paid job until the phone has told its limit; then one month for both, the limit kept even while the phone is away', async () => {
  const w = mkMoney();
  await w.m.init();
  w.paired = false;
  assert.match(w.m.blocked(), /ముందు ఫోన్ జత/);
  w.paired = true;
  assert.match(w.m.blocked(), /నెల హద్దు ఇంకా రాలేదు/);
  await new Promise((r) => setTimeout(r, 10));
  assert.deepStrictEqual(w.sent.map((x) => [x.k, x.f.items.length]), [['spend', 0]], 'asked the phone for its month');
  assert.match(w.m.blocked(), /రాలేదు/);
  await new Promise((r) => setTimeout(r, 10));
  assert.strictEqual(w.sent.length, 1, 'asked at most every 10 minutes');
  const month = monthOf(w.now);
  await w.m.onMoney({ month, spent: 120.5, limit: 150, lap: 0, at: w.now, done: [], models: { workshop: 'claude-opus-5-5', pcb: '', lab: 'gemini-3-flash-preview', game: '' } });
  assert.strictEqual(w.m.blocked(), null);
  assert.strictEqual(w.m.line(), 'ఈ నెల ₹121 / హద్దు ₹150');
  const it = await w.m.record('p', 18.25, true, '🔌 కొత్త బోర్డ్: అలారం');
  assert.ok(it && it.inr === 18.25);
  await new Promise((r) => setTimeout(r, 20));
  const sp = w.sent.filter((x) => x.f.items.length);
  assert.strictEqual(sp.length, 1);
  assert.deepStrictEqual(Object.keys(sp[0].f.items[0]).sort(), ['at', 'inr', 'one', 'sid', 'st', 'what']);
  let v = w.m.view();
  assert.strictEqual(Math.round(v.total * 100), 13875, 'the phone\'s 120.50 + the laptop\'s 18.25 not taken yet');
  await w.m.record('c', 12, false, '⚡ మార్పు');
  assert.match(w.m.blocked(), /హద్దు ₹150 అయిపోయింది \(ఫోన్ \+ ల్యాప్‌టాప్ కలిపి ₹151\)/);
  // the phone took both: its total now has them; nothing counted twice
  await w.m.onMoney({ month, spent: 150.75, limit: 200, lap: 30.25, at: w.now + 1000, done: w.m.items.map((x) => x.sid) });
  v = w.m.view();
  assert.strictEqual(v.total, 150.75);
  assert.strictEqual(w.m.blocked(), null, 'he raised the limit on the phone');
  // an older answer read late changes nothing
  await w.m.onMoney({ month, spent: 1, limit: 1, at: w.now - 5000, done: [] });
  assert.strictEqual(w.m.view().limit, 200);
  // a new month: the laptop's own jobs of last month no longer count; the limit stays
  w.now = Date.UTC(2027, 0, 1, 7, 0, 0);
  assert.deepStrictEqual([w.m.view().total, w.m.view().limit], [0, 200]);
  // kept on disk
  const w2 = mkMoney({ dir: w.dir });
  await w2.m.init();
  assert.strictEqual(w2.m.items.length, 2);
  assert.strictEqual(w2.m.phone.limit, 200);
});

test('money: a job not taken goes again when the phone shows up (after 2 min) or after 6 h — never more often', async () => {
  const w = mkMoney();
  await w.m.init();
  await w.m.onMoney({ month: monthOf(w.now), spent: 0, limit: 300, at: w.now, done: [] });
  await w.m.record('p', 2, false, 'x');
  await new Promise((r) => setTimeout(r, 20));
  assert.strictEqual(w.sent.length, 1);
  assert.strictEqual(await w.m.onPhoneSeen(), 0, 'just sent');
  w.now += 3 * 60e3;
  assert.strictEqual(await w.m.onPhoneSeen(), 1);
  assert.strictEqual(await w.m.flush(), 0);
  w.now += 6 * 3600e3 + 1;
  assert.strictEqual(await w.m.flush(), 1);
  assert.strictEqual(await w.m.record('p', 0, false, 'nothing used'), null, 'a ₹0 failure is not sent');
});

// ------------------------------------------------------------ the PCB / lab jobs

function mkJobs(fetchFn, settings) {
  const w = mkMoney();
  const keys = { anthropic: 'sk-ant-test', gemini: '', openai: 'sk-oa' };
  w.j = new StudioJobs({ settings: () => settings, key: async (p) => keys[p], fetch: fetchFn, money: w.m, log: quiet, now: () => w.now,
    listModels: async (p) => (p === 'anthropic' ? ['claude-opus-5-5', 'claude-haiku-5-5', 'gpt-trick'] : p === 'openai' ? ['gpt-6-sol', 'gpt-6-luna'] : []) });
  return w;
}

test('PCB: the cost line, his tap, the board back to the page, its cost counted in the shared month', async () => {
  const f = fakeFetch({ lines: anthropicLines(BOARD_ANSWER, 3300, 700) });
  const w = mkJobs(f, { studio: { workshop: 'claude-opus-5-5', pcb: '', lab: '' } });
  await w.m.init();
  let q = await w.j.quote('pcb', 'new', 'బ్యాటరీ అలారం', 0);
  assert.strictEqual(q.ok, false);
  assert.match(q.why, /నెల హద్దు ఇంకా రాలేదు/, 'not before the phone told its limit');
  assert.strictEqual(q.model, 'OPUS 5.5');
  assert.match(q.money, /^₹/);
  await w.m.onMoney({ month: monthOf(w.now), spent: 10, limit: 300, at: w.now, done: [] });
  q = await w.j.quote('pcb', 'new', 'బ్యాటరీ అలారం', 0);
  assert.deepStrictEqual([q.ok, q.month], [true, 'ఈ నెల ₹10 / హద్దు ₹300']);
  const photo = await w.j.quote('pcb', 'solder', '', 500);
  assert.strictEqual(photo.ok, false);
  assert.match(photo.why, /ఫోన్ కెమెరాతోనే/);
  const evs = [];
  assert.strictEqual(await w.j.pcb(7, 'new', 'బ్యాటరీ అలారం', null, (m) => evs.push(m)), true);
  assert.deepStrictEqual(evs.map((m) => m.t).filter((t) => t !== 'aiprog'), ['aistart', 'aidone']);
  const done = evs[evs.length - 1];
  assert.ok(done.ok && done.ans.parts.length === 2 && done.model === 'OPUS 5.5' && /^₹/.test(done.cost));
  assert.strictEqual(f.calls[0].body.system, S.PROMPTS.pcb.SYSTEM, 'the phone\'s own brief');
  assert.strictEqual(f.calls[0].body.messages[0].content, 'Make this board: బ్యాటరీ అలారం');
  assert.strictEqual(f.calls[0].body.max_tokens, 9000);
  const it = w.m.items[0];
  assert.deepStrictEqual([it.st, it.one], ['p', true]);
  assert.ok(Math.abs(it.inr - S.rupees('claude-opus-5-5', 3300, 0, 700)) < 1e-3);
  // a review: its own brief and cap; not "a board made"
  const evs2 = [];
  const f2 = fakeFetch({ lines: anthropicLines('{"score":8,"say":"బాగుంది","items":[]}', 1000, 90) });
  w.j.d.fetch = f2;
  await w.j.pcb(7, 'review', '', '{"parts":[]}', (m) => evs2.push(m));
  assert.strictEqual(f2.calls[0].body.system, S.PROMPTS.pcb.REVIEW_SYSTEM);
  assert.strictEqual(f2.calls[0].body.max_tokens, 2600);
  assert.strictEqual(w.m.items[1].one, false);
  // photo jobs, an empty idea, a busy window
  const evs3 = [];
  await w.j.pcb(8, 'scan', '', null, (m) => evs3.push(m));
  assert.match(evs3[0].fail, /ఫోన్ కెమెరాతోనే/);
  assert.strictEqual(await w.j.pcb(8, 'new', '  ', null, () => {}), false);
});

test('PCB: a refusal and a failure are said plainly; a stopped job still costs what it used', async () => {
  const f = fakeFetch({ lines: anthropicLines('{"refuse":"230V మెయిన్స్ బోర్డ్ చేయను"}', 3000, 30) });
  const w = mkJobs(f, { studio: { workshop: '', pcb: 'claude-opus-5-5' } });
  await w.m.init();
  await w.m.onMoney({ month: monthOf(w.now), spent: 0, limit: 300, at: w.now, done: [] });
  const evs = [];
  await w.j.pcb(1, 'new', '230V ఫ్యాన్ రెగ్యులేటర్', null, (m) => evs.push(m));
  assert.deepStrictEqual([evs.at(-1).ok, evs.at(-1).refuse], [false, '230V మెయిన్స్ బోర్డ్ చేయను']);
  assert.ok(w.m.items[0].inr > 0 && !w.m.items[0].one, 'a refusal still cost its tokens');
  w.j.d.fetch = fakeFetch({ status: 429, msg: 'rate limited' });
  const e2 = [];
  await w.j.pcb(1, 'new', 'LED', null, (m) => e2.push(m));
  assert.match(e2.at(-1).fail, /Anthropic \(Claude\) లిమిట్ దాటింది \(429\)/);
  w.j.d.fetch = fakeFetch({ slow: 40, lines: anthropicLines('y'.repeat(800), 2000, 0) });
  const e3 = [];
  const p = w.j.pcb(1, 'new', 'LED', null, (m) => e3.push(m));
  await new Promise((r) => setTimeout(r, 120));
  assert.ok(w.j.busy(1));
  const e4 = [];
  await w.j.pcb(1, 'new', 'another', null, (m) => e4.push(m));
  assert.match(e4[0].fail, /ఇంకా నడుస్తోంది/, 'one job at a time per window');
  assert.strictEqual(w.j.stop(1), true);
  await p;
  assert.ok(e3.at(-1).stopped && /ఆపేశాను/.test(e3.at(-1).fail));
  assert.ok(w.m.items.at(-1).inr > 0, 'what it used is counted');
  assert.strictEqual(w.j.busy(1), false);
});

test('lab: a new circuit, then a change to the board on the screen; the 🔁 list is his keys only, cheapest first', async () => {
  const newAns = JSON.stringify({ title: 'ఇన్వర్టర్ ఇల్లు', say: 'రెడీ', board: { parts: [{ id: 'b1', type: 'battery' }, { id: 'l1', type: 'bulb' }], wires: [] } });
  const f = fakeFetch({ lines: anthropicLines(newAns, 2500, 400) });
  const w = mkJobs(f, { studio: { workshop: '', pcb: '', lab: 'claude-opus-5-5' } });
  await w.m.init();
  await w.m.onMoney({ month: monthOf(w.now), spent: 0, limit: 300, at: w.now, done: [] });
  const q = await w.j.labQuote('ఇన్వర్టర్, 4 బల్బులు', { parts: [] });
  assert.ok(q.ok && /^₹/.test(q.money));
  const evs = [];
  await w.j.lab(3, 'ఇన్వర్టర్, 4 బల్బులు', { parts: [], wires: [] }, (m) => evs.push(m));
  const d = evs.at(-1);
  assert.ok(d.ok && !d.change && d.board.parts.length === 2 && d.title === 'ఇన్వర్టర్ ఇల్లు');
  assert.strictEqual(f.calls[0].body.system, S.PROMPTS.lab.SYSTEM);
  assert.strictEqual(f.calls[0].body.messages[0].content, 'Make this circuit: ఇన్వర్టర్, 4 బల్బులు\n(Anil is at his laptop now: in "say" call him Anil, not Sir.)');
  assert.deepStrictEqual([w.m.items[0].st, w.m.items[0].one], ['c', true]);
  const board = { title: 'ఇల్లు', parts: [{ id: 'b1', type: 'battery' }], wires: [], state: { secret: 1 } };
  const f2 = fakeFetch({ lines: anthropicLines('{"say":"ఫ్యాన్ పెట్టాను","board":{"parts":[{"id":"b1","type":"battery"},{"id":"f1","type":"fan"}],"wires":[]}}', 2600, 200) });
  w.j.d.fetch = f2;
  const e2 = [];
  await w.j.lab(3, 'ఇంకో ఫ్యాన్ పెట్టు', board, (m) => e2.push(m));
  assert.ok(e2.at(-1).ok && e2.at(-1).change && e2.at(-1).board.parts.length === 2);
  const msg = f2.calls[0].body.messages[0].content;
  assert.ok(msg.startsWith('The board on the screen now:\n{"title":"ఇల్లు","parts"') && !msg.includes('secret'), 'only title, parts, wires go');
  assert.strictEqual(w.m.items[1].one, false);
  // the list: only his keys' companies, a name that would go elsewhere left out, cheapest first, his phone's pick shown
  await w.m.onMoney({ month: monthOf(w.now), spent: 0, limit: 300, at: w.now + 1, done: [], models: { workshop: 'claude-haiku-5-5', lab: '' } });
  const L = await w.j.models('lab', 'new', '', 0);
  assert.deepStrictEqual(L.list.map((x) => x.id), ['claude-haiku-5-5', 'gpt-6-luna', 'gpt-6-sol', 'claude-opus-5-5']);
  assert.ok(!L.list.some((x) => x.id === 'gpt-trick'));
  assert.strictEqual(L.cur, 'claude-opus-5-5');
  assert.strictEqual(L.phone, 'claude-haiku-5-5');
  assert.ok(L.notes.some((n) => /Gemini/.test(n)), 'no Gemini key: said, not hidden');
});
