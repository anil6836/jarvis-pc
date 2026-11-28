'use strict';
// Tools the brain may call. Phase 1: time / date, weather (Open-Meteo, free, no key).
// Phase 2 (PC_DECLS): running the laptop — done by ctx.pc (see main.js / pc.js).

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

const PC_DECLS = [
  { name: 'open_app', description: "Open an app installed on this Windows laptop, by its English name (e.g. 'Google Chrome', 'Notepad', 'Calculator', 'Settings', 'File Explorer', 'VLC'). Not for websites. Banking / payment apps are refused.",
    parameters: { type: 'object', properties: { name: { type: 'string', description: 'App name in English letters' } }, required: ['name'] } },
  { name: 'close_app', description: 'Close an open app window gracefully (the app itself asks to save unsaved work).',
    parameters: { type: 'object', properties: { name: { type: 'string', description: 'App name in English letters' } }, required: ['name'] } },
  { name: 'open_website', description: "Open a website in the laptop's browser: a common name (youtube, gmail, google, maps, whatsapp, news, drive, wikipedia) or an address like example.com. Banking / payment sites are refused.",
    parameters: { type: 'object', properties: { site: { type: 'string' } }, required: ['site'] } },
  { name: 'web_search', description: "Search Google in the laptop's browser and show the results there.",
    parameters: { type: 'object', properties: { query: { type: 'string' } }, required: ['query'] } },
  { name: 'youtube_play', description: "Play something on YouTube on the laptop: searches YouTube and opens the first video (it plays in the browser). Use for 'YouTube లో X పెట్టు'. Write the search in the language that finds it best (e.g. 'telugu songs').",
    parameters: { type: 'object', properties: { query: { type: 'string' } }, required: ['query'] } },
  { name: 'find_files', description: "Find files on this laptop by words in the file NAME (English letters), newest first, up to 8. Optional kind narrows by type.",
    parameters: { type: 'object', properties: { query: { type: 'string', description: 'words from the file name' }, kind: { type: 'string', enum: ['photo', 'video', 'pdf', 'document', 'excel', 'music', 'slides', 'zip'] } }, required: ['query'] } },
  { name: 'open_found_file', description: 'Open one of the files from the last find_files list, by its number (1 = first).',
    parameters: { type: 'object', properties: { number: { type: 'integer', minimum: 1, maximum: 8 } }, required: ['number'] } },
  { name: 'set_volume', description: "Laptop sound: give level (0-100) OR change (e.g. 10 louder, -10 softer) OR mute true/false.",
    parameters: { type: 'object', properties: { level: { type: 'number' }, change: { type: 'number' }, mute: { type: 'boolean' } }, required: [] } },
  { name: 'set_brightness', description: 'Laptop screen brightness: give level (5-100) OR change (e.g. 20 / -20).',
    parameters: { type: 'object', properties: { level: { type: 'number' }, change: { type: 'number' } }, required: [] } },
  { name: 'media_key', description: 'Press a media key for whatever is playing (YouTube, music apps): play_pause, next, previous, stop.',
    parameters: { type: 'object', properties: { key: { type: 'string', enum: ['play_pause', 'next', 'previous', 'stop'] } }, required: ['key'] } },
  { name: 'laptop_status', description: 'Laptop battery level / charging and sound level.',
    parameters: { type: 'object', properties: {}, required: [] } },
  { name: 'power', description: "Laptop power. lock and cancel_shutdown happen at once. sleep / shutdown / restart: FIRST call WITHOUT confirmed — it returns a question; say exactly that question to Anil and stop. Only after Anil clearly says yes in his NEXT message, call again with confirmed=true. Never set confirmed=true on your own.",
    parameters: { type: 'object', properties: { action: { type: 'string', enum: ['lock', 'sleep', 'shutdown', 'restart', 'cancel_shutdown'] }, confirmed: { type: 'boolean' } }, required: ['action'] } },
  { name: 'look_at_screen', description: "Look at the laptop screen right now and answer Anil's question about it (a screen picture goes once to Anil's chosen brain; not saved). Refuses banking / payment / password screens.",
    parameters: { type: 'object', properties: { question: { type: 'string' } }, required: ['question'] } },
];
const PC_NAMES = new Set(PC_DECLS.map((d) => d.name));
function declsFor(ctx) { return ctx && ctx.pc ? DECLS.concat(PC_DECLS) : DECLS; }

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

// Runs one tool call. Never throws: errors come back as {error}.
async function run(name, args, ctx) {
  try {
    if (name === 'get_time') return nowText(ctx.now ? ctx.now() : new Date());
    if (name === 'get_weather') {
      const a = args || {};
      return await weather(ctx.fetch, a.place || ctx.city || '', a.day);
    }
    if (PC_NAMES.has(name)) {
      if (!ctx.pc) return { error: 'not_available' };
      return await ctx.pc(name, args || {});
    }
    return { error: 'unknown_tool' };
  } catch (e) {
    return { error: 'failed', detail: String(e && e.message || e).slice(0, 120) };
  }
}

module.exports = { DECLS, PC_DECLS, PC_NAMES, declsFor, run, nowText, weatherWord, teTime, istParts };
