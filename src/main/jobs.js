'use strict';
// ONE job menu for the laptop. The phone's buttons (cmd), the ⚡ quick words and the brain's "laptop" tool all
// come here, so every way of asking does exactly the same thing. Every job answers { ok, te, code?, data? }:
// te is the REAL result, and that is what Anil hears — nobody else words it.
const path = require('node:path');
const tools = require('./tools');

const POWER_Q = {
  sleep: 'Anil, ల్యాప్‌టాప్‌ని sleep లో పెట్టమంటారా?',
  shutdown: 'Anil, ల్యాప్‌టాప్‌ని ఆపేయమంటారా (shutdown)? ఆపే ముందు 60 సెకన్లు టైమ్ ఉంటుంది; సేవ్ చేయని పని ఉంటే Windows అడుగుతుంది.',
  restart: 'Anil, ల్యాప్‌టాప్‌ని restart చేయమంటారా? ముందు 60 సెకన్లు టైమ్ ఉంటుంది; సేవ్ చేయని పని ఉంటే Windows అడుగుతుంది.',
};
const NOT_ALLOWED_POWER = 'ఫోన్ నుంచి shutdown / restart కి Jarvis PC Settings లో అనుమతి లేదు.';

const num = (v) => (v === null || v === undefined || v === '' || !Number.isFinite(Number(v)) ? undefined : Number(v));

// d: { pc, doPower(action), lookScreen(question), gate, send(type, data), notify(text), settings(), log, now() }
function makeJobs(d) {
  // t: { turn, source: 'window' | 'phone', text, button (phone cmd), confirmed (phone cmd only) }
  async function power(action, t) {
    if (t.source === 'phone' && (action === 'shutdown' || action === 'restart') && !d.settings().pc.phonePower) return { ok: false, code: 'not_allowed', te: NOT_ALLOWED_POWER };
    if (t.button) return t.confirmed === true ? d.doPower(action) : { ok: false, code: 'need_confirm', te: POWER_Q[action] };   // the phone asked him itself
    // Words (window, phone "ల్యాప్‌టాప్‌కి: …", or the brain): ask first; his plain "అవును" in the NEXT message does it.
    const p = d.gate.request(action, false, t.turn, t.source, t.text);
    if (t.source !== 'phone') d.send('confirm', { id: p.id, action, te: POWER_Q[action] });
    d.log.info(`pc: ${action} asked first`);
    return { ok: false, code: 'need_confirm', te: POWER_Q[action] };
  }

  async function run(job, args, t) {
    const a = args || {};
    t = t || {};
    d.log.info(`job: ${job}${t.source === 'phone' ? ' (phone)' : ''}${t.via ? ' via ' + t.via : ''}`);
    switch (job) {
      case 'status': return d.pc.status();
      case 'time': return { ok: true, te: tools.timeLine(tools.nowText(d.now ? new Date(d.now()) : new Date())) };
      case 'lock': return d.doPower('lock');
      case 'cancel_shutdown': return d.doPower('cancel');
      case 'sleep': case 'shutdown': case 'restart': return power(job, t);
      case 'volume': return d.pc.volume({ level: num(a.to), change: num(a.step), mute: typeof a.mute === 'boolean' ? a.mute : undefined });
      case 'brightness': return d.pc.brightness({ level: num(a.to), change: num(a.step) });
      case 'media': return d.pc.media(a.key || 'play_pause');
      case 'open_app': return d.pc.openApp(a.name);
      case 'close_app': return d.pc.closeApp(a.name);
      case 'open_site': return d.pc.openSite(a.site);
      case 'web_search': return d.pc.search(a.query);
      case 'youtube': return d.pc.youtube(a.query);
      case 'find_files': {
        const r = await d.pc.findFiles(a.query, a.kind);
        if (r.ok && t.source !== 'phone') d.send('files', r.data.files.map((f, i) => ({ n: i + 1, name: f.name, dir: path.dirname(f.path), size: f.size, mtime: f.mtime })));
        return { ok: r.ok, code: r.code, te: r.te, data: { files: r.data ? r.data.files.map((f, i) => `${i + 1}. ${f.name}`) : [] } };
      }
      case 'open_found_file': return d.pc.openFound(a.number);
      case 'look_at_screen': return d.lookScreen(a.question);
      case 'say': {
        const text = String(a.text || '').trim().slice(0, 200);
        if (!text) return { ok: false, te: 'ఏమి చెప్పాలో రాలేదు.' };
        d.send('phone-say', { text }); d.notify('📱 ' + text);
        return { ok: true, te: 'ల్యాప్‌టాప్‌లో చెప్పాను.' };
      }
      default: return { ok: false, code: 'unknown', te: 'ఈ పని Jarvis PC కి ఇంకా తెలియదు (కొత్త వెర్షన్ కావాలేమో).' };
    }
  }

  // Never throws: a failed job is an honest line.
  async function safe(job, args, t) {
    try { return await run(job, args, t); } catch (e) { d.log.warn(`job ${job} failed: ${e.message}`); return { ...toolError(e), code: 'failed' }; }
  }
  return { run: safe, POWER_Q };
}

function toolError(e) {
  const m = String(e && e.message || e);
  if (m === 'not_windows') return { ok: false, te: 'ఈ పని Windows లో మాత్రమే.' };
  if (/no built-in screen brightness/.test(m)) return { ok: false, te: 'ఈ స్క్రీన్ వెలుగు Windows నుంచి మార్చలేను (బయటి monitor అయితే దాని బటన్లతో మార్చండి).' };
  if (/no answer|timeout/.test(m)) return { ok: false, te: 'Windows సమయానికి జవాబు ఇవ్వలేదు — ఆ పని జరగలేదు.' };
  if (e && e.code && /^(setup|nokey|key|model|limit|credits|timeout|network|server|empty|request)$/.test(e.code)) return { ok: false, te: require('./ai').teError(e, 'brain') };
  return { ok: false, te: 'ఆ పని కాలేదు: ' + m.slice(0, 120) };
}

module.exports = { makeJobs, POWER_Q, toolError };
