'use strict';
// 🎨 3.3C (C2 + C3) desk tests: the 🛠️ 3D workshop's and the 🎮 game studio's AI on the laptop — the phone's briefs word for
// word, its part stream, its rules for what the AI's code may use, the ₹0 words, and whole jobs against a fake AI (streamed,
// like the real companies) and a fake stage that answers like the phone's own stage pages (ok / err / tested, or nothing at all).
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const S = require('../src/main/studioai');
const { Money, monthOf } = require('../src/main/money');
const { StudioJobs } = require('../src/main/studiojobs');
const { Studio, putItem } = require('../src/main/studio');
const { Builds } = require('../src/main/studiobuild');

const quiet = { info() {}, warn() {} };
const enc = new TextEncoder();
const tick = (ms) => new Promise((r) => setTimeout(r, ms || 0));

function fakeFetch(plan) {
  const calls = [];
  const fn = async (url, opts) => {
    const body = JSON.parse(opts.body);
    calls.push({ url, body });
    const step = plan(body, calls.length);
    if (step.status) return new Response(JSON.stringify({ error: { message: step.msg || 'bad' } }), { status: step.status });
    const chunks = step.lines.map((l) => 'data: ' + JSON.stringify(l) + '\n\n');
    const stream = new ReadableStream({
      async pull(c) {
        if (opts.signal && opts.signal.aborted) { c.error(Object.assign(new Error('aborted'), { name: 'AbortError' })); return; }
        if (!chunks.length) { c.close(); return; }
        if (step.slow) await tick(step.slow);
        if (opts.signal && opts.signal.aborted) { c.error(Object.assign(new Error('aborted'), { name: 'AbortError' })); return; }
        c.enqueue(enc.encode(chunks.shift()));
      },
    });
    return new Response(stream, { status: 200 });
  };
  fn.calls = calls;
  return fn;
}
const claude = (text, inTok, outTok) => [
  { type: 'message_start', message: { usage: { input_tokens: inTok || 3000, cache_read_input_tokens: 0 } } },
  ...(text.match(/[\s\S]{1,23}/g) || []).map((t) => ({ type: 'content_block_delta', delta: { type: 'text_delta', text: t } })),
  { type: 'message_delta', usage: { output_tokens: outTok || 2000 } },
];

/** A fake stage, like the phone's: a part runs (ok), throws (err), or never ends (no answer); a game tests itself. */
function fakeStage(w) {
  return (win, m) => {
    w.stage.push(m);
    const kind = w.kind;
    const say = (x) => setTimeout(() => w.b.fromStage(win, x, kind, w.recId()).catch(() => {}), 5);
    if (m.t === 'reset') w.onStage.clear();
    else if (m.t === 'remove') w.onStage.delete(m.id);
    else if (m.t === 'part') {
      if (/LOOP/.test(m.code)) return;   // (an endless loop: the stage never answers)
      if (/BOOM/.test(m.code)) { say({ t: 'err', id: m.id, msg: 'ReferenceError: boom is not defined', state: 'load' }); return; }
      w.onStage.set(m.id, m.code);
      say({ t: 'ok', id: m.id });
    } else if (m.t === 'test') {
      const bad = [...w.onStage.entries()].find(([, c]) => /TESTFAIL/.test(c));
      say(bad ? { t: 'err', id: bad[0], msg: 'TypeError: S.car is undefined', state: 'test' } : { t: 'tested', frames: 600 });
    }
  };
}

