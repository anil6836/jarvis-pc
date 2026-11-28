// 📚 Notes sheet (phase 3.1): his memories, missions, notes and diary from the phone. Adding, deleting (asked first)
// and ticking a mission go to the phone, which keeps the one true copy; until it has done them they show ⏳.
(function () {
  'use strict';
  const TABS = [['mem', '🧠 జ్ఞాపకాలు'], ['mis', '🎯 మిషన్లు'], ['note', '📝 నోట్స్'], ['diary', '📔 డైరీ']];
  const ADD = { mem: 'గుర్తుంచుకోవాల్సింది రాయండి…', mis: 'కొత్త మిషన్ / పని…', note: 'నోట్ రాయండి…', diary: 'ఈరోజు డైరీలో…' };
  let tab = 'mem', query = '', body = null, last = null, asking = null;
  try { tab = localStorage.getItem('jarvis.notesTab') || 'mem'; } catch { /* */ }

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
  const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };

  async function render(b) {
    body = b;
    draw(await window.jarvis.notes.view());
  }
  function update(v) { if (body && body.isConnected && body.dataset.which === 'notes') draw(v); }

  function draw(v) {
    last = v;
    const msg = el('div', { class: 'msgline' });
    body.textContent = '';
    // ---- where things stand ----
    const head = el('div', { class: 'sec' });
    if (!v.paired) head.append(el('h3', { text: '📱 ఫోన్ జత లేదు' }), el('p', { class: 'note', text: 'నోట్స్ ఫోన్‌లోనే ఉంటాయి. ముందు ⚙️ Settings → 📱 ఫోన్ జత లో ఫోన్‌ని జత చేయండి.' }));
    else if (v.off) head.append(el('h3', { text: '⏸ ఫోన్‌లో sync ఆఫ్' }), el('p', { class: 'note', text: 'ఫోన్ Jarvis → 💻 ల్యాప్‌టాప్ జత → 🔄 నోట్స్ sync ఆన్ చేస్తే ఇక్కడ మళ్ళీ కనిపిస్తాయి.' }));
    else {
      head.append(el('h3', { text: v.seq ? `🔄 ఫోన్‌తో చివరి sync: ${when(v.at)}` : '🔄 ఫోన్ నుంచి ఇంకా రాలేదు' }));
      head.append(el('p', { class: 'note', text: (v.seq ? '' : 'ఫోన్‌లో Jarvis ఒకసారి తెరిస్తే మొదటి sync వస్తుంది. ') +
        'ఇక్కడ జోడించినవి / తీసేసినవి ఫోన్‌కి వెళ్తాయి; ఫోన్ చేశాక ⏳ పోతుంది. ఫోన్ ప్రతి అరగంటకి, లేదా Jarvis తెరిచినప్పుడు చూస్తుంది.' }));
      if (v.waiting) head.append(el('div', { class: 'pendline', text: `⏳ ${v.waiting} మార్పు(లు) ఫోన్‌కి వెళ్లాల్సి ఉన్నాయి` }));
      for (const f of v.failed || []) head.append(el('div', { class: 'msgline err', text: `⚠️ ఫోన్ చేయలేకపోయింది: ${f.text ? '"' + f.text + '" — ' : ''}${f.why}` }));
      head.append(el('div', { class: 'row' }, el('button', { class: 'btn', text: '🔄 ఇప్పుడే ఫోన్‌ని అడుగు', onclick: async () => {
        msg.className = 'msgline'; msg.textContent = 'అడుగుతున్నాను…';
        const r = await window.jarvis.notes.sync();
        msg.className = 'msgline ' + (r.ok ? 'ok' : 'err'); msg.textContent = r.te;
      } })), msg);
    }
    body.append(head);
    if (!v.paired || v.off) return;

    // ---- tabs ----
    const tabs = el('div', { class: 'tabs' });
    for (const [k, t] of TABS) {
      tabs.append(el('button', { class: 'tab' + (k === tab ? ' on' : ''), text: `${t} ${k === 'diary' && !v.diaryOn ? '(ఆఫ్)' : v.counts[k]}`, onclick: () => { tab = k; try { localStorage.setItem('jarvis.notesTab', k); } catch { /* */ } draw(last); } }));
    }
    body.append(tabs);
    if (tab === 'diary' && !v.diaryOn) {
      body.append(el('p', { class: 'note', text: 'ఫోన్‌లో 📔 డైరీ sync ఆఫ్ లో ఉంది (ఫోన్ Jarvis → 💻 ల్యాప్‌టాప్ జత లో ఆన్ చేయవచ్చు).' }));
      return;
    }

    // ---- add ----
    const amsg = el('div', { class: 'msgline' });
    const input = el(tab === 'diary' || tab === 'note' ? 'textarea' : 'input', { class: 'nadd', placeholder: ADD[tab], maxlength: tab === 'diary' ? '8000' : '2000', rows: '2' });
    const date = tab === 'diary' ? el('input', { type: 'date', value: today(), max: today(), class: 'ndate' }) : null;
    const add = el('button', { class: 'btn', text: '➕ జోడించు', onclick: async () => {
      const text = input.value.trim(); if (!text) return;
      add.disabled = true;
      const r = await window.jarvis.notes.edit(tab, 'add', { text, date: date ? date.value : undefined });
      add.disabled = false;
      amsg.className = 'msgline ' + (r.ok ? 'ok' : 'err'); amsg.textContent = r.te;
      if (r.ok) input.value = '';
    } });
    if (input.tagName === 'INPUT') input.addEventListener('keydown', (e) => { if (e.key === 'Enter') add.click(); });
    body.append(el('div', { class: 'row nrow' }, input, date, add), amsg);

    // ---- search + list ----
    const search = el('input', { type: 'search', class: 'nsearch', placeholder: '🔎 వెతకండి…', value: query });
    search.addEventListener('input', () => { query = search.value; drawList(listBox, v); });
    body.append(search);
    const listBox = el('div', { class: 'nlist' });
    body.append(listBox);
    drawList(listBox, v);
  }

  function drawList(box, v) {
    box.textContent = '';
    const q = query.trim().toLowerCase();
    const items = (v.lists[tab] || []).filter((x) => !q || String(x.text).toLowerCase().includes(q));
    if (!items.length) { box.append(el('p', { class: 'note', text: q ? 'ఏమీ దొరకలేదు.' : 'ఇక్కడ ఇంకా ఏమీ లేదు.' })); return; }
    for (const it of items.slice(0, 300)) {
      const row = el('div', { class: 'nitem' + (it.pending ? ' pend' : '') + (it.done ? ' done' : '') });
      if (tab === 'mis') {
        const c = el('input', { type: 'checkbox', title: 'పూర్తయింది' }); c.checked = !!it.done;
        c.disabled = !!it.pending || String(it.id).startsWith('p-');
        c.onchange = async () => { c.disabled = true; await window.jarvis.notes.edit('mis', c.checked ? 'done' : 'undone', { id: it.id }); };
        row.append(c);
      }
      const main = el('div', { class: 'ntext' }, el('div', { text: it.text }),
        el('div', { class: 'nmeta', text: (tab === 'diary' && it.date ? it.date + ' · ' : '') + when(it.t) +
          (it.pending === 'add' ? ' · ⏳ ఫోన్‌కి వెళ్తోంది' : it.pending === 'del' ? ' · ⏳ తీసేస్తోంది' : it.pending ? ' · ⏳ మారుస్తోంది' : '') }));
      row.append(main);
      if (it.pending !== 'del') {
        const del = el('button', { class: 'linkish', text: '🗑️', title: 'తీసేయి' });
        del.onclick = () => askDelete(row, it);
        row.append(del);
      }
      box.append(row);
    }
    if (items.length > 300) box.append(el('p', { class: 'note', text: `ఇంకా ${items.length - 300} ఉన్నాయి — వెతకండి.` }));
  }

  // Deleting is asked first (his rule): ✅ అవును / ❌ వద్దు right on the row.
  function askDelete(row, it) {
    if (asking) asking.remove();
    const bar = el('div', { class: 'nask' }, el('span', { text: 'ఇది ఫోన్‌లో కూడా తీసేయాలా?' }),
      el('button', { class: 'btn', text: '✅ అవును', onclick: async () => { bar.remove(); asking = null; await window.jarvis.notes.edit(tab, 'del', { id: it.id }); } }),
      el('button', { class: 'btn dim', text: '❌ వద్దు', onclick: () => { bar.remove(); asking = null; } }));
    row.after(bar); asking = bar;
  }

  window.NotesSheet = { render, update };
})();
