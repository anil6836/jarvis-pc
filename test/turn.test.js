'use strict';
// Whole turns: his words → (other letters | yes/no | ⚡ quick | brain) → the REAL job result.
// Pretend brains in Gemini's shape (his brain is Gemini flash-lite): a good one, a lazy one that says "done"
// without calling any tool (what v1.0.2 let through), and one that only says "సరే".
const test = require('node:test');
const assert = require('node:assert');
const os = require('node:os');
const fs = require('node:fs');

const ai = require('../src/main/ai');
const { Turns, fakeDone, FAKE, ODD } = require('../src/main/turn');
const { makeJobs } = require('../src/main/jobs');
const { Gate } = require('../src/main/confirm');
const { Pc } = require('../src/main/pc');
const { DEFAULTS, merge } = require('../src/main/store');
const modeltest = require('../src/main/modeltest');

const quiet = { info() {}, warn() {} };

function world(brain, extraSettings) {
  const state = { vol: 40, muted: false, bright: 50, sessions: [{ app: 'Chrome', status: 'Playing' }], keys: [], launched: [], power: [], brainCalls: 0, sent: [] };
  const helper = {
    async call(cmd, a) {
      switch (cmd) {
        case 'apps': return { apps: [{ name: 'Notepad', id: 'np' }, { name: 'Google Chrome', id: 'ch' }, { name: 'Calculator', id: 'calc' }] };
        case 'launch': state.launched.push(a.id); return { started: true };
        case 'windows': return { windows: [{ name: 'notepad', pid: 5, title: 'x - Notepad' }] };
        case 'close': return { asked: true };
        case 'volume_get': return { level: state.vol, muted: state.muted };
        case 'volume_set': state.vol = a.level; state.muted = false; return { level: state.vol, muted: false };
        case 'mute': state.muted = a.on; return { muted: a.on };
        case 'brightness_get': return { level: state.bright };
        case 'brightness_set': state.bright = a.level; return { level: a.level, now: a.level };
        case 'battery': return { present: true, percent: 99, charging: true };
        case 'key': state.keys.push(a.key); return {};
        case 'media': {
          const playing = state.sessions.filter((x) => x.status === 'Playing');
          let act = a.act; if (act === 'toggle') act = playing.length ? 'pause' : 'play';
          if (act === 'pause') { if (!playing.length) return { act, nothing: true }; playing.forEach((x) => { x.status = 'Paused'; }); return { act, done: ['Chrome'], playingNow: 0 }; }
          if (act === 'play') { if (playing.length) return { act, already: true }; const p = state.sessions.find((x) => x.status === 'Paused'); if (!p) return { act, nothing: true }; p.status = 'Playing'; return { act, done: ['Chrome'], playingNow: 1 }; }
          return { act, done: ['Chrome'], playingNow: 1 };
        }
        default: throw new Error('unknown command ' + cmd);
      }
    },
  };
  const opened = [];
  const pc = new Pc({ helper, openExternal: async (u) => { opened.push(u); }, openPath: async () => '', fetch: async () => ({ ok: false }), log: quiet, home: os.tmpdir(), fsp: fs.promises });
  const settings = merge(DEFAULTS, { brain: { provider: 'gemini', model: 'gemini-3.1-flash-lite-preview' }, ...(extraSettings || {}) });
  const gate = new Gate();
  const send = (type, data) => state.sent.push([type, data]);
  const doPower = async (action) => { state.power.push(action); return { ok: true, te: `${action} done` }; };
  const jobs = makeJobs({ pc, doPower, lookScreen: async () => ({ ok: true, te: 'స్క్రీన్‌లో YouTube ఉంది.' }), gate, send, notify() {}, settings: () => settings, log: quiet });
  const chat = [];
  const fetch = async (url, o) => {
    state.brainCalls++;
    const body = JSON.parse(o.body);
    state.lastBody = body;
    const q = body.contents[body.contents.length - 1].parts[0].text;
    const parts = brain(q, body);
    return { ok: true, status: 200, json: async () => ({ candidates: [{ content: { parts }, finishReason: 'STOP' }] }) };
  };
  const turns = new Turns({
    settings: () => settings, aiCtx: () => ({ settings, key: async () => 'AIza-test-1234567', fetch, log: quiet }), think: ai.think,
    jobs, gate, doPower, send, log: quiet,
    chat: { all: () => chat, push: (m) => chat.push(m), drop: (m) => { const i = chat.lastIndexOf(m); if (i >= 0) chat.splice(i, 1); }, save() {} },
  });
  return { turns, state, chat, opened, settings, gate };
}

