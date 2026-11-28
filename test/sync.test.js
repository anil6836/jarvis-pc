'use strict';
// Phase 3.1 desk tests: the laptop's mirror of his memories / missions / notes / diary, edits that go to the phone,
// late and big messages on the link, and the brain's "notes" tool (never a fake "saved").
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const { Sync, cleanItem } = require('../src/main/sync');
const { Link } = require('../src/main/link');
const L = require('../src/main/linkcrypto');
const ai = require('../src/main/ai');
const tools = require('../src/main/tools');
const { Turns, NOT_SAVED } = require('../src/main/turn');
const { DEFAULTS, merge, Store } = require('../src/main/store');
const { Gate } = require('../src/main/confirm');

const quiet = { info() {}, warn() {} };

function mk(opts) {
  const sent = [], events = [];
  let saved = null, paired = true, now = 1764300000000;
  const s = new Sync({
    load: async () => (opts && opts.load) || null, save: async (o) => { saved = JSON.parse(JSON.stringify(o)); },
    send: async (k, f) => { sent.push([k, JSON.parse(JSON.stringify(f))]); return true; }, paired: () => paired,
    log: quiet, emit: (t, d) => events.push([t, d]), now: () => now,
  });
  return { s, sent, events, get saved() { return saved; }, setPaired: (v) => { paired = v; }, tick: (ms) => { now += ms; } };
}
const FULL = (seq, diaryOn) => ({ k: 'sync', seq, base: 0, full: true, diaryOn: !!diaryOn,
  put: { mem: [{ id: 'm1', text: 'బైక్ సర్వీస్ 5 డిసెంబర్', t: 100 }, { id: 'm2', text: 'అమ్మ పుట్టినరోజు మార్చి 3', t: 200 }],
    mis: [{ id: 'x1', text: 'ESP32 speaker పూర్తి చేయాలి', done: false, t: 50 }, { id: 'x2', text: 'insurance renew', done: true, t: 40 }],
    note: [{ id: 'n1', text: 'Wi-Fi రూటర్ రీసెట్ బటన్ వెనక', t: 10 }], diary: [{ id: 'dy1', date: '2026-11-28', text: 'Jarvis PC v1.0.3 పనిచేసింది', t: 300 }] } });

test('first sync: everything from the phone; diary only when his phone switch is on; ack sent', async () => {
  const w = mk(); await w.s.init();
  await w.s.onSync(FULL(1, true));
  let v = w.s.view();
  assert.deepStrictEqual(v.counts, { mem: 2, mis: 2, note: 1, diary: 1 });
  assert.strictEqual(v.lists.mem[0].id, 'm2', 'newest first');
  assert.deepStrictEqual(w.sent.pop(), ['sync_ack', { seq: 1 }]);
  assert.ok(w.saved && w.saved.lists.mem.m1, 'kept (locked by the caller)');
  await w.s.onSync(FULL(2, false));
  v = w.s.view();
  assert.strictEqual(v.counts.diary, 0, 'diary switch off on the phone → the laptop copy of the diary goes');
  assert.strictEqual(v.diaryOn, false);
});

test('changes: applied only on the state this laptop has; otherwise it asks for everything', async () => {
  const w = mk(); await w.s.init();
  await w.s.onSync(FULL(1, true));
  await w.s.onSync({ k: 'sync', seq: 2, base: 1, full: false, diaryOn: true, put: { mem: [{ id: 'm3', text: 'కొత్తది', t: 400 }] }, del: { note: ['n1'] } });
  let v = w.s.view();
  assert.strictEqual(v.counts.mem, 3); assert.strictEqual(v.counts.note, 0); assert.strictEqual(v.seq, 2);
  w.sent.length = 0;
  await w.s.onSync({ k: 'sync', seq: 5, base: 4, full: false, diaryOn: true, put: { mem: [{ id: 'm9', text: 'x', t: 1 }] } });
  v = w.s.view();
  assert.strictEqual(v.counts.mem, 3, 'not applied'); assert.deepStrictEqual(w.sent, [['sync_req', { have: 2 }]], 'asks for everything instead');
  await w.s.onSync({ k: 'sync', seq: 0, full: true });
  assert.strictEqual(w.s.view().seq, 2, 'a batch without a good number is ignored');
});