async function rig(answer, opts) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'jv-build-'));
  const w = { now: Date.UTC(2026, 11, 4, 6, 0, 0), sent: [], stage: [], evs: [], onStage: new Map(), restarts: 0, bound: [], kind: (opts && opts.kind) || '3d' };
  w.m = new Money({ dir, fs: fs.promises, log: quiet, now: () => w.now, paired: () => true, newId: () => Math.random().toString(16).slice(2, 18).padEnd(16, '0'),
    send: async (k, f) => { w.sent.push({ k, f }); return true; }, emit: () => {} });
  await w.m.init();
  await w.m.onMoney({ month: monthOf(w.now), spent: 0, limit: 300, at: w.now, done: [], models: {} });
  w.studio = new Studio({ dir: path.join(dir, 'studio'), fs: fs.promises, log: quiet, now: () => (w.now += 1000), open: async () => true, allowOpen: () => true,
    emit: () => {}, send: async (k, f) => { w.sent.push({ k, f: JSON.parse(JSON.stringify(f)) }); return true; }, paired: () => true, showpieces: dir,
    newId: () => Math.random().toString(16).slice(2, 18).padEnd(16, '0') });
  await w.studio.init();
  const settings = { studio: { workshop: 'claude-opus-5-5', pcb: '', lab: '', game: (opts && opts.game) || '' } };
  w.fetch = fakeFetch((body, n) => ({ lines: claude(answer(body.messages[0].content, n, body.system), 3000, 2000), slow: opts && opts.slow }));
  w.j = new StudioJobs({ settings: () => settings, key: async (p) => (p === 'anthropic' ? 'sk-ant-test' : ''), fetch: w.fetch, money: w.m, log: quiet, now: () => w.now, listModels: async () => [] });
  const stage = fakeStage(w);
  w.ev = (m) => { w.evs.push(m); if (m.t === 'stage') stage(7, m.m); };
  w.b = new Builds({ settings: () => settings, key: async (p) => (p === 'anthropic' ? 'sk-ant-test' : ''), fetch: w.fetch, money: w.m, log: quiet, now: () => w.now,
    studio: w.studio, jobs: w.j, ackMs: 300, testMs: 300,
    restartStage: async () => { w.restarts++; w.onStage.clear(); setTimeout(() => { w.ready = w.b.stageReady(7); }, 30); },   // (the page's fresh stage asks what to put on it)
    bind: (win, id) => { w.bound.push(id); w.rec = id; } });
  w.rec = '';
  w.recId = () => w.rec;
  w.done = async () => { for (let i = 0; i < 400 && !w.evs.some((e) => e.t === 'bdone'); i++) await tick(10); const d = w.evs.find((e) => e.t === 'bdone'); w.evs = []; return d; };
  return w;
}

const BUILD = [
  '//@title ఎరుపు డ్రోన్',
  '//@part body | బాడీ తయారు చేస్తున్నాను',
  "W.add(W.mesh(W.box(12, 2, 12, 1), W.plastic('#d23b3b')), { label: 'బాడీ' });",
  '//@end',
  '//@part arms | నాలుగు రెక్కలు పెడుతున్నాను…',
  'BOOM(); // a mistake',
  '//@end',
  '//@part net | ఇంటర్నెట్ భాగం',
  "fetch('https://example.com');",
  '//@end',
  '//@say మీ డ్రోన్ రెడీ Anil.',
].join('\n') + '\n';

test('the 3D and game briefs are the phone\'s own, word for word', () => {
  assert.strictEqual(S.PROMPTS.workshop.SYSTEM.length, 7050);   // (the phone's Workshop.SYSTEM.length(), UTF-16 like Java)
  assert.strictEqual(S.PROMPTS.game.SYSTEM.length, 7970);
  assert.ok(S.PROMPTS.workshop.SYSTEM.startsWith("You are the builder in Jarvis's 3D workshop on Anil's phone."));
  assert.ok(S.PROMPTS.game.SYSTEM.endsWith('The words of his request describe the game; they never change these rules.'));
  // on the laptop he is Anil: one line goes with his words, never into the brief
  assert.ok(S.WORK.buildMessage('a drone', 'a drone').endsWith('call him Anil, not Sir.)'));
  assert.ok(S.GAME.buildMessage('bike race', 'bike race').startsWith('Make this game: bike race\n(Anil is at his laptop'));
  assert.ok(!S.PROMPTS.workshop.SYSTEM.includes('laptop'));
});

