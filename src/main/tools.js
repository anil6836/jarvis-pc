'use strict';
// Tools the brain may call: time / date, weather (Open-Meteo, free, no key), and ONE "laptop" job menu
// (done by ctx.pc → jobs.js; the same jobs as the phone's buttons and the ⚡ quick words).

const TE_DAYS = ['ఆదివారం', 'సోమవారం', 'మంగళవారం', 'బుధవారం', 'గురువారం', 'శుక్రవారం', 'శనివారం'];
const TE_MONTHS = ['జనవరి', 'ఫిబ్రవరి', 'మార్చి', 'ఏప్రిల్', 'మే', 'జూన్', 'జూలై', 'ఆగస్టు', 'సెప్టెంబర్', 'అక్టోబర్', 'నవంబర్', 'డిసెంబర్'];

// India time without trusting the PC's own time zone setting.
function istParts(date = new Date()) {
  const t = new Date(date.getTime() + 5.5 * 3600e3);
  return { y: t.getUTCFullYear(), mo: t.getUTCMonth(), d: t.getUTCDate(), wd: t.getUTCDay(), h: t.getUTCHours(), mi: t.getUTCMinutes() };
}

function teTime(h, mi) {
  const part = h < 4 ? 'అర్ధరాత్రి' : h < 12 ? 'ఉదయం' : h < 16 ? 'మధ్యాహ్నం' : h < 19 ? 'సాయంత్రం' : 'రాత్రి';
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${part} ${h12}:${String(mi).padStart(2, '0')}`;
}

function nowText(date = new Date()) {
  const p = istParts(date);
  return { date: `${p.d} ${TE_MONTHS[p.mo]} ${p.y}`, weekday: TE_DAYS[p.wd], time: teTime(p.h, p.mi), iso: `${p.y}-${String(p.mo + 1).padStart(2, '0')}-${String(p.d).padStart(2, '0')}T${String(p.h).padStart(2, '0')}:${String(p.mi).padStart(2, '0')}+05:30` };
}

// WMO weather codes -> simple Telugu.
function weatherWord(code) {
  const c = Number(code);
  if (c === 0) return 'ఆకాశం నిర్మలంగా ఉంది';
  if (c === 1 || c === 2) return 'కొంచెం మేఘాలు ఉన్నాయి';
  if (c === 3) return 'మేఘావృతంగా ఉంది';
  if (c === 45 || c === 48) return 'పొగమంచు ఉంది';
  if (c >= 51 && c <= 57) return 'చిరుజల్లులు';
  if (c >= 61 && c <= 67) return 'వర్షం';
  if (c >= 71 && c <= 77) return 'మంచు కురుస్తోంది';
  if (c >= 80 && c <= 82) return 'జల్లులు పడే అవకాశం';
  if (c >= 95) return 'ఉరుములతో వర్షం';
  return 'తెలియని వాతావరణం';
}

const DECLS = [
  {
    name: 'get_time',
    description: 'Current date, weekday and time in India (IST). Use for any question about time, date or day.',
    parameters: { type: 'object', properties: {}, required: [] },
  },
  {
    name: 'get_weather',
    description: "Weather now and today / tomorrow for a place in India. Leave place empty to use Anil's own town from Settings.",
    parameters: {
      type: 'object',
      properties: {
        place: { type: 'string', description: 'Town or city name in English letters, e.g. "Guntur". Empty = his own town.' },
        day: { type: 'string', enum: ['today', 'tomorrow'], description: 'today (default) or tomorrow' },
      },
      required: [],
    },
  },
];

// ONE job menu for the brain — the same jobs the phone's buttons and the ⚡ quick words use (see jobs.js).
// The brain only picks a job; Jarvis PC does it and says the REAL result itself (the brain never says "done").
const JOBS = ['media', 'volume', 'brightness', 'open_app', 'close_app', 'open_site', 'web_search', 'youtube', 'find_files', 'open_found_file',
  'status', 'lock', 'sleep', 'shutdown', 'restart', 'cancel_shutdown', 'look_at_screen'];
const LAPTOP = {
  name: 'laptop',
  description: 'Do ONE job on this Windows laptop (call once per job). Fill only the fields that job needs:\n' +
    'media: key = pause | play | next | previous. "పాట ఆపు" = pause, "పాట ప్లే చేయి / మళ్ళీ" = play.\n' +
    'volume: to = level 0-100 ("30 కి", "30 శాతానికి", "to 30"; full = 100) OR step = +N / -N ("20 శాతం పెంచు" = +20; no number = +10 / -10) OR mute = true / false.\n' +
    'brightness: to = 5-100 OR step = +N / -N (no number = +20 / -20).\n' +
    'open_app / close_app: name = the app name in English letters (Notepad, Google Chrome, Calculator, File Explorer, VLC …). Banking / payment apps are refused.\n' +
    'open_site: site = youtube, gmail, google, maps, news, drive, wikipedia, whatsapp web, or an address like example.com.\n' +
    'web_search: query = what to search on Google (results open in the browser).\n' +
    'youtube: query = the song / video to play on YouTube (first video opens and plays).\n' +
    'find_files: query = words from the file NAME in English letters; kind = photo | video | pdf | document | excel | music | slides | zip (optional).\n' +
    'open_found_file: number = which file from the last find_files list.\n' +
    'status: battery and sound level. lock, cancel_shutdown: happen at once.\n' +
    'sleep / shutdown / restart: just call it — Jarvis PC asks Anil itself and does it only after his yes.\n' +
    'look_at_screen: question = what Anil wants to know about the screen.',
  parameters: {
    type: 'object',
    properties: {
      job: { type: 'string', enum: JOBS },
      key: { type: 'string', enum: ['pause', 'play', 'next', 'previous'] },
      to: { type: 'number' }, step: { type: 'number' }, mute: { type: 'boolean' },
      name: { type: 'string' }, site: { type: 'string' }, query: { type: 'string' },
      kind: { type: 'string', enum: ['photo', 'video', 'pdf', 'document', 'excel', 'music', 'slides', 'zip'] },
      number: { type: 'integer' }, question: { type: 'string' },
    },
    required: ['job'],
  },
};
// Phase 3.1: his memories / notes / missions / diary (kept on the phone, mirrored here; see sync.js).
const NOTES = {
  name: 'notes',
  description: "Anil's memories, notes, missions and diary (his phone keeps them; this laptop has a copy). " +
    'remember: save a lasting fact when he says remember / గుర్తుంచుకో (text = the fact, in his words). add_note: a note. ' +
    'add_mission: a task / goal to track. complete_mission: mark an open mission done (id from the list in the instructions). ' +
    'find: search his memories, notes, missions and diary for words (query) when he asks about something he told Jarvis before. ' +
    'Nothing can be deleted with this tool.',
  parameters: {
    type: 'object',
    properties: {
      action: { type: 'string', enum: ['remember', 'add_note', 'add_mission', 'complete_mission', 'find'] },
      text: { type: 'string' }, id: { type: 'string' }, query: { type: 'string' },
    },
    required: ['action'],
  },
};
const NOTE_WRITES = new Set(['remember', 'add_note', 'add_mission', 'complete_mission']);
function declsFor(ctx) {
  let d = DECLS;
  if (ctx && ctx.pc) d = d.concat([LAPTOP]);
  if (ctx && ctx.notes) d = d.concat([NOTES]);
  return d;
}

// What Jarvis PC says from the tool data itself (used when the brain does not get a second turn).
function timeLine(n) { return `ఇప్పుడు ${n.time}. ఈరోజు ${n.weekday}, ${n.date}.`; }
function weatherLine(w) {
  if (!w) return '';
  if (w.error === 'no_place') return w.say;
  if (w.error === 'place_not_found') return `"${w.place}" అనే ఊరు దొరకలేదు.`;
  if (w.error) return 'వాతావరణం తెలుసుకోలేకపోయాను.';
  const r = w.rain_chance_pct != null ? `, వర్షం అవకాశం ${w.rain_chance_pct}%` : '';
  const mm = `గరిష్ఠం ${Math.round(w.max_c)}°, కనిష్ఠం ${Math.round(w.min_c)}°`;
  if (w.day === 'tomorrow') return `${w.place} లో రేపు ${w.sky}; ${mm}${r}.`;
  return w.now ? `${w.place} లో ఇప్పుడు ${Math.round(w.now.temp_c)}°C, ${w.now.sky}. ఈరోజు ${mm}${r}.` : `${w.place} లో ఈరోజు ${w.sky}; ${mm}${r}.`;
}

async function getJson(fetchFn, url) {
  const r = await fetchFn(url, { headers: { 'User-Agent': 'JarvisPC' } });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  return r.json();
}

async function weather(fetchFn, place, day) {
  const name = String(place || '').trim();
  if (!name) return { error: 'no_place', say: 'Settings లో "నా ఊరు" ఇంకా పెట్టలేదు.' };
  const g = await getJson(fetchFn, `https://geocoding-api.open-meteo.com/v1/search?count=1&language=en&format=json&name=${encodeURIComponent(name)}`);
  const hit = g && g.results && g.results[0];
  if (!hit) return { error: 'place_not_found', place: name };
  const q = `latitude=${hit.latitude}&longitude=${hit.longitude}` +
    '&current=temperature_2m,apparent_temperature,relative_humidity_2m,weather_code,wind_speed_10m,precipitation' +
    '&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max' +
    '&timezone=Asia%2FKolkata&forecast_days=2';
  const w = await getJson(fetchFn, `https://api.open-meteo.com/v1/forecast?${q}`);
  const i = day === 'tomorrow' ? 1 : 0;
  const out = {
    place: hit.name + (hit.admin1 ? `, ${hit.admin1}` : ''),
    day: day === 'tomorrow' ? 'tomorrow' : 'today',
    sky: weatherWord(w.daily && w.daily.weather_code && w.daily.weather_code[i]),
    max_c: w.daily && w.daily.temperature_2m_max ? w.daily.temperature_2m_max[i] : null,
    min_c: w.daily && w.daily.temperature_2m_min ? w.daily.temperature_2m_min[i] : null,
    rain_chance_pct: w.daily && w.daily.precipitation_probability_max ? w.daily.precipitation_probability_max[i] : null,
  };
  if (i === 0 && w.current) {
    out.now = {
      temp_c: w.current.temperature_2m,
      feels_c: w.current.apparent_temperature,
      humidity_pct: w.current.relative_humidity_2m,
      wind_kmh: w.current.wind_speed_10m,
      sky: weatherWord(w.current.weather_code),
    };
  }
  out.source = 'Open-Meteo';
  return out;
}

