'use strict';
// Phase 2 desk tests: running the laptop (with a pretend Windows helper), the yes-gate, phone commands over the link.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const { Pc, matchApp, firstVideoId, siteUrl, blocked } = require('../src/main/pc');
const { isYes, Gate } = require('../src/main/confirm');
const { WinHelper } = require('../src/main/winhelper');
const tools = require('../src/main/tools');
const ai = require('../src/main/ai');
const { Link } = require('../src/main/link');
const L = require('../src/main/linkcrypto');
const { Store, DEFAULTS, merge } = require('../src/main/store');

const quiet = { info() {}, warn() {} };
const APPS = [
  { name: 'Uninstall Google Chrome', id: 'Uninstall.Chrome' }, { name: 'Zoom Setup', id: 'ZoomSetup' },
  { name: 'Google Chrome', id: 'Chrome' }, { name: 'Microsoft Edge', id: 'MSEdge' }, { name: 'Notepad', id: 'Microsoft.WindowsNotepad_8wekyb3d8bbwe!App' },
  { name: 'Calculator', id: 'Microsoft.WindowsCalculator_8wekyb3d8bbwe!App' }, { name: 'Settings', id: 'windows.immersivecontrolpanel_cw5n1h2txyewy!microsoft.windows.immersivecontrolpanel' },
  { name: 'File Explorer', id: 'Microsoft.Windows.Explorer' }, { name: 'VLC media player', id: '{6D809377}\\VideoLAN\\VLC\\vlc.exe' },
  { name: 'Visual Studio Code', id: 'Microsoft.VisualStudioCode' }, { name: 'PhonePe', id: 'PhonePe.App' }, { name: 'YONO SBI', id: 'Yono.App' },
  { name: 'Notepad++', id: 'notepad++' },
];

function fakeHelper(state) {
  const calls = [];
  return {
    calls,
    async call(cmd, args) {
      calls.push([cmd, args]);
      switch (cmd) {
        case 'apps': return { apps: APPS };
        case 'launch': return { started: true };
        case 'windows': return { windows: [{ name: 'chrome', pid: 11, title: 'YouTube - Google Chrome' }, { name: 'chrome', pid: 12, title: 'Gmail' }, { name: 'Jarvis PC', pid: 99, title: 'Jarvis PC' }, { name: 'notepad', pid: 20, title: 'notes.txt - Notepad' }, { name: 'notepad++', pid: 23, title: 'todo.txt - Notepad++' }, { name: 'CalculatorApp', pid: 21, title: 'Calculator' }, { name: 'code', pid: 22, title: 'main.js' }].concat(state.extraWindows || []) };
        case 'close': return { asked: true };
        case 'volume_get': return { level: state.vol, muted: state.muted };
        case 'volume_set': state.vol = args.level; state.muted = false; return { level: state.vol, muted: false };
        case 'mute': state.muted = args.on; return { muted: state.muted };
        case 'brightness_get': if (state.noBright) throw new Error('no built-in screen brightness'); return { level: state.bright };
        case 'brightness_set': if (!state.stuckBright) state.bright = args.level; return { level: args.level, now: state.bright };
        case 'key': state.keys = (state.keys || []).concat(args.key); return { sent: args.key };
        case 'media': {   // pretend Windows "now playing" sessions
          if (state.noSmtc) throw new Error('smtc_unavailable');
          const ss = state.sessions || [];
          if (!ss.length) return { act: args.act, none: true };
          let act = args.act; const playing = ss.filter((x) => x.status === 'Playing');
          if (act === 'toggle') act = playing.length ? 'pause' : 'play';
          if (act === 'pause') { if (!playing.length) return { act, nothing: true }; playing.forEach((x) => { x.status = 'Paused'; }); return { act, done: playing.map((x) => x.app), playingNow: 0 }; }
          if (act === 'play') { if (playing.length) return { act, already: true, app: playing[0].app }; const q = ss.find((x) => x.status === 'Paused'); if (!q) return { act, nothing: true }; q.status = 'Playing'; return { act, done: [q.app], playingNow: 1 }; }
          return { act, done: [ss[0].app], playingNow: playing.length };
        }
        case 'battery': return { present: true, percent: 64, charging: true };
        case 'front': return state.front;
        default: throw new Error('unknown command');
      }
    },
  };
}
function makePc(extra) {
  const state = { vol: 40, muted: false, bright: 50, front: { name: 'chrome', title: 'YouTube - Google Chrome', pid: 11 } };
  const opened = [];
  const helper = fakeHelper(state);
  const pc = new Pc({ helper, openExternal: async (u) => { opened.push(u); }, openPath: async (p) => { opened.push(p); return ''; }, fetch: async () => ({ ok: false }), log: quiet, home: os.tmpdir(), fsp: fs.promises, ...extra });
  return { pc, state, opened, helper };
}

