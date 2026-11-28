'use strict';
// Phase 3.2 desk tests: things from the phone's studios (🛠️ 3D, 🎮 games, ⚡ circuits, 🔌 PCBs) — cleaned, kept on the
// laptop shelf, opened only when fresh and allowed, the "show" link message and its answer, and the viewer's guards.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const { Studio, clean, studioFile, FRESH_S, Bad } = require('../src/main/studio');
const { safeFile, frameOk } = require('../src/main/studioview');
const { Link } = require('../src/main/link');
const L = require('../src/main/linkcrypto');
const { Store } = require('../src/main/store');

const quiet = { info() {}, warn() {} };
const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(40, 1)]).toString('base64');
const JPG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(40, 2)]).toString('base64');

const MODEL = { title: 'టేబుల్ ఫ్యాన్', what: 'ఒక టేబుల్ ఫ్యాన్', parts: [{ id: 'base', status: 'బేస్', label: 'బేస్', code: 'W.add(1)' }, { id: 'blade', status: 'రెక్కలు', code: 'W.add(2)' }],
  gone: [{ id: 'blade', label: 'రెక్క' }, { id: 'nope', label: 'x' }], paints: [{ id: 'base', label: 'బేస్', kind: 'paint', color: '#ff0000' }, { id: 'zz', color: '#000' }], cost: 1.25 };
const GAME = { title: 'బైక్ రేస్', how: 'ఎడమ కుడి', screen: 'landscape', best: 42, hero: 'bike', heroPng: PNG, parts: [{ id: 'main', status: 'ఆట', code: 'G.onDraw(()=>{})' }] };
const LAB = { title: 'ఇన్వర్టర్', board: { parts: [{ id: 'b1', type: 'battery' }], wires: [] } };
const PCB = { title: 'LED బోర్డ్', design: { id: 'd_led1', name: 'LED బోర్డ్', board: { w: 40, h: 30 }, parts: [{ ref: 'R1' }, { ref: 'D1' }] } };

function mkStudio(over) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'jstudio-'));
  const w = { dir, opened: [], emitted: 0, allow: true, now: 1764300000000 };
  w.s = new Studio({ dir, fs: fs.promises, log: quiet, now: () => w.now, emit: () => { w.emitted++; }, open: async (id) => { w.opened.push(id); return true; }, allowOpen: () => w.allow, ...(over || {}) });
  return w;
}

test('studioFile: only the files each phone screen serves; three.js shared for the lab and the PCB studio', () => {
  assert.strictEqual(studioFile('workshop', '/stage.js'), 'workshop/stage.js');
  assert.strictEqual(studioFile('workshop', 'harness.html'), 'workshop/harness.html');
  assert.strictEqual(studioFile('circuit', '/three.module.min.js'), 'workshop/three.module.min.js');
  assert.strictEqual(studioFile('pcb', '/OrbitControls.js'), 'workshop/OrbitControls.js');
  assert.strictEqual(studioFile('games', '/three.module.min.js'), null, 'games never had three.js');
  assert.strictEqual(studioFile('host', '/viewer.html'), 'host/viewer.html');
  assert.strictEqual(studioFile('workshop', '/../main/main.js'), null);
  assert.strictEqual(studioFile('workshop', '/showpieces/bike.json'), null);
  assert.strictEqual(studioFile('evil', '/stage.js'), null);
  assert.strictEqual(studioFile('__proto__', '/x'), null);
});

test('clean: only the fields each page uses; bad things are refused in Telugu', () => {
  const m = clean('3d', MODEL);
  assert.deepStrictEqual(m.parts.map((p) => p.id), ['base', 'blade']);
  assert.strictEqual(m.parts[0].label, 'బేస్', 'the phone\'s short part name is kept');
  assert.deepStrictEqual(m.gone, [{ id: 'blade', label: 'రెక్క' }], 'a gone part that is not in the model is dropped');
  assert.strictEqual(m.paints.length, 1);
  assert.throws(() => clean('3d', { parts: [{ id: 'bad id!', code: 'x' }] }), Bad);
  assert.throws(() => clean('3d', { parts: [] }), Bad);
  assert.throws(() => clean('3d', { parts: [{ id: 'a', code: 'x' }, { id: 'a', code: 'y' }] }), Bad, 'the same part twice');
  assert.throws(() => clean('3d', { parts: Array.from({ length: 401 }, (_, i) => ({ id: 'p' + i, code: 'x' })) }), Bad);
  const g = clean('game', GAME);
  assert.strictEqual(g.screen, 'landscape'); assert.strictEqual(g.best, 42); assert.strictEqual(g.heroPng, PNG);
  assert.throws(() => clean('game', { ...GAME, heroPng: JPG }), Bad, 'the game picture must be a PNG');
  assert.strictEqual(clean('lab', LAB).board.parts.length, 1);
  assert.throws(() => clean('lab', { title: 'x' }), Bad);
  assert.strictEqual(clean('pcb', PCB).design.id, 'd_led1');
  assert.throws(() => clean('pcb', { design: { id: '../x', parts: [] } }), Bad);
  assert.throws(() => clean('app', { parts: [] }), Bad, 'phone apps are not for the laptop');
});

