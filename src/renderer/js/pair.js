// 📱 Phone pairing sheet. The QR holds the link's secret key: it is shown only here, blurred until he taps,
// never saved as a picture, never sent anywhere.
(function () {
  'use strict';
  const el = (tag, attrs, ...kids) => {
    const e = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs || {})) {
      if (k === 'class') e.className = v; else if (k === 'text') e.textContent = v;
      else if (k.startsWith('on')) e.addEventListener(k.slice(2), v); else e.setAttribute(k, v);
    }
    for (const k of kids) if (k != null) e.append(k);
    return e;
  };

  function drawQr(canvas, text) {
    const q = window.qrcode(0, 'M');
    q.addData(text); q.make();
    const n = q.getModuleCount(), quiet = 2, scale = 8, size = (n + quiet * 2) * scale;
    canvas.width = size; canvas.height = size;
    const g = canvas.getContext('2d');
    g.fillStyle = '#fff'; g.fillRect(0, 0, size, size); g.fillStyle = '#000';
    for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (q.isDark(r, c)) g.fillRect((c + quiet) * scale, (r + quiet) * scale, scale, scale);
  }

  async function render(body, opts) {
    const st = await window.jarvis.link.status();
    body.textContent = '';
    const makeNow = !!(opts && opts.make);
    const intro = el('div', { class: 'callout blue', text: 'ఉదాహరణ: ఇంటి తాళం చెవికి ఒకే ఒక్క నకలు చేసి మీ ఫోన్‌కి ఇస్తున్నట్టు. ఈ QR ని ఫోన్ ఒక్కసారి చూస్తుంది; తర్వాత ఫోన్ Jarvis, ల్యాప్‌టాప్ Jarvis మధ్య మాటలు తాళం వేసి వెళ్తాయి — మధ్యలో ఎవరూ (ntfy relay కూడా) చదవలేరు.' });

    if (st.status === 'paired') {
      const when = st.pairedAt ? new Date(st.pairedAt).toLocaleString('te-IN') : '';
      const msg = el('div', { class: 'msgline' });
      body.append(intro,
        el('div', { class: 'callout green' }, el('b', { text: `✅ జత అయింది: ${st.phoneName || 'ఫోన్'}` }), el('div', { class: 'path', text: when })),
        el('p', { class: 'note', text: 'ఫోన్ నుంచి "ల్యాప్‌టాప్ ఆన్‌లో ఉందా?" అని అడిగితే ఇది జవాబు ఇస్తుంది. ఫోన్ / వాచ్ నుంచి ల్యాప్‌టాప్ పనులు (లాక్ లాంటివి) తరువాతి దశల్లో వస్తాయి.' }),
        el('div', { class: 'row' }, el('button', { class: 'btn danger', text: '🔓 జత తీసేయి', onclick: async () => {
          msg.textContent = 'తీసేస్తున్నాను…'; await window.jarvis.link.unpair(); render(body);
        } })), msg);
      return;
    }

    if (st.status === 'waiting') {
      const r = await window.jarvis.link.qr();
      if (r.qr) return showQr(body, intro, r.qr);
    }

    const errLine = el('div', { class: 'msgline err' });
    body.append(intro,
      el('ol', { class: 'steps' },
        el('li', { text: 'కింద "QR తయారుచేయి" నొక్కండి.' }),
        el('li', { text: 'ఫోన్ Jarvis లో "💻 ల్యాప్‌టాప్ జత" తెరిచి ఆ QR ని స్కాన్ చేయండి (ఫోన్ Jarvis కొత్త వెర్షన్‌లో ఉంటుంది).' }),
        el('li', { text: 'రెండిట్లో "జత అయింది" కనిపిస్తుంది.' })),
      el('div', { class: 'row' }, el('button', { class: 'btn', text: '🔲 QR తయారుచేయి', onclick: () => fresh(body, intro) })), errLine);
    if (makeNow) fresh(body, intro);   // came from Settings: 📱 ఫోన్ జత → QR తయారుచేయి
  }

  async function fresh(body, intro) {
    const r = await window.jarvis.link.pair();
    if (r.error || !r.qr) {
      let m = body.querySelector('.msgline.err');
      if (!m) { m = el('div', { class: 'msgline err' }); body.append(m); }
      m.textContent = '⚠️ ' + (r.error || 'QR తయారు కాలేదు');
      return;
    }
    showQr(body, intro, r.qr);
  }

  function showQr(body, intro, qr) {
    body.textContent = '';
    const canvas = el('canvas');
    drawQr(canvas, qr);
    const frame = el('div', { class: 'qr-frame veiled' }, canvas);
    const reveal = el('div', { class: 'veil' }, el('button', { class: 'btn', text: '👁️ QR చూపించు', onclick: () => { frame.classList.remove('veiled'); reveal.remove(); } }));
    frame.append(reveal);
    body.append(intro,
      el('div', { class: 'callout red', text: '🔒 ఈ QR తాళం చెవి లాంటిది: ఫోటో తీసి ఎవరికీ పంపకండి, ఏ AI కీ / చాట్‌కీ చూపించకండి. మీ ఫోన్ Jarvis తో మాత్రమే స్కాన్ చేయండి.' }),
      el('div', { class: 'qr-box' }, frame, el('div', { class: 'substatus' }, el('span', { class: 'wait' }), document.createTextNode('ఫోన్ కోసం ఎదురుచూస్తున్నాను…'))),
      el('ol', { class: 'steps' },
        el('li', { text: 'ఫోన్ Jarvis → 💻 ల్యాప్‌టాప్ జత → ఈ QR ని స్కాన్ చేయండి.' }),
        el('li', { text: 'స్కాన్ అయ్యాక ఇక్కడ "✅ జత అయింది" వస్తుంది (ల్యాప్‌టాప్‌కి ఇంటర్నెట్ ఉండాలి).' })),
      el('div', { class: 'row' },
        el('button', { class: 'btn dim', text: '🔄 కొత్త QR', onclick: () => fresh(body, intro) }),
        el('button', { class: 'btn dim', text: 'రద్దు', onclick: async () => { await window.jarvis.link.unpair(); render(body); } })));
  }

  window.PairSheet = { render };
})();