test('bank / payment web addresses are refused even when written joined-up', async () => {
  const { blockedUrl, blockedSearch } = require('../src/main/pc');
  for (const u of ['https://www.hdfcbank.com', 'https://www.icicibank.com/', 'https://www.axisbank.com', 'https://www.bankofbaroda.in', 'https://canarabank.com', 'https://www.pnbindia.in', 'https://www.idfcfirstbank.com', 'https://www.unionbankofindia.co.in', 'https://www.paypal.com', 'https://retail.onlinesbi.sbi', 'https://paytm.com', 'https://pay.google.com', 'https://www.amazon.in/amazonpay/home', 'https://kite.zerodha.com'])
    assert.ok(blockedUrl(u), u);
  for (const u of ['https://www.youtube.com', 'https://eenadu.net', 'https://www.spotify.com', 'https://www.google.com/search?q=weather', 'https://te.wikipedia.org']) assert.ok(!blockedUrl(u), u);
  const { pc } = makePc();
  assert.strictEqual((await pc.openSite('hdfcbank.com')).code, 'not_allowed');
  assert.ok(blockedSearch('sbi net banking login') && blockedSearch('phonepe password reset'));
  for (const q of ['pay commission 2026', 'x axis y axis graph', 'kite festival Sankranti', 'hdfc bank ifsc guntur', 'home loan interest']) assert.ok(!blockedSearch(q), q);
});

test('apps: names, aliases, near misses; banking apps refused', async () => {
  assert.strictEqual(matchApp(APPS, 'chrome').app.name, 'Google Chrome');
  assert.strictEqual(matchApp(APPS, 'Notepad').app.name, 'Notepad', 'exact beats Notepad++');
  assert.strictEqual(matchApp(APPS, 'vs code').app.name, 'Visual Studio Code');
  assert.strictEqual(matchApp(APPS, 'calc').app.name, 'Calculator');
  assert.strictEqual(matchApp(APPS, 'vlc').app.name, 'VLC media player');
  const { pc, helper, opened } = makePc();
  assert.strictEqual((await pc.openApp('Chrome')).te, 'Google Chrome తెరిచాను.');
  assert.deepStrictEqual(helper.calls.find((c) => c[0] === 'launch')[1], { id: 'Chrome' });
  assert.strictEqual((await pc.openApp('phonepe')).code, 'not_allowed');
  assert.strictEqual((await pc.openApp('YONO SBI')).code, 'not_allowed');
  assert.strictEqual((await pc.openApp('బ్యాంక్ app')).code, 'not_allowed');
  const nf = await pc.openApp('Photoshop'); assert.strictEqual(nf.code, 'not_found');
  assert.strictEqual((await pc.openApp('uninstall')).code, 'not_found', 'uninstall entries are never offered');
  const yt = await pc.openApp('youtube'); assert.ok(yt.ok && opened.includes('https://www.youtube.com'), 'a site name falls back to the website');
  assert.ok(blocked('Google Pay') && blocked('net banking') && !blocked('Spotify') && !blocked('Display settings'));
});

test('close app: graceful close of matching windows, never Jarvis PC itself', async () => {
  const { pc, helper } = makePc();
  const r = await pc.closeApp('chrome');
  assert.ok(r.ok);
  assert.deepStrictEqual(helper.calls.filter((c) => c[0] === 'close').map((c) => c[1].pid), [11, 12]);
  assert.strictEqual((await pc.closeApp('Jarvis PC')).code, 'not_found');
  assert.strictEqual((await pc.closeApp('excel')).code, 'not_found');
  assert.strictEqual((await pc.closeApp('c')).code, 'not_found', 'one letter never closes "c…" apps');
  helper.calls.length = 0;
  assert.ok((await pc.closeApp('Notepad')).ok);
  assert.deepStrictEqual(helper.calls.filter((c) => c[0] === 'close').map((c) => c[1].pid), [20], 'Notepad closes notepad.exe only — never Notepad++');
  helper.calls.length = 0;
  assert.ok((await pc.closeApp('calculator')).ok);
  assert.deepStrictEqual(helper.calls.filter((c) => c[0] === 'close').map((c) => c[1].pid), [21], 'by its program name CalculatorApp');
  const yt = await pc.closeApp('youtube');
  assert.strictEqual(yt.code, 'not_allowed', 'a browser tab is never closed (that would close every Chrome window)');
  assert.ok(!helper.calls.some((c) => c[0] === 'close' && (c[1].pid === 11 || c[1].pid === 12)));
  assert.strictEqual((await pc.closeApp('main')).code, 'not_found', 'never by window title');
});