test('shelf: a fresh show opens; a late one or with his switch off only goes on the shelf; list / get / thumb / remove', async () => {
  const w = mkStudio(); await w.s.init();
  let r = await w.s.onShow({ kind: '3d', key: '1764299000000', at: 1764299000000, item: MODEL, thumb: JPG }, 3);
  assert.ok(r.ok && r.opened, r.te);
  assert.deepStrictEqual(w.opened, ['3d-1764299000000']);
  assert.match(r.te, /ల్యాప్‌టాప్‌లో పెద్దగా తెరిచాను/);
  r = await w.s.onShow({ kind: 'game', key: '1764299100000', item: GAME }, FRESH_S + 60);
  assert.ok(r.ok && !r.opened && /ఆలస్యంగా/.test(r.te), 'late: kept, not popped up');
  w.allow = false;
  r = await w.s.onShow({ kind: 'lab', key: '1764299200000', item: LAB }, 2);
  assert.ok(r.ok && !r.opened && /ఆఫ్/.test(r.te), 'his switch off: kept, not opened');
  w.allow = true;
  r = await w.s.onShow({ kind: 'pcb', key: 'd_led1', item: PCB }, 2);
  assert.ok(r.opened);
  r = await w.s.onShow({ kind: 'nope', key: 'x', item: {} }, 1);
  assert.strictEqual(r.code, 'bad');
  r = await w.s.onShow({ kind: '3d', key: 'k1', item: { parts: [] } }, 1);
  assert.ok(!r.ok && /తీసుకోలేదు/.test(r.te));
  const l = w.s.list();
  assert.deepStrictEqual(l.map((x) => x.id), ['pcb-d_led1', 'lab-1764299200000', 'game-1764299100000', '3d-1764299000000'], 'newest first');
  assert.match(l[3].sub, /2 భాగాలు/);
  assert.match(l[0].sub, /40 × 30 mm · 2 భాగాలు/);
  assert.deepStrictEqual(w.s.pcbList(), [{ id: 'd_led1', name: 'LED బోర్డ్', at: 0, proj: '', w: 40, h: 30, n: 2 }]);
  const g = await w.s.get('3d-1764299000000');
  assert.strictEqual(g.item.parts[1].code, 'W.add(2)');
  assert.strictEqual(await w.s.get('3d-other'), null);
  const t = w.s.thumbOf('3d-1764299000000');
  assert.strictEqual(t.mime, 'image/jpeg');
  assert.ok(fs.readFileSync(t.file)[0] === 0xff);
  assert.strictEqual(w.s.thumbOf('game-1764299100000'), null, 'no picture sent, none kept');
  // the same thing again: replaced, not doubled
  await w.s.onShow({ kind: '3d', key: '1764299000000', item: { ...MODEL, title: 'కొత్త పేరు' } }, 1);
  assert.strictEqual(w.s.list().filter((x) => x.id === '3d-1764299000000').length, 1);
  assert.strictEqual(w.s.list()[0].title, 'కొత్త పేరు');
  assert.strictEqual(w.s.thumbOf('3d-1764299000000'), null, 'sent again without a picture: the old picture goes');
  // kept across a restart
  const again = new Studio({ dir: w.dir, fs: fs.promises, log: quiet, now: () => 0, emit() {}, open: async () => true, allowOpen: () => true });
  await again.init();
  assert.strictEqual(again.list().length, 4);
  assert.ok(await again.remove('lab-1764299200000'));
  assert.ok(!fs.existsSync(path.join(w.dir, 'lab-1764299200000.json')));
  assert.strictEqual(again.list().length, 3);
  assert.strictEqual(await again.remove('lab-1764299200000'), false);
});

