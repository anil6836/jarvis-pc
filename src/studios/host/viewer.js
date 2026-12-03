// 🗂️ 3.2: the laptop's viewer. It opens the phone's own studio page in the frame below and speaks to it exactly as the
// phone's screen does (one message port, the same JSON messages): 🛠️ a 3D model, 🎮 a game, ⚡ a circuit or 🔌 a PCB that
// came from his phone (or 3.3A: made here — a new circuit, a ready PCB, a 🏆 showpiece). Things only the phone can do (its
// AI, camera, mic, sharing) are said plainly; this window has no network. 3.3A: a circuit or a PCB changed here is kept on the
// laptop at once and goes to his phone on 📱 (or when this window closes) — through Jarvis PC, never from this page.
// 🎨 3.3C: the PCB studio's and the circuit lab's AI on the laptop: the cost first, his tap, Jarvis PC asks his chosen AI with
// the laptop's own keys (this page never sees a key and has no network), the month's limit shared with his phone. C2 + C3: the
// 🛠️ 3D workshop's and the 🎮 game studio's AI too — Jarvis PC hands each part the AI writes to the stage through this page,
// and passes the stage's own answer back; the AI's code still runs only in the stage's sealed frame.
(function () {
  'use strict';
  const jv = window.jv;
  const $ = (id) => document.getElementById(id);
  const PAGE = { '3d': 'jstudio://workshop/harness.html', game: 'jstudio://games/harness.html', lab: 'jstudio://circuit/lab.html', pcb: 'jstudio://pcb/pcb.html' };
  const KIND_TE = { '3d': '🛠️ 3D', game: '🎮 ఆట', lab: '⚡ సర్క్యూట్', pcb: '🔌 PCB' };
  const PHONE_ONLY = '📱 ఇది ఫోన్‌లోనే పనిచేస్తుంది (ల్యాప్‌టాప్‌లో చూడటానికి మాత్రమే).';
  const AI_ONLY = '🤖 ఈ AI పని ఇంకా ఫోన్‌లోనే — ఫోన్‌లో అడగండి. (ల్యాప్‌టాప్‌లో 🔌 PCB, ⚡ సర్క్యూట్, 🛠️ 3D, 🎮 ఆటల AI పనిచేస్తాయి.)';
  const STUDIO_TE = { pcb: '🔌 PCB స్టూడియో', lab: '⚡ సర్క్యూట్ ల్యాబ్', workshop: '🛠️ వర్క్‌షాప్ (3D)', game: '🎮 గేమ్ స్టూడియో' };
  const PICK_WHAT = { new: 'ఐడియా నుంచి ఒక కొత్త బోర్డ్‌కి ఖర్చు', edit: 'ఈ బోర్డ్‌లో ఒక మార్పుకి ఖర్చు', help: '✅ చెక్ లో తప్పులకి AI సహాయం ఖర్చు', review: '👨‍🔧 సీనియర్ ఇంజనీర్ రివ్యూ ఖర్చు' };
  let rec = null, it = null, kind = '', port = null, frame = null;
  const st = { quietUntil: 0, startAt: 0, spin: true, apart: false, labels: true, night: false, full: false, ok: 0, bad: [], playing: false, paused: false, muted: false, best: 0, toldEdits: false };
  const reqs = {};   // snap requests waiting for their picture

  // ------------------------------------------------------------ small helpers

  const later = [];   // (🎨 a stage being started again: what Jarvis PC sends meanwhile goes on once it is up)
  function send(m) { if (port) port.postMessage(JSON.stringify(m)); else if (frame && later.length < 400) later.push(m); }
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
    phoneBtn.style.display = rec.id ? '' : 'none';   // (a new 3D model / game: once the AI has made it)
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
    sub.textContent = (which === 'lab' ? (kind === 'edit' ? 'ఈ బోర్డ్‌లో మార్పుకి ఖర్చు' : 'ఒక కొత్త సర్క్యూట్ బోర్డ్‌కి ఖర్చు')
      : which === 'workshop' ? (kind === 'edit' ? 'ఈ బొమ్మలో ఒక మార్పు / ప్రశ్నకి ఖర్చు' : words ? 'ఈ బొమ్మకి ఖర్చు' : 'ఒక 3D బొమ్మకి ఖర్చు')
      : which === 'game' ? (kind === 'fix' ? '🔧 ఒక తప్పు సరిచేయడానికి ఖర్చు' : words ? 'ఈ ఆటకి ఖర్చు' : 'ఒక ఆట తయారీకి ఖర్చు')
      : (PICK_WHAT[kind] || PICK_WHAT.new))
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

  /** 📖 A long answer about the model (the part it is about glows on the stage). */
  function card(title, text) {
    const sh = $('pick');
    sh.textContent = '';
    const box = document.createElement('div');
    box.className = 'pickbox';
    const head = document.createElement('div');
    head.className = 'pickhead';
    const h = document.createElement('b');
    h.textContent = '📖 ' + (title || 'జవాబు');
    const x = document.createElement('button');
    x.type = 'button'; x.textContent = '✕'; x.title = 'మూసేయి'; x.onclick = () => { sh.classList.remove('on'); send({ t: 'unpick' }); };
    head.append(h, x);
    const body = document.createElement('div');
    body.className = 'cardtext';
    body.textContent = text || '';
    box.append(head, body);
    sh.appendChild(box);
    sh.classList.add('on');
  }

  // ------------------------------------------------------------ 🎨 3.3C (C2 + C3): 🛠️ 3D / 🎮 game AI (the box over the stage)

  const BUILD = {
    busy: false, mode: '', forceNew: false, picked: null, t0: 0, model: '', money: '', quoteT: 0, broken: null, undo: false, has: false, used: false, chars: 0, cost: 0, glowT: 0,
    which() { return kind === 'game' ? 'game' : 'workshop'; },
    bar() {
      const b = $('aibar');
      b.classList.add('on');
      const row = document.createElement('div');
      row.className = 'airow';
      const inp = document.createElement('input');
      inp.id = 'aiin'; inp.type = 'text'; inp.maxLength = 1500; inp.spellcheck = false;
      inp.addEventListener('input', () => { clearTimeout(BUILD.quoteT); BUILD.quoteT = setTimeout(() => BUILD.quote(), 450); });
      inp.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); BUILD.go(); } });
      const go = document.createElement('button');
      go.id = 'aigo'; go.type = 'button'; go.className = 'main'; go.onclick = () => BUILD.go();
      row.append(inp, go);
      if (kind === 'game') {
        const fix = document.createElement('button');
        fix.id = 'aifix'; fix.type = 'button'; fix.textContent = '🔧 సరిచేయి'; fix.onclick = () => BUILD.fix();
        row.appendChild(fix);
      } else {
        const undo = document.createElement('button');
        undo.id = 'aiundo'; undo.type = 'button'; undo.textContent = '↶ వెనక్కి'; undo.title = 'ఇక్కడ చేసిన చివరి మార్పు తీసేయి (₹0)'; undo.onclick = () => BUILD.zero3d('undo');
        row.appendChild(undo);
      }
      const stop = document.createElement('button');
      stop.id = 'aistop'; stop.type = 'button'; stop.className = 'warn'; stop.textContent = '⏹ ఆపు'; stop.title = 'AI తయారీ ఆపు (ఇప్పటిదాకా అయిన ఖర్చు పడుతుంది)';
      stop.onclick = () => jv.aiStop();
      row.appendChild(stop);
      const q = document.createElement('div');
      q.id = 'aiquote'; q.className = 'aiquote';
      const rows = document.createElement('div');
      rows.id = 'airows'; rows.className = 'airows';
      b.append(row, q, rows);
      BUILD.look();
    },
    changing() { return kind === '3d' && BUILD.has && !BUILD.forceNew; },
    look() {
      const inp = $('aiin');
      if (!inp) return;
      inp.placeholder = kind === 'game' ? 'ఏ ఆట? ఉదా: బైక్ రేస్, దారిలో కాయిన్లు పట్టుకోవాలి, 3 లైఫ్‌లు'
        : BUILD.changing() ? 'మార్పు చెప్పండి, లేదా అడగండి: ఉదా: చక్రాలు పెద్దవి చెయ్ · ఇది ఏంటి? (ముందు ఒక భాగం నొక్కండి)'
          : 'ఏం తయారు చేయాలి? ఉదా: 4 రెక్కల ఎరుపు డ్రోన్, కింద కెమెరాతో';
      inp.disabled = BUILD.busy;
      $('aigo').textContent = kind === 'game' ? '🎮 తయారు చేయి' : BUILD.changing() ? '✏️ పంపు' : '🛠️ తయారు చేయి';
      $('aigo').disabled = BUILD.busy;
      $('aistop').style.display = BUILD.busy ? '' : 'none';
      if ($('aifix')) $('aifix').style.display = BUILD.broken && !BUILD.busy ? '' : 'none';
      if ($('aiundo')) $('aiundo').style.display = BUILD.undo && !BUILD.busy ? '' : 'none';
      if (kind === 'game' && GAME.play) GAME.look();
    },
    async quote() {
      const q = $('aiquote');
      if (!q || BUILD.busy) return;
      const w = $('aiin').value.trim();
      let r;
      try { r = await jv.bQuote(w, BUILD.forceNew ? 'build' : ''); } catch { r = null; }
      if (!r || BUILD.busy) return;
      BUILD.chars = r.chars || 0;
      q.textContent = '';
      const what = r.mode === 'change' ? (w ? 'ఈ మార్పు / ప్రశ్నకి' : 'ఒక మార్పు / ప్రశ్నకి') : kind === 'game' ? (w ? 'ఈ ఆటకి' : 'ఒక ఆటకి') : (w ? 'ఈ బొమ్మకి' : 'ఒక బొమ్మకి');
      const t = document.createElement('span');
      t.textContent = r.model ? `🤖 AI: ${r.model} · ${what} సుమారు ${r.money}` : '🤖 AI ఎంచుకోలేదు';
      const ch = document.createElement('button');
      ch.type = 'button'; ch.className = 'linkish'; ch.textContent = '🔁 మార్చు';
      ch.onclick = () => pickModel(BUILD.which(), r.mode === 'change' ? 'edit' : 'new', w, BUILD.chars, () => BUILD.quote());
      q.append(t, ch);
      if (kind === '3d' && BUILD.has) {
        const nw = document.createElement('button');
        nw.type = 'button'; nw.className = 'linkish';
        nw.textContent = BUILD.forceNew ? '↩ ఈ బొమ్మలోనే మార్పు' : '🆕 కొత్త బొమ్మ';
        nw.title = BUILD.forceNew ? 'ఈ బొమ్మకే మార్పు / ప్రశ్న' : 'ఈ బొమ్మ షెల్ఫ్‌లో ఉంటుంది; కొత్తది ఇక్కడ తయారవుతుంది';
        nw.onclick = () => { BUILD.forceNew = !BUILD.forceNew; BUILD.look(); BUILD.quote(); $('aiin').focus(); };
        q.appendChild(nw);
      }
      if (r.month) { const m = document.createElement('span'); m.className = 'mo'; m.textContent = r.month + ' (ఫోన్ + ల్యాప్‌టాప్)'; q.appendChild(m); }
      if (!r.ok && r.why) { const y = document.createElement('div'); y.className = 'why'; y.textContent = r.why; q.appendChild(y); }
      if (kind === 'game' && BUILD.broken) {
        let f = null;
        try { f = await jv.bQuote('', 'fix'); } catch { /* */ }
        if (f && f.money) { const y = document.createElement('div'); y.className = 'small'; y.textContent = `🔧 ఆటలో ఒక తప్పు ఉంది: సరిచేయడానికి సుమారు ${f.money} (నొక్కితేనే).`; q.appendChild(y); }
      }
      q.appendChild(Object.assign(document.createElement('div'), { className: 'small', textContent: kind === 'game'
        ? 'ఆడటం ₹0, నెట్ లేకుండా. తయారు చేయి నొక్కితేనే AI కి వెళ్తుంది; అయ్యాక ఆట తనంతట తానే ఆడి చూసుకుంటుంది.'
        : '₹0 (AI కి వెళ్ళవు): విడదీయి · కలుపు · పై నుంచి · రాత్రి · పేర్లు · వెనక్కి … · ఒక భాగం నొక్కి "ఇది ఏంటి?" అడగొచ్చు. ✏️ / 🛠️ నొక్కితేనే AI కి వెళ్తుంది.' }));
    },
    async go(how) {
      const inp = $('aiin'), w = inp.value.trim();
      if (!w) { inp.focus(); return; }
      if (BUILD.busy) { status('ఒక పని ఇంకా జరుగుతోంది. అది అయ్యాక చెప్పండి, లేదా ⏹ ఆపు నొక్కండి.', 'bad'); return; }
      $('aigo').disabled = true;
      let r;
      try { r = await jv.bAsk(w, BUILD.changing() ? BUILD.picked : null, how || (BUILD.forceNew ? 'build' : '')); } catch (e) { r = { fail: 'Jarvis PC జవాబు ఇవ్వలేదు.' }; }
      $('aigo').disabled = BUILD.busy;
      if (r && r.zero === 'paint') {   // (his own colour is ₹0 on the phone; here he may still choose the AI for it)
        status('🎨 రంగు / మెటీరియల్ మాత్రమే మార్చడం ఫోన్ వర్క్‌షాప్‌లో ₹0 (🎨). ఇక్కడ AI తో మార్చాలంటే “🤖 AI తో మార్చు” నొక్కండి (ఖర్చు కింద లైన్‌లో).', 'bad');
        toast('🎨 ఇది రంగు మార్పు — ఫోన్‌లో ₹0. ఇక్కడ AI తో చేయాలా?', 12000, { label: '🤖 AI తో మార్చు', fn: () => { $('toast').classList.remove('on'); BUILD.go('ai'); } });
        return;
      }
      if (r && r.zero) { inp.value = ''; BUILD.zero3d(r.zero); return; }
      if (r && r.fail) { status('✗ ' + r.fail, 'bad'); toast('✗ ' + r.fail, 8000); return; }
      if (r && r.started) inp.value = '';
    },
    async fix() {
      if (BUILD.busy || !BUILD.broken) return;
      let r;
      try { r = await jv.bFix(BUILD.broken); } catch { r = { fail: 'Jarvis PC జవాబు ఇవ్వలేదు.' }; }
      if (r && r.fail) { status('✗ ' + r.fail, 'bad'); toast('✗ ' + r.fail, 8000); }
    },
    /** A ₹0 word (or ↶): done here, never sent to the AI. */
    async zero3d(cmd) {
      const spinOff = () => { st.spin = false; send({ t: 'spin', on: false }); MODEL.sync(); };
      const say = (t) => { status(t + ' · ₹0', 'good'); };
      switch (cmd) {
        case 'explode': st.apart = true; send({ t: 'explode', on: true }); MODEL.sync(); return say('💥 విడదీశాను');
        case 'assemble': st.apart = false; send({ t: 'explode', on: false }); MODEL.sync(); return say('🧩 కలిపాను');
        case 'top': case 'front': case 'back': case 'side': spinOff(); send({ t: 'view', dir: cmd }); return say('👁️ ' + { top: 'పై నుంచి', front: 'ముందు నుంచి', back: 'వెనుక నుంచి', side: 'పక్క నుంచి' }[cmd]);
        case 'zoom_in': case 'zoom_out': send({ t: 'zoom', in: cmd === 'zoom_in' }); return say(cmd === 'zoom_in' ? '🔍 దగ్గరగా' : '🔍 దూరంగా');
        case 'spin_on': case 'spin_off': st.spin = cmd === 'spin_on'; send({ t: 'spin', on: st.spin }); MODEL.sync(); return say(st.spin ? '🔄 తిరుగుతోంది' : '⏸ తిరగడం ఆపాను');
        case 'night': case 'day': st.night = cmd === 'night'; send({ t: 'light', mode: cmd }); MODEL.sync(); return say(st.night ? '🌙 రాత్రి' : '☀️ పగలు');
        case 'center': send({ t: 'frame' }); return say('⟲ మొత్తం బొమ్మ');
        case 'labels_on': case 'labels_off': st.labels = cmd === 'labels_on'; send({ t: 'labels', on: st.labels }); MODEL.sync(); return say(st.labels ? '🏷️ పేర్లు' : '🏷️ పేర్లు దాచాను');
        case 'photo': send({ t: 'snap', req: newReq('3d'), clean: true, most: 1600 }); return;
        case 'xray': st.xray = !st.xray; send({ t: 'xray', on: st.xray }); return say(st.xray ? '🩻 ఎక్స్ రే' : '🩻 ఎక్స్ రే ఆపాను');
        case 'cut': send({ t: 'cut', on: true }); return say('🔪 లోపల చూపిస్తున్నాను');
        case 'cut_off': send({ t: 'cut', on: false }); return say('🔪 కోత తీసేశాను');
        case 'measure': send({ t: 'measure' }); return;
        case 'replay': send({ t: 'replay' }); return say('🎞️ ఎలా తయారైందో');
        case 'showall': send({ t: 'showall' }); return say('👁️ అన్నీ');
        case 'alone': if (!BUILD.picked) return status('ముందు ఒక భాగం నొక్కండి, తర్వాత "ఇది ఒక్కటే".', 'bad'); send({ t: 'isolate', on: true }); return say('🔦 ఇది ఒక్కటే');
        case 'roof_off': send({ t: 'hide', on: true, match: 'roof' }); return say('🏠 పైకప్పు దాచాను');
        case 'roof_on': send({ t: 'hide', on: false }); return say('🏠 పైకప్పు పెట్టాను');
        case 'full_on': case 'full_off': jv.full(cmd === 'full_on'); return;
        case 'close': jv.close(); return;
        case 'new': BUILD.forceNew = true; BUILD.look(); BUILD.quote(); $('aiin').focus(); return status('🆕 కొత్త బొమ్మ: ఏం తయారు చేయాలో రాసి 🛠️ తయారు చేయి నొక్కండి (ఇప్పటి బొమ్మ షెల్ఫ్‌లో ఉంటుంది).', 'good');
        case 'cost': return status(`💰 ఈ బొమ్మకి ఇప్పటిదాకా ${BUILD.cost >= 10 ? '₹' + Math.round(BUILD.cost) : '₹' + BUILD.cost.toFixed(2)} · ఈ నెల లెక్క ⚙️ Settings → 🎨 స్టూడియో మెదడు లో`, 'good');
        case 'undo': {
          let r;
          try { r = await jv.bUndo(); } catch { r = null; }
          if (r && r.ok) { BUILD.undo = !!r.undo; BUILD.look(); status(r.te, 'good'); BUILD.thumbLater(); } else status((r && r.te) || 'వెనక్కి తీసుకెళ్ళలేకపోయాను.', 'bad');
          return;
        }
        default: return status('📱 ఇది ఫోన్ వర్క్‌షాప్‌లో ₹0 పని — ల్యాప్‌టాప్‌లో ఇంకా లేదు. AI కి పంపలేదు, ఖర్చు ₹0.', 'bad');
      }
    },
    rowsClear() { const r = $('airows'); if (r) { r.textContent = ''; r.classList.remove('on'); } },
    row(m) {
      const box = $('airows');
      if (!box) return;
      let el = box.querySelector(`[data-id="${CSS.escape(String(m.id || ''))}"]`);
      if (m.gone) { if (el) el.remove(); return; }
      if (!el) { el = document.createElement('span'); el.dataset.id = String(m.id || ''); box.appendChild(el); }
      el.textContent = String(m.text || '');
      el.className = 'r ' + (m.c || '');
      box.classList.add('on');
      box.scrollLeft = box.scrollWidth;
    },
    thumbLater() {
      clearTimeout(BUILD.thumbT);
      BUILD.thumbT = setTimeout(() => send(kind === 'game' ? { t: 'snap', req: newReq('thumb') } : { t: 'snap', req: newReq('thumb'), clean: true, most: 480 }), 1800);
    },
    ai(m) {
      switch (m.t) {
        case 'stage':
          if (!m.m || typeof m.m !== 'object') break;
          send(m.m.t === 'reset' && kind === 'game' ? Object.assign({}, m.m, { aspect: GAME.aspect() }) : m.m);
          if (m.m.t === 'reset' && kind === '3d' && st.apart) { st.apart = false; MODEL.sync(); }   // (a fresh bench: put together)
          break;
        case 'restage': restage(); break;
        case 'bstart':
          BUILD.busy = true; BUILD.used = true; BUILD.mode = m.mode; BUILD.t0 = Date.now(); BUILD.model = m.model || ''; BUILD.money = m.money || '';
          if (m.mode === 'build' && kind === '3d') { BUILD.has = false; BUILD.forceNew = false; BUILD.picked = null; BUILD.undo = false; }
          if (m.mode === 'build' && kind === 'game') { st.playing = false; st.paused = false; BUILD.has = false; BUILD.broken = null; }
          if (m.mode === 'build') { BUILD.rowsClear(); if (m.title) $('title').textContent = m.title; }
          if (m.mode === 'change') BUILD.rowsClear();
          $('aiquote').textContent = '';
          BUILD.look();
          status(`🧠 ${BUILD.model} ${m.mode === 'change' ? '"' + (m.words || '') + '" ఆలోచిస్తోంది' : m.mode === 'fix' ? 'సరిచేస్తోంది' : kind === 'game' ? 'ఆట ఆలోచిస్తోంది' : 'డిజైన్ ఆలోచిస్తోంది'}… · ${BUILD.money}`);
          break;
        case 'bprog': if (BUILD.busy && !m.parts) status(`🧠 ${BUILD.model} ${m.doing || ''}… ${m.secs | 0} సె · ${BUILD.money}`); break;
        case 'bline': if (BUILD.busy) status(m.text || ''); break;
        case 'btitle': if (m.title) $('title').textContent = m.title; break;
        case 'brow': BUILD.row(m); break;
        case 'broken': BUILD.broken = { id: m.id, msg: '' }; BUILD.look(); BUILD.quote(); break;
        case 'bdone': {
          BUILD.busy = false;
          st.quietUntil = Date.now() + 8000;
          if (m.id) {   // (kept on the laptop: 📱 sends it to the phone — or by itself when this window closes)
            rec.id = m.id; rec.origin = rec.origin || 'laptop';
            if (m.ok && (m.changed || m.mode === 'build' || m.mode === 'fix')) { rec.dirty = true; rec.state = ''; rec.stateTe = ''; }
            if (phoneBtn) phoneLook(); else phoneButton();
          }
          if (m.title) { rec.title = m.title; $('title').textContent = m.title; document.title = `${m.title} · Jarvis PC`; }
          if (typeof m.total === 'number') BUILD.cost = m.total;
          if (kind === '3d') { if (m.parts > 0) BUILD.has = true; BUILD.undo = !!m.undo; if (m.changed || (m.mode === 'build' && m.ok)) { BUILD.picked = null; BUILD.thumbLater(); } }
          if (kind === 'game') {
            if (m.ok) { BUILD.has = true; st.best = m.best || 0; st.playing = false; st.paused = false; it = it || {}; it.how = m.how || ''; BUILD.thumbLater(); }
            BUILD.broken = m.broken ? (BUILD.broken || { id: '', msg: '' }) : null;
          }
          const first = String(m.line || '').split('\n')[0];
          status(first, m.ok ? 'good' : 'bad');
          if (m.newWhat) { $('aiin').value = m.newWhat; BUILD.forceNew = true; }
          if (m.answer) {
            if (m.card) card(m.aboutName || m.aboutLabel || rec.title, m.answer);
            else toast('💬 ' + m.answer, 12000);
            if (m.about) {
              send({ t: 'glow', id: m.about, label: m.aboutLabel || '' });
              clearTimeout(BUILD.glowT);
              if (!m.card) BUILD.glowT = setTimeout(() => send({ t: 'unpick' }), 7000);
            }
          } else if (m.said) toast((m.ok ? '' : '⚠️ ') + m.said, 9000);
          BUILD.look();
          BUILD.quote();
          break;
        }
        default: break;
      }
    },
  };

  function common() {
    sep();
    const f = button('⛶', 'పూర్తి స్క్రీన్ (Esc తో బయటకి)', () => jv.full(!st.full));
    jv.onFull((on) => { st.full = !!on; document.body.classList.toggle('full', st.full); toggle(f, st.full); if (st.full) toast('⛶ పూర్తి స్క్రీన్ · బయటకి రావాలంటే Esc', 2500); });
    button('✕', 'మూసేయి', () => jv.close());
  }

  // ------------------------------------------------------------ 🛠️ a 3D model (the phone's workshop stage)

  const MODEL = {
    btn: {},
    tools() {
      const b = MODEL.btn;
      b.spin = button('🔄 తిప్పు', 'తనంతట తిరగటం', () => { st.spin = !st.spin; send({ t: 'spin', on: st.spin }); MODEL.sync(); });
      b.apart = button('💥 విడదీయి', 'భాగాలు విడదీసి చూపించు', () => { st.apart = !st.apart; send({ t: 'explode', on: st.apart }); MODEL.sync(); });
      b.names = button('🏷️ పేర్లు', 'భాగాల పేర్లు', () => { st.labels = !st.labels; send({ t: 'labels', on: st.labels }); MODEL.sync(); });
      b.night = button('🌙 రాత్రి', 'రాత్రి / పగలు వెలుగు', () => { st.night = !st.night; send({ t: 'light', mode: st.night ? 'night' : 'day' }); MODEL.sync(); });
      MODEL.sync();
      sep();
      for (const [dir, te] of [['front', 'ముందు'], ['side', 'పక్క'], ['top', 'పైన'], ['iso', 'వాలుగా']]) {
        button(te, te + ' నుంచి చూడు', () => { st.spin = false; MODEL.sync(); send({ t: 'spin', on: false }); send({ t: 'view', dir }); });
      }
      button('⟲ మొత్తం', 'మొత్తం బొమ్మ కనిపించేలా', () => send({ t: 'frame' }));
      button('📸 ఫోటో', 'ఈ వ్యూ PNG గా సేవ్', () => send({ t: 'snap', req: newReq('3d'), clean: true, most: 1600 }));
      const sp = rec.origin === 'showpiece';
      if (!sp) phoneButton();
      $('hint').textContent = '🖱️ లాగితే తిరుగుతుంది · వీల్ = జూమ్ · కుడి క్లిక్ లాగితే జరుగుతుంది' + (sp ? '' : ' · ఒక భాగం నొక్కితే దాని పేరు (అప్పుడు "ఇది …" అని అడగొచ్చు)');
      if (!sp) BUILD.bar();
    },
    sync() { const b = MODEL.btn; if (b.spin) { toggle(b.spin, st.spin); toggle(b.apart, st.apart); toggle(b.names, st.labels); toggle(b.night, st.night); } },
    /** (a fresh stage got the model again) his view settings again. */
    again() {
      if (!st.spin) send({ t: 'spin', on: false });
      if (st.apart) send({ t: 'explode', on: true, turn: false });
      if (st.night) send({ t: 'light', mode: 'night' });
      if (!st.labels) send({ t: 'labels', on: false });
    },
    start() {
      if (!it) {
        send({ t: 'reset' });
        status('🛠️ కొత్త 3D బొమ్మ: పైన ఏం కావాలో రాసి 🛠️ తయారు చేయి నొక్కండి · మీ ల్యాప్‌టాప్ AI తో, ఖర్చు ముందే చూపిస్తాను', 'good');
        BUILD.quote();
        return;
      }
      status('బెంచ్ మీద పెడుతున్నాను…');
      send({ t: 'reset' });
      for (const p of it.parts) send({ t: 'part', id: p.id, code: p.code, label: p.label || p.status || p.id });
      send({ t: 'gone', list: it.gone || [] });
      send({ t: 'paint', list: it.paints || [] });
      BUILD.has = it.parts.length > 0;
      BUILD.cost = it.cost || 0;
      if ($('aiin')) { BUILD.look(); BUILD.quote(); }
    },
    from(m) {
      if ((m.t === 'ok' || m.t === 'err') && !BUILD.used && it) {
        if (m.t === 'ok') st.ok++; else st.bad.push(m.id);
        status(`✓ ${st.ok} / ${it.parts.length} భాగాలు${st.bad.length ? ` · ⚠️ ${st.bad.length} నడవలేదు` : ''}`, st.bad.length ? 'bad' : 'good');
      } else if (m.t === 'pick') {
        BUILD.picked = m.id ? { id: String(m.id), name: String(m.label || '') } : null;
        if (m.id && m.label) status('👆 ' + m.label + (BUILD.changing() ? ' · ఇప్పుడు "ఇది …" అని అడిగితే ఈ భాగం గురించే' : ''));
      } else if (m.t === 'size') status(`📏 ${m.label ? m.label + ': ' : ''}${m.w} × ${m.h} × ${m.d} సెం.మీ (వెడల్పు × ఎత్తు × లోతు) · ₹0`, 'good');
      else if (m.t === 'file' && reqs[m.req]) {
        const what = reqs[m.req];
        delete reqs[m.req];
        if (what === 'thumb') { if (m.data) jv.thumb(m.data).catch(() => {}); return; }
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
      phoneButton();
      $('hint').textContent = '🖱️ క్లిక్ / లాగటం = టచ్ · ← → ↑ ↓ = ఫోన్ వంచినట్టు';
      BUILD.bar();
      GAME.look();
    },
    aspect() { const r = $('stage').getBoundingClientRect(); return r.width > 0 && r.height > 0 ? Math.max(r.width, r.height) / Math.min(r.width, r.height) : 1.6; },
    start() {
      if (!it) {
        send({ t: 'reset', screen: 'portrait', aspect: GAME.aspect(), best: 0, how: '', title: '', hero: '' });
        status('🎮 కొత్త ఆట: పైన ఏ ఆట కావాలో రాసి 🎮 తయారు చేయి నొక్కండి · మీ ల్యాప్‌టాప్ AI తో, ఖర్చు ముందే చూపిస్తాను', 'good');
        BUILD.quote();
        return;
      }
      st.best = it.best || 0;
      BUILD.has = true;
      BUILD.cost = it.cost || 0;
      if (it.brokenId) BUILD.broken = { id: it.brokenId, msg: it.brokenMsg || '' };
      status((it.how ? 'ఎలా ఆడాలి: ' + it.how + ' · ' : '') + '▶ ఆడు నొక్కండి');
      send({ t: 'reset', screen: it.screen, aspect: GAME.aspect(), best: st.best, how: it.how || '', title: it.title || '', hero: it.heroPng || '' });
      for (const p of it.parts) send({ t: 'part', id: p.id, code: p.code });
      send({ t: 'preview' });
      BUILD.look(); BUILD.quote();
    },
    go() {
      if (!BUILD.has || BUILD.busy) return;
      send({ t: 'start', best: st.best }); st.playing = true; st.paused = false; GAME.look(); status(`🎮 ఆట నడుస్తోంది · 🏆 ${st.best}`, 'good'); if (frame) frame.focus();
    },
    look() {
      if (!GAME.play) return;
      GAME.play.textContent = st.playing ? '↻ మళ్ళీ' : '▶ ఆడు';
      GAME.play.disabled = !BUILD.has || BUILD.busy;
      GAME.pause.disabled = !st.playing || BUILD.busy;
      GAME.pause.textContent = st.paused ? '▶ కొనసాగించు' : '⏸ ఆపు';
    },
    from(m) {
      if (m.t === 'state') { st.paused = m.state === 'paused'; if (m.state === 'play') st.playing = true; GAME.look(); }
      else if (m.t === 'over') {
        const s = Math.round(m.score || 0);
        if (s > st.best) { st.best = s; toast(`🏆 కొత్త రికార్డు: ${s}`, 5000); } else toast((m.won ? '🎉 గెలిచారు! ' : 'ఆట అయిపోయింది · ') + `స్కోర్ ${s} · 🏆 ${st.best}`, 5000);
        st.playing = false; st.paused = false; GAME.look(); status(`స్కోర్ ${s} · 🏆 ${st.best} · మళ్ళీ ఆడాలంటే ↻`);
      } else if (m.t === 'exit') { st.playing = false; st.paused = false; GAME.look(); send({ t: 'preview' }); }
      else if (m.t === 'err' && m.state === 'play' && !BUILD.busy) {
        BUILD.broken = { id: String(m.id || ''), msg: String(m.msg || '') };
        st.playing = false; st.paused = false;
        BUILD.look(); BUILD.quote();
        status('⚠️ ఆటలో ఒక తప్పు వచ్చింది' + (m.id ? ' (' + m.id + ')' : '') + '. 🔧 సరిచేయి నొక్కండి (ఖర్చు ముందు చూపిస్తాను).', 'bad');
      } else if (m.t === 'err' && !BUILD.busy) status('⚠️ ఆటలో ఒక భాగం నడవలేదు' + (m.id ? ' (' + m.id + ')' : ''), 'bad');
      else if (m.t === 'file' && reqs[m.req]) { const what = reqs[m.req]; delete reqs[m.req]; if (what === 'thumb' && m.data) jv.thumb(m.data).catch(() => {}); }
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

  const AI_STAGE = () => (kind === '3d' || kind === 'game') && rec.origin !== 'showpiece';

  function connect() {
    const ch = new MessageChannel();
    port = ch.port1;
    port.onmessage = (ev) => {
      let m = ev.data;
      if (typeof m === 'string') { try { m = JSON.parse(m); } catch { return; } }
      if (!m || typeof m !== 'object' || typeof m.t !== 'string') return;
      if (AI_STAGE() && (m.t === 'ok' || m.t === 'err' || m.t === 'tested')) jv.stageSaid(m).catch(() => {});   // (🎨 3.3C: Jarvis PC waits for these)
      Promise.resolve(KIND[kind].from(m)).catch(() => {});
    };
    frame.contentWindow.postMessage('jarvis-port', '*', [ch.port2]);
    st.startAt = Date.now();
    const own = () => { later.length = 0; return Promise.resolve(KIND[kind].start()).catch((e) => status('తెరవలేకపోయాను: ' + e.message, 'bad')); };
    if (!AI_STAGE()) { own(); return; }
    // 🎨 a 3D model / game the AI is making or changed here (or a stage started again): Jarvis PC's own copy of what is on it
    jv.stageReady().then((r) => {
      if (!r || !Array.isArray(r.msgs)) { own(); return; }
      for (const x of r.msgs) send(x.t === 'reset' && kind === 'game' ? Object.assign({}, x, { aspect: GAME.aspect() }) : x);
      for (const x of later.splice(0)) if (x.t !== 'reset') send(x);   // (parts that came while it was starting)
      if (kind === '3d') MODEL.again();
      BUILD.has = !!r.title || BUILD.has;
      if (r.title) $('title').textContent = r.title;
      BUILD.undo = !!r.undo;
      if (kind === 'game' && !r.broken) BUILD.broken = null; else if (kind === 'game' && !BUILD.broken) BUILD.broken = { id: '', msg: '' };
      if (r.busy) { BUILD.busy = true; BUILD.used = true; BUILD.model = r.busy.model; status(`🧠 ${r.busy.model} ఇంకా పని చేస్తోంది…`); }
      BUILD.look();
      if (!BUILD.busy) BUILD.quote();
    }).catch(() => own());
  }

  function newFrame() {
    frame = document.createElement('iframe');
    frame.title = KIND_TE[kind] + ' ' + rec.title;
    frame.src = PAGE[kind];
    frame.addEventListener('load', connect, { once: true });
    $('stage').appendChild(frame);
  }

  /** 🎨 The stage stopped answering (an endless loop): Jarvis PC stopped it; a fresh one gets what was on it. */
  function restage() {
    if (frame) frame.remove();
    port = null;
    later.length = 0;
    status((kind === 'game' ? 'ఆట పేజీ' : '3D స్టేజ్') + ' ఆగిపోయింది (AI కోడ్‌లో ఆగని లూప్?) — మళ్ళీ మొదలుపెడుతున్నాను…', 'bad');
    setTimeout(newFrame, 1200);   // (the stopped stage's process is gone first: a fresh one for the new stage)
  }

  async function boot() {
    try { rec = await jv.item(); } catch { rec = null; }
    if (!rec || !KIND[rec.kind] || (!rec.item && !rec.fresh)) { $('title').textContent = 'దొరకలేదు'; status('ఇది ల్యాప్‌టాప్ షెల్ఫ్‌లో లేదు (తీసేశారేమో).', 'bad'); common(); return; }
    kind = rec.kind; it = rec.item;
    document.title = `${rec.title} · Jarvis PC`;
    $('title').textContent = rec.title;
    $('kind').textContent = rec.origin === 'showpiece' ? '🏆 షోపీస్' : KIND_TE[kind];
    jv.onState((s) => {   // (a new 3D model / game made here: its record's id comes this way)
      if (!s.id || s.id === rec.id || (!rec.id && AI_STAGE())) { if (s.id) rec.id = s.id; phoneLook(s); }
    });
    KIND[kind].tools();
    common();
    newFrame();
  }

  // 🎨 3.3C: what Jarvis PC says about this window's AI job (PCB: the page's own messages; the lab: our bar)
  jv.onAi((m) => {
    if (kind === 'pcb' && /^ai/.test(String(m.t))) { if (m.t === 'aidone') { st.quietUntil = Date.now() + 8000; status((m.ok ? '🤖 ' : '✗ ') + (m.model || 'AI') + ' · ఖర్చు ' + (m.cost || '₹0'), m.ok ? 'good' : 'bad'); } send(m); }
    else if (kind === 'lab') LAB.ai(m);
    else if (kind === '3d' || kind === 'game') BUILD.ai(m);
  });
  // keys pressed anywhere in this window (the frame too) come from Jarvis PC itself: arrows tilt a game
  jv.onKey((k) => { if (kind === 'game') GAME.key(k.key, !!k.down); });
  window.addEventListener('keydown', (e) => { if (kind === 'game' && e.key in GAME.keys) e.preventDefault(); });
  boot();
})();