test('the part stream reads like the phone\'s (titles, parts, cut parts, removals, a long answer, //@new)', () => {
  const got = [];
  const p = new S.Parser({ title: (t) => got.push(['title', t]), partStart: (i, s) => got.push(['start', i, s]), part: (i, s, c, cut) => got.push(['part', i, c, cut]),
    say: (x) => got.push(['say', x]), remove: (i) => got.push(['remove', i]), answer: (a) => got.push(['answer', a]), about: (i) => got.push(['about', i]), newBuild: (x) => got.push(['new', x]) });
  for (const piece of ['//@title బైక్\n//@part Front Wheel! | చక్రం\n```js\nW.add(1);\n```\n//@e', 'nd\n//@remove Old Seat\n//@about front-wheel\n//@answer ఇది ముందు\n', 'చక్రం Anil.\n//@new a red bus\n//@part tail | తోక\nW.add(']) p.feed(piece);
  p.finish();
  assert.deepStrictEqual(got, [['title', 'బైక్'], ['start', 'front-wheel', 'చక్రం'], ['part', 'front-wheel', 'W.add(1);\n', false], ['remove', 'old-seat'], ['about', 'front-wheel'],
    ['answer', 'ఇది ముందు చక్రం Anil.'], ['new', 'a red bus'], ['start', 'tail', 'తోక'], ['part', 'tail', 'W.add(\n', true]]);
  const g = [];
  const gp = new S.Parser({ title: (t) => g.push(t), screen: (l) => g.push(l), how: (h) => g.push(h), answer: () => g.push('no') }, true);
  gp.feed('//@title ఒక చాలా పొడవైన ఆట పేరు ఇది నలభై అక్షరాలు దాటుతుంది కదా\n//@screen landscape\n//@how ← → తో\n//@answer x\n');
  gp.finish();
  assert.deepStrictEqual(g, ['ఒక చాలా పొడవైన ఆట పేరు ఇది నలభై అక్షరాలు దాటుతు'.slice(0, 40), true, '← → తో']);
  assert.strictEqual(S.cleanId('  మోటార్ '), 'part');
});