// Runs one tool call. Never throws: errors come back as {error, te}.
// ctx.practice (🧪 model test): nothing is done and nothing is fetched — the call is only recorded.
async function run(name, args, ctx) {
  try {
    const a = args || {};
    if (name === 'get_time') { const n = nowText(ctx.now ? ctx.now() : new Date()); return { ...n, te: timeLine(n) }; }
    if (name === 'get_weather') {
      if (ctx.practice) return { practice: true, te: '(పరీక్ష) వాతావరణం' };
      const w = await weather(ctx.fetch, a.place || ctx.city || '', a.day);
      return { ...w, te: weatherLine(w) };
    }
    if (name === 'laptop') {
      if (!ctx.pc) return { error: 'not_available', te: 'ఈ పని ఇక్కడ అందుబాటులో లేదు.' };
      if (!JOBS.includes(a.job)) return { ok: false, error: 'unknown_job', te: 'ఆ పని నాకు తెలియదు.' };
      const { job, ...rest } = a;
      return await ctx.pc(job, rest);
    }
    if (name === 'notes') {
      if (!ctx.notes) return { error: 'not_available', te: 'నోట్స్ ఇక్కడ అందుబాటులో లేవు.' };
      if (ctx.practice) return { ok: true, practice: true, te: '(పరీక్ష) notes' };
      return await ctx.notes(a.action, a);
    }
    return { error: 'unknown_tool', te: 'ఆ పని నాకు తెలియదు.' };
  } catch (e) {
    return { error: 'failed', detail: String(e && e.message || e).slice(0, 120), te: 'ఆ పని కాలేదు.' };
  }
}

module.exports = { DECLS, LAPTOP, NOTES, NOTE_WRITES, JOBS, declsFor, run, nowText, weatherWord, weatherLine, timeLine, teTime, istParts };
