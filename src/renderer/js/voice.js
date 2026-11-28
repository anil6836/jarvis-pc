// Microphone, the offline "Jarvis" ear (Vosk small English, grammar = only the word "jarvis"),
// question recording, and playing Jarvis's voice.
(function () {
  'use strict';
  const RATE = 16000;
  const MODEL_URL = 'app://jarvis/models/vosk-small-en.tar.gz';
  const THRESH = { easy: 0.45, normal: 0.62, strict: 0.8 };

  const V = {
    onLevel: () => {}, onWake: () => {}, onWakeState: () => {}, onSpeakState: () => {}, onOutLevel: () => {},
  };
  let ctx = null, stream = null, proc = null;
  let mode = 'wake';           // 'wake' | 'capture'
  let wakeOn = false, wakeReady = false, wakeLoading = false, model = null, rec = null, thr = THRESH.normal;
  let floor = 0.004, chunks = [], eos = null, done = null, lastWake = 0;

  function log(level, msg) { try { window.jarvis.log(level, msg); } catch { /* */ } }

  V.startMic = async function () {
    if (ctx) return;
    stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 } });
    ctx = new AudioContext({ sampleRate: RATE });
    if (ctx.state === 'suspended') { try { await ctx.resume(); } catch { /* */ } }
    const src = ctx.createMediaStreamSource(stream);
    proc = ctx.createScriptProcessor(2048, 1, 1);
    const sink = ctx.createGain(); sink.gain.value = 0;
    src.connect(proc); proc.connect(sink); sink.connect(ctx.destination);
    proc.onaudioprocess = (ev) => {
      const data = ev.inputBuffer.getChannelData(0);
      const lv = Sound.rms(data);
      V.onLevel(lv);
      if (mode === 'capture') {
        chunks.push(new Float32Array(data));
        const r = eos.push(lv, (data.length / RATE) * 1000);
        if (r === 'end' || r === 'none' || r === 'max') finish(r);
        return;
      }
      floor = floor * 0.995 + Math.min(lv, floor * 3) * 0.005;   // slow room-noise estimate
      if (wakeOn && wakeReady && rec) { try { rec.acceptWaveform(ev.inputBuffer); } catch (e) { log('warn', 'wake feed: ' + e.message); } }
    };
    log('info', `mic on (${stream.getAudioTracks()[0] && stream.getAudioTracks()[0].label ? 'a microphone found' : 'no label'})`);
  };

  V.micError = function (e) {
    const n = e && e.name;
    if (n === 'NotAllowedError' || n === 'SecurityError') return 'మైక్ అనుమతి లేదు. Windows Settings → Privacy & security → Microphone → "Let desktop apps access your microphone" ఆన్ చేయండి.';
    if (n === 'NotFoundError' || n === 'OverconstrainedError') return 'మైక్ దొరకలేదు. ల్యాప్‌టాప్ మైక్ / హెడ్‌సెట్ కలిపి ఉందో చూడండి.';
    if (n === 'NotReadableError') return 'మైక్‌ని వేరే app వాడుతోంది (Zoom / Meet లాంటివి). అవి మూసి మళ్ళీ ప్రయత్నించండి.';
    return 'మైక్ మొదలవ్వలేదు: ' + (e && e.message || e);
  };

  function loadScript(src) {
    return new Promise((res, rej) => { const s = document.createElement('script'); s.src = src; s.onload = res; s.onerror = () => rej(new Error('load ' + src)); document.head.appendChild(s); });
  }

  V.setWake = async function (on, level) {
    wakeOn = !!on; thr = THRESH[level] || THRESH.normal;
    if (!wakeOn) { V.onWakeState(wakeReady ? 'off' : 'off'); return; }
    if (wakeReady) { V.onWakeState('ready'); return; }
    if (wakeLoading) return;
    wakeLoading = true; V.onWakeState('loading');
    try {
      if (!window.Vosk) await loadScript('app://jarvis/vendor/vosk/vosk.js');
      if (!window.Vosk || !window.Vosk.createModel) throw new Error('Vosk library missing');
      model = await window.Vosk.createModel(MODEL_URL, -1);   // -1 = only Vosk's own warnings / errors
      rec = new model.KaldiRecognizer(RATE, JSON.stringify(['jarvis', 'hey jarvis', '[unk]']));
      rec.setWords(true);
      rec.on('result', (m) => {
        const r = (m && m.result) || {};
        if (!/\bjarvis\b/.test(r.text || '')) return;
        const words = (r.result || []).filter((w) => w.word === 'jarvis');
        const best = words.sort((x, y) => y.conf - x.conf)[0];
        const conf = best ? best.conf : 0;
        const dur = best ? best.end - best.start : 0;
        if (conf < thr || dur < 0.22 || dur > 1.3) { log('info', `wake: weak "jarvis" ignored (conf ${conf.toFixed(2)}, ${dur.toFixed(2)} s)`); return; }
        const now = Date.now();
        if (now - lastWake < 1500) return;
        lastWake = now;
        log('info', `wake: "jarvis" (conf ${conf.toFixed(2)})`);
        V.onWake(conf);
      });
      wakeReady = true;
      V.onWakeState(wakeOn ? 'ready' : 'off');
      log('info', 'wake: model ready');
    } catch (e) {
      log('error', 'wake: could not start: ' + (e && e.message || e));
      V.onWakeState('error');
    }
    wakeLoading = false;
  };

  // Records his question until he stops talking. Resolves {reason, wav|null}.
  V.capture = function () {
    if (!ctx) return Promise.resolve({ reason: 'nomic', wav: null });
    if (done) finish('cancel');
    chunks = []; eos = new Sound.EndOfSpeech({ floor }); mode = 'capture';
    return new Promise((res) => { done = res; });
  };
  V.cancel = function () { if (mode === 'capture') finish('cancel'); };
  V.capturing = () => mode === 'capture';

  function finish(reason) {
    mode = 'wake';
    const cb = done; done = null;
    const ok = reason === 'end' || reason === 'max';
    const wav = ok ? Sound.wav(chunks, RATE) : null;
    chunks = [];
    if (cb) cb({ reason, wav });
  }

  // short "I'm listening" tone
  V.beep = function (up) {
    if (!ctx) return;
    const o = ctx.createOscillator(), g = ctx.createGain(), t = ctx.currentTime;
    o.type = 'sine'; o.frequency.setValueAtTime(up ? 880 : 660, t); o.frequency.linearRampToValueAtTime(up ? 1320 : 440, t + 0.12);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.18, t + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.16);
    o.connect(g); g.connect(ctx.destination); o.start(t); o.stop(t + 0.18);
  };

  // ---------- playing Jarvis's voice ----------
  const player = new Audio();
  let outCtx = null, analyser = null, queue = [], current = 0, nextIndex = 0, playing = false, url = null, ended = false, expected = -1;
  function ensureAnalyser() {
    if (outCtx) return;
    try {
      outCtx = new AudioContext();
      const s = outCtx.createMediaElementSource(player);
      analyser = outCtx.createAnalyser(); analyser.fftSize = 512;
      s.connect(analyser); analyser.connect(outCtx.destination);
      const buf = new Uint8Array(analyser.fftSize);
      const tick = () => {
        if (playing) { analyser.getByteTimeDomainData(buf); let m = 0; for (const b of buf) m = Math.max(m, Math.abs(b - 128)); V.onOutLevel(m / 128); }
        requestAnimationFrame(tick);
      };
      tick();
    } catch (e) { log('warn', 'out analyser: ' + e.message); }
  }

  V.beginSpeech = function (id) { V.stopSpeaking(); current = id; queue = []; nextIndex = 0; ended = false; expected = -1; };
  V.endSpeech = function (id, n) { if (id !== current) return; expected = n; if (!playing && nextIndex >= n) { ended = true; V.onSpeakState('done'); } };
  V.addClip = function (clip) {
    if (clip.id !== current) return;
    queue.push(clip); queue.sort((a, b) => a.i - b.i);
    if (!playing) playNext();
  };
  function playNext() {
    const clip = queue.length && queue[0].i === nextIndex ? queue.shift() : null;
    if (!clip) {
      playing = false;
      if (expected >= 0 && nextIndex >= expected && !ended) { ended = true; V.onSpeakState('done'); }
      return;
    }
    ensureAnalyser();
    if (outCtx && outCtx.state === 'suspended') outCtx.resume();
    if (url) URL.revokeObjectURL(url);
    url = URL.createObjectURL(new Blob([clip.data], { type: clip.mime }));
    player.src = url; playing = true; nextIndex++;
    if (nextIndex === 1) V.onSpeakState('start');
    player.play().catch((e) => { log('warn', 'play: ' + e.message); playing = false; playNext(); });
  }
  player.addEventListener('ended', () => { playing = false; V.onOutLevel(0); playNext(); });
  player.addEventListener('error', () => { playing = false; log('warn', 'a voice clip could not play'); playNext(); });
  V.stopSpeaking = function () {
    const was = playing || queue.length;
    queue = []; playing = false; current = -1;
    try { player.pause(); } catch { /* */ }
    V.onOutLevel(0);
    if (was) V.onSpeakState('stopped');
  };
  V.speaking = () => playing || queue.length > 0;

  window.Voice = V;
})();