test('laptop edits: shown with ⏳, sent to the phone, gone when the phone says done; refusals shown', async () => {
  const w = mk(); await w.s.init();
  await w.s.onSync(FULL(1, true)); w.sent.length = 0;
  const r = await w.s.edit('mem', 'add', { text: '  ల్యాప్‌టాప్ ఛార్జర్ డ్రాయర్‌లో  ' });
  assert.ok(r.ok); assert.match(r.te, /గుర్తుంచుకున్నాను/);
  const [k, f] = w.sent.pop();
  assert.strictEqual(k, 'edit'); assert.deepStrictEqual(f.edits[0], { eid: r.eid, list: 'mem', op: 'add', text: 'ల్యాప్‌టాప్ ఛార్జర్ డ్రాయర్‌లో' });
  let v = w.s.view();
  assert.strictEqual(v.lists.mem[0].pending, 'add'); assert.strictEqual(v.waiting, 1);
  const d = await w.s.edit('note', 'del', { id: 'n1' });
  assert.ok(d.ok); assert.strictEqual(w.s.view().lists.note[0].pending, 'del');
  const bad = await w.s.edit('mis', 'done', { id: 'nope' });
  assert.strictEqual(bad.ok, false);
  // the phone did the add, refused the delete
  await w.s.onSync({ k: 'sync', seq: 2, base: 1, full: false, diaryOn: true, put: { mem: [{ id: 'm7', text: 'ల్యాప్‌టాప్ ఛార్జర్ డ్రాయర్‌లో', t: 500 }] },
    done: [r.eid], fail: [{ eid: d.eid, why: 'ఆ నోట్ ఫోన్‌లో లేదు' }] });
  v = w.s.view();
  assert.strictEqual(v.waiting, 0); assert.ok(!v.lists.mem.some((x) => x.pending));
  assert.strictEqual(v.failed[0].why, 'ఆ నోట్ ఫోన్‌లో లేదు');
  assert.ok(w.events.some(([t, x]) => t === 'note' && /చేయలేకపోయింది/.test(x)));
  // a waiting add taken back before it left
  w.setPaired(false);
  assert.strictEqual((await w.s.edit('mem', 'add', { text: 'x' })).ok, false, 'not paired: honest, nothing kept');
  w.setPaired(true);
  w.sent.length = 0;
  const p = await w.s.edit('note', 'add', { text: 'తాత్కాలికం' });
  w.sent.length = 0;
  const back = await w.s.edit('note', 'del', { id: 'p-' + p.eid });
  assert.ok(back.ok); assert.strictEqual(w.s.view().waiting, 0); assert.strictEqual(w.sent.length, 0);
});

test('waiting edits go again when the phone shows up (> 2 min) and every 6 hours', async () => {
  const w = mk(); await w.s.init();
  await w.s.onSync(FULL(1, true)); w.sent.length = 0;
  await w.s.edit('mis', 'add', { text: 'బల్బ్ మార్చాలి' });
  assert.strictEqual(w.sent.length, 1);
  await w.s.onPhoneSeen(); assert.strictEqual(w.sent.length, 1, 'not again within 2 minutes');
  w.tick(3 * 60e3); await w.s.onPhoneSeen(); assert.strictEqual(w.sent.length, 2, 'again: the phone is reachable now');
  await w.s.flush(); assert.strictEqual(w.sent.length, 2);
  w.tick(7 * 3600e3); await w.s.flush(); assert.strictEqual(w.sent.length, 3, 'again after 6 h (the relay keeps 12 h)');
});