test('sites, search and YouTube first video', async () => {
  assert.strictEqual(siteUrl('gmail'), 'https://mail.google.com');
  assert.strictEqual(siteUrl('eenadu.net'), 'https://eenadu.net/');
  assert.strictEqual(siteUrl('javascript:alert(1)'), null);
  assert.strictEqual(siteUrl('file:///C:/x'), null);
  const html = 'xx "itemSectionRenderer" ... "videoRenderer":{"videoId":"AbC_dEf-123","thumbnail" ... "videoRenderer":{"videoId":"ZZZZZZZZZZZ"';
  assert.strictEqual(firstVideoId(html), 'AbC_dEf-123');
  const { pc, opened } = makePc({ fetch: async (u) => { assert.ok(u.startsWith('https://www.youtube.com/results?search_query=telugu%20songs')); return { ok: true, text: async () => html }; } });
  assert.ok((await pc.youtube('telugu songs')).ok);
  assert.strictEqual(opened.pop(), 'https://www.youtube.com/watch?v=AbC_dEf-123');
  const b = makePc({ fetch: async () => { throw new Error('offline'); } });
  await b.pc.youtube('x'); assert.ok(b.opened.pop().startsWith('https://www.youtube.com/results'), 'falls back to the results page');
  assert.strictEqual((await pc.openSite('onlinesbi.sbi')).code, 'not_allowed');
  assert.strictEqual((await pc.search('hdfc netbanking login')).code, 'not_allowed');
  await pc.search('guntur weather'); assert.strictEqual(opened.pop(), 'https://www.google.com/search?q=guntur%20weather');
});

test('files: found by name words and kind, newest first; programs never opened', async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'jpc-files-'));
  fs.mkdirSync(path.join(root, 'Docs', 'deep'), { recursive: true });
  fs.mkdirSync(path.join(root, 'node_modules'));
  const mk = (rel, ageMin) => { const p = path.join(root, rel); fs.writeFileSync(p, 'x'); const t = (Date.now() - ageMin * 60e3) / 1000; fs.utimesSync(p, t, t); };
  mk('Docs/bike insurance 2026.pdf', 5); mk('Docs/deep/Bike-Insurance-old.pdf', 500); mk('Docs/bike photo.jpg', 1);
  mk('node_modules/bike insurance.pdf', 0); mk('Docs/bike insurance setup.exe', 0);
  const shown = [];
  const { pc, opened } = makePc({ roots: [root], showInFolder: (p) => shown.push(p) });
  const r = await pc.findFiles('Bike insurance', 'pdf');
  assert.ok(r.ok); assert.deepStrictEqual(r.data.files.map((f) => f.name), ['bike insurance 2026.pdf', 'Bike-Insurance-old.pdf'], 'words match inside names, any case; newest first; node_modules skipped');
  const all = await pc.findFiles('bike');
  assert.deepStrictEqual(all.data.files.map((f) => f.name), ['bike insurance setup.exe', 'bike photo.jpg', 'bike insurance 2026.pdf', 'Bike-Insurance-old.pdf']);
  assert.strictEqual((await pc.openFound(1)).code, 'not_allowed', '.exe is never opened');
  assert.ok(shown.pop().endsWith('bike insurance setup.exe'), '…its folder is shown instead');
  const { canOpen } = require('../src/main/pc');
  for (const n of ['a.url', 'a.website', 'a.appref-ms', 'a.py', 'a.iso', 'a.vhdx', 'a.msix', 'a.settingcontent-ms', 'a.lnk', 'a.exe']) assert.ok(!canOpen(n), n);
  for (const n of ['a.pdf', 'A.JPG', 'a.docx', 'a.mp4', 'a.zip']) assert.ok(canOpen(n), n);
  assert.ok((await pc.openFound(2)).ok); assert.ok(opened.pop().endsWith('bike photo.jpg'));
  assert.strictEqual((await pc.openFound(9)).ok, false);
  assert.strictEqual((await pc.findFiles('zzzz-nothing')).code, 'not_found');
});