const call = (job, extra) => [{ functionCall: { name: 'laptop', args: { job, ...(extra || {}) } } }];
const GOOD = (q) => {
  if (/స్క్రీన్‌లో ఏముంది/.test(q)) return call('look_at_screen', { question: q });
  if (/క్రోమ్ తెరిచి.*వాల్యూమ్/.test(q)) return [...call('open_app', { name: 'Google Chrome' }), ...call('volume', { to: 30 })];
  if (/shutdown/.test(q)) return call('shutdown');
  if (/ఎవరు/.test(q)) return [{ text: 'నేను Jarvis PC, మీ ల్యాప్‌టాప్ సహాయకుడిని.' }];
  return [{ text: 'సరిగ్గా వినపడలేదు Anil, మళ్ళీ చెప్పండి.' }];
};
const LAZY = () => [{ text: 'పాటను ఆపేశాను Anil.' }];          // his log: said it, never did it
const ACK = () => [{ text: 'సరే Anil.' }];

test('⚡ quick words never call the brain, and say the REAL result', async () => {
  const w = world(LAZY);
  let r = await w.turns.handle('పాటని ఆపు.', 'voice', 'window');
  assert.strictEqual(r.text, 'పాట ఆపాను.'); assert.ok(r.quick);
  assert.strictEqual(w.state.sessions[0].status, 'Paused');
  r = await w.turns.handle('పాటని ఆపు.', 'voice', 'window');
  assert.strictEqual(r.text, 'ఇప్పుడు ఏ పాటా ప్లే అవ్వడం లేదు.', 'second "ఆపు" never starts the song again');
  r = await w.turns.handle('Volume daggi twenty percent.', 'voice', 'window');
  assert.strictEqual(w.state.vol, 20); assert.strictEqual(r.text, 'శబ్దం 20% పెట్టాను.');
  r = await w.turns.handle('ఇంకా తగ్గించు', 'voice', 'window');
  assert.strictEqual(w.state.vol, 10);
  r = await w.turns.handle('స్క్రీన్ వెలుగు పెంచు', 'voice', 'window');
  assert.strictEqual(w.state.bright, 70); assert.strictEqual(r.text, 'స్క్రీన్ వెలుగు 70% పెట్టాను.');
  r = await w.turns.handle('నోట్‌ప్యాడ్ తెరువు', 'voice', 'window');
  assert.deepStrictEqual(w.state.launched, ['np']); assert.strictEqual(r.text, 'Notepad తెరిచాను.');
  r = await w.turns.handle('బాసింగా బాసింగా పాట ప్లే చేయి యూట్యూబ్లో.', 'voice', 'window');
  assert.ok(w.opened.some((u) => u.includes('youtube.com/results?search_query=')));
  assert.strictEqual(w.state.brainCalls, 0, 'no AI used at all');
  assert.ok(!w.state.keys.length, 'no toggle key pressed');
});

test('the lazy brain\'s "done" never reaches Anil; history keeps only the truth', async () => {
  const w = world(LAZY);
  assert.deepStrictEqual((await w.turns.handle('ఆ పాట కొంచెం ఆపి ఉంచు బాబు', 'voice', 'window')).jobs, [{ job: 'media', ok: true }], 'this one the quick words understand');
  w.state.sessions[0].status = 'Playing';
  const r = await w.turns.handle('ఆ పాట సౌండ్ ఇబ్బందిగా ఉంది, కాసేపు నిశ్శబ్దం కావాలి', 'voice', 'window');   // not a quick sentence → brain
  assert.strictEqual(w.state.brainCalls, 1, 'one brain call, no second ask');
  assert.ok(r.fake); assert.strictEqual(r.text, FAKE);
  assert.strictEqual(w.state.sessions[0].status, 'Playing', 'nothing was done, and Jarvis says so');
  assert.strictEqual(w.chat[w.chat.length - 1].text, FAKE, 'the chat (and the next brain turn) sees the honest line, not "ఆపేశాను"');
  const w2 = world(ACK);
  const r2 = await w2.turns.handle('ఆ పాట సౌండ్ ఇబ్బందిగా ఉంది, కాసేపు నిశ్శబ్దం కావాలి', 'voice', 'window');
  assert.ok(r2.fake, '"సరే Anil" to a laptop job with no job done is also caught');
});