test('off on the phone, unpair, new QR: the laptop copy goes', async () => {
  const w = mk(); await w.s.init();
  await w.s.onSync(FULL(1, true));
  await w.s.onSync({ k: 'sync', seq: 2, off: true });
  let v = w.s.view();
  assert.ok(v.off); assert.deepStrictEqual(v.counts, { mem: 0, mis: 0, note: 0, diary: 0 });
  assert.strictEqual((await w.s.edit('mem', 'add', { text: 'x' })).ok, false, 'no edits while off');
  await w.s.onSync(FULL(3, true));
  assert.strictEqual(w.s.view().off, false);
  await w.s.clear('unpaired here');
  v = w.s.view(); assert.strictEqual(v.seq, 0); assert.strictEqual(v.counts.mem, 0);
});

test('for the brain: memories + open missions (ids), never the diary; find; the notes tool', async () => {
  const w = mk(); await w.s.init();
  await w.s.onSync(FULL(1, true));
  const c = w.s.context();
  assert.ok(c.indexOf('అమ్మ పుట్టినరోజు') < c.indexOf('బైక్ సర్వీస్'), 'newest memory first');
  assert.match(c, /\[x1\] ESP32 speaker/); assert.ok(!/insurance/.test(c), 'done missions left out');
  assert.ok(!/v1\.0\.3 పనిచేసింది/.test(c), 'the diary never goes into every question');
  const f = w.s.find('బైక్ సర్వీస్'); assert.strictEqual(f[0].id, 'm1');
  assert.strictEqual(w.s.find('పనిచేసింది')[0].list, 'diary', 'find can read the diary when he asks');
  w.sent.length = 0;
  const r = await w.s.tool('complete_mission', { text: 'ESP32 speaker' });
  assert.ok(r.ok); assert.deepStrictEqual(w.sent[0][1].edits[0], { eid: r.eid, list: 'mis', op: 'done', id: 'x1' });
  assert.strictEqual((await w.s.tool('delete', { id: 'm1' })).ok, false, 'no deleting by the brain');
  assert.strictEqual(cleanItem('mem', { id: 'bad id!', text: 'x' }), null);
  assert.strictEqual(cleanItem('mem', { id: 'm1', text: 'x'.repeat(900) }).text.length, 400);
});

test('link: a sync read late (up to a day) is taken once; older is dropped; a big one comes as a relay file', async () => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'jpc-'));
  const fakeCrypt = { available: async () => true, encrypt: async (s) => Buffer.from('LOCK:' + Buffer.from(s).toString('base64')), decrypt: async (b) => Buffer.from(String(b).slice(5), 'base64').toString() };
  const st = new Store(d, fakeCrypt);
  let nowMs = 1764300000000; const got = []; const files = {};
  const link = new Link({
    fetch: async (url, o) => {
      if (o && o.method === 'POST') return { ok: true, status: 200, json: async () => ({}) };
      if (files[url]) return { ok: true, status: 200, text: async () => files[url] };
      return { ok: false, status: 404 };
    },
    secret: { get: () => st.getSecret(path.join(d, 'k.json'), 'k'), set: (v) => st.setSecret(path.join(d, 'k.json'), 'k', v) },
    state: { read: () => ({}), write() {} }, log: quiet, emit() {}, version: '1.0.4', now: () => nowMs,
    onSync: async (m) => { got.push(m.seq); }, relay: 'https://ntfy.sh',
  });
  await link.init(); const qr = await link.newPairing(); link.stop();
  const pk = L.derive(L.parseQr(qr).K);
  const T = Math.floor(nowMs / 1000);
  const msg = (k, extra, t) => ({ event: 'message', id: 'e' + Math.random(), time: t || T, message: L.seal(pk, L.DIR_TO_PC, { v: 1, id: L.newId(), t: t || T, k, ...extra }) });
  await link.handle(msg('hello', { name: 'S25', app: '1.0.277' }));
  const late = msg('sync', { seq: 1, full: true }, T - 6 * 3600);
  await link.handle(late);
  await link.handle(late);
  assert.deepStrictEqual(got, [1], 'six hours late: taken, but only once');
  await link.handle(msg('sync', { seq: 2, full: true }, T - 2 * 86400));
  assert.deepStrictEqual(got, [1], 'two days old: dropped');
  await link.handle(msg('ping', {}, T - 3600));   // other kinds keep the 5-minute rule (nothing to see here, just no crash)
  // a big batch: the relay keeps it as a file on its own address
  const big = L.seal(pk, L.DIR_TO_PC, { v: 1, id: L.newId(), t: T, k: 'sync', seq: 3, full: true, put: { note: [{ id: 'n1', text: 'అ'.repeat(3000) }] } });
  files['https://ntfy.sh/file/abc.txt'] = big;
  await link.handle({ event: 'message', id: 'f1', time: T, message: 'You received a file: attachment.txt', attachment: { url: 'https://ntfy.sh/file/abc.txt', size: big.length } });
  assert.deepStrictEqual(got, [1, 3], 'opened from the relay file');
  files['https://evil.example/x.txt'] = big;
  await link.handle({ event: 'message', id: 'f2', time: T, message: 'file', attachment: { url: 'https://evil.example/x.txt', size: 10 } });
  assert.deepStrictEqual(got, [1, 3], 'a file from any other place is never fetched');
});

