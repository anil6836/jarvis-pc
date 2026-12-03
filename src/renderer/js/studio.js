// 🗂️ Studio shelf (phase 3.2): what came from the phone's studios — 🛠️ 3D models, 🎮 games, ⚡ circuits, 🔌 PCBs.
// One tap opens it big in its own window (the phone's own studio page, no network). 🗑️ removes only the laptop's copy
// (asked first); the phone keeps its own. Sending is done on the phone: 🗂️ స్టూడియో షెల్ఫ్ → 💻.
// 3.3A: made here too, ₹0 — ⚡ a new circuit, 🔌 a PCB from the ready boards, 🏆 the hand-made 3D showpieces; circuits and
// PCBs made or changed here go to the phone (📱, or by themselves when their window closes). 🎨 3.3C: 🛠️ 3D models and 🎮
// games made by his laptop studio AI (the cost first, his tap) — those, and phone ones the AI changed here, go back too.
(function () {
  'use strict';
  const KINDS = [['', 'అన్నీ'], ['3d', '🛠️ 3D'], ['game', '🎮 ఆటలు'], ['lab', '⚡ సర్క్యూట్లు'], ['pcb', '🔌 PCB']];
  const EMOJI = { '3d': '🛠️', game: '🎮', lab: '⚡', pcb: '🔌' };
  let body = null, kind = '', query = '', asking = null, items = [], spOpen = false, sps = null;

  function el(tag, attrs, ...kids) {
    const e = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs || {})) {
      if (k === 'class') e.className = v; else if (k === 'text') e.textContent = v;
      else if (k.startsWith('on')) e.addEventListener(k.slice(2), v); else if (v !== undefined && v !== null) e.setAttribute(k, v);
    }
    for (const k of kids) if (k != null) e.append(k);
    return e;
  }
  const when = (ms) => (ms ? new Date(ms).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '');

  async function render(b) { body = b; items = await window.jarvis.studio.list(); draw(); }
  function update(list) { if (body && body.isConnected && body.dataset.which === 'studio') { items = list || []; draw(); } }

  function draw() {
    body.textContent = '';
    const head = el('div', { class: 'sec' });
    head.append(el('h3', { text: items.length ? `షెల్ఫ్‌లో ఉన్నవి: ${items.length}` : 'ఇంకా ఏమీ లేవు' }));
    head.append(el('p', { class: 'note', text: 'ఫోన్‌లో 🗂️ స్టూడియో షెల్ఫ్ → ఏదైనా పక్కన 💻 నొక్కితే అది ఇక్కడ పెద్దగా తెరుచుకుంటుంది. ' +
      'ఇక్కడ చూడటం, ఆడటం, సిమ్యులేషన్, రెడీ బోర్డ్‌లు అన్నీ ₹0, నెట్ లేకుండా. 🤖 AI తయారీ ఈ ల్యాప్‌టాప్ keys తో — ఖర్చు ముందే చూపించి, మీరు నొక్కాకే. ' +
      'ఇక్కడ చేసిన / మార్చినవి ఫోన్‌కి కూడా వెళ్తాయి.' }));
    head.append(el('div', { class: 'row' },
      el('button', { class: 'btn', text: '➕ 🛠️ కొత్త 3D (AI)', onclick: () => make('3d') }),
      el('button', { class: 'btn', text: '➕ 🎮 కొత్త ఆట (AI)', onclick: () => make('game') }),
      el('button', { class: 'btn', text: '➕ ⚡ కొత్త సర్క్యూట్', onclick: () => make('lab') }),
      el('button', { class: 'btn', text: '➕ 🔌 కొత్త PCB (రెడీ బోర్డ్‌లు)', onclick: () => make('pcb') }),
      el('button', { class: 'btn' + (spOpen ? '' : ' dim'), text: '🏆 3D షోపీస్‌లు', onclick: async () => { spOpen = !spOpen; if (spOpen && !sps) sps = await window.jarvis.studio.showpieces(); draw(); } })));
    body.append(head);
    if (spOpen) {
      const box = el('div', { class: 'sec' }, el('h3', { text: '🏆 చేత్తో చేసిన 3D షోపీస్‌లు · ₹0 · చూడటానికి మాత్రమే' }));
      const l = el('div', { class: 'nlist' });
      for (const s of sps || []) {
        l.append(el('div', { class: 'nitem sitem' }, el('div', { class: 'spic' }, el('span', { text: '🏆' })),
          el('div', { class: 'ntext' }, el('div', { text: s.title }), el('div', { class: 'nmeta', text: `${s.n} భాగాలు${s.what ? ' · ' + (s.what.length > 90 ? s.what.slice(0, 88) + '…' : s.what) : ''}` })),
          el('button', { class: 'btn', text: '⛶ తెరువు', onclick: () => openIt({ id: s.id }) })));
      }
      if (!(sps || []).length) l.append(el('div', { class: 'note', text: 'షోపీస్‌లు దొరకలేదు.' }));
      box.append(l);
      body.append(box);
    }
    const tabs = el('div', { class: 'tabs' });
    for (const [k, t] of KINDS) {
      const n = k ? items.filter((x) => x.kind === k).length : items.length;
      tabs.append(el('button', { class: 'tab' + (k === kind ? ' on' : ''), text: `${t} ${n}`, onclick: () => { kind = k; draw(); } }));
    }
    body.append(tabs);
    const search = el('input', { class: 'nsearch', type: 'search', placeholder: '🔎 పేరుతో వెతకండి…', value: query });
    search.addEventListener('input', () => { query = search.value.trim().toLowerCase(); drawList(list); });
    body.append(search);
    const list = el('div', { class: 'nlist' });
    body.append(list);
    drawList(list);
  }

  function drawList(list) {
    list.textContent = '';
    const shown = items.filter((x) => (!kind || x.kind === kind) && (!query || (x.title + ' ' + x.sub).toLowerCase().includes(query)));
    if (!shown.length) { list.append(el('div', { class: 'note', text: items.length ? 'ఏమీ దొరకలేదు.' : 'ఫోన్ నుంచి ఒకటి పంపి చూడండి.' })); return; }
    for (const x of shown) {
      const pic = el('div', { class: 'spic' });
      if (x.thumb) pic.append(el('img', { src: `app://jarvis/studio-thumb/${encodeURIComponent(x.id)}`, alt: '' }));
      else pic.append(el('span', { text: EMOJI[x.kind] || '🗂️' }));
      const text = el('div', { class: 'ntext' }, el('div', { text: x.title }),
        el('div', { class: 'nmeta', text: `${x.sub} · ${x.origin === 'laptop' ? 'ల్యాప్‌టాప్‌లో చేసింది' : 'వచ్చింది'} ${when(x.got)}` }));
      const ph = phoneLine(x);
      if (ph) text.append(el('div', { class: 'nmeta ' + ph[1], text: ph[0] }));
      const open = el('button', { class: 'btn', text: '⛶ తెరువు', onclick: () => openIt(x) });
      const send = (x.dirty || x.state === 'failed' || (x.origin === 'laptop' && !x.state))
        ? el('button', { class: 'btn', text: '📱 పంపు', title: 'ఫోన్‌లో సేవ్', onclick: async () => { const r = await window.jarvis.studio.toPhone(x.id); alertLine(r && r.te ? r.te : '', r && r.ok); } }) : null;
      const del = el('button', { class: 'icon', title: 'ల్యాప్‌టాప్ కాపీ తీసేయి', text: '🗑️', onclick: () => { asking = x.id; drawList(list); } });
      const row = el('div', { class: 'nitem sitem' }, pic, text, send, open, del);
      row.addEventListener('dblclick', () => openIt(x));
      list.append(row);
      if (asking === x.id) {
        list.append(el('div', { class: 'nask' },
          el('span', { text: 'ల్యాప్‌టాప్ కాపీ మాత్రమే తీసేయాలా? (ఫోన్‌లోది అలాగే ఉంటుంది)' }),
          el('button', { class: 'btn', text: '✅ అవును', onclick: async () => { asking = null; await window.jarvis.studio.remove(x.id); items = await window.jarvis.studio.list(); draw(); } }),
          el('button', { class: 'btn dim', text: '❌ వద్దు', onclick: () => { asking = null; drawList(list); } })));
      }
    }
  }

  /** 3.3A: where a circuit / PCB (3.3C: a 3D model / game) stands with the phone. */
  function phoneLine(x) {
    if (x.dirty) return ['⏳ ఇక్కడి మార్పులు ఇంకా ఫోన్‌కి వెళ్ళలేదు', 'warn'];
    if (x.state === 'sending') return ['⏳ ఫోన్‌కి వెళ్తోంది (ఫోన్‌లో Jarvis తెరిస్తే వెంటనే, లేకపోతే అరగంటలో)', 'warn'];
    if (x.state === 'failed') return ['⚠️ ' + (x.stateTe || 'ఫోన్ సేవ్ చేయలేకపోయింది'), 'warn'];
    if (x.state === 'onphone') return ['✅ ఫోన్‌లో ఉంది' + (x.stateTe && /కాపీ/.test(x.stateTe) ? ' (' + x.stateTe.replace(/^📱\s*/, '') + ')' : ''), 'okc'];
    if (x.origin === 'laptop') return ['💻 ల్యాప్‌టాప్‌లోనే (ఇంకా ఫోన్‌కి పంపలేదు)', ''];
    return null;
  }

  async function make(k) {
    const r = await window.jarvis.studio.make(k);
    if (!r || !r.ok) alertLine(r && r.te ? r.te : 'తెరవలేకపోయాను.');
  }

  async function openIt(x) {
    const r = await window.jarvis.studio.open(x.id);
    if (!r || !r.ok) alertLine(r && r.te ? r.te : 'తెరవలేకపోయాను.');
  }
  function alertLine(t, good) { if (!t) return; const n = el('div', { class: 'pendline', text: (good ? '' : '⚠️ ') + t }); body.prepend(n); setTimeout(() => n.remove(), 6000); }

  window.StudioSheet = { render, update };
})();