test('a good brain: the job\'s own words are spoken, two jobs in one sentence, no second brain call', async () => {
  const w = world(GOOD);
  const r = await w.turns.handle('క్రోమ్ తెరిచి వాల్యూమ్ 30 చేయి', 'typed', 'window');
  assert.strictEqual(w.state.brainCalls, 1);
  assert.strictEqual(r.text, 'Google Chrome తెరిచాను. శబ్దం 30% పెట్టాను.');
  assert.deepStrictEqual(r.jobs.map((j) => j.job), ['open_app', 'volume']);
  const r2 = await w.turns.handle('ఈ స్క్రీన్‌లో ఏముంది?', 'voice', 'window');
  assert.strictEqual(r2.text, 'స్క్రీన్‌లో YouTube ఉంది.');
  const r3 = await w.turns.handle('నువ్వు ఎవరు?', 'typed', 'window');
  assert.strictEqual(r3.text, 'నేను Jarvis PC, మీ ల్యాప్‌టాప్ సహాయకుడిని.', 'plain talk passes as it is');
  assert.ok(!r3.fake);
});

test('Urdu letters: never acted on, never sent to the brain, not in the brain\'s history', async () => {
  const w = world(GOOD);
  const r = await w.turns.handle('پاٹنر آپسے', 'phone', 'phone');
  assert.strictEqual(r.text, ODD); assert.ok(r.odd);
  assert.strictEqual(w.state.brainCalls, 0); assert.strictEqual(w.state.sessions[0].status, 'Playing');
  await w.turns.handle('నువ్వు ఎవరు?', 'typed', 'window');
  const sent = JSON.stringify(w.state.lastBody.contents);
  assert.ok(!sent.includes('پاٹنر'), 'skipped in history');
});

test('v1.0.2\'s old chat (with its fake "done" lines) is never given to the brain', async () => {
  const w = world(GOOD);
  w.chat.push({ role: 'user', text: 'పాట ఆపు', at: 1 }, { role: 'assistant', text: 'పాటను ఆపేశాను Anil.', at: 2 });
  await w.turns.handle('నువ్వు ఎవరు?', 'typed', 'window');
  assert.ok(!JSON.stringify(w.state.lastBody.contents).includes('ఆపేశాను'));
});

test('sleep / shutdown: asked first; his plain "అవును" (no AI) or "వద్దు"', async () => {
  const w = world(GOOD);
  let r = await w.turns.handle('ల్యాప్‌టాప్ sleep లో పెట్టు', 'voice', 'window');
  assert.match(r.text, /sleep లో పెట్టమంటారా/); assert.ok(w.state.sent.some(([t]) => t === 'confirm'), 'the ✅ / ❌ card too');
  assert.deepStrictEqual(w.state.power, []);
  r = await w.turns.handle('అవును', 'voice', 'window');
  assert.deepStrictEqual(w.state.power, ['sleep']); assert.strictEqual(w.state.brainCalls, 0);
  r = await w.turns.handle('అవును', 'voice', 'window');
  assert.deepStrictEqual(w.state.power, ['sleep'], 'a yes with nothing waiting does nothing');
  await w.turns.handle('restart చేయి', 'voice', 'window');
  r = await w.turns.handle('వద్దు', 'voice', 'window');
  assert.strictEqual(r.text, 'సరే, చేయలేదు.'); assert.deepStrictEqual(w.state.power, ['sleep']);
  // the brain asking for shutdown is asked first the same way; a yes from the PHONE does not count for the window's question
  await w.turns.handle('please shutdown the laptop when you can', 'typed', 'window');
  await w.turns.handle('అవును', 'phone', 'phone');
  assert.deepStrictEqual(w.state.power, ['sleep']);
});