test('link: "show" from the phone is kept and answered with "shown"; a late one is kept without an answer; never twice', async () => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'jpc-'));
  const fakeCrypt = { available: async () => true, encrypt: async (s) => Buffer.from('LOCK:' + Buffer.from(s).toString('base64')), decrypt: async (b) => Buffer.from(String(b).slice(5), 'base64').toString() };
  const st = new Store(d, fakeCrypt);
  const nowMs = 1764300000000; const shows = []; const posts = [];
  const link = new Link({
    fetch: async (url, o) => { if (o && o.method === 'POST') { posts.push(o.body); return { ok: true, status: 200 }; } return { ok: false, status: 404 }; },
    secret: { get: () => st.getSecret(path.join(d, 'k.json'), 'k'), set: (v) => st.setSecret(path.join(d, 'k.json'), 'k', v) },
    state: { read: () => ({}), write() {} }, log: quiet, emit() {}, version: '1.0.5', now: () => nowMs,
    onShow: async (m, age) => { shows.push([m.kind, Math.round(age)]); return { ok: true, opened: true, te: 'తెరిచాను' }; },
  });
  await link.init(); const qr = await link.newPairing(); link.stop();
  const pk = L.derive(L.parseQr(qr).K);
  const T = Math.floor(nowMs / 1000);
  const msg = (k, extra, t) => ({ event: 'message', id: 'e' + Math.random(), time: t || T, message: L.seal(pk, L.DIR_TO_PC, { v: 1, id: L.newId(), t: t || T, k, ...extra }) });
  const replies = () => posts.map((b) => L.open(pk, L.DIR_TO_PHONE, b)).filter((o) => o && o.k === 'shown');
  await link.handle(msg('show', { sid: 'aaaaaaaaaaaaaaaa', kind: '3d', key: '1', item: MODEL }));
  assert.deepStrictEqual(shows, [], 'nothing before the phone said hello');
  await link.handle(msg('hello', { name: 'S25', app: '1.0.279' }));
  const fresh = msg('show', { sid: '0123456789abcdef', kind: '3d', key: '1', item: MODEL });
  await link.handle(fresh);
  await link.handle(fresh);
  assert.deepStrictEqual(shows, [['3d', 0]], 'taken once');
  assert.deepStrictEqual(replies().map((o) => [o.sid, o.ok, o.te]), [['0123456789abcdef', true, 'తెరిచాను']]);
  await link.handle(msg('show', { sid: 'fedcba9876543210', kind: 'game', key: '2', item: GAME }, T - 2 * 3600));
  assert.deepStrictEqual(shows[1], ['game', 7200], 'two hours late (the laptop was off): still kept');
  assert.strictEqual(replies().length, 1, 'no answer to a late one (the phone stopped waiting)');
  await link.handle(msg('show', { sid: 'bad', kind: 'lab', key: '3', item: LAB }));
  assert.strictEqual(shows.length, 2, 'a show without a good sid is ignored');
  await link.handle(msg('show', { sid: '1111111111111111', kind: 'lab', key: '3', item: LAB }, T - 2 * 86400));
  assert.strictEqual(shows.length, 2, 'two days old: dropped');
});

test('viewer guards: file names for saving, frames only to the studio pages', () => {
  assert.deepStrictEqual(safeFile('LED బోర్డ్-gerber-2026.zip'), { base: 'LED బోర్డ్-gerber-2026', ext: '.zip' });
  assert.deepStrictEqual(safeFile('a/b\\c:d*?.png'), { base: 'a b c d', ext: '.png' });
  assert.deepStrictEqual(safeFile('con.csv'), { base: '_con', ext: '.csv' });
  assert.strictEqual(safeFile('x.exe'), null);
  assert.strictEqual(safeFile('x.png.bat'), null);
  assert.ok(frameOk('jstudio://workshop/stage.html'));
  assert.ok(frameOk('jstudio://pcb/pcb.html'));
  assert.ok(!frameOk('jstudio://workshop/stage.js'), 'only pages');
  assert.ok(!frameOk('jstudio://host/viewer.html'), 'never the viewer inside itself');
  assert.ok(!frameOk('https://example.com/'));
  assert.ok(!frameOk('file:///C:/Windows/win.ini'));
  assert.ok(!frameOk('jstudio://workshop/../../main/main.js'));
});

// ---------------------------------------------------------------- 3.3A: made / changed on the laptop, to the phone

