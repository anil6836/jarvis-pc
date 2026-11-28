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