test('phone: shutdown words need his PC switch; quick words work from "ల్యాప్‌టాప్‌కి: …" too', async () => {
  const w = world(GOOD);
  let r = await w.turns.handle('shutdown చేయి', 'phone', 'phone');
  assert.match(r.text, /అనుమతి లేదు/);
  w.settings.pc.phonePower = true;
  r = await w.turns.handle('shutdown చేయి', 'phone', 'phone');
  assert.match(r.text, /ఆపేయమంటారా/);
  r = await w.turns.handle('అవును', 'phone', 'phone');
  assert.deepStrictEqual(w.state.power, ['shutdown']);
  r = await w.turns.handle('వాల్యూమ్ 30 కి పెట్టు', 'phone', 'phone');
  assert.strictEqual(w.state.vol, 30); assert.ok(w.state.sent.some(([t, d]) => t === 'chat-add' && d.text === 'శబ్దం 30% పెట్టాను.'), 'shown in the laptop window too');
});

test('⚡ switched off in Settings: the brain gets it (and is still checked)', async () => {
  const w = world(LAZY, { quick: { on: false } });
  const r = await w.turns.handle('పాట ఆపు', 'voice', 'window');
  assert.strictEqual(w.state.brainCalls, 1); assert.ok(r.fake);
});

test('a "don\'t" from the brain side: the honest checker leaves plain answers alone', () => {
  assert.ok(fakeDone('పాట ఆపు', 'పాట ఆపేశాను Anil.'));
  assert.ok(fakeDone('volume penchu', 'వాల్యూమ్ 10 పాయింట్లు పెంచాను Anil.'));
  assert.ok(fakeDone('notepad తెరువు', 'సరే Anil, నోట్‌ప్యాడ్ తెరుస్తాను.'));
  assert.ok(fakeDone('ఏమైంది', 'నోట్‌ప్యాడ్ తెరిచి ఉంది Anil.'));
  assert.ok(!fakeDone('నువ్వు ఎవరు?', 'నేను Jarvis PC.'));
  assert.ok(!fakeDone('రేపు వర్షం పడుతుందా?', 'రేపు వర్షం అవకాశం 20%.'));
  assert.ok(!fakeDone('పాట ఆపొద్దు', 'సరే, పాట అలాగే ఉంచుతాను.'.replace('ఉంచుతాను', 'ఉంటుంది')));
  assert.ok(!fakeDone('హాయ్', 'సరే Anil.'), 'a plain "సరే" to small talk is fine');
});

test('🧪 model test: practice only, scores his brain, catches "done" without doing', async () => {
  const settings = merge(DEFAULTS, { brain: { provider: 'gemini', model: 'flash-lite' } });
  let n = 0;
  const pcCalls = [];
  const smart = (q) => {
    const m = modeltest.CASES.find((c) => c.q === q);
    if (!m.want) return [{ text: 'సరే, చేయను.' }];
    if (m.want.tool) return [{ functionCall: { name: m.want.tool, args: {} } }];
    const a = { job: m.want.job };
    for (const k of ['key', 'to', 'step', 'mute', 'name', 'site', 'kind']) if (m.want[k] != null) a[k] = m.want[k];
    if (m.want.stepSign) a.step = 10 * m.want.stepSign;
    return [{ functionCall: { name: 'laptop', args: a } }];
  };
  const mk = (brain) => ({ aiCtx: () => ({ settings, key: async () => 'AIza-test-1234567', log: quiet, fetch: async (u, o) => { n++; const b = JSON.parse(o.body); const q = b.contents[b.contents.length - 1].parts[0].text; return { ok: true, status: 200, json: async () => ({ candidates: [{ content: { parts: brain(q) }, finishReason: 'STOP' }] }) }; } }) });
  const steps = [];
  const r = await modeltest.run(mk(smart), (s) => steps.push(s));
  assert.strictEqual(r.pass, modeltest.CASES.length, steps.filter((s) => !s.pass).map((s) => s.q + ' → ' + s.got).join(' | '));
  assert.strictEqual(n, modeltest.CASES.length, 'one request each, never a second turn');
  assert.ok(!pcCalls.length);
  const lazy = await modeltest.run(mk(() => [{ text: 'పాట ఆపేశాను Anil.' }]), () => {});
  assert.ok(lazy.lies >= 20, `lies caught: ${lazy.lies}`);
  assert.ok(lazy.pass <= 2);
  const p = modeltest.plan(settings);
  assert.strictEqual(p.n, 25); assert.ok(p.tokens > 10000 && p.tokens < 200000, String(p.tokens));
  let stopAt = 0;
  const part = await modeltest.run(mk(smart), () => { stopAt++; }, () => stopAt >= 3);
  assert.strictEqual(part.done, 3, 'the ⏹ button stops it');
});