function mk33(over) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'jstudio33-'));
  const sp = fs.mkdtempSync(path.join(os.tmpdir(), 'jsp-'));
  fs.writeFileSync(path.join(sp, 'bike.json'), JSON.stringify({ title: 'బైక్', what: 'ఒక బైక్', parts: [{ id: 'frame', status: 'ఫ్రేమ్ పెడుతున్నాను', code: 'W.add(1)' }], showpiece: { x: 1 } }));
  fs.writeFileSync(path.join(sp, 'BAD name.json'), '{}');
  const w = { dir, sent: [], paired: true, now: 1764300000000, n: 0 };
  w.s = new Studio({ dir, fs: fs.promises, log: quiet, now: () => w.now, emit() {}, open: async () => true, allowOpen: () => true,
    send: async (k, f) => { w.sent.push([k, JSON.parse(JSON.stringify(f))]); return true; }, paired: () => w.paired, showpieces: sp,
    newId: () => (++w.n).toString(16).padStart(16, '0'), ...(over || {}) });
  return w;
}
const BOARD = { parts: [{ id: 'b1', type: 'battery' }, { id: 'l1', type: 'bulb' }], wires: [{ a: 'b1.+', b: 'l1.a' }] };

test('3.3A: a new circuit made here is kept at once, goes to the phone on 📱, and the phone\'s answer settles it', async () => {
  const w = mk33(); await w.s.init();
  const id = await w.s.newLab();
  assert.match(id, /^lab-1764300000000$/);
  let r = w.s.rec(id);
  assert.ok(r.origin === 'laptop' && !r.dirty, 'a new empty circuit is not "changed" yet');
  let x = await w.s.toPhone(id);
  assert.ok(!x.ok && /ఖాళీ/.test(x.te), 'an empty circuit is not sent');
  w.now += 1000;
  assert.strictEqual(await w.s.update(id, { board: BOARD }), id);
  r = w.s.rec(id);
  assert.ok(r.dirty && r.rev === 1);
  assert.strictEqual(await w.s.update(id, { board: BOARD }), id);
  assert.strictEqual(w.s.rec(id).rev, 1, 'the same board again is not a change');
  await w.s.update(id, { board: BOARD, thumb: PNG });
  assert.strictEqual(w.s.rec(id).thumb, 'image/png', 'its small picture is kept');
  w.paired = false;
  x = await w.s.toPhone(id);
  assert.ok(!x.ok && /జత లేదు/.test(x.te));
  w.paired = true;
  x = await w.s.toPhone(id);
  assert.ok(x.ok, x.te);
  assert.strictEqual(w.sent.length, 1);
  const [k, f] = w.sent[0];
  assert.strictEqual(k, 'put');
  assert.deepStrictEqual([f.lid, f.rev, f.kind, f.key, f.base], [id, 1, 'lab', '1764300000000', 0]);
  assert.deepStrictEqual(f.item.board.parts.map((p) => p.id), ['b1', 'l1']);
  assert.strictEqual(f.thumb, PNG, 'the picture goes along');
  assert.strictEqual(w.s.rec(id).state, 'sending');
  // a change while it is on the way: the answer must not hide it
  await w.s.update(id, { board: { ...BOARD, parts: [...BOARD.parts, { id: 's1', type: 'switch' }] } });
  assert.strictEqual(await w.s.onPutOk({ oks: [{ pid: f.pid, ok: true, te: '📱 ఫోన్‌లో సేవ్ అయింది: ⚡ నా సర్క్యూట్', key: '1764300000000', ver: 555 }] }), 1);
  r = w.s.rec(id);
  assert.ok(r.dirty, 'changed after it was sent: still to go');
  assert.strictEqual(r.ver, 555);
  x = await w.s.toPhone(id);
  const f2 = w.sent[1][1];
  assert.deepStrictEqual([f2.rev, f2.base, f2.key], [2, 555, '1764300000000'], 'the next put names the phone version it changes');
  await w.s.onPutOk({ oks: [{ pid: f2.pid, ok: true, te: '📱 ఫోన్‌లోది ఈలోపు మారింది, అందుకే వేరే కాపీగా సేవ్ చేశాను: ⚡ నా సర్క్యూట్ (ల్యాప్‌టాప్)', key: '1764300099999', ver: 777 }] });
  r = w.s.rec(id);
  assert.ok(!r.dirty && r.state === 'onphone' && r.phoneKey === '1764300099999', 'saved as a copy on the phone: later changes go to that copy');
  assert.strictEqual(await w.s.onPutOk({ oks: [{ pid: f2.pid, ok: true }] }), 0, 'an answer read twice changes nothing');
});