test('sound, brightness, media keys, battery status', async () => {
  const { pc, state } = makePc();
  assert.strictEqual((await pc.volume({ level: 30 })).te, 'శబ్దం 30% పెట్టాను.');
  await pc.volume({ change: 10 }); assert.strictEqual(state.vol, 40);
  await pc.volume({ change: 90 }); assert.strictEqual(state.vol, 100, 'capped at 100');
  assert.match((await pc.volume({ mute: true })).te, /mute/);
  assert.match((await pc.volume({ mute: false })).te, /మళ్ళీ/);
  await pc.brightness({ change: -60 }); assert.strictEqual(state.bright, 5, 'never fully dark');
  assert.match((await pc.brightness({ change: -20 })).te, /ఇప్పటికే 5%/, 'already at the lowest: says so');
  state.stuckBright = true;
  const stuck = await pc.brightness({ level: 80 });
  assert.strictEqual(stuck.ok, false); assert.match(stuck.te, /ఇంకా 5% దగ్గరే/, 'read back: a screen that does not change is told honestly');
  state.stuckBright = false;
  assert.strictEqual((await pc.media('jump')).ok, false);
  const st = await pc.status(); assert.match(st.te, /బ్యాటరీ 64%, ఛార్జ్ అవుతోంది/); assert.match(st.te, /శబ్దం \d+%/);
  state.noBright = true; await assert.rejects(pc.brightness({ change: 10 }), /no built-in/);
});

test('songs: a real pause / play through Windows sessions — "పాట ఆపు" never starts a song', async () => {
  const { pc, state } = makePc();
  state.sessions = [{ app: 'Chrome', status: 'Playing' }];
  assert.strictEqual((await pc.media('pause')).te, 'పాట ఆపాను.');
  assert.strictEqual(state.sessions[0].status, 'Paused');
  const again = await pc.media('pause');
  assert.strictEqual(again.te, 'ఇప్పుడు ఏ పాటా ప్లే అవ్వడం లేదు.'); assert.strictEqual(state.sessions[0].status, 'Paused', 'a second "ఆపు" does not start it again');
  assert.strictEqual((await pc.media('play')).te, 'పాట మళ్ళీ మొదలుపెట్టాను.'); assert.strictEqual(state.sessions[0].status, 'Playing');
  assert.strictEqual((await pc.media('play')).te, 'పాట ఇప్పటికే ప్లే అవుతోంది.');
  assert.strictEqual((await pc.media('play_pause')).te, 'పాట ఆపాను.', 'the phone ⏯ button: real toggle');
  assert.strictEqual((await pc.media('next')).te, 'తర్వాతి పాట.');
  state.sessions = [];
  assert.strictEqual((await pc.media('play')).code, 'not_found');
  assert.ok(!(state.keys || []).length, 'no media key was pressed while Windows sessions work');
  state.noSmtc = true;
  const k = await pc.media('pause');
  assert.deepStrictEqual(state.keys, ['play_pause']); assert.match(k.te, /చెప్పలేదు/, 'only when Windows has no sessions at all: one key press, said honestly');
});

test('screen: banking / payment / password windows are never sent', async () => {
  const { pc, state } = makePc();
  assert.ok((await pc.screenSafe()).ok);
  state.front = { name: 'msedge', title: 'HDFC Bank NetBanking - Microsoft Edge', pid: 3 }; assert.strictEqual((await pc.screenSafe()).code, 'not_allowed');
  state.front = { name: 'PhonePe', title: 'PhonePe', pid: 4 }; assert.strictEqual((await pc.screenSafe()).code, 'not_allowed');
  state.front = { name: 'chrome', title: 'Sign in - Google Accounts', pid: 5 }; assert.strictEqual((await pc.screenSafe()).code, 'not_allowed');
  state.front = { name: 'chrome', title: 'Enter OTP', pid: 5 }; assert.strictEqual((await pc.screenSafe()).code, 'not_allowed');
  state.front = { name: 'notepad', title: 'notes.txt - Notepad', pid: 20 };
  assert.ok((await pc.screenSafe()).ok);
  state.extraWindows = [{ name: 'msedge', pid: 30, title: 'ICICI Bank - Login' }];
  assert.strictEqual((await pc.screenSafe()).code, 'not_allowed', 'a bank window beside / behind also stops it');
  state.extraWindows = [{ name: 'Bitwarden', pid: 31, title: 'Bitwarden' }];
  assert.strictEqual((await pc.screenSafe()).code, 'not_allowed', 'password managers too');
});

