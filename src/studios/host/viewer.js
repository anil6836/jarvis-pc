// 🗂️ 3.2: the laptop's viewer. It opens the phone's own studio page in the frame below and speaks to it exactly as the
// phone's screen does (one message port, the same JSON messages): 🛠️ a 3D model, 🎮 a game, ⚡ a circuit or 🔌 a PCB that
// came from his phone (or 3.3A: made here — a new circuit, a ready PCB, a 🏆 showpiece). Things only the phone can do (its
// AI, camera, mic, sharing) are said plainly; this window has no network. 3.3A: a circuit or a PCB changed here is kept on the
// laptop at once and goes to his phone on 📱 (or when this window closes) — through Jarvis PC, never from this page.
// 🎨 3.3C: the PCB studio's and the circuit lab's AI on the laptop: the cost first, his tap, Jarvis PC asks his chosen AI with
// the laptop's own keys (this page never sees a key and has no network), the month's limit shared with his phone.
(function () {
  'use strict';
  const jv = window.jv;
  const $ = (id) => document.getElementById(id);
  const PAGE = { '3d': 'jstudio://workshop/harness.html', game: 'jstudio://games/harness.html', lab: 'jstudio://circuit/lab.html', pcb: 'jstudio://pcb/pcb.html' };
  const KIND_TE = { '3d': '🛠️ 3D', game: '🎮 ఆట', lab: '⚡ సర్క్యూట్', pcb: '🔌 PCB' };
  const PHONE_ONLY = '📱 ఇది ఫోన్‌లోనే పనిచేస్తుంది (ల్యాప్‌టాప్‌లో చూడటానికి మాత్రమే).';
  const AI_ONLY = '🤖 ఈ AI పని ఇంకా ఫోన్‌లోనే — ఫోన్‌లో అడగండి. (ల్యాప్‌టాప్‌లో 🔌 PCB, ⚡ సర్క్యూట్ AI పనిచేస్తాయి.)';
  const STUDIO_TE = { pcb: '🔌 PCB స్టూడియో', lab: '⚡ సర్క్యూట్ ల్యాబ్' };
  const PICK_WHAT = { new: 'ఐడియా నుంచి ఒక కొత్త బోర్డ్‌కి ఖర్చు', edit: 'ఈ బోర్డ్‌లో ఒక మార్పుకి ఖర్చు', help: '✅ చెక్ లో తప్పులకి AI సహాయం ఖర్చు', review: '👨‍🔧 సీనియర్ ఇంజనీర్ రివ్యూ ఖర్చు' };
  let rec = null, it = null, kind = '', port = null, frame = null;
  const st = { quietUntil: 0, startAt: 0, spin: true, apart: false, labels: true, night: false, full: false, ok: 0, bad: [], playing: false, paused: false, muted: false, best: 0, toldEdits: false };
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

  // ------------------------------------------------------------ 3.3A: to the phone

  let phoneBtn = null, saveT = 0;
  function phoneButton() {
    phoneBtn = button('📱 ఫోన్‌కి పంపు', 'ఇక్కడ చేసినవి / మార్చినవి ఫోన్‌లో సేవ్ (window మూసినప్పుడు కూడా తనంతట వెళ్తాయి)', async () => {
      phoneBtn.disabled = true;
      const r = await jv.toPhone();
      phoneBtn.disabled = false;
      toast((r && r.ok ? '' : '⚠️ ') + (r && r.te ? r.te : 'పంపలేకపోయాను.'), 6000);
    });
    phoneLook();
  }
  function phoneLook(s) {
    if (s) Object.assign(rec, { dirty: !!s.dirty, state: s.state || '', stateTe: s.te || '', origin: s.origin || rec.origin, title: s.title || rec.title });
    if (!phoneBtn) return;
    const st2 = rec.state || '';
    phoneBtn.textContent = rec.dirty ? '📱 ఫోన్‌కి పంపు •' : st2 === 'sending' ? '⏳ ఫోన్‌కి వెళ్తోంది' : st2 === 'onphone' ? '✅ ఫోన్‌లో ఉంది' : st2 === 'failed' ? '⚠️ మళ్ళీ పంపు' : '📱 ఫోన్‌కి పంపు';
    phoneBtn.classList.toggle('main', !!rec.dirty || st2 === 'failed');
    phoneBtn.title = rec.stateTe || 'ఇక్కడ చేసినవి / మార్చినవి ఫోన్‌లో సేవ్ (window మూసినప్పుడు కూడా తనంతట వెళ్తాయి)';
    if (rec.title) $('title').textContent = rec.title;
  }
  /** A change from the page: kept on the laptop (a moment later, the newest only). */
  function keep(patch, now) {
    clearTimeout(saveT);
    const go = async () => {
      try { const s = await jv.changed(patch); if (s && s.id) { rec.id = s.id; phoneLook(s); if (s.dirty && Date.now() > st.quietUntil) status(kind === 'pcb' ? '🔌 మార్పులు ల్యాప్‌టాప్‌లో సేవ్ అయ్యాయి · ₹0' : '⚡ మార్పులు ల్యాప్‌టాప్‌లో సేవ్ అయ్యాయి · ₹0', 'good'); } }
      catch (e) { status('⚠️ ల్యాప్‌టాప్‌లో సేవ్ కాలేదు: ' + (e && e.message ? e.message.replace(/^.*Error: /, '') : ''), 'bad'); }
    };
    if (now) go(); else saveT = setTimeout(go, 1200);
  }

  // ------------------------------------------------------------ 🎨 3.3C: 🔁 his studio AI (each model with this job's cost, cheapest first)

  async function pickModel(which, kind, words, chars, after) {
    const sh = $('pick');
    sh.textContent = '';
    const box = document.createElement('div');
    box.className = 'pickbox';
    const head = document.createElement('div');
    head.className = 'pickhead';
    const h = document.createElement('b');
    h.textContent = '🤖 ' + STUDIO_TE[which] + ' AI ఎంచుకోండి';
    const x = document.createElement('button');
    x.type = 'button'; x.textContent = '✕'; x.title = 'మూసేయి'; x.onclick = () => sh.classList.remove('on');
    head.append(h, x);
    const sub = document.createElement('div');
    sub.className = 'picksub';
    sub.textContent = (which === 'lab' ? (kind === 'edit' ? 'ఈ బోర్డ్‌లో మార్పుకి ఖర్చు' : 'ఒక కొత్త సర్క్యూట్ బోర్డ్‌కి ఖర్చు') : (PICK_WHAT[kind] || PICK_WHAT.new))
      + ' · మీ ల్యాప్‌టాప్ keys తో · Jarvis తనంతట ఎంచుకోదు';
    const list = document.createElement('div');
    list.className = 'picklist';
    list.textContent = 'మోడల్స్ తెస్తున్నాను…';
    box.append(head, sub, list);
    sh.appendChild(box);
    sh.classList.add('on');
    let r;
    try { r = await jv.aiModels(kind, words, chars); } catch { r = { list: [], notes: ['లిస్ట్ రాలేదు'] }; }
    list.textContent = '';
    if (r.phone) { const p = document.createElement('div'); p.className = 'pickhint'; p.textContent = '📱 ఫోన్‌లో ఈ స్టూడియోకి: ' + r.phone; list.appendChild(p); }
    for (const m of r.list || []) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'pickrow' + (m.id === r.cur ? ' cur' : '');
      const a = document.createElement('span'); a.className = 'pn'; a.textContent = m.label;
      const i = document.createElement('span'); i.className = 'pi'; i.textContent = m.id + (m.id === r.cur ? ' · ఇప్పుడు ఇదే' : '') + (m.id === r.phone ? ' · 📱 ఫోన్‌లో ఇదే' : '');
      const c = document.createElement('span'); c.className = 'pc'; c.textContent = m.money;
      b.append(a, i, c);
      b.onclick = async () => {
        const s2 = await jv.setModel(m.id);
        sh.classList.remove('on');
        if (s2 && s2.ok) toast(s2.te, 5000);
        after();
      };
      list.appendChild(b);
    }
    if (!(r.list || []).length) { const n = document.createElement('div'); n.className = 'pickhint'; n.textContent = 'మోడల్స్ దొరకలేదు. ⚙️ Settings → 🔑 Keys లో OpenAI / Anthropic / Gemini key పెట్టండి.'; list.appendChild(n); }
    for (const t of r.notes || []) { const n = document.createElement('div'); n.className = 'picknote'; n.textContent = t; list.appendChild(n); }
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
      phoneButton();
      $('hint').textContent = '🖱️ భాగాలు పెట్టి వైర్లు కలపండి, స్విచ్‌లు నొక్కి చూడండి · మార్పులు ల్యాప్‌టాప్‌లో వెంటనే సేవ్ · 📱 (లేదా window మూసినప్పుడు) ఫోన్‌కి';
      LAB.bar();
    },
    board: null, picT: 0, seq: 0, asked: {}, busy: false, quoteT: 0, t0: 0, money: '', model: '',
    /** 🎨 3.3C: his words (₹0 small changes on the page itself; else his studio AI, the cost shown above the box). */
    bar() {
      const b = $('aibar');
      b.classList.add('on');
      const row = document.createElement('div');
      row.className = 'airow';
      const inp = document.createElement('input');
      inp.id = 'aiin'; inp.type = 'text'; inp.maxLength = 1500; inp.spellcheck = false;
      inp.addEventListener('input', () => { clearTimeout(LAB.quoteT); LAB.quoteT = setTimeout(() => LAB.quote(), 450); });
      inp.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); LAB.go(); } });
      const go = document.createElement('button');
      go.id = 'aigo'; go.type = 'button'; go.className = 'main'; go.textContent = '⚡ గీయి'; go.onclick = () => LAB.go();
      const stop = document.createElement('button');
      stop.id = 'aistop'; stop.type = 'button'; stop.className = 'warn'; stop.textContent = '⏹ ఆపు'; stop.title = 'AI తయారీ ఆపు (ఇప్పటిదాకా అయిన ఖర్చు పడుతుంది)';
      stop.onclick = () => jv.aiStop();
      row.append(inp, go, stop);
      const q = document.createElement('div');
      q.id = 'aiquote'; q.className = 'aiquote';
      b.append(row, q);
      LAB.look();
    },
    look() {
      const inp = $('aiin'), has = !!(LAB.board && Array.isArray(LAB.board.parts) && LAB.board.parts.length);
      if (!inp) return;
      inp.placeholder = has ? 'మార్పు చెప్పండి: ఉదా: ఇంకో ఫ్యాన్ పెట్టు · బల్బ్ 2 ఆపు · కొత్త సర్క్యూట్ …' : 'ఏ సర్క్యూట్? ఉదా: ఇన్వర్టర్, 4 బల్బులు, 2 ఫ్యాన్లు';
      inp.disabled = LAB.busy;
      $('aigo').disabled = LAB.busy;
      $('aistop').style.display = LAB.busy ? '' : 'none';
    },
    async quote() {
      const q = $('aiquote');
      if (!q || LAB.busy) return;
      const w = $('aiin').value.trim();
      let r;
      try { r = await jv.labQuote(w, LAB.board); } catch { r = null; }
      if (!r || LAB.busy) return;
      q.textContent = '';
      const has = !!(LAB.board && Array.isArray(LAB.board.parts) && LAB.board.parts.length);
      const t = document.createElement('span');
      t.textContent = r.model ? `🤖 AI: ${r.model} · ${w ? (has ? 'ఈ మార్పుకి' : 'ఈ బోర్డ్‌కి') : (has ? 'ఒక మార్పుకి' : 'ఒక బోర్డ్‌కి')} సుమారు ${r.money}` : '🤖 AI ఎంచుకోలేదు';
      const ch = document.createElement('button');
      ch.type = 'button'; ch.className = 'linkish'; ch.textContent = '🔁 మార్చు';
      ch.onclick = () => pickModel('lab', has ? 'edit' : 'new', w, has ? JSON.stringify(LAB.board).length : 0, () => LAB.quote());
      q.append(t, ch);
      if (r.month) { const m = document.createElement('span'); m.className = 'mo'; m.textContent = r.month + ' (ఫోన్ + ల్యాప్‌టాప్)'; q.appendChild(m); }
      if (!r.ok && r.why) { const y = document.createElement('div'); y.className = 'why'; y.textContent = r.why; q.appendChild(y); }
      q.appendChild(Object.assign(document.createElement('div'), { className: 'small', textContent: 'చిన్న మార్పులు (స్విచ్ ఆన్ / ఆఫ్, బల్బ్ తీసేయి…) AI లేకుండా ₹0. ⚡ నొక్కితేనే AI కి వెళ్తుంది.' }));
    },
    go() {
      const inp = $('aiin'), w = inp.value.trim();
      if (!w) { inp.focus(); return; }
      if (LAB.busy) { status('ఒక సర్క్యూట్ ఇంకా తయారవుతోంది. అది అయ్యాక చెప్పండి, లేదా ⏹ ఆపు నొక్కండి.', 'bad'); return; }
      const id = 'a' + (++LAB.seq);
      LAB.asked[id] = w;
      send({ t: 'say', text: w, id });
    },
    ai(m) {
      if (m.t === 'labstart') {
        LAB.busy = true; LAB.t0 = Date.now(); LAB.money = m.money || ''; LAB.model = m.model || '';
        LAB.look();
        status(`🧠 ${LAB.model} ${m.change ? 'మార్పు చేస్తోంది…' : 'సర్క్యూట్ గీస్తోంది…'} · ${LAB.money}`);
      } else if (m.t === 'labprog') {
        if (LAB.busy) status(`🧠 ${LAB.model} సర్క్యూట్ గీస్తోంది… ${m.secs | 0} సె · ${LAB.money}`);
      } else if (m.t === 'labdone') {
        LAB.busy = false;
        st.quietUntil = Date.now() + 8000;   // (the AI's result stays on the line a moment, not the save that follows)
        LAB.look();
        if (m.ok && m.board) {
          $('aiin').value = '';
          if (m.change) send({ t: 'aiedit', board: m.board, said: m.say || '' });
          else send({ t: 'load', board: m.board, title: m.title || '', note: m.say || '', spread: true, view: 'board' });
          const said = (m.say || (m.change ? 'మార్పు చేశాను.' : 'బోర్డ్ రెడీ.')) + (m.cut ? ' ⚠️ జవాబు హద్దు దగ్గర మధ్యలో ఆగిపోయింది: వచ్చినంత వరకు చూపిస్తున్నాను, కొన్ని భాగాలు లేకపోవచ్చు.' : '') + ' ఖర్చు ' + m.cost + '.';
          status('✓ ' + said, 'good');   // (the lab shows the AI's own line on the board too)
        } else if (m.ok) { $('aiin').value = ''; status('💬 ' + (m.say || '') + ' (' + m.cost + ')', 'good'); toast('💬 ' + (m.say || ''), 9000); }
        else if (m.refuse) { status('🚫 ' + m.refuse, 'bad'); toast('🚫 ' + m.refuse, 8000); }
        else { status((m.stopped ? '⏹ ' : '✗ ') + (m.fail || 'రాలేదు.'), 'bad'); toast((m.stopped ? '⏹ ' : '✗ ') + (m.fail || 'రాలేదు.'), 8000); }
        LAB.quote();
      }
    },
    start() {
      const board = Object.assign({}, it.board);
      if (!board.title) board.title = it.title;
      LAB.board = board;
      send({ t: 'init', store: {}, board });
      setTimeout(() => send({ t: 'fit' }), 400);
      status('⚡ సిమ్యులేషన్ ల్యాప్‌టాప్‌లోనే నడుస్తోంది · ₹0', 'good');
      LAB.look();
      LAB.quote();
    },
    from(m) {
      if (m.t === 'makeboard') toast('📐 బొమ్మ నుంచి బోర్డ్ (AI) ఫోన్‌లోనే. ' + AI_ONLY, 6000);
      else if (m.t === 'said') {
        const w = LAB.asked[m.id];
        delete LAB.asked[m.id];
        if (m.ask) { status(String(m.text || ''), 'bad'); return; }
        if (w != null) { $('aiin').value = ''; status('✏️ ' + String(m.text || '') + ' · ₹0', 'good'); LAB.quote(); }
      } else if (m.t === 'needai') {
        const w = LAB.asked[m.id];
        delete LAB.asked[m.id];
        if (w == null) return;
        jv.labAsk(w, m.board && typeof m.board === 'object' ? m.board : LAB.board);
      } else if (m.t === 'title' && typeof m.title === 'string' && LAB.board) {
        if (Date.now() - st.startAt > 2500) keep({ board: LAB.board, title: m.title });
      } else if (m.t === 'changed' && m.board && typeof m.board === 'object') {
        const had = !!(LAB.board && Array.isArray(LAB.board.parts) && LAB.board.parts.length), has = Array.isArray(m.board.parts) && m.board.parts.length > 0;
        LAB.board = m.board;
        if (had !== has) { LAB.look(); LAB.quote(); }
        if (Date.now() - st.startAt < 2500) return;   // (the page settling the board it was given: not his change)
        keep({ board: m.board });
        clearTimeout(LAB.picT);   // (its small picture for the shelves, once he stops for a moment)
        LAB.picT = setTimeout(() => send({ t: 'snap', req: newReq('labpic'), w: 480 }), 3500);
      } else if (m.t === 'file' && reqs[m.req]) {
        const what = reqs[m.req];
        delete reqs[m.req];
        if (what === 'labpic') { if (m.data && LAB.board) keep({ board: LAB.board, thumb: m.data }, true); return; }
        if (m.data) saveFile(`${safeName(rec.title)} సర్క్యూట్ ${stamp()}.png`, m.data, 'b64'); else toast('బోర్డ్ ఖాళీగా ఉంది.');
      }
    },
  };

  // ------------------------------------------------------------ 🔌 a PCB (the phone's PCB studio page)

  const PCB = {
    tools() {
      phoneButton();
      $('hint').textContent = '🏠 రెడీ బోర్డ్‌లు ₹0 · మార్పులు ల్యాప్‌టాప్‌లో వెంటనే సేవ్ · 📱 (లేదా window మూసినప్పుడు) ఫోన్‌కి · 🏭 ఫ్యాక్టరీ ఫైల్స్ ల్యాప్‌టాప్‌లో';
    },
    async start() {
      const list = await jv.pcbList();
      const scr = await jv.screen();
      const init = { t: 'init', list, scr, learn: { d: {} }, drawer: { items: {} } };
      if (it && it.design) { init.cur = it.design; init.tab = 'pcb'; } else init.tab = 'home';   // (3.3A: a new one starts at its ready boards)
      send(init);
      status(it && it.design ? '🔌 బోర్డ్ ల్యాప్‌టాప్‌లో · ₹0' : '🔌 కొత్త PCB: పైన రెడీ బోర్డ్‌లలో ఒకటి తెరవండి · ₹0', 'good');
    },
    async from(m) {
      switch (m.t) {
        case 'save':   // (the page's own autosave, a moment after each change: kept on the laptop)
          if (m.d && typeof m.d === 'object' && (Date.now() - st.startAt > 2500 || !rec.id)) keep({ design: m.d });
          break;
        case 'zip': case 'csv': {
          const r = await jv.save(safeName(String(m.name || 'pcb').replace(/\.(zip|csv)$/i, '')) + (m.t === 'zip' ? '.zip' : '.csv'), m.t === 'zip' ? m.data : m.text, m.t === 'zip' ? 'b64' : 'text');
          if (r && r.ok) { send({ t: 'saved', where: r.where }); toast('💾 సేవ్ అయింది: ' + r.where, 7000, { label: '📂 చూపించు', fn: () => jv.showFile(r.where) }); }
          else send({ t: 'say', s: '⚠️ సేవ్ కాలేదు' + (r && r.te ? ': ' + r.te : '') });
          break;
        }
        case 'open': {
          const d = await jv.pcb(String(m.id || ''));
          if (d) { rec.id = 'pcb-' + String(m.id || ''); st.startAt = Date.now(); send({ t: 'design', d }); }   // (this window now shows that board)
          else send({ t: 'say', s: 'ఆ బోర్డ్ ల్యాప్‌టాప్‌లో లేదు (ఫోన్ షెల్ఫ్ నుంచి 💻 తో పంపండి).' });
          break;
        }
        case 'remove': send({ t: 'say', s: 'ల్యాప్‌టాప్ కాపీ తీసేయాలంటే Jarvis PC లో 🗂️ షెల్ఫ్ → 🗑️. ఫోన్‌లోది అలాగే ఉంటుంది.' }); send({ t: 'designs', list: await jv.pcbList() }); break;
        // 🎨 3.3C: the studio's AI through Jarvis PC (his laptop keys, his pick; the cost first, his tap)
        case 'aiquote': {
          const k = String(m.kind || 'new');
          let r;
          try { r = await jv.aiQuote(k, String(m.words || ''), m.chars | 0); } catch { r = { kind: k, ok: false, model: '', why: 'Jarvis PC జవాబు ఇవ్వలేదు.' }; }
          send(Object.assign({ t: 'aiquote', kind: k }, r));   // (the page shows it beside its AI button)
          break;
        }
        case 'aiask': jv.aiAsk(String(m.kind || ''), String(m.words || ''), typeof m.design === 'string' ? m.design : null); break;
        case 'aistop': jv.aiStop(); break;
        case 'aicancel': send({ t: 'aicancelled' }); break;   // (no ✋ wait on the laptop: every job here starts on his tap)
        case 'pickmodel': {
          const k = String(m.kind || 'new'), w = String(m.words || ''), c = m.chars | 0;
          pickModel('pcb', k, w, c, async () => { let r; try { r = await jv.aiQuote(k, w, c); } catch { r = null; } if (r) send(Object.assign({ t: 'aiquote', kind: k }, r)); });
          break;
        }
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
    if (!rec || !KIND[rec.kind] || (!rec.item && !rec.fresh)) { $('title').textContent = 'దొరకలేదు'; status('ఇది ల్యాప్‌టాప్ షెల్ఫ్‌లో లేదు (తీసేశారేమో).', 'bad'); common(); return; }
    kind = rec.kind; it = rec.item;
    document.title = `${rec.title} · Jarvis PC`;
    $('title').textContent = rec.title;
    $('kind').textContent = rec.origin === 'showpiece' ? '🏆 షోపీస్' : KIND_TE[kind];
    jv.onState((s) => { if (!s.id || s.id === rec.id) phoneLook(s); });
    KIND[kind].tools();
    common();
    frame = document.createElement('iframe');
    frame.title = KIND_TE[kind] + ' ' + rec.title;
    frame.src = PAGE[kind];
    frame.addEventListener('load', connect, { once: true });
    $('stage').appendChild(frame);
  }

  // 🎨 3.3C: what Jarvis PC says about this window's AI job (PCB: the page's own messages; the lab: our bar)
  jv.onAi((m) => { if (kind === 'pcb' && /^ai/.test(String(m.t))) { if (m.t === 'aidone') { st.quietUntil = Date.now() + 8000; status((m.ok ? '🤖 ' : '✗ ') + (m.model || 'AI') + ' · ఖర్చు ' + (m.cost || '₹0'), m.ok ? 'good' : 'bad'); } send(m); } else if (kind === 'lab') LAB.ai(m); });
  // keys pressed anywhere in this window (the frame too) come from Jarvis PC itself: arrows tilt a game
  jv.onKey((k) => { if (kind === 'game') GAME.key(k.key, !!k.down); });
  window.addEventListener('keydown', (e) => { if (kind === 'game' && e.key in GAME.keys) e.preventDefault(); });
  boot();
})();
