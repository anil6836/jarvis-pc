// ⚙️ Settings sheet. Keys are typed only here, sent once to the main process (Windows lock), never shown again.
(function () {
  'use strict';
  const NAMES = { openai: 'OpenAI', gemini: 'Google Gemini', anthropic: 'Anthropic (Claude API)', venice: 'Venice', sarvam: 'Sarvam' };
  const KEY_PAGES = {
    openai: 'https://platform.openai.com/api-keys', gemini: 'https://aistudio.google.com/apikey',
    anthropic: 'https://console.anthropic.com/settings/keys', venice: 'https://venice.ai/settings/api', sarvam: 'https://dashboard.sarvam.ai',
  };
  const BRAIN = ['openai', 'gemini', 'anthropic', 'venice'];
  const EARS = ['openai', 'gemini', 'sarvam'];
  const VOICE = ['openai', 'gemini', 'sarvam'];

  function el(tag, attrs, ...kids) {
    const e = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs || {})) {
      if (k === 'class') e.className = v; else if (k === 'text') e.textContent = v;
      else if (k.startsWith('on')) e.addEventListener(k.slice(2), v); else if (v !== undefined && v !== null) e.setAttribute(k, v);
    }
    for (const k of kids) if (k != null) e.append(k);
    return e;
  }
  function sec(title, note, ...kids) { return el('div', { class: 'sec' }, el('h3', { text: title }), note ? el('p', { class: 'note', text: note }) : null, ...kids); }
  function line(cls, text) { return el('div', { class: 'msgline' + (cls ? ' ' + cls : ''), text: text || '' }); }
  function select(options, value, onchange) {
    const s = el('select', { onchange: () => onchange(s.value) });
    for (const [v, t] of options) { const o = el('option', { value: v, text: t }); if (v === value) o.selected = true; s.append(o); }
    return s;
  }

  async function render(body) {
    const st = await window.jarvis.state();   // includes st.link (phone pairing status)
    const s = st.settings;
    body.textContent = '';
    const save = async (partial, msgEl, okText) => {
      const ns = await window.jarvis.saveSettings(partial);
      window.App.applySettings(ns);
      if (msgEl) { msgEl.className = 'msgline ok'; msgEl.textContent = okText || '✓ సేవ్ అయింది'; }
      return ns;
    };

    // ---- phone pairing (the phone app's own steps name this exact path) ----
    const ls = st.link || { status: 'none' };
    const linkLine = ls.status === 'paired' ? `✅ జత అయింది: ${ls.phoneName || 'ఫోన్'}` : ls.status === 'waiting' ? '⏳ QR తయారైంది — ఫోన్ కోసం ఎదురుచూపు' : '— ఇంకా జత లేదు';
    body.append(sec('📱 ఫోన్ జత', 'ఫోన్ Jarvis లో 💻 ల్యాప్‌టాప్ జత తెరిచి, ఇక్కడి QR ని స్కాన్ చేస్తే రెండూ జత అవుతాయి.',
      el('div', { class: 'row' }, el('span', { class: 'have' + (ls.status === 'paired' ? ' yes' : ''), text: linkLine }), el('span', { class: 'grow' }),
        ls.status === 'paired'
          ? el('button', { class: 'btn dim', text: '📱 ఫోన్ జత తెరువు', onclick: () => window.App.openPair(false) })
          : el('button', { class: 'btn', text: '🔲 QR తయారుచేయి', onclick: () => window.App.openPair(true) }))));

    // ---- keys ----
    const keyRows = [];
    for (const p of ['openai', 'gemini', 'anthropic', 'venice', 'sarvam']) {
      const have = el('span', { class: 'have' + (st.keys[p] ? ' yes' : ''), text: st.keys[p] ? '✓ ఉంది' : '— లేదు' });
      const input = el('input', { type: 'password', placeholder: st.keys[p] ? 'కొత్త key తో మార్చాలంటే ఇక్కడ' : 'key ఇక్కడ paste చేయండి', spellcheck: 'false' });
      const msg = line();
      const saveBtn = el('button', { class: 'btn', text: 'సేవ్', onclick: async () => {
        if (!input.value.trim()) { msg.className = 'msgline err'; msg.textContent = 'key ఖాళీగా ఉంది'; return; }
        const r = await window.jarvis.setKey(p, input.value.trim()); input.value = '';
        if (r.ok) { have.className = 'have yes'; have.textContent = '✓ ఉంది'; msg.className = 'msgline ok'; msg.textContent = '✓ సేవ్ అయింది (Windows lock తో దాచాను; ఇంకెప్పుడూ చూపించను)'; window.App.refresh(); }
        else { msg.className = 'msgline err'; msg.textContent = r.error; }
      } });
      const delBtn = el('button', { class: 'btn dim', text: 'తీసేయి', onclick: async () => {
        const r = await window.jarvis.setKey(p, '');
        if (r.ok) { have.className = 'have'; have.textContent = '— లేదు'; msg.className = 'msgline'; msg.textContent = 'key తీసేశాను'; window.App.refresh(); }
      } });
      input.addEventListener('keydown', (e) => { if (e.key === 'Enter') saveBtn.click(); });
      keyRows.push(el('div', { class: 'keyblock' },
        el('div', { class: 'row tight' }, el('b', { class: 'kname', text: NAMES[p] }), have, el('span', { class: 'grow' }),
          el('button', { class: 'linkish', text: '🔗 key ఎక్కడ దొరుకుతుంది?', title: KEY_PAGES[p], onclick: () => window.jarvis.open(KEY_PAGES[p]) })),
        el('div', { class: 'row tight' }, input, saveBtn, delBtn), msg));
    }
    body.append(sec('🔑 Keys', 'మీ key లు ఇక్కడ మాత్రమే టైప్ చేయండి — చాట్‌లో ఎప్పుడూ పెట్టకండి. Windows సొంత lock తో దాచబడతాయి; స్క్రీన్‌పై మళ్ళీ కనిపించవు.' + (st.lockOk ? '' : ' ⚠️ ఈ PC లో Windows lock అందుబాటులో లేదు — key సేవ్ కాదు.'), ...keyRows));

    // ---- brain / ears / voice ----
    const brainSec = modelSection('🧠 మెదడు (ఆలోచించేది)', 'కంపెనీ, మోడల్ మీరే ఎంచుకోండి. Jarvis ఎప్పుడూ తనంతట తాను మోడల్ మార్చదు. ల్యాప్‌టాప్ పని జరిగితే Jarvis PC ఆ పని నిజమైన ఫలితాన్నే చెబుతుంది; మోడల్ పని చేయకుండా "చేశాను" అంటే ఆ మాట మీకు చేరదు.', 'brain', BRAIN, s.brain, false);
    brainSec.append(testBox());
    body.append(brainSec);
    const earsSec = modelSection('👂 వినడం (మీ మాట → అక్షరాలు)', 'మీరు మాట్లాడినది అక్షరాలుగా మార్చే కంపెనీ, మోడల్. Saaras / Saarika = Sarvam. తెలుగు మాటలు ఉర్దూ / అరబిక్ అక్షరాల్లో వస్తే Jarvis ఏ పనీ చేయదు — "నేను విన్నది: …" చూపించి మళ్ళీ చెప్పమంటుంది.', 'ears', EARS, s.ears, false);
    const emsg = line();
    earsSec.append(el('label', { class: 'check' }, (() => { const c = el('input', { type: 'checkbox' }); c.checked = !!s.ears.retry; c.onchange = () => save({ ears: { ...window.App.settings().ears, retry: c.checked } }, emsg); return c; })(),
      document.createTextNode('🔁 అలా వేరే అక్షరాల్లో వస్తే, అదే మాటను ఒకసారి మళ్ళీ పంపు (ఆ ఒక్కసారి వినడం ఖర్చు రెండింతలు)')), emsg);
    body.append(earsSec);
    body.append(modelSection('🔊 గొంతు (Jarvis మాట్లాడేది)', '"వద్దు" ఎంచుకుంటే జవాబు అక్షరాలుగా మాత్రమే వస్తుంది.', 'voice', VOICE, s.voice, true));

    function modelSection(title, note, kind, provs, cur, isVoice) {
      const msg = line();
      const pick = el('div', { class: 'pick' });
      const vpick = el('div', { class: 'pick' });
      const model = el('input', { type: 'text', value: cur.model || '', placeholder: 'మోడల్ పేరు (📋 నుంచి ఎంచుకోండి)', spellcheck: 'false' });
      const opts = [['', '— ఎంచుకోండి —']];
      if (isVoice) opts[0] = ['', '— వద్దు (అక్షరాలు మాత్రమే) —'];
      for (const p of provs) opts.push([p, NAMES[p]]);
      const prov = select(opts, cur.provider || '', async (v) => {
        pick.textContent = ''; vpick.textContent = ''; model.value = ''; if (voiceIn) voiceIn.value = '';
        await save({ [kind]: { ...cur, provider: v, model: '', ...(isVoice ? { voice: '' } : {}) } }, msg, v ? `✓ ${NAMES[v]} — ఇప్పుడు మోడల్ ఎంచుకోండి` : '✓ సేవ్ అయింది');
        cur = { ...cur, provider: v, model: '', voice: '' };
      });
      const saveModel = async () => {
        const m = model.value.trim(); if (m === (cur.model || '')) return;
        cur = { ...cur, model: m }; await save({ [kind]: cur }, msg, m ? `✓ మోడల్: ${m}` : 'మోడల్ తీసేశాను');
        if (isVoice) showVoices();
      };
      model.addEventListener('change', saveModel);
      model.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); saveModel(); } });
      const listBtn = el('button', { class: 'btn', text: '📋 మోడల్స్', onclick: async () => {
        const p = prov.value; pick.textContent = '';
        if (!p) { msg.className = 'msgline err'; msg.textContent = 'ముందు కంపెనీ ఎంచుకోండి'; return; }
        msg.className = 'msgline'; msg.textContent = 'తెస్తున్నాను…';
        const r = await window.jarvis.models(p, kind);
        if (!r.ok) { msg.className = 'msgline err'; msg.textContent = r.error; return; }
        msg.textContent = r.list.length ? `${r.list.length} మోడల్స్ — ఒకటి నొక్కండి` : 'ఈ key తో ఈ పనికి మోడల్స్ దొరకలేదు';
        for (const id of r.list) pick.append(el('button', { text: id, onclick: () => { model.value = id; saveModel(); pick.textContent = ''; } }));
      } });
      let voiceIn = null;
      const rows = [el('div', { class: 'row' }, el('label', { class: 'lbl', text: 'కంపెనీ' }), prov),
        el('div', { class: 'row' }, el('label', { class: 'lbl', text: 'మోడల్' }), model, listBtn), pick];
      async function showVoices() {
        vpick.textContent = '';
        const list = await window.jarvis.voices(prov.value, model.value.trim());
        for (const v of list) vpick.append(el('button', { text: v, onclick: () => { voiceIn.value = v; saveVoice(); } }));
      }
      async function saveVoice() {
        const v = voiceIn.value.trim(); cur = { ...cur, voice: v };
        await save({ voice: cur }, msg, v ? `✓ గొంతు: ${v}` : 'గొంతు తీసేశాను');
      }
      if (isVoice) {
        voiceIn = el('input', { type: 'text', value: cur.voice || '', placeholder: 'గొంతు పేరు (కింద నుంచి నొక్కండి)', spellcheck: 'false' });
        voiceIn.addEventListener('change', saveVoice);
        rows.push(el('div', { class: 'row' }, el('label', { class: 'lbl', text: 'గొంతు' }), voiceIn,
          el('button', { class: 'btn', text: '🗣️ గొంతులు', onclick: showVoices }),
          el('button', { class: 'btn', text: '▶ టెస్ట్', onclick: () => window.App.testVoice(msg) })), vpick);
      }
      rows.push(msg);
      return sec(title, note, ...rows);
    }

    // ---- ⚡ quick words ----
    const qmsg = line();
    const qlist = el('div', { class: 'qlist' });
    window.jarvis.quickList().then((list) => { for (const [k, v] of list) qlist.append(el('b', { text: k }), el('span', { text: v })); });
    body.append(sec('⚡ క్విక్ మాటలు (AI లేకుండా)', 'రోజూ చేసే ఈ పనులు మీ మెదడు మోడల్ లేకుండానే, ఖర్చు లేకుండా, ఒక్క సెకనులో జరుగుతాయి. ఫోన్ నుంచి "ల్యాప్‌టాప్‌కి: …" అన్నా ఇదే లిస్ట్. "వద్దు / ఆపకు / don\'t" ఉన్న మాటలు ఎప్పుడూ ఇక్కడ చేయదు. ఇందులో లేని మాట మీ మెదడుకి వెళ్తుంది.',
      el('label', { class: 'check' }, (() => { const c = el('input', { type: 'checkbox' }); c.checked = !s.quick || s.quick.on !== false; c.onchange = () => save({ quick: { on: c.checked } }, qmsg); return c; })(), document.createTextNode('⚡ క్విక్ మాటలు ఆన్')),
      qlist, qmsg));

    // ---- phase 2: running the laptop ----
    const pmsg = line();
    const pcs = s.pc || { allowPhone: true, phonePower: false };
    body.append(sec('🛠️ ల్యాప్‌టాప్ పనులు', 'Jarvis ఈ ల్యాప్‌టాప్‌లో apps, YouTube, files, శబ్దం, వెలుగు, లాక్ చేయగలదు. Sleep / shutdown / restart మిమ్మల్ని అడిగాకే. పాస్‌వర్డ్ / OTP టైప్ చేయదు; బ్యాంక్ / payment apps తెరవదు.',
      el('label', { class: 'check' }, (() => { const c = el('input', { type: 'checkbox' }); c.checked = pcs.allowPhone; c.onchange = () => save({ pc: { ...window.App.settings().pc, allowPhone: c.checked } }, pmsg); return c; })(), document.createTextNode('📱 ఫోన్ / ⌚ వాచ్ నుంచి ల్యాప్‌టాప్ పనులు (లాక్, పాట ఆపు, శబ్దం, apps). ఫోన్ నుంచి అడిగితే స్క్రీన్ వివరణ, file పేర్లు కూడా ఫోన్‌కి వెళ్తాయి — తాళం వేసి, మీ ఫోన్‌కి మాత్రమే.')),
      el('label', { class: 'check' }, (() => { const c = el('input', { type: 'checkbox' }); c.checked = pcs.phonePower; c.onchange = () => save({ pc: { ...window.App.settings().pc, phonePower: c.checked } }, pmsg); return c; })(), document.createTextNode('ఫోన్ నుంచి shutdown / restart కూడా (ఫోన్ మిమ్మల్ని అడిగాకే)')),
      pmsg));

    // ---- 🎨 3.3C: the studios' AI on the laptop (his pick; one monthly limit with the phone) ----
    body.append(await studioSection(s, save));

    // ---- wake word + talk ----
    const wmsg = line();
    body.append(sec('🎙️ "Jarvis" పిలుపు', '"Jarvis" అని పిలిస్తే వింటుంది. ఈ పదం గుర్తుపట్టడం ఇంటర్నెట్ లేకుండా ఈ ల్యాప్‌టాప్‌లోనే జరుగుతుంది; మీ మాట ఎక్కడికీ వెళ్లదు. పిలిచిన తర్వాత అడిగే ప్రశ్న మాత్రమే మీరు ఎంచుకున్న "వినడం" కంపెనీకి వెళ్తుంది.',
      el('label', { class: 'check' }, (() => { const c = el('input', { type: 'checkbox' }); c.checked = s.wake.on; c.onchange = () => save({ wake: { ...window.App.settings().wake, on: c.checked } }, wmsg); return c; })(), document.createTextNode('"Jarvis" పిలుపు ఆన్')),
      el('div', { class: 'row' }, el('label', { class: 'lbl', text: 'ఎంత సులభంగా' }),
        select([['easy', 'సులభం (తక్కువ గొంతుతో కూడా)'], ['normal', 'మామూలు'], ['strict', 'కఠినం (తప్పు పిలుపులు తక్కువ)']], s.wake.level, (v) => save({ wake: { ...window.App.settings().wake, level: v } }, wmsg))),
      el('label', { class: 'check' }, (() => { const c = el('input', { type: 'checkbox' }); c.checked = s.speakTyped; c.onchange = () => save({ speakTyped: c.checked }, wmsg); return c; })(), document.createTextNode('టైప్ చేసి అడిగినా జవాబు గొంతుతో చెప్పు')),
      wmsg));

    // ---- city ----
    const cmsg = line();
    const city = el('input', { type: 'text', value: s.city || '', placeholder: 'ఉదా: Guntur (ఇంగ్లీష్ అక్షరాల్లో)' });
    body.append(sec('🌦️ నా ఊరు', 'వాతావరణం అడిగితే ఈ ఊరిది చెబుతుంది (Open-Meteo, ఉచితం).',
      el('div', { class: 'row' }, city, el('button', { class: 'btn', text: 'సేవ్', onclick: () => save({ city: city.value.trim() }, cmsg) })), cmsg));

    // ---- Windows ----
    const smsg = line();
    body.append(sec('🚀 Windows', null,
      el('label', { class: 'check' }, (() => { const c = el('input', { type: 'checkbox' }); c.checked = s.startWithWindows; c.onchange = () => save({ startWithWindows: c.checked }, smsg); return c; })(), document.createTextNode('ల్యాప్‌టాప్ ఆన్ అవ్వగానే Jarvis PC మొదలవ్వాలి')),
      el('label', { class: 'check' }, (() => { const c = el('input', { type: 'checkbox' }); c.checked = s.startHidden; c.onchange = () => save({ startHidden: c.checked }, smsg); return c; })(), document.createTextNode('అలా మొదలైనప్పుడు window చూపించకుండా tray లోనే ఉండాలి')),
      smsg));

    // ---- folders + version ----
    const umsg = line();
    body.append(sec('📂 ఫోల్డర్లు', null,
      el('div', { class: 'path', text: st.dataDir }),
      el('div', { class: 'row' }, el('button', { class: 'btn', text: '📜 Logs తెరువు', onclick: () => window.jarvis.open('logs') }), el('button', { class: 'btn dim', text: '📂 Data తెరువు', onclick: () => window.jarvis.open('data') }))));
    body.append(sec('ℹ️ వెర్షన్', 'కొత్త వెర్షన్ వస్తే చెప్పడం మాత్రమే — Jarvis PC ఏదీ తనంతట తాను డౌన్‌లోడ్ / install చేయదు.',
      el('div', { class: 'row' }, el('span', { class: 'have', text: 'v' + st.version }),
        el('button', { class: 'btn', text: '🔄 కొత్తది ఉందా?', onclick: async () => {
          umsg.className = 'msgline'; umsg.textContent = 'చూస్తున్నాను…';
          const u = await window.jarvis.checkUpdate();
          if (!u) { umsg.className = 'msgline err'; umsg.textContent = 'GitHub అందలేదు'; return; }
          umsg.className = 'msgline ' + (u.isNew ? 'err' : 'ok');
          umsg.textContent = u.isNew ? `కొత్తది ఉంది: v${u.latest}` : `ఇదే తాజాది (v${u.latest || st.version})`;
        } }),
        el('button', { class: 'btn dim', text: '🗑️ చాట్ తుడిచేయి', onclick: async () => { await window.jarvis.clearChat(); window.App.reloadChat(); umsg.className = 'msgline ok'; umsg.textContent = 'చాట్ తుడిచేశాను'; } })),
      umsg));
  }

  // ---- 🎨 స్టూడియో మెదడు (3.3C) ----
  const STUDIO_ROWS = [['workshop', '🛠️ వర్క్‌షాప్', '3D బొమ్మలు, మార్పులు, ప్రశ్నలు · మిగతా స్టూడియోల పెట్టె ఖాళీగా ఉంటే ఇదే వాడుతుంది'], ['game', '🎮 గేమ్ స్టూడియో', 'మాటతో కొత్త ఆట, 🔧 తప్పు సరిచేయడం'],
    ['pcb', '🔌 PCB స్టూడియో', 'ఐడియా నుంచి బోర్డ్, మార్పు, చెక్ సహాయం, రివ్యూ'], ['lab', '⚡ సర్క్యూట్ ల్యాబ్', 'మాటతో కొత్త సర్క్యూట్, మార్పు']];
  function rs(r) { return r < 10 ? '₹' + Math.max(0, r).toFixed(2) : '₹' + Math.round(r); }
  async function studioSection(s, save) {
    const cur = { workshop: '', pcb: '', lab: '', game: '', ...(s.studio || {}) };
    let mv = { view: { known: false, models: {} }, line: '' };
    try { mv = await window.jarvis.studio.money(); } catch { /* */ }
    const v = mv.view || {};
    const moneyLine = el('div', { class: 'msgline' + (v.known ? ' ok' : ''), text: v.known
      ? `ఈ నెల (ఫోన్ + ల్యాప్‌టాప్ కలిపి): ${rs(v.total)} / హద్దు ₹${v.limit} · ల్యాప్‌టాప్ స్టూడియోలు ఈ నెల ${rs(v.lapMonth || 0)}`
      : 'ఫోన్ నుంచి నెల హద్దు ఇంకా రాలేదు — ఫోన్‌లో Jarvis ఒకసారి తెరవండి. వచ్చేదాకా ఇక్కడ AI పనులు మొదలవవు (₹0 పనులు పనిచేస్తాయి).' });
    const amsg = line();
    const rows = [];
    for (const [which, name, what] of STUDIO_ROWS) {
      const msg = line();
      const pick = el('div', { class: 'pick' });
      const input = el('input', { type: 'text', value: cur[which] || '', placeholder: which === 'workshop' ? 'మోడల్ పేరు (📋 నుంచి ఎంచుకోండి)' : 'ఖాళీ = 🛠️ వర్క్‌షాప్ పెట్టెది', spellcheck: 'false' });
      const keep = async (m) => {
        m = String(m || '').trim();
        if (m === (cur[which] || '')) return;
        cur[which] = m;
        input.value = m;
        await save({ studio: { ...cur } }, msg, m ? `✓ ${name} AI: ${m}` : (which === 'workshop' ? 'తీసేశాను' : 'తీసేశాను — ఇక 🛠️ వర్క్‌షాప్ పెట్టెది వాడుతుంది'));
      };
      input.addEventListener('change', () => keep(input.value));
      input.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); keep(input.value); } });
      const listBtn = el('button', { class: 'btn', text: '📋 మోడల్స్ (ఖర్చుతో)', onclick: async () => {
        pick.textContent = ''; msg.className = 'msgline'; msg.textContent = 'తెస్తున్నాను…';
        const r = await window.jarvis.studio.models(which);
        msg.textContent = r.list.length ? `${r.list.length} మోడల్స్ — తక్కువ ఖర్చువి ముందు; ఒకటి నొక్కండి` + (r.notes.length ? ' · ' + r.notes.join(' · ') : '') : 'మోడల్స్ దొరకలేదు' + (r.notes.length ? ': ' + r.notes.join(' · ') : '');
        for (const m of r.list) pick.append(el('button', { text: `${m.id} · ${m.money}`, onclick: () => { keep(m.id); pick.textContent = ''; } }));
      } });
      const phone = (v.models || {})[which];
      rows.push(el('div', { class: 'keyblock' },
        el('div', { class: 'row tight' }, el('b', { class: 'kname', text: name }), el('span', { class: 'note', text: what })),
        el('div', { class: 'row tight' }, input, listBtn, el('button', { class: 'btn dim', text: 'తీసేయి', onclick: () => keep('') })),
        phone ? el('div', { class: 'row tight' }, el('span', { class: 'note', text: `📱 ఫోన్‌లో ఈ స్టూడియోకి: ${phone}` }), el('button', { class: 'linkish', text: 'ఇదే పెట్టు', onclick: () => keep(phone) })) : null,
        pick, msg));
    }
    return sec('🎨 స్టూడియో మెదడు (ల్యాప్‌టాప్ AI)', '🛠️ 3D, 🎮 ఆటలు, 🔌 PCB, ⚡ సర్క్యూట్ విండోల్లో AI తయారీ ఈ ల్యాప్‌టాప్ keys తో. మోడల్ మీరే ఎంచుకోండి — Jarvis ఎప్పుడూ తనంతట ఎంచుకోదు. ప్రతి పనికి ముందు ఖర్చు చూపిస్తుంది, మీరు నొక్కాకే చేస్తుంది. ఖర్చు ఫోన్ నెల హద్దులోనే కలుస్తుంది (హద్దు మార్చాలంటే ఫోన్‌లో ⚙️ → 🛠️ వర్క్‌షాప్).',
      ...rows, el('div', { class: 'row' }, moneyLine, el('span', { class: 'grow' }),
        el('button', { class: 'btn dim', text: '🔄 ఫోన్‌ని అడుగు', onclick: async () => { const r = await window.jarvis.studio.askPhone(); amsg.className = 'msgline ' + (r.ok ? 'ok' : 'err'); amsg.textContent = r.te; } })), amsg);
  }

  // ---- 🧪 model test (practice only: nothing happens on the laptop, nothing saved in the chat) ----
  let testUi = null;
  function testBox() {
    const box = el('div', { class: 'testbox' });
    const start = el('button', { class: 'btn', text: '🧪 ఈ మోడల్‌ని పరీక్షించు', onclick: async () => {
      const p = await window.jarvis.modelTest.plan();
      box.textContent = '';
      if (!p.provider || !p.model) { box.append(el('p', { class: 'plan', text: 'ముందు పైన కంపెనీ, మోడల్ ఎంచుకోండి.' }), start); return; }
      box.append(el('p', { class: 'plan', text: `మీ మెదడు (${p.provider} / ${p.model}) కి ${p.n} తెలుగు వాక్యాలు ఒక్కొక్కటిగా పంపుతాను — ప్రాక్టీస్ మాత్రమే: ల్యాప్‌టాప్‌లో ఏ పనీ జరగదు, చాట్‌లో సేవ్ అవ్వదు. ` +
        `సుమారు ${p.n} requests, మొత్తం ~${p.tokens.toLocaleString('en-IN')} tokens మీ ${NAMES[p.provider] || p.provider} account లో పడతాయి (ఖర్చు ఆ మోడల్ ధర మీద ఆధారం — చిన్న మోడల్స్‌కి కొద్దిగా, పెద్ద మోడల్స్‌కి ఎక్కువ).` }));
      const go = el('button', { class: 'btn', text: '▶ మొదలుపెట్టు', onclick: () => runTest(box) });
      const no = el('button', { class: 'btn dim', text: '✕ వద్దు', onclick: () => { box.textContent = ''; box.append(start); } });
      box.append(el('div', { class: 'row' }, go, no));
    } });
    box.append(start);
    return box;
  }
  async function runTest(box) {
    box.textContent = '';
    const rows = el('div', { class: 'testrows' });
    const sum = el('div', { class: 'testsum', text: 'పంపుతున్నాను…' });
    const stop = el('button', { class: 'btn dim', text: '⏹ ఆపు', onclick: () => { window.jarvis.modelTest.stop(); stop.disabled = true; } });
    box.append(rows, sum, stop);
    testUi = { rows, sum };
    const r = await window.jarvis.modelTest.run();
    testUi = null; stop.remove();
    if (!r.ok) { sum.textContent = r.error; return; }
    sum.textContent = `${r.provider} / ${r.model}: ${r.done} లో ${r.pass} సరిగ్గా ఎంచుకుంది` + (r.lies ? ` · ${r.lies} సార్లు పని చేయకుండా "చేశాను" అంది (అలాంటి మాట మీకు ఎప్పుడూ చేరదు)` : '') +
      (r.errors ? ` · ${r.errors} సార్లు జవాబు రాలేదు` : '') + (r.done < r.n ? ` · ${r.n - r.done} పంపలేదు` : '') +
      '. ⚡ క్విక్ మాటలు మోడల్ లేకుండానే పని చేస్తాయి; మిగతా మాటలు ఈ మోడల్ ఎంత బాగా ఎంచుకుంటే అంత.';
    box.append(el('button', { class: 'btn dim', text: '🔁 మళ్ళీ పరీక్ష', onclick: () => { box.replaceWith(testBox()); } }));
  }
  function onTest(step) {
    if (!testUi) return;
    const row = el('div', { class: 'testrow' + (step.pass ? '' : ' bad') },
      el('span', { text: step.pass ? '✅' : step.error ? '⚠️' : '❌' }), el('span', { class: 'q', text: `${step.i}. ${step.q}` }),
      el('span', { class: 'w', text: `కావాల్సింది: ${step.want}  ·  ఎంచుకుంది: ${step.got}` }));
    testUi.rows.append(row); testUi.rows.scrollTop = testUi.rows.scrollHeight;
    testUi.sum.textContent = `${step.i} / ${step.n} అయ్యాయి…`;
  }

  window.SettingsSheet = { render, NAMES, onTest };
})();
