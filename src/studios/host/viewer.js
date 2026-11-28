// 🗂️ 3.2: the laptop's viewer. It opens the phone's own studio page in the frame below and speaks to it exactly as the
// phone's screen does (one message port, the same JSON messages): 🛠️ a 3D model, 🎮 a game, ⚡ a circuit or 🔌 a PCB that
// came from his phone. Things only the phone can do (its AI, camera, mic, sharing) are said plainly; nothing is sent
// anywhere — this window has no network. Changes made here are not sent back to the phone (that is phase 3.3).
(function () {
  'use strict';
  const jv = window.jv;
  const $ = (id) => document.getElementById(id);
  const PAGE = { '3d': 'jstudio://workshop/harness.html', game: 'jstudio://games/harness.html', lab: 'jstudio://circuit/lab.html', pcb: 'jstudio://pcb/pcb.html' };
  const KIND_TE = { '3d': '🛠️ 3D', game: '🎮 ఆట', lab: '⚡ సర్క్యూట్', pcb: '🔌 PCB' };
  const PHONE_ONLY = '📱 ఇది ఫోన్‌లోనే పనిచేస్తుంది (ల్యాప్‌టాప్‌లో చూడటానికి మాత్రమే).';
  const AI_ONLY = '🤖 AI పనులు ఫోన్‌లోనే — ఫోన్‌లో అడగండి. ల్యాప్‌టాప్ ఏ AI నీ పిలవదు, ఖర్చు ₹0.';
  let rec = null, it = null, kind = '', port = null, frame = null;
  const st = { startAt: 0, spin: true, apart: false, labels: true, night: false, full: false, ok: 0, bad: [], playing: false, paused: false, muted: false, best: 0, toldEdits: false };
  const reqs = {};   // snap requests waiting for their picture

  // ------------------------------------------------------------ small helpers

  function send(m) { if (port) port.postMessage(JSON.stringify(m)); }
  function status(t, cls) { const s = $('status'); s.textContent = t || ''; s.className = 'status' + (cls ? ' ' + cls : ''); }
  let toastT = 0;
  function toast(t, ms, action) {
    const el = $('toast');
    el.textContent = '';
    el.appendChild(document.createTextNode(t));
    if (action) { const b = document.createElement('button'); b.textContent = action.label; b.onclick = action.fn; el.appendChild(b); }
    el.classList.add('on');
    clearTimeout(toastT);
    toastT = setTimeout(() => el.classList.remove('on'), ms || 4000);
  }
  function button(label, title, fn, cls) {
    const b = document.createElement('button');
    b.type = 'button'; b.textContent = label; b.title = title || label; if (cls) b.className = cls;
    b.addEventListener('click', fn);
    $('tools').appendChild(b);
    return b;
  }
  function sep() { const s = document.createElement('span'); s.className = 'sep'; $('tools').appendChild(s); }
  function toggle(b, on) { b.classList.toggle('on', !!on); b.setAttribute('aria-pressed', on ? 'true' : 'false'); }
  function safeName(s) { return String(s || 'jarvis').replace(/[\\/:*?"<>|\u0000-\u001f]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 60) || 'jarvis'; }
  function stamp() { const d = new Date(), p = (n) => String(n).padStart(2, '0'); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}.${p(d.getMinutes())}`; }
  function newReq(what) { const r = Math.random().toString(16).slice(2, 12); reqs[r] = what; return r; }

  async function saveFile(name, data, enc) {
    const r = await jv.save(name, data, enc);
    if (r && r.ok) toast('💾 సేవ్ అయింది: ' + r.where, 7000, { label: '📂 చూపించు', fn: () => jv.showFile(r.where) });
    else toast('⚠️ సేవ్ కాలేదు' + (r && r.te ? ': ' + r.te : '.'), 6000);
    return r;
  }

  function common() {
    sep();
    const f = button('⛶', 'పూర్తి స్క్రీన్ (Esc తో బయటకి)', () => jv.full(!st.full));
    jv.onFull((on) => { st.full = !!on; document.body.classList.toggle('full', st.full); toggle(f, st.full); if (st.full) toast('⛶ పూర్తి స్క్రీన్ · బయటకి రావాలంటే Esc', 2500); });
    button('✕', 'మూసేయి', () => jv.close());
  }

  // ------------------------------------------------------------ 🛠️ a 3D model (the phone's workshop stage)

  const MODEL = {
    tools() {
      const spin = button('🔄 తిప్పు', 'తనంతట తిరగటం', () => { st.spin = !st.spin; send({ t: 'spin', on: st.spin }); toggle(spin, st.spin); });
      toggle(spin, st.spin);
      const apart = button('💥 విడదీయి', 'భాగాలు విడదీసి చూపించు', () => { st.apart = !st.apart; send({ t: 'explode', on: st.apart }); toggle(apart, st.apart); });
      const names = button('🏷️ పేర్లు', 'భాగాల పేర్లు', () => { st.labels = !st.labels; send({ t: 'labels', on: st.labels }); toggle(names, st.labels); });
      toggle(names, st.labels);
      const night = button('🌙 రాత్రి', 'రాత్రి / పగలు వెలుగు', () => { st.night = !st.night; send({ t: 'light', mode: st.night ? 'night' : 'day' }); toggle(night, st.night); });
      sep();
      for (const [dir, te] of [['front', 'ముందు'], ['side', 'పక్క'], ['top', 'పైన'], ['iso', 'వాలుగా']]) {
        button(te, te + ' నుంచి చూడు', () => { st.spin = false; toggle(spin, false); send({ t: 'spin', on: false }); send({ t: 'view', dir }); });
      }
      button('⟲ మొత్తం', 'మొత్తం బొమ్మ కనిపించేలా', () => send({ t: 'frame' }));
      button('📸 ఫోటో', 'ఈ వ్యూ PNG గా సేవ్', () => send({ t: 'snap', req: newReq('3d'), clean: true, most: 1600 }));
      $('hint').textContent = '🖱️ లాగితే తిరుగుతుంది · వీల్ = జూమ్ · కుడి క్లిక్ లాగితే జరుగుతుంది';
    },
    start() {
      status('బెంచ్ మీద పెడుతున్నాను…');
      send({ t: 'reset' });
      for (const p of it.parts) send({ t: 'part', id: p.id, code: p.code, label: p.label || p.status || p.id });
      send({ t: 'gone', list: it.gone || [] });
      send({ t: 'paint', list: it.paints || [] });
    },
    from(m) {
      if (m.t === 'ok') { st.ok++; status(`✓ ${st.ok} / ${it.parts.length} భాగాలు${st.bad.length ? ` · ⚠️ ${st.bad.length} నడవలేదు` : ''}`, st.bad.length ? 'bad' : 'good'); }
      else if (m.t === 'err') { st.bad.push(m.id); status(`✓ ${st.ok} / ${it.parts.length} భాగాలు · ⚠️ ${st.bad.length} నడవలేదు`, 'bad'); }
      else if (m.t === 'pick' && m.label) status('👆 ' + m.label);
      else if (m.t === 'file' && reqs[m.req]) {
        delete reqs[m.req];
        if (m.data) saveFile(`${safeName(rec.title)} 3D ${stamp()}.png`, m.data, 'b64');
      }
    },
  };

  // ------------------------------------------------------------ 🎮 a game (the phone's sealed game stage)

  const GAME = {
    tools() {
      GAME.play = button('▶ ఆడు', 'ఆట మొదలుపెట్టు', () => GAME.go(), 'main');
      GAME.pause = button('⏸ ఆపు', 'ఆటని ఆపు / మళ్ళీ', () => { if (st.paused) send({ t: 'resume' }); else send({ t: 'pause' }); });
      GAME.pause.disabled = true;
      const mute = button('🔊', 'శబ్దం ఆపు / పెట్టు', () => { st.muted = !st.muted; send({ t: 'mute', on: st.muted }); mute.textContent = st.muted ? '🔇' : '🔊'; });
      $('hint').textContent = '🖱️ క్లిక్ / లాగటం = టచ్ · ← → ↑ ↓ = ఫోన్ వంచినట్టు';
    },
    aspect() { const r = $('stage').getBoundingClientRect(); return r.width > 0 && r.height > 0 ? Math.max(r.width, r.height) / Math.min(r.width, r.height) : 1.6; },
    start() {
      st.best = it.best || 0;
      status((it.how ? 'ఎలా ఆడాలి: ' + it.how + ' · ' : '') + '▶ ఆడు నొక్కండి');
      send({ t: 'reset', screen: it.screen, aspect: GAME.aspect(), best: st.best, how: it.how || '', title: it.title || '', hero: it.heroPng || '' });
      for (const p of it.parts) send({ t: 'part', id: p.id, code: p.code });
      send({ t: 'preview' });
    },
    go() { send({ t: 'start', best: st.best }); st.playing = true; st.paused = false; GAME.look(); status(`🎮 ఆట నడుస్తోంది · 🏆 ${st.best}`, 'good'); if (frame) frame.focus(); },
    look() {
      GAME.play.textContent = st.playing ? '↻ మళ్ళీ' : '▶ ఆడు';
      GAME.pause.disabled = !st.playing;
      GAME.pause.textContent = st.paused ? '▶ కొనసాగించు' : '⏸ ఆపు';
    },
    from(m) {
      if (m.t === 'state') { st.paused = m.state === 'paused'; if (m.state === 'play') st.playing = true; GAME.look(); }
      else if (m.t === 'over') {
        const s = Math.round(m.score || 0);
        if (s > st.best) { st.best = s; toast(`🏆 కొత్త రికార్డు: ${s}`, 5000); } else toast((m.won ? '🎉 గెలిచారు! ' : 'ఆట అయిపోయింది · ') + `స్కోర్ ${s} · 🏆 ${st.best}`, 5000);
        st.playing = false; st.paused = false; GAME.look(); status(`స్కోర్ ${s} · 🏆 ${st.best} · మళ్ళీ ఆడాలంటే ↻`);
      } else if (m.t === 'exit') { st.playing = false; st.paused = false; GAME.look(); send({ t: 'preview' }); }
      else if (m.t === 'err') status('⚠️ ఆటలో ఒక భాగం నడవలేదు' + (m.id ? ' (' + m.id + ')' : ''), 'bad');
    },
    keys: { ArrowLeft: false, ArrowRight: false, ArrowUp: false, ArrowDown: false },
    key(k, down) {
      if (!(k in GAME.keys) || GAME.keys[k] === down) return;
      GAME.keys[k] = down;
      const K = GAME.keys;
      send({ t: 'tilt', x: (K.ArrowRight ? 0.8 : 0) - (K.ArrowLeft ? 0.8 : 0), y: (K.ArrowDown ? 0.8 : 0) - (K.ArrowUp ? 0.8 : 0) });
    },
  };

  // ------------------------------------------------------------ ⚡ a circuit (the phone's circuit lab page)

  const LAB = {
    tools() {
      button('📸 ఫోటో', 'సర్క్యూట్ PNG గా సేవ్', () => send({ t: 'snap', req: newReq('lab'), w: 1600 }));
      $('hint').textContent = '🖱️ స్విచ్‌లు, బల్బులు క్లిక్ చేసి చూడండి · ఇక్కడి మార్పులు ఫోన్‌కి వెళ్ళవు';
    },
    start() {
      const board = Object.assign({}, it.board);
      if (!board.title) board.title = it.title;
      send({ t: 'init', store: {}, board });
      setTimeout(() => send({ t: 'fit' }), 400);
      status('⚡ సిమ్యులేషన్ ల్యాప్‌టాప్‌లోనే నడుస్తోంది · ₹0', 'good');
    },
    from(m) {
      if (m.t === 'makeboard') toast('🔌 బోర్డ్ తయారీ (AI) ఫోన్‌లోనే. ' + AI_ONLY, 6000);
      else if (m.t === 'needai') toast(AI_ONLY, 6000);
      else if (m.t === 'changed' && !st.toldEdits && Date.now() - st.startAt > 4000) { st.toldEdits = true; toast('✏️ ఇక్కడ మార్చినవి ఫోన్‌కి వెళ్ళవు (దశ 3.3 లో వస్తుంది).', 5000); }
      else if (m.t === 'file' && reqs[m.req]) {
        delete reqs[m.req];
        if (m.data) saveFile(`${safeName(rec.title)} సర్క్యూట్ ${stamp()}.png`, m.data, 'b64'); else toast('బోర్డ్ ఖాళీగా ఉంది.');
      }
    },
  };

  // ------------------------------------------------------------ 🔌 a PCB (the phone's PCB studio page)

  const PCB = {
    tools() { $('hint').textContent = '🏭 ఫ్యాక్టరీ ఫైల్స్ (Gerber / BOM / KiCad) ల్యాప్‌టాప్‌లో సేవ్ అవుతాయి · ఇక్కడి మార్పులు ఫోన్‌కి వెళ్ళవు'; },
    async start() {
      const list = await jv.pcbList();
      const scr = await jv.screen();
      send({ t: 'init', list, scr, learn: { d: {} }, drawer: { items: {} }, cur: it.design, tab: 'pcb' });
      status('🔌 బోర్డ్ ల్యాప్‌టాప్‌లో · ₹0', 'good');
    },
    async from(m) {
      switch (m.t) {
        case 'save':
          if (!st.toldEdits && Date.now() - st.startAt > 4000) { st.toldEdits = true; toast('✏️ ఇక్కడ మార్చినవి ఫోన్‌కి వెళ్ళవు (దశ 3.3 లో వస్తుంది).', 5000); }
          break;
        case 'zip': case 'csv': {
          const r = await jv.save(safeName(String(m.name || 'pcb').replace(/\.(zip|csv)$/i, '')) + (m.t === 'zip' ? '.zip' : '.csv'), m.t === 'zip' ? m.data : m.text, m.t === 'zip' ? 'b64' : 'text');
          if (r && r.ok) { send({ t: 'saved', where: r.where }); toast('💾 సేవ్ అయింది: ' + r.where, 7000, { label: '📂 చూపించు', fn: () => jv.showFile(r.where) }); }
          else send({ t: 'say', s: '⚠️ సేవ్ కాలేదు' + (r && r.te ? ': ' + r.te : '') });
          break;
        }
        case 'open': {
          const d = await jv.pcb(String(m.id || ''));
          if (d) send({ t: 'design', d }); else send({ t: 'say', s: 'ఆ బోర్డ్ ల్యాప్‌టాప్‌లో లేదు (ఫోన్ షెల్ఫ్ నుంచి 💻 తో పంపండి).' });
          break;
        }
        case 'remove': send({ t: 'say', s: 'ల్యాప్‌టాప్ కాపీ తీసేయాలంటే Jarvis PC లో 🗂️ షెల్ఫ్ → 🗑️. ఫోన్‌లోది అలాగే ఉంటుంది.' }); send({ t: 'designs', list: await jv.pcbList() }); break;
        case 'aiask': case 'aistop': case 'aicancel': send({ t: 'aicancelled' }); send({ t: 'say', s: AI_ONLY }); break;
        case 'aiquote': send({ t: 'aiquote', kind: String(m.kind || ''), ok: false, model: '', why: AI_ONLY, month: '' }); break;   // (the page shows why, beside its AI button)
        case 'pickmodel': send({ t: 'say', s: AI_ONLY }); break;
        case 'mic': send({ t: 'vmic', st: 0 }); send({ t: 'say', s: PHONE_ONLY }); break;
        case 'dictate': send({ t: 'dictst', on: false }); send({ t: 'say', s: PHONE_ONLY }); break;
        case 'xr': send({ t: 'xr', on: false, why: PHONE_ONLY }); break;
        case 'cam': case 'photo': case 'photodrop': case 'xrtap': case 'share': case 'sharetext': case 'site': case 'shop': case 'shopsearch':
          send({ t: 'say', s: PHONE_ONLY }); break;
        default: break;   // (read, hush, learn, drawer, scale, close, back, vdone: nothing to do here)
      }
    },
  };

  const KIND = { '3d': MODEL, game: GAME, lab: LAB, pcb: PCB };

  // ------------------------------------------------------------ start

  function connect() {
    const ch = new MessageChannel();
    port = ch.port1;
    port.onmessage = (ev) => {
      let m = ev.data;
      if (typeof m === 'string') { try { m = JSON.parse(m); } catch { return; } }
      if (!m || typeof m !== 'object' || typeof m.t !== 'string') return;
      Promise.resolve(KIND[kind].from(m)).catch(() => {});
    };
    frame.contentWindow.postMessage('jarvis-port', '*', [ch.port2]);
    st.startAt = Date.now();
    Promise.resolve(KIND[kind].start()).catch((e) => status('తెరవలేకపోయాను: ' + e.message, 'bad'));
  }

  async function boot() {
    try { rec = await jv.item(); } catch { rec = null; }
    if (!rec || !rec.item || !KIND[rec.kind]) { $('title').textContent = 'దొరకలేదు'; status('ఇది ల్యాప్‌టాప్ షెల్ఫ్‌లో లేదు (తీసేశారేమో).', 'bad'); common(); return; }
    kind = rec.kind; it = rec.item;
    document.title = `${rec.title} · Jarvis PC`;
    $('title').textContent = rec.title;
    $('kind').textContent = KIND_TE[kind];
    KIND[kind].tools();
    common();
    frame = document.createElement('iframe');
    frame.title = KIND_TE[kind] + ' ' + rec.title;
    frame.src = PAGE[kind];
    frame.addEventListener('load', connect, { once: true });
    $('stage').appendChild(frame);
  }

  // keys pressed anywhere in this window (the frame too) come from Jarvis PC itself: arrows tilt a game
  jv.onKey((k) => { if (kind === 'game') GAME.key(k.key, !!k.down); });
  window.addEventListener('keydown', (e) => { if (kind === 'game' && e.key in GAME.keys) e.preventDefault(); });
  boot();
})();
