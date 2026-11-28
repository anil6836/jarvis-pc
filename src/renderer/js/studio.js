// 🗂️ Studio shelf (phase 3.2): what came from the phone's studios — 🛠️ 3D models, 🎮 games, ⚡ circuits, 🔌 PCBs.
// One tap opens it big in its own window (the phone's own studio page, no network). 🗑️ removes only the laptop's copy
// (asked first); the phone keeps its own. Sending is done on the phone: 🗂️ స్టూడియో షెల్ఫ్ → 💻.
(function () {
  'use strict';
  const KINDS = [['', 'అన్నీ'], ['3d', '🛠️ 3D'], ['game', '🎮 ఆటలు'], ['lab', '⚡ సర్క్యూట్లు'], ['pcb', '🔌 PCB']];
  const EMOJI = { '3d': '🛠️', game: '🎮', lab: '⚡', pcb: '🔌' };
  let body = null, kind = '', query = '', asking = null, items = [];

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
    head.append(el('h3', { text: items.length ? `ఫోన్ నుంచి వచ్చినవి: ${items.length}` : 'ఇంకా ఏమీ రాలేదు' }));
    head.append(el('p', { class: 'note', text: 'ఫోన్‌లో 🗂️ స్టూడియో షెల్ఫ్ → ఏదైనా పక్కన 💻 నొక్కితే అది ఇక్కడ పెద్దగా తెరుచుకుంటుంది. ' +
      'ఇక్కడ చూడటం, ఆడటం, సిమ్యులేషన్ అన్నీ ₹0, నెట్ లేకుండా. ఇక్కడ మార్చినవి ఫోన్‌కి వెళ్ళవు.' }));
    body.append(head);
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
      const text = el('div', { class: 'ntext' }, el('div', { text: x.title }), el('div', { class: 'nmeta', text: `${x.sub} · వచ్చింది ${when(x.got)}` }));
      const open = el('button', { class: 'btn', text: '⛶ తెరువు', onclick: () => openIt(x) });
      const del = el('button', { class: 'icon', title: 'ల్యాప్‌టాప్ కాపీ తీసేయి', text: '🗑️', onclick: () => { asking = x.id; drawList(list); } });
      const row = el('div', { class: 'nitem sitem' }, pic, text, open, del);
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

  async function openIt(x) {
    const r = await window.jarvis.studio.open(x.id);
    if (!r || !r.ok) alertLine(r && r.te ? r.te : 'తెరవలేకపోయాను.');
  }
  function alertLine(t) { const n = el('div', { class: 'pendline', text: '⚠️ ' + t }); body.prepend(n); setTimeout(() => n.remove(), 5000); }

  window.StudioSheet = { render, update };
})();
