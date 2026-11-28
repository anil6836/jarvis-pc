// Jarvis PC window: wiring of the orb, the "Jarvis" ear, talk, typing, chat and the sheets.
(function () {
  'use strict';
  const $ = (id) => document.getElementById(id);
  const J = window.jarvis;
  const orb = new window.Orb($('orb'));
  const V = window.Voice;

  let S = null, ST = null;
  let busy = false, turn = 0, micReady = false, micErr = '', wakeState = 'off', speakId = 0, speakingText = '', update = null, linkSt = { status: 'none' };

  const App = window.App = {
    settings: () => S,
    applySettings(ns) { S = ns; applyWake(); banner(); },
    async refresh() { ST = await J.state(); S = ST.settings; banner(); },
    reloadChat, testVoice,
    openPair: (make) => openSheet('pair', { make }),
  };

  // ---------- status line ----------
  const STATUS = {
    idle: () => (S && S.wake.on && wakeState === 'ready' ? '"Jarvis" అనండి' : '🎙️ నొక్కి మాట్లాడండి'),
    listen: () => 'వింటున్నాను…', hear: () => 'అర్థం చేసుకుంటున్నాను…', think: () => 'ఆలోచిస్తున్నాను…', speak: () => 'చెబుతున్నాను…',
  };
  function setStatus(kind, sub) {
    const orbState = { idle: 'idle', listen: 'listen', hear: 'think', think: 'think', speak: 'speak', error: 'error' }[kind] || 'idle';
    orb.set(!micReady && kind === 'idle' ? 'off' : orbState);
    $('status').textContent = kind === 'error' ? '⚠️ ఒక సమస్య' : STATUS[kind] ? STATUS[kind]() : '';
    $('substatus').textContent = sub != null ? sub : kind === 'idle' ? (micErr || 'లేదా 🎙️ నొక్కండి / Ctrl+Alt+J') : '';
    $('btnStop').classList.toggle('hidden', kind !== 'speak');   // while listening the 🎙️ button itself says ⏹ ఆపు
    $('btnMic').querySelector('span').textContent = kind === 'listen' ? '⏹ ఆపు' : '🎙️ మాట్లాడండి';
  }

  function chips() {
    const w = $('chipWake');
    const t = !micReady ? ['⚠️ మైక్ లేదు', 'warn'] : !S.wake.on ? ['⚪ "Jarvis" పిలుపు ఆఫ్', ''] : wakeState === 'ready' ? ['🟢 "Jarvis" వింటోంది', 'ok']
      : wakeState === 'loading' ? ['⏳ "Jarvis" పదం సిద్ధమవుతోంది', ''] : ['⚠️ "Jarvis" పిలుపు పని చేయడం లేదు', 'warn'];
    w.textContent = t[0]; w.className = 'chip ' + t[1];
    const l = $('chipLink');
    const u = linkSt.status === 'paired' ? [`📱 ${linkSt.phoneName || 'ఫోన్'} ✓`, 'ok'] : linkSt.status === 'waiting' ? ['📱 ఫోన్ కోసం ఎదురుచూపు', ''] : ['📱 ఫోన్ జత లేదు', ''];
    l.textContent = u[0]; l.className = 'chip ' + u[1];
  }

  // ---------- setup checklist / update note ----------
  function banner() {
    if (!S || !ST) return;
    const b = $('banner'); b.textContent = '';
    const k = ST.keys || {};
    const need = [];
    if (!S.brain.provider || !S.brain.model || !k[S.brain.provider]) need.push('🧠 మెదడు: కంపెనీ + దాని key + మోడల్');
    if (!S.ears.provider || !S.ears.model || !k[S.ears.provider]) need.push('👂 వినడం: కంపెనీ + key + మోడల్ (మాట్లాడి అడగడానికి)');
    if (S.voice.provider && (!S.voice.model || !S.voice.voice || !k[S.voice.provider])) need.push('🔊 గొంతు: మోడల్ + గొంతు + key');
    if (!S.city) need.push('🌦️ నా ఊరు (వాతావరణం కోసం)');
    if (need.length) {
      b.className = 'banner';
      b.append(el('b', '⚙️ మొదట Settings లో ఇవి పెట్టండి:'));
      for (const n of need) b.append(el('div', '• ' + n));
      const btn = el('button', '⚙️ Settings తెరువు'); btn.className = 'btn'; btn.onclick = () => openSheet('settings'); b.append(btn);
    } else if (update && update.isNew) {
      b.className = 'banner info';
      b.append(el('b', `⬆️ కొత్త వెర్షన్ v${update.latest} వచ్చింది`), el('div', 'ఇది మీరే install చేయాలి — Jarvis PC ఏదీ తనంతట తాను డౌన్‌లోడ్ చేయదు.'));
      const btn = el('button', 'పేజీ తెరువు'); btn.className = 'btn'; btn.onclick = () => J.open('release'); b.append(btn);
    } else { b.className = 'banner hidden'; }
  }
  function el(tag, text) { const e = document.createElement(tag); if (text != null) e.textContent = text; return e; }

  // ---------- chat ----------
  // f: { quick, fake, odd } — ⚡ = done by the quick words (no AI); a caught "done without doing" shows in amber.
  function addMsg(role, text, via, at, f) {
    f = f || {};
    const box = $('chat');
    const m = document.createElement('div'); m.className = 'msg ' + role + (f.fake || f.odd ? ' warn' : '');
    m.append(document.createTextNode(text));
    const meta = document.createElement('div'); meta.className = 'meta';
    const time = new Date(at || Date.now()).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' });
    meta.append(el('span', (via === 'voice' ? '🎙️ ' : via === 'typed' ? '⌨️ ' : via === 'phone' ? '📱 ' : '') + time));
    if (role === 'assistant' && f.quick) { const q = el('span', '⚡ క్విక్'); q.className = 'quick'; q.title = 'క్విక్ మాట — AI లేకుండా చేశాను'; meta.append(q); }
    if (role === 'assistant') {
      const r = el('button', '🔁 మళ్ళీ వినిపించు'); r.onclick = () => { stopVoice(); say(text); }; meta.append(r);
    }
    m.append(meta); box.append(m); box.scrollTop = box.scrollHeight;
  }
  // ---------- phase 2 cards: yes / no question, files found, shutdown countdown ----------
  let confirmCard = null;
  function showConfirm(d) {
    hideConfirm();
    const box = $('chat');
    const c = document.createElement('div'); c.className = 'msg card';
    c.append(el('div', '⏻ ' + d.te));
    const row = document.createElement('div'); row.className = 'cardrow';
    const yes = el('button', '✅ అవును'); yes.className = 'btn';
    const no = el('button', '❌ వద్దు'); no.className = 'btn dim';
    const answer = async (v) => {
      yes.disabled = no.disabled = true;
      const r = await J.confirm(d.id, v);
      addMsg(r.ok ? 'note' : 'error', r.te);
      if (r.ok && v && S.voice.provider) say(r.te);
    };
    yes.onclick = () => answer(true); no.onclick = () => answer(false);
    row.append(yes, no); c.append(row);
    box.append(c); box.scrollTop = box.scrollHeight; confirmCard = c;
  }
  function hideConfirm() { if (confirmCard) { confirmCard.querySelectorAll('button').forEach((b) => { b.disabled = true; }); confirmCard = null; } }

  function showFiles(list) {
    const box = $('chat');
    const c = document.createElement('div'); c.className = 'msg card';
    c.append(el('div', '📂 దొరికిన files (కొత్తవి ముందు):'));
    for (const f of list) {
      const row = document.createElement('div'); row.className = 'filerow';
      const b = el('button', '📄 ' + f.n + '. ' + f.name); b.className = 'linkish';
      b.title = f.dir;
      b.onclick = async () => { const r = await J.openFound(f.n); addMsg(r.ok ? 'note' : 'error', r.te); };
      row.append(b, el('span', f.dir)); c.append(row);
    }
    box.append(c); box.scrollTop = box.scrollHeight;
  }

  let powerTimer = null;
  function powerBar(d) {
    const b = $('powerBar');
    clearInterval(powerTimer);
    if (!d) { b.className = 'banner hidden'; return; }
    const draw = () => {
      const left = Math.max(0, Math.round((d.until - Date.now()) / 1000));
      b.className = 'banner power'; b.textContent = '';
      b.append(el('b', `⏻ ${left} సెకన్లలో ల్యాప్‌టాప్ ${d.action === 'restart' ? 'restart అవుతుంది' : 'ఆగిపోతుంది'}`));
      const c = el('button', '❌ రద్దు చేయి'); c.className = 'btn'; c.onclick = async () => { const r = await J.cancelPower(); addMsg('note', r.te); powerBar(null); };
      b.append(document.createTextNode(' '), c);
      if (!left) clearInterval(powerTimer);
    };
    draw(); powerTimer = setInterval(draw, 1000);
  }

  async function reloadChat() {
    $('chat').textContent = '';
    for (const c of await J.history()) addMsg(c.role, c.text, c.via, c.at, c);
  }

  // ---------- talking ----------
  async function ensureMic() {
    if (micReady) return true;
    try { await V.startMic(); micReady = true; micErr = ''; }
    catch (e) { micReady = false; micErr = V.micError(e); J.log('warn', 'mic: ' + (e && e.name) + ' ' + (e && e.message)); }
    chips(); return micReady;
  }

  function applyWake() { if (micReady) V.setWake(S.wake.on, S.wake.level); chips(); }

  // Each question is one "turn" with its own number. An older turn that was talked over can never
  // clear the busy flag of the newer one.
  async function voiceTurn(force) {
    if (V.capturing()) { V.cancel(); return; }
    if (busy && !V.speaking() && !force) return;
    stopVoice();
    const hadMic = micReady;
    if (!(await ensureMic())) { setStatus('error', micErr); return; }
    if (!hadMic) applyWake();
    const my = ++turn; busy = true; setStatus('listen'); V.beep(true);
    try {
      const r = await V.capture();
      if (my !== turn) return;
      if (!r.wav) { setStatus('idle', r.reason === 'none' ? 'ఏమీ వినిపించలేదు. మళ్ళీ పిలవండి.' : null); return; }
      setStatus('hear');
      const h = await J.hear(r.wav.buffer);
      if (my !== turn) return;
      if (!h.ok) { addMsg('error', h.error); setStatus('error', h.error); return; }
      if (!h.text) { setStatus('idle', 'మాటలు అర్థం కాలేదు. మళ్ళీ చెప్పండి.'); return; }
      if (h.odd) {   // Telugu came back in Urdu / Arabic letters: shown, never acted on, never sent to the brain
        addMsg('note', `👂 నేను విన్నది: «${h.text}» — తెలుగు అక్షరాల్లో రాలేదు, అందుకే ఏ పనీ చేయలేదు. 🔁 మళ్ళీ చెప్పండి.` +
          (h.again ? ' (రెండోసారి అడిగినా అలాగే వచ్చింది.)' : ' (Settings → 👂 వినడం లో "🔁 మళ్ళీ పంపు" ఆన్ చేస్తే, ఇలాంటప్పుడు అదే మాటను ఒకసారి మళ్ళీ పంపుతుంది.)'));
        if (S.voice.provider) await say('సారీ Anil, సరిగ్గా వినపడలేదు. మళ్ళీ చెప్పండి.'); else setStatus('idle', '🔁 మళ్ళీ చెప్పండి');
        return;
      }
      await answer(h.text, 'voice', my);
    } finally { if (my === turn) busy = false; }
  }

  async function askTurn(text, via) {
    const my = ++turn; busy = true;
    try { await answer(text, via, my); } finally { if (my === turn) busy = false; }
  }

  async function answer(text, via, my) {
    addMsg('user', text, via); setStatus('think');
    const a = await J.ask(text, via);
    if (my !== turn) { if (a.ok) addMsg('assistant', a.text, null, null, a); return; }   // he already moved on: show, don't speak
    if (!a.ok) { addMsg('error', a.error); setStatus('error', a.error); return; }
    addMsg('assistant', a.text, null, null, a);
    if (a.fake) addMsg('note', '💡 ఈ మోడల్ పని చేయకుండా "చేశాను" అనబోయింది — అందుకే పంపలేదు. రోజూ పనులు ⚡ క్విక్ మాటల్లో చెబితే (ఉదా: "పాట ఆపు", "వాల్యూమ్ 30 కి పెట్టు") AI లేకుండానే జరుగుతాయి. Settings → 🧠 మెదడు → 🧪 పరీక్షలో ఈ మోడల్ ఎంత బాగా పనులు ఎంచుకుంటుందో చూడవచ్చు.');
    if (via === 'voice' || S.speakTyped) await say(a.text); else setStatus('idle');
  }

  function stopVoice() {
    if (speakId) J.stopSpeak(speakId);   // main stops fetching the rest of that answer's sound
    V.stopSpeaking();
  }

  async function say(text, msgEl) {
    if (!S.voice.provider) { setStatus('idle'); if (msgEl) { msgEl.className = 'msgline err'; msgEl.textContent = 'గొంతు "వద్దు" అని ఉంది'; } return; }
    const id = ++speakId; speakingText = text;
    V.beginSpeech(id);
    const r = await J.speak(text, id);
    if (!r.ok) {
      if (msgEl) { msgEl.className = 'msgline err'; msgEl.textContent = r.error; } else addMsg('error', r.error);
      setStatus('idle'); return;
    }
    if (msgEl) { msgEl.className = 'msgline ok'; msgEl.textContent = '▶ వినిపిస్తోంది'; }
    V.endSpeech(id, r.n);
    if (!r.n && id === speakId && !V.capturing()) setStatus('idle');
  }
  function testVoice(msgEl) { msgEl.className = 'msgline'; msgEl.textContent = 'తెస్తున్నాను…'; say('నమస్కారం Anil. నేను Jarvis PC. నా గొంతు ఇలా ఉంటుంది.', msgEl); }

  V.onWake = () => {
    if (V.capturing()) return;
    if (V.speaking()) {
      if (/jarvis|జార్విస్/i.test(speakingText)) return;   // Jarvis's own voice saying the name
      stopVoice();
      J.log('info', 'wake while speaking → stopped, listening');
      voiceTurn(true); return;
    }
    if (busy) return;
    J.log('info', 'wake → listening');
    voiceTurn();
  };
  V.onWakeState = (s) => { wakeState = s; chips(); if (!busy) setStatus('idle'); };
  V.onSpeakState = (s) => { if (s === 'start') setStatus('speak'); else if (!V.capturing()) setStatus('idle'); };
  let lvlTick = 0;
  V.onLevel = (lv) => {
    if (V.capturing()) orb.setLevel(Math.min(1, lv * 9));
    if (++lvlTick % 4 === 0) $('lvlLabel').textContent = 'MIC ' + String(Math.min(99, Math.round(lv * 400))).padStart(2, '0');
  };
  V.onOutLevel = (lv) => { if (!V.capturing()) orb.setLevel(lv); };

  // ---------- sheets ----------
  function openSheet(which, opts) {
    $('sheet').classList.remove('hidden');
    $('sheetTitle').textContent = which === 'pair' ? '📱 ఫోన్ జత' : which === 'notes' ? '📚 నోట్స్ (ఫోన్‌తో sync)' : which === 'studio' ? '🗂️ ఫోన్ స్టూడియో నుంచి' : '⚙️ Settings';
    const body = $('sheetBody'); body.dataset.which = which;
    (which === 'pair' ? window.PairSheet : which === 'notes' ? window.NotesSheet : which === 'studio' ? window.StudioSheet : window.SettingsSheet).render(body, opts || {});
  }
  function closeSheet() { $('sheet').classList.add('hidden'); $('sheetBody').textContent = ''; App.refresh(); }

  // ---------- events ----------
  $('btnMic').onclick = () => voiceTurn();
  $('btnStop').onclick = () => { stopVoice(); V.cancel(); setStatus('idle'); };
  $('btnSettings').onclick = () => openSheet('settings');
  $('btnPair').onclick = () => openSheet('pair');
  $('btnNotes').onclick = () => openSheet('notes');
  $('btnStudio').onclick = () => openSheet('studio');
  $('sheetClose').onclick = closeSheet;
  $('sheet').addEventListener('click', (e) => { if (e.target === $('sheet')) closeSheet(); });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !$('sheet').classList.contains('hidden')) closeSheet(); });
  $('askForm').onsubmit = (e) => {
    e.preventDefault();
    const q = $('q').value.trim(); if (!q || busy) return;
    $('q').value = ''; stopVoice(); askTurn(q, 'typed');
  };

  J.on(({ type, data }) => {
    if (type === 'clip') V.addClip(data);
    else if (type === 'listen-now') voiceTurn();
    else if (type === 'open-sheet') openSheet(data);
    else if (type === 'settings') App.applySettings(data);
    else if (type === 'update') { update = data; banner(); }
    else if (type === 'confirm') showConfirm(data);
    else if (type === 'confirm-gone') hideConfirm();
    else if (type === 'files') showFiles(data);
    else if (type === 'power') powerBar(data);
    else if (type === 'note') addMsg('note', data);
    else if (type === 'chat-add') addMsg(data.role, data.text, data.via, data.at, data);
    else if (type === 'notes') { if (window.NotesSheet && !$('sheet').classList.contains('hidden')) window.NotesSheet.update(data); }
    else if (type === 'studio') { if (window.StudioSheet && !$('sheet').classList.contains('hidden')) window.StudioSheet.update(data); }
    else if (type === 'modeltest') { if (window.SettingsSheet && window.SettingsSheet.onTest) window.SettingsSheet.onTest(data); }
    else if (type === 'phone-say') { addMsg('note', '📱 ఫోన్ నుంచి: ' + data.text); if (S.voice.provider && !busy) { stopVoice(); say(data.text); } }
    else if (type === 'link' || type === 'link-paired' || type === 'link-bye') {
      if (data && data.status) linkSt = data; else J.link.status().then((s) => { linkSt = s; chips(); });
      chips();
      if (type === 'link-paired') addMsg('note', `✅ ఫోన్‌తో జత అయింది: ${data.phoneName}`);
      if (type === 'link-bye') addMsg('note', '📱 ఫోన్ జత తీసేసింది.');
      if (!$('sheet').classList.contains('hidden') && $('sheetBody').dataset.which === 'pair') window.PairSheet.render($('sheetBody'));
    }
  });

  function clock() { $('clock').textContent = new Date().toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' }); }
  setInterval(clock, 10e3); clock();

  // ---------- start ----------
  (async function init() {
    ST = await J.state(); S = ST.settings; update = ST.update; linkSt = ST.link || linkSt;
    if (ST.power) powerBar(ST.power);
    banner(); chips(); setStatus('idle');
    await reloadChat();
    await ensureMic();
    applyWake(); setStatus('idle');
    J.log('info', `window ready (mic ${micReady ? 'on' : 'off'})`);
  })();
})();