test('yes-gate: only his later yes; never the model alone', () => {
  let t = 1000; const g = new Gate(() => t);
  assert.ok(isYes('అవును చేయి') && isYes('ok') && isYes('సరే Jarvis') && isYes('yes, shutdown') && isYes('హా, ఆపేయ్'));
  for (const t of ['వద్దు', 'no, cancel', 'ఏంటి?', 'notepad ఓపెన్ చేయి', 'youtube లో పాట పెట్టు', 'నాకు సహాయం కావాలి', 'హాయ్', 'ok కానీ ముందు notepad తెరువు', 'అవును కాదు'])
    assert.ok(!isYes(t), t);
  const q = g.request('shutdown', true, 5, 'window', 'shutdown చేయి');   // model says confirmed on the FIRST turn
  assert.notStrictEqual(q, 'go', 'confirmed on the same turn is not enough');
  assert.notStrictEqual(g.request('shutdown', true, 6, 'window', 'ఏంటి?'), 'go', 'not a yes');
  g.request('shutdown', false, 7, 'window', 'shutdown');
  assert.notStrictEqual(g.request('shutdown', true, 8, 'phone', 'అవును'), 'go', 'a yes from another place does not count');
  g.request('shutdown', false, 9, 'window', 'shutdown');
  assert.notStrictEqual(g.request('restart', true, 10, 'window', 'అవును'), 'go', 'other action');
  g.request('sleep', false, 11, 'window', 'sleep'); t += 130e3;
  assert.notStrictEqual(g.request('sleep', true, 12, 'window', 'అవును'), 'go', 'too late');
  g.request('sleep', false, 13, 'window', 'sleep');
  assert.strictEqual(g.request('sleep', true, 14, 'window', 'అవును, పెట్టు'), 'go');
  const p = g.request('restart', false, 15, 'window', 'restart');
  assert.strictEqual(g.answer(p.id + 1), null); assert.strictEqual(g.answer(p.id), 'restart'); assert.strictEqual(g.answer(p.id), null, 'once');
});

test('brain gets ONE laptop job menu only when the laptop runner is there; dispatch works', async () => {
  assert.ok(!tools.declsFor({}).some((d) => d.name === 'laptop'));
  const decl = tools.declsFor({ pc: () => {} }).find((d) => d.name === 'laptop');
  for (const j of ['media', 'volume', 'brightness', 'open_app', 'close_app', 'youtube', 'find_files', 'sleep', 'look_at_screen']) assert.ok(decl.parameters.properties.job.enum.includes(j), j);
  assert.ok(!('confirmed' in decl.parameters.properties), 'the brain can never say "he said yes"');
  const r = await tools.run('laptop', { job: 'open_app', name: 'chrome' }, { pc: async (job, a) => ({ ok: true, te: `${job}:${a.name}` }) });
  assert.strictEqual(r.te, 'open_app:chrome');
  assert.strictEqual((await tools.run('laptop', { job: 'format_disk' }, { pc: async () => ({ ok: true }) })).error, 'unknown_job');
  assert.strictEqual((await tools.run('laptop', { job: 'lock' }, {})).error, 'not_available');
  // the brain loop passes it through (OpenAI shape), and after a laptop job there is NO second brain call
  let bodies = [];
  const ctx = { settings: merge(DEFAULTS, { brain: { provider: 'openai', model: 'm' } }), key: async () => 'k-12345678', log: quiet,
    fetch: async (_u, o) => { bodies.push(JSON.parse(o.body)); return { ok: true, status: 200, json: async () => ({ choices: [{ message: { content: 'సరే, తెరిచాను', tool_calls: [{ id: 'c1', type: 'function', function: { name: 'laptop', arguments: '{"job":"open_app","name":"Google Chrome"}' } }] } }] }) }; },
    pc: async (job, a) => ({ ok: true, te: `${a.name} తెరిచాను.` }) };
  const out = await ai.think(ctx, [], 'Chrome తెరువు');
  assert.strictEqual(bodies.length, 1, 'one brain call');
  assert.ok(bodies[0].tools.some((t) => t.function.name === 'laptop'));
  assert.ok(bodies[0].messages[0].content.includes('laptop tool'));
  assert.strictEqual(out.calls[0].result.te, 'Google Chrome తెరిచాను.');
});