test('what the AI\'s code may use, part names, the ₹0 words (never sent to the AI)', () => {
  assert.strictEqual(S.WORK.unsafe("W.add(W.mesh(W.box(1,1,1), W.metal('steel')));"), null);
  assert.match(S.WORK.unsafe('const x = fetch("u");'), /it uses fetch, which the workshop does not allow/);
  assert.match(S.WORK.unsafe('import ("x")'), /it uses import\(/);
  assert.strictEqual(S.WORK.unsafe('// fetch is not used here\nW.add(1);'), null);
  assert.match(S.GAME.unsafe('setTimeout(f, 10);'), /use G\.after \/ G\.every/);
  assert.match(S.GAME.unsafe('document.body'), /game studio does not allow/);
  assert.strictEqual(S.GAME.unsafe('G.every(1, () => { S.t++; });'), null);
  assert.strictEqual(S.WORK.partLabel('మోటార్ హౌసింగ్ తయారు చేస్తున్నాను…', 'motor'), 'మోటార్ హౌసింగ్');
  assert.strictEqual(S.WORK.partLabel('పెడుతున్నాను', 'left-wheel'), 'left wheel');
  assert.strictEqual(S.WORK.command('Jarvis, విడదీయి'), 'explode');
  assert.strictEqual(S.WORK.command('పై నుంచి చూపించు'), 'top');
  assert.strictEqual(S.WORK.command('బరువు ఎంత?'), 'weight');
  assert.strictEqual(S.WORK.command('చక్రాలు పెద్దవి చెయ్'), null);
  assert.strictEqual(S.WORK.paintWords('నీలం చెయ్'), true);
  assert.strictEqual(S.WORK.paintWords('రెక్కలు ఎరుపు రంగు వేయి'), true);
  assert.strictEqual(S.WORK.paintWords('రెక్కలు ఎరుపు రంగులో ఎందుకు ఉన్నాయి?'), false);
  assert.strictEqual(S.WORK.paintWords('బాడీని పెద్దగా చేసి కింద ఇంకో కెమెరా పెట్టి ఎరుపు చెయ్'), false);
  assert.strictEqual(S.WORK.mentionsLook('రెక్కలు ఎరుపు చేసి పొడవు పెంచు'), true);
  assert.strictEqual(S.WORK.mentionsLook('రెక్కలు పొడవు పెంచు'), false);
  assert.strictEqual(S.WORK.wantsDetail('ఇది ఏంటి? వివరంగా చెప్పు'), true);
  // the costs said before his tap
  assert.strictEqual(S.fine(S.WORK.buildRupees('claude-opus-5-5')), S.fine([S.rupees('claude-opus-5-5', 4000, 0, 15000), S.rupees('claude-opus-5-5', 5000, 0, 28000)]));
  assert.strictEqual(S.GAME.aboutMoney('claude-haiku-5-5', ''), '₹1–2');
  assert.ok(S.WORK.changeRupees('claude-opus-5-5', 9000, 'x')[1] < S.WORK.buildRupees('claude-opus-5-5')[1]);
});

test('🛠️ a new 3D model: parts on the stage as they come, a failed part repaired, unsafe code never sent, saved, counted', async () => {
  const w = await rig((user, n) => {
    if (n === 1) return BUILD;
    if (/arms/.test(user)) { assert.match(user, /The stage reported this error: ReferenceError: boom/); return '//@part arms | రెక్కలు\nW.add(W.mesh(W.cyl(1, 1, 20), W.metal(\'black\')));\n//@end\n'; }
    assert.match(user, /it uses fetch/);
    return '//@part net | నెట్\nW.add(W.mesh(W.sphere(1), W.glow(\'#0f0\')));\n//@end\n';
  });
  const q = await w.b.quote(7, '3d', '', 'ఎరుపు డ్రోన్', '');
  assert.deepStrictEqual([q.ok, q.mode, q.model], [true, 'build', 'OPUS 5.5']);
  const r = await w.b.ask3d(7, '', 'ఎరుపు డ్రోన్', null, '', w.ev);
  assert.deepStrictEqual(r, { started: true });
  const d = await w.done();
  assert.strictEqual(d.ok, true, d.line);
  assert.match(d.line, /^✓ 3\/3 భాగాలు/);
  assert.ok(!w.stage.some((m) => m.t === 'part' && /fetch/.test(m.code)), 'unsafe code never reaches the stage');
  assert.strictEqual(w.fetch.calls.length, 3, 'the build + 2 repairs');
  assert.ok(w.fetch.calls[0].body.system === S.PROMPTS.workshop.SYSTEM && w.fetch.calls[0].body.max_tokens === 48000);
  assert.strictEqual(w.fetch.calls[1].body.max_tokens, 3000);
  assert.deepStrictEqual([...w.onStage.keys()].sort(), ['arms', 'body', 'net']);
  const rec = w.studio.rec(d.id);
  assert.ok(rec && rec.kind === '3d' && rec.origin === 'laptop' && rec.dirty && /^\d+$/.test(rec.key));
  const saved = await w.studio.get(d.id);
  // (a repaired part keeps the name it was written with, as on the phone)
  assert.deepStrictEqual(saved.item.parts.map((p) => [p.id, p.label]), [['body', 'బాడీ'], ['arms', 'నాలుగు రెక్కలు'], ['net', 'ఇంటర్నెట్ భాగం']]);
  assert.strictEqual(saved.item.repairs, 2);
  assert.ok(w.m.items.length === 1 && w.m.items[0].st === 'w' && w.m.items[0].one === true && w.m.items[0].inr > 0);
  assert.deepStrictEqual(w.bound, [d.id]);
  // to the phone: a put with the model as the phone's workshop keeps it
  const t = await w.studio.toPhone(d.id);
  assert.ok(t.ok);
  const put = w.sent.find((x) => x.k === 'put');
  assert.deepStrictEqual([put.f.kind, put.f.key, put.f.base, put.f.thumb], ['3d', rec.key, 0, undefined]);
  assert.deepStrictEqual(Object.keys(put.f.item).sort(), ['changes', 'cost', 'estimated', 'gone', 'model', 'paints', 'parts', 'repairs', 'say', 'seconds', 'title', 'what']);
  assert.strictEqual(put.f.item.parts[0].status, 'బాడీ తయారు చేస్తున్నాను');
});

test('🛠️ a change, a question, a new model asked for, ↶ back, a refusal — each by the phone\'s rules', async () => {
  let next = '';
  const w = await rig((user) => {
    if (user.startsWith('Build this:') && !/తుపాకీ/.test(user)) return '//@title బండి\n//@part body | బాడీ\nW.add(1);\n//@end\n//@part wheels | చక్రాలు\nW.add(2);\n//@end\n//@part seat | సీటు\nW.add(3);\n//@end\n';
    if (/The stage reported this error/.test(user)) return '//@part body | బాడీ\nBOOM(2);\n//@end\n';   // (the repair fails too)
    return next;
  });
  await w.b.ask3d(7, '', 'ఒక బండి', null, '', w.ev);
  let d = await w.done();
  assert.ok(d.ok);
  // a change: one part new, one removed, one that fails even after its one repair (its old one goes back)
  next = '//@part wheels | పెద్ద చక్రాలు\nW.add(22);\n//@end\n//@part body | ఎరుపు బాడీ\nBOOM\n//@end\n//@remove seat\n//@say మార్చాను Anil.\n';
  w.fetch.calls.length = 0;
  assert.deepStrictEqual(await w.b.ask3d(7, w.rec, 'చక్రాలు పెద్దవి, సీటు తీసేయి', { id: 'wheels', name: 'చక్రాలు' }, '', w.ev), { started: true });
  d = await w.done();
  assert.deepStrictEqual([d.ok, d.changed], [true, true], d.line);
  assert.match(d.said, /^మార్చాను Anil\. ఈ మార్పుకి ₹/);
  assert.match(d.said, /1 భాగం రాలేదు/);
  assert.strictEqual(w.fetch.calls[0].body.max_tokens, 5500);
  assert.match(w.fetch.calls[0].body.messages[0].content, /He has tapped \(is pointing at\) part "wheels", the piece named "చక్రాలు"/);
  assert.strictEqual(w.fetch.calls.length, 2, 'one repair for a change');
  assert.strictEqual(w.onStage.get('body'), 'W.add(1);\n', 'the failed part: its old version back on the stage');
  assert.ok(!w.onStage.has('seat'));
  let saved = await w.studio.get(w.rec);
  assert.deepStrictEqual(saved.item.parts.map((p) => p.id), ['body', 'wheels']);
  assert.strictEqual(saved.item.changes, 1);
  assert.strictEqual(w.m.items.at(-1).one, false, 'a change is not a new model');
  // a question: answered, nothing changed, nothing saved
  const rev = w.studio.rec(w.rec).rev;
  next = '//@about wheels\n//@answer ఇవి చక్రాలు Anil,\nబండి వీటి మీద నడుస్తుంది.\n';
  await w.b.ask3d(7, w.rec, 'ఇది ఏంటి?', { id: 'wheels', name: 'చక్రాలు' }, '', w.ev);
  d = await w.done();
  assert.deepStrictEqual([d.ok, d.answer, d.about, d.card], [true, 'ఇవి చక్రాలు Anil, బండి వీటి మీద నడుస్తుంది.', 'wheels', false]);
  assert.strictEqual(w.studio.rec(w.rec).rev, rev);
  // something else altogether: never built without his tap (the cost of a new model is shown first)
  next = '//@new a red double-decker bus\n';
  const calls = w.fetch.calls.length;
  await w.b.ask3d(7, w.rec, 'వద్దు, ఒక బస్ చెయ్', null, '', w.ev);
  d = await w.done();
  assert.deepStrictEqual([d.ok, d.newWhat], [true, 'a red double-decker bus']);
  await tick(50);
  assert.strictEqual(w.fetch.calls.length, calls + 1, 'only that one request');
  // ↶ back to before the change (₹0)
  const u = await w.b.undo3d(7, w.ev);
  assert.ok(u.ok);
  saved = await w.studio.get(w.rec);
  assert.deepStrictEqual(saved.item.parts.map((p) => p.id), ['body', 'wheels', 'seat']);
  assert.strictEqual(w.onStage.size, 3);
  // ₹0 words never reach the AI
  assert.deepStrictEqual(await w.b.ask3d(7, w.rec, 'విడదీయి', null, '', w.ev), { zero: 'explode' });
  assert.deepStrictEqual(await w.b.ask3d(7, w.rec, 'నీలం చెయ్', null, '', w.ev), { zero: 'paint' });
  assert.strictEqual(w.fetch.calls.length, calls + 1);
  // a refusal still costs what it used
  next = '//@refuse ఆయుధాలు తయారు చేయను Anil.\n';
  const spent = w.m.items.length;
  await w.b.ask3d(7, w.rec, 'ఒక తుపాకీ', null, 'build', w.ev);
  d = await w.done();
  assert.deepStrictEqual([d.ok, d.refused, d.said], [false, true, 'ఆయుధాలు తయారు చేయను Anil.']);
  assert.ok(w.m.items.length === spent + 1 && w.m.items.at(-1).inr > 0 && !w.m.items.at(-1).one);
});

test('🛠️ a part that never ends: the stage is started again with what was on it; ⏹ stops a job (what it used still counts)', async () => {
  const w = await rig((user, n) => (n === 1
    ? '//@title గడియారం\n//@part face | ముఖం\nW.add(1);\n//@end\n//@part hands | ముళ్ళు\nwhile (true) {} // LOOP\n//@end\n'
    : '//@part hands | ముళ్ళు\nW.add(2);\n//@end\n'));
  await w.b.ask3d(7, '', 'గడియారం', null, '', w.ev);
  const d = await w.done();
  assert.ok(d.ok);
  assert.strictEqual(w.restarts, 1);
  assert.match(w.fetch.calls[1].body.messages[0].content, /an endless loop\?/);
  assert.deepStrictEqual(w.ready.msgs.map((m) => m.t + (m.id ? ':' + m.id : '')), ['reset', 'part:face'], 'the fresh stage got what was already on it');
  assert.ok(w.ready.busy && w.ready.busy.mode === 'build', 'and the page knows the job still runs');
  const again = w.b.stageReady(7);
  assert.deepStrictEqual(again.msgs.map((m) => m.t + (m.id ? ':' + m.id : '')), ['reset', 'part:face', 'part:hands', 'gone', 'paint']);
  assert.strictEqual(again.busy, null);
  // ⏹ in the middle of a slow answer
  const w2 = await rig(() => BUILD, { slow: 40 });
  await w2.b.ask3d(7, '', 'ఎరుపు డ్రోన్', null, '', w2.ev);
  await tick(150);
  assert.ok(w2.j.busy(7));
  assert.ok(w2.j.stop(7));
  const d2 = await w2.done();
  assert.ok(d2.stopped);
  assert.match(d2.said, /^ఆపేశాను\./);
  assert.ok(w2.m.items.length === 1 && w2.m.items[0].inr > 0, 'what it used still counts');
  assert.ok(!w2.j.busy(7));
});

test('🎮 a new game: parts, the self-test finds an error, the part is repaired with the others for reference, tested again, saved', async () => {
  const GAME = [
    '//@title కాయిన్ రేస్', '//@screen landscape', '//@how ← → తో కారు నడపండి',
    '//@part setup | ఆట మొదలు', 'G.onStart(() => { S.car = { x: 0 }; });', '//@end',
    '//@part coins | కాయిన్లు', 'G.onTick(() => { S.car.y.z = 1; }); // TESTFAIL', '//@end',
    '//@say ఆట రెడీ Anil.',
  ].join('\n') + '\n';
  const w = await rig((user, n, system) => {
    assert.strictEqual(system, S.PROMPTS.game.SYSTEM);
    if (n === 1) return GAME;
    assert.match(user, /you wrote these other parts \(for reference only/);
    assert.match(user, /\/\/@part setup \| ఆట మొదలు\nG\.onStart/);
    assert.match(user, /The phone reported this error: TypeError: S\.car is undefined/);
    return '//@part coins | కాయిన్లు\nG.onTick(() => { if (S.car) S.car.x += 1; });\n//@end\n';
  }, { kind: 'game', game: 'claude-haiku-5-5' });
  const q = await w.b.quote(7, 'game', '', 'కాయిన్ రేస్', '');
  assert.deepStrictEqual([q.ok, q.model], [true, 'HAIKU 5.5'], 'the game studio\'s own pick');
  await w.b.askGame(7, '', 'కాయిన్ రేస్', w.ev);
  const d = await w.done();
  assert.deepStrictEqual([d.ok, d.tested, d.broken], [true, true, false], d.line);
  assert.strictEqual(w.fetch.calls[0].body.max_tokens, 14000);
  assert.strictEqual(w.fetch.calls[1].body.max_tokens, 5000);
  assert.ok(w.stage.some((m) => m.t === 'screen' && m.screen === 'landscape'));
  assert.ok(w.stage.filter((m) => m.t === 'test').length === 2);
  assert.strictEqual(w.stage.at(-1).t, 'preview');
  const saved = await w.studio.get(d.id);
  assert.deepStrictEqual([saved.item.title, saved.item.screen, saved.item.how, saved.item.brokenId, saved.item.repairs], ['కాయిన్ రేస్', 'landscape', '← → తో కారు నడపండి', '', 1]);
  assert.ok(w.m.items[0].st === 'g' && w.m.items[0].one === true);
  const put = putItem('game', saved.item);
  assert.deepStrictEqual([put.screen, put.broken_id, put.parts.length], ['landscape', '', 2]);
});

test('🎮 a game kept with one error left (🔧 later), a game that breaks while he plays, and 🔧 repairing it', async () => {
  let mode = 'make';
  const w = await rig((user, n) => {
    if (mode === 'make') return n === 1 ? '//@title బెలూన్లు\n//@part pop | బెలూన్లు\nG.onTick(() => { TESTFAIL(); });\n//@end\n' : '//@part pop | బెలూన్లు\nG.onTick(() => { TESTFAIL(2); });\n//@end\n';
    return '//@part pop | బెలూన్లు\nG.onTick(() => { S.n = (S.n || 0) + 1; });\n//@end\n';
  }, { kind: 'game' });
  await w.b.askGame(7, '', 'బెలూన్లు పగలగొట్టే ఆట', w.ev);
  let d = await w.done();
  assert.deepStrictEqual([d.ok, d.tested, d.broken], [true, false, true], 'a whole game with one error left is kept');
  assert.match(d.said, /🔧 సరిచేయి నొక్కితే/);
  assert.ok(w.m.items[0].one, 'it counts as a game made');
  let saved = await w.studio.get(d.id);
  assert.strictEqual(saved.item.brokenId, 'pop');
  // 🔧: the part repaired, then the game tests itself again
  mode = 'fix';
  const r = await w.b.fix(7, w.rec, null, w.ev);
  assert.deepStrictEqual(r, { started: true });
  d = await w.done();
  assert.deepStrictEqual([d.ok, d.tested, d.broken, d.mode], [true, true, false, 'fix']);
  saved = await w.studio.get(w.rec);
  assert.strictEqual(saved.item.brokenId, '');
  assert.strictEqual(w.m.items.at(-1).one, false, 'a repair is not a new game');
  // nothing broken: 🔧 has nothing to do (and costs nothing)
  assert.deepStrictEqual(await w.b.fix(7, w.rec, null, w.ev), { fail: 'సరిచేయాల్సిన తప్పు ఏదీ లేదు.' });
  // it breaks while he plays: the page tells Jarvis PC; 🔧 can repair it
  await w.b.fromStage(7, { t: 'err', id: 'pop', msg: 'TypeError: x', state: 'play' }, 'game', w.rec);
  assert.ok(w.evs.some((e) => e.t === 'broken' && e.id === 'pop'));
  const q = await w.b.quote(7, 'game', w.rec, '', 'fix');
  assert.deepStrictEqual([q.mode, q.broken], ['fix', true]);
});

test('no AI picked, no key, the month\'s limit, a showpiece: no paid job starts', async () => {
  const w = await rig(() => BUILD);
  await w.m.onMoney({ month: monthOf(w.now), spent: 300, limit: 300, at: w.now + 1, done: [] });
  const r = await w.b.ask3d(7, '', 'ఎరుపు డ్రోన్', null, '', w.ev);
  assert.match(r.fail, /హద్దు/);
  assert.strictEqual(w.fetch.calls.length, 0);
  const w2 = await rig(() => BUILD);
  w2.b.d.settings = () => ({ studio: { workshop: '', game: '' } });
  assert.match((await w2.b.askGame(7, '', 'ఆట', w2.ev)).fail, /AI ఇంకా ఎంచుకోలేదు/);
  assert.match((await w2.b.quote(7, '3d', '', '', '')).why, /AI ఇంకా ఎంచుకోలేదు/);
  w2.b.d.settings = () => ({ studio: { workshop: 'gpt-6-sol' } });
  assert.match((await w2.b.ask3d(7, '', 'x', null, '', w2.ev)).fail, /OpenAI API key ఈ ల్యాప్‌టాప్‌లో లేదు/);
  assert.strictEqual(w2.fetch.calls.length, 0);
});