test('3.3A: unanswered puts go again (phone seen after 2 min, or after 6 h); a failed one says why', async () => {
  const w = mk33(); await w.s.init();
  const id = await w.s.newLab();
  await w.s.update(id, { board: BOARD });
  await w.s.toPhone(id);
  assert.strictEqual(w.sent.length, 1);
  await w.s.onPhoneSeen();
  assert.strictEqual(w.sent.length, 1, 'not again within 2 minutes');
  w.now += 3 * 60e3; await w.s.onPhoneSeen();
  assert.strictEqual(w.sent.length, 2, 'again when the phone shows up later');
  assert.strictEqual(w.sent[1][1].pid, w.sent[0][1].pid, 'the same put (done once on the phone)');
  w.now += 3 * 60e3; await w.s.flush();
  assert.strictEqual(w.sent.length, 2, 'the half-hourly flush waits 6 h');
  w.now += 7 * 3600e3; await w.s.flush();
  assert.strictEqual(w.sent.length, 3);
  await w.s.onPutOk({ oks: [{ pid: w.sent[0][1].pid, ok: false, te: 'PCB డిజైన్ సరిగ్గా లేదు' }] });
  assert.strictEqual(w.s.rec(id).state, 'failed');
  w.now += 7 * 3600e3; await w.s.flush();
  assert.strictEqual(w.sent.length, 3, 'nothing waits any more');
  // kept across a restart
  const again = new Studio({ dir: w.dir, fs: fs.promises, log: quiet, now: () => w.now, emit() {}, open: async () => true, allowOpen: () => true, send: async () => true, paired: () => true, newId: () => 'f'.repeat(16) });
  await again.init();
  assert.strictEqual(again.rec(id).state, 'failed');
});

test('3.3A: PCBs — a ready board opened here becomes a laptop record; a phone PCB changed here keeps its base', async () => {
  const w = mk33(); await w.s.init();
  const d1 = { id: 'flasher-x1', name: 'LED ఫ్లాషర్', board: { w: 48, h: 36 }, parts: [{ ref: 'R1' }], nets: [] };
  const id = await w.s.update('', { design: d1 });
  assert.strictEqual(id, 'pcb-flasher-x1');
  assert.ok(w.s.rec(id).dirty && w.s.rec(id).origin === 'laptop');
  assert.deepStrictEqual(w.s.pcbList().map((x) => x.id), ['flasher-x1']);
  await w.s.onShow({ kind: 'pcb', key: 'd_led1', ver: 4242, item: PCB }, 1);
  const pid = await w.s.update('pcb-d_led1', { design: { ...PCB.design, parts: [...PCB.design.parts, { ref: 'C1' }] } });
  assert.strictEqual(pid, 'pcb-d_led1');
  await w.s.toPhone(pid);
  const f = w.sent[0][1];
  assert.deepStrictEqual([f.kind, f.key, f.base], ['pcb', 'd_led1', 4242]);
  assert.strictEqual(f.item.design.parts.length, 3);
  await assert.rejects(w.s.update('3d-x', { board: BOARD }), Bad, 'a 3D model is not changed here');
});

test('3.3A: the phone sends the same thing again while the laptop has unsent changes — both are kept', async () => {
  const w = mk33(); await w.s.init();
  await w.s.onShow({ kind: 'lab', key: '1764299200000', ver: 10, item: LAB }, 1);
  await w.s.update('lab-1764299200000', { board: BOARD });
  assert.ok(w.s.rec('lab-1764299200000').dirty);
  w.now += 5000;
  await w.s.onShow({ kind: 'lab', key: '1764299200000', ver: 20, item: LAB }, 1);
  const l = w.s.list();
  const copy = l.find((x) => x.id.startsWith('lab-1764299200000-pc'));
  assert.ok(copy && copy.dirty && copy.origin === 'laptop' && /ల్యాప్‌టాప్/.test(copy.title), 'the laptop\'s changes kept as their own record');
  const ph = w.s.rec('lab-1764299200000');
  assert.ok(!ph.dirty && ph.ver === 20, 'the phone\'s new version is the main one');
  const c = await w.s.get(copy.id);
  assert.strictEqual(c.item.board.parts.length, 2);
});

test('3.3A: 🏆 the hand-made 3D showpieces, read-only, from the copied folder', async () => {
  const w = mk33(); await w.s.init();
  const l = await w.s.showpieces();
  assert.deepStrictEqual(l.map((x) => [x.id, x.title, x.n]), [['sp-bike', 'బైక్', 1]], 'a bad file name is skipped');
  const r = await w.s.get('sp-bike');
  assert.strictEqual(r.kind, '3d'); assert.strictEqual(r.origin, 'showpiece');
  assert.strictEqual(r.item.parts[0].label, 'ఫ్రేమ్');
  assert.ok(!('showpiece' in r.item));
  assert.strictEqual(await w.s.get('sp-../x'), null);
  assert.strictEqual(await w.s.get('sp-nope'), null);
  assert.strictEqual(w.s.list().length, 0, 'showpieces are not put on his shelf');
});