test('eyes: one screen picture to his own brain, per company shape', async () => {
  const jpeg = Buffer.from([0xff, 0xd8, 0xff, 0xd9]);
  const shapes = {
    openai: (b) => b.messages[0].content[1].image_url.url.startsWith('data:image/jpeg;base64,'),
    gemini: (b) => b.contents[0].parts[0].inlineData.mimeType === 'image/jpeg',
    anthropic: (b) => b.messages[0].content[0].source.media_type === 'image/jpeg',
  };
  const answers = {
    openai: { choices: [{ message: { content: 'Chrome లో YouTube ఉంది.' } }] },
    gemini: { candidates: [{ content: { parts: [{ text: 'Chrome లో YouTube ఉంది.' }] } }] },
    anthropic: { content: [{ type: 'text', text: 'Chrome లో YouTube ఉంది.' }] },
  };
  for (const p of Object.keys(shapes)) {
    let ok = false;
    const ctx = { settings: merge(DEFAULTS, { brain: { provider: p, model: 'm' } }), key: async () => 'k-12345678', log: quiet,
      fetch: async (_u, o) => { const b = JSON.parse(o.body); ok = shapes[p](b) && JSON.stringify(b).includes('Never read out passwords'); return { ok: true, status: 200, json: async () => answers[p] }; } };
    assert.strictEqual(await ai.see(ctx, 'ఏముంది?', jpeg), 'Chrome లో YouTube ఉంది.');
    assert.ok(ok, p);
  }
});

test('link: phone cmd → laptop job → locked result; ask; bad cid; before pairing', async () => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'jpc-l2-'));
  const crypt = { available: async () => true, encrypt: async (s) => Buffer.from('L:' + s), decrypt: async (b) => String(b).slice(2) };
  const st = new Store(d, crypt);
  const posts = []; const cmds = [];
  const link = new Link({
    fetch: async (url, opts) => { if (opts && opts.method === 'POST') { posts.push(opts.body); return { ok: true, status: 200 }; } return { ok: false, status: 503 }; },
    secret: { get: () => st.getSecret(path.join(d, 'k.json'), 'k'), set: (v) => st.setSecret(path.join(d, 'k.json'), 'k', v) },
    state: { read: () => ({}), write() {} }, log: quiet, emit() {}, version: '1.0.2', now: () => 1764300000000,
    onCommand: async (m) => { cmds.push(m); if (m.k === 'ask') return { ok: true, te: 'సమాధానం' }; if (m.action === 'big') return { ok: true, te: 'x'.repeat(900), data: { blob: 'y'.repeat(3000) } }; return { ok: true, te: 'ల్యాప్‌టాప్ లాక్ చేశాను.', data: { a: 1 } }; },
  });
  await link.init(); const qr = await link.newPairing(); link.stop();
  const pk = L.derive(L.parseQr(qr).K);
  const msg = (k, f) => ({ event: 'message', id: 'n' + Math.random(), time: 1764300000, message: L.seal(pk, L.DIR_TO_PC, { v: 1, id: L.newId(), t: 1764300000, k, ...f }) });
  await link.handle(msg('cmd', { cid: '00112233aabbccdd', action: 'lock' }));
  assert.strictEqual(cmds.length, 0, 'no commands before hello');
  await link.handle(msg('hello', { name: 'S25', app: '1.0.275' }));
  await link.handle(msg('cmd', { cid: '00112233aabbccdd', action: 'lock' })); await link.idle();
  const res = L.open(pk, L.DIR_TO_PHONE, posts[posts.length - 1]);
  assert.deepStrictEqual({ k: res.k, cid: res.cid, ok: res.ok, te: res.te, data: res.data }, { k: 'result', cid: '00112233aabbccdd', ok: true, te: 'ల్యాప్‌టాప్ లాక్ చేశాను.', data: { a: 1 } });
  await link.handle(msg('cmd', { cid: 'nothex', action: 'lock' }));
  assert.strictEqual(cmds.length, 1, 'bad cid ignored');
  await link.handle(msg('ask', { cid: 'aaaaaaaaaaaaaaaa', text: 'battery ఎంత?' })); await link.idle();
  assert.strictEqual(L.open(pk, L.DIR_TO_PHONE, posts[posts.length - 1]).te, 'సమాధానం');
  await link.handle(msg('cmd', { cid: 'bbbbbbbbbbbbbbbb', action: 'big' })); await link.idle();
  const big = L.open(pk, L.DIR_TO_PHONE, posts[posts.length - 1]);
  assert.ok(big.te.length <= 600); assert.ok(!('data' in big), 'too-big data left out');
  assert.ok(posts[posts.length - 1].length < 4000, 'fits one ntfy message');
  const tel = link.fit('cccccccccccccccc', { ok: true, te: 'ల్యాప్‌టాప్'.repeat(200), data: { x: 'అ'.repeat(700) } });
  assert.ok(Buffer.byteLength(JSON.stringify(tel)) * 4 / 3 + 120 <= 3800, 'Telugu text + data kept under the ntfy limit');
});