test('brain: his memories in the instructions; "గుర్తుంచుకో" saves through the tool; a fake "saved" is caught', async () => {
  const w = mk(); await w.s.init(); await w.s.onSync(FULL(1, true));
  const settings = merge(DEFAULTS, { brain: { provider: 'gemini', model: 'g' } });
  let bodies = []; let answer;
  const fetch = async (u, o) => { const b = JSON.parse(o.body); bodies.push(b); return { ok: true, status: 200, json: async () => ({ candidates: [{ content: { parts: answer(b) }, finishReason: 'STOP' }] }) }; };
  const chat = [];
  const turns = new Turns({
    settings: () => settings, aiCtx: () => ({ settings, key: async () => 'AIza-123456789', fetch, log: quiet }), think: ai.think,
    jobs: { run: async () => ({ ok: true, te: 'x' }) }, gate: new Gate(), doPower: async () => ({}), send() {}, log: quiet,
    notes: { tool: (a, args) => w.s.tool(a, args), context: () => w.s.context() },
    chat: { all: () => chat, push: (m) => chat.push(m), drop() {}, save() {} },
  });
  answer = () => [{ functionCall: { name: 'notes', args: { action: 'remember', text: 'నా bike service తేదీ 5 డిసెంబర్' } } }];
  w.sent.length = 0;
  let r = await turns.handle('నా bike service తేదీ 5 డిసెంబర్, గుర్తుంచుకో', 'voice', 'window');
  assert.match(r.text, /^గుర్తుంచుకున్నాను\./, 'the tool\'s own line'); assert.strictEqual(bodies.length, 1, 'no second brain call after saving');
  assert.ok(bodies[0].systemInstruction.parts[0].text.includes('అమ్మ పుట్టినరోజు'), 'his memories go with the question');
  assert.ok(bodies[0].tools[0].functionDeclarations.some((d) => d.name === 'notes'));
  assert.strictEqual(w.sent[0][0], 'edit');
  answer = () => [{ text: 'సరే Anil, గుర్తుంచుకున్నాను.' }];
  r = await turns.handle('ఇంకో విషయం: పాస్‌పోర్ట్ అల్మారాలో, గుర్తుంచుకో', 'voice', 'window');
  assert.strictEqual(r.text, NOT_SAVED, 'said "saved" without saving: never passed on');
  answer = (b) => (b.contents.length && b.contents[b.contents.length - 1].parts[0].functionResponse ? [{ text: 'మీ bike service 5 డిసెంబర్ న.' }] : [{ functionCall: { name: 'notes', args: { action: 'find', query: 'bike service' } } }]);
  r = await turns.handle('నా bike service ఎప్పుడు?', 'typed', 'window');
  assert.strictEqual(r.text, 'మీ bike service 5 డిసెంబర్ న.', 'find goes back to the brain to answer');
  // the 🧪 model test never touches notes (practice)
  assert.strictEqual((await tools.run('notes', { action: 'remember', text: 'x' }, { notes: async () => { throw new Error('no'); }, practice: true })).practice, true);
});