test('link: a slow phone question never holds up a lock / cancel that comes after it', async () => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'jpc-l3-'));
  const crypt = { available: async () => true, encrypt: async (s) => Buffer.from('L:' + s), decrypt: async (b) => String(b).slice(2) };
  const st = new Store(d, crypt);
  const order = []; let release;
  const slow = new Promise((r) => { release = r; });
  const link = new Link({
    fetch: async (url, opts) => { if (opts && opts.method === 'POST') return { ok: true, status: 200 }; return { ok: false, status: 503 }; },
    secret: { get: () => st.getSecret(path.join(d, 'k.json'), 'k'), set: (v) => st.setSecret(path.join(d, 'k.json'), 'k', v) },
    state: { read: () => ({}), write() {} }, log: quiet, emit() {}, version: '1', now: () => 1764300000000,
    onCommand: async (m) => { if (m.k === 'ask') { await slow; order.push('ask'); } else order.push(m.action); return { ok: true, te: 'ok' }; },
  });
  await link.init(); const qr = await link.newPairing(); link.stop();
  const pk = L.derive(L.parseQr(qr).K);
  const msg = (k, f) => ({ event: 'message', id: 'n' + Math.random(), time: 1764300000, message: L.seal(pk, L.DIR_TO_PC, { v: 1, id: L.newId(), t: 1764300000, k, ...f }) });
  await link.handle(msg('hello', { name: 'S25' }));
  await link.handle(msg('ask', { cid: 'aaaaaaaaaaaaaaaa', text: 'long' }));
  await link.handle(msg('cmd', { cid: 'bbbbbbbbbbbbbbbb', action: 'cancel_shutdown' }));
  await new Promise((r) => setTimeout(r, 20));
  assert.deepStrictEqual(order, ['cancel_shutdown'], 'cancel ran while the question was still thinking');
  release(); await link.idle();
  assert.deepStrictEqual(order, ['cancel_shutdown', 'ask']);
});

test('helper: refuses honestly off Windows; JSON-lines protocol with a pretend PowerShell', async () => {
  const h = new WinHelper({ script: 'x.ps1', log: quiet, platform: 'linux' });
  await assert.rejects(h.call('ping'), /not_windows/);
  const { PassThrough } = require('node:stream');
  const { EventEmitter } = require('node:events');
  const spawnFn = () => {
    const p = new EventEmitter(); p.stdin = new PassThrough(); p.stdout = new PassThrough(); p.stderr = new PassThrough(); p.kill = () => p.emit('exit', 0);
    p.stdout.write('\uFEFF{"id":0,"ok":true,"data":{"ready":true}}\n');
    p.stdin.on('data', (b) => { for (const line of b.toString().split('\n').filter(Boolean)) { const m = JSON.parse(line); p.stdout.write(JSON.stringify(m.cmd === 'ping' ? { id: m.id, ok: true, data: { pong: true } } : { id: m.id, ok: false, error: 'unknown command' }) + '\n'); } });
    return p;
  };
  const w = new WinHelper({ script: 'x.ps1', log: quiet, platform: 'win32', spawnFn });
  assert.deepStrictEqual(await w.call('ping'), { pong: true });
  await assert.rejects(w.call('nope'), /unknown command/);
  w.stop();
});
