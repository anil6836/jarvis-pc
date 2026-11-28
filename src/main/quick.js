'use strict';
// ⚡ క్విక్ మాటలు — the everyday laptop jobs understood WITHOUT any AI (no key, no cost, under a second).
// The jobs are the same menu the phone's buttons use (see jobs.js). Rules:
//  • only short, plain sentences; anything unsure goes to his chosen brain instead — never guessed here
//  • a sentence with a "don't" (వద్దు, -ొద్దు, ఆపకు, చేయకు, don't, not …) is never acted on here
//    (one exception: "shutdown వద్దు / ఆపు" = stop a waiting shutdown)
//  • "20 శాతం పెంచు" = 20 more (step); "20 కి / 20 శాతానికి / to 20 / ఫుల్" = set to that level
//  • open / close only by an app name it knows (Telugu or English letters); YouTube only with a clear song name

const ZW = /[​-‍⁠﻿]/g;
const nz = (s) => String(s).replace(ZW, '');
const R = (src) => new RegExp(nz(src), 'u');

// ---------- words ----------
const W = {
  FILL: R('^(jarvis|జార్విస్|జార్వీస్|జార్విస|చెప్పండి|సర్|సార్|sir|anil|అనిల్|please|pls|plz|ప్లీజ్|కొంచెం|కొంచం|కొద్దిగా|కాస్త|ఇప్పుడు|ఇప్పుడే|now|hey|హే|హాయ్|ok|okay|ఓకే|సరే|ఒకసారి|ఒక్కసారి|once|the|a|an|my|నా|మా|ఈ|ఆ|అండి|గారు|just|జస్ట్|రా|బాబు|ల్యాప్టాప్\\S*|లాప్టాప్\\S*|laptop|pc|పీసీ|computer|కంప్యూటర్\\S*|lo|లో|ki|ni|in|on|of|for|తో|అలాగే|కూడా)$'),
  HELP: R('^(చేయి|చెయ్|చేయ్|చేయండి|చేయు|చెయ్యి|చెయ్యండి|చేసేయ్|చేసెయ్|చేసేయి|చెసెయ్|చేసెయ్యి|చేయవా|చేస్తావా|చెయ్యవా|cheyi|chey|cheyyi|che|cheyandi|do|it|చేసి|కావాలి|kavali)$'),
  SONG: R('^(పాట|సాంగ్|song|music|మ్యూజిక్|వీడియో|video|pata|paata|patani|paatani|partan|paatn|paatanu|patanu)'),
  YT: R('^(యూట్యూబ|యుట్యూబ|యూట్యుబ|youtube|యూ ట్యూబ్)'),
  PAUSE: R('^(ఆపు|ఆపేయ్|ఆపేయి|ఆపెయ్|ఆపెయ్యి|ఆపేసెయ్|ఆపేసేయ్|ఆపండి|ఆపేయండి|ఆపవా|ఆపి|ఆప్|ఆపేసి|pause|పాజ్|stop|స్టాప్|aapu|apu|aap|aapey|aapeyi|aapesey|aapandi|aapse|aapsey|shay|ఆగు|ఆగిపో|చాలు|chaalu)$'),
  PLAY: R('^(ప్లే|play|ప్లై|ప్లేయ్|resume|continue|కంటిన్యూ|రెజ్యూమ్|start|స్టార్ట్|మొదలుపెట్టు|మొదలెట్టు|వినిపించు|పెట్టు|పెట్టండి|పెట్టేయ్|పెట్టెయ్|పెట్టెయ్యి|pettu|bettu)$'),
  AGAIN: R('^(మళ్ళీ|మళ్లీ|మరలా|again|ఇంకోసారి)$'),
  NEXT: R('^(తర్వాతి|తరువాతి|తర్వాత|తరువాత|నెక్స్ట్|next|skip|స్కిప్|వేరే|ఇంకో)$'),
  PREV: R('^(ముందటి|ముందు|ముందరి|వెనకటి|వెనుకటి|previous|prev|ప్రీవియస్|back|వెనక్కి|పాత)$'),
  VOL: R('^(వాల్యూ|వాల్యు|వాల్యో|వోల్యూ|volume|vol$|శబ్ద|సౌండ్|సౌండు|sound|valyu|volyu|voliy|valiy)'),
  UP: R('^(పెంచ|ఎక్కువ|up$|increase|louder|raise|high$|హై$|pench|జాస్తి|పైకి)'),
  DOWN: R('^(తగ్గ|తక్కువ|down$|decrease|reduce|lower|low$|softer|daggi|taggi|taggin|daggin|కిందికి|కిందకి|dim$|డిమ్)'),
  MUTE: R('^(మ్యూట్|మ్యుట్|mute)'),
  UNMUTE: R('^(అన్మ్యూట్|unmute)'),
  REMOVE: R('^(తీసేయ్|తీసెయ్|తీసేయి|తీయి|తియ్యి|తీయ్|తీసేయండి|తీసేసి|remove|off|ఆఫ్)$'),
  FULL: R('^(ఫుల్|full|max|మాక్స్|పూర్తి|fullbettu|fullpettu)'),
  PCT: R('^(%|శాతం|శాతాని|శాతంకి|percent|percentage|పర్సెంట్|పర్సంట్|పెర్సెంట్)'),
  PCT_TO: R('^(శాతానికి|శాతంకి|పర్సెంట్కి|పర్సెంటుకి|పర్సెంట్ కి)$'),
  TO: R('^(కి|కు|కీ|to|వరకు|వరకూ|దాకా|ki|ku)$'),
  SET: R('^(పెట్టు|పెట్టండి|పెట్టేయ్|పెట్టెయ్|సెట్|set|make|ఉంచు|చేయి|చెయ్|చేయండి|pettu|bettu)$'),
  BRIGHT: R('^(వెలుగ|వెలుతురు|వెలువు|బ్రైట్|brightness|bright|కాంతి|brightnes)'),
  SCREEN: R('^(స్క్రీన|screen|తెర$|డిస్ప్లే|display)'),
  BATT: R('^(బ్యాటరీ|బ్యాటరి|బేటరీ|battery|ఛార్జ్|ఛార్జింగ్|చార్జ్|చార్జింగ్|charge|charging)'),
  Q: R('^(ఎంత|ఎంతుంది|ఎంతఉంది|అంతుంది|ఎంతుందో|ఎంతో|ఉంది|ఉందా|ఉందో|చెప్పు|status|level|how|much|ఎలా|ఏమిటి|ఏంటి|what|is|left|ఎంతైంది|అయింది|ఎంతసేపు)$'),
  MORE: R('^(ఇంకా|ఇంకొంచెం|ఇంకొద్దిగా|more|ఇంక)$'),
  LOCK: R('^(లాక్|lock)'),
  OPEN: R('^(తెరువు|తెరవు|తెరిచి|తెరవండి|తెరు|తెరుచు|తెరుస్తావా|ఓపెన్|ఓపన్|open|launch|తీయి|తియ్యి|teru|teruvu|kholo)$'),
  CLOSE: R('^(మూసేయ్|మూసెయ్|మూసేయి|మూసెయ్యి|మూయి|మూయ్|మూసి|మూసివేయి|మూసేయండి|మూయండి|మూయు|క్లోజ్|close|exit|quit|బంద్|band)$'),
  SLEEP: R('^(sleep|స్లీప్|నిద్ర)'),
  SHUT: R('^(shutdown|shut$|షట్డౌన్|షట్ డౌన్|పవర్ఆఫ్)'),
  RESTART: R('^(restart|రీస్టార్ట్|reboot|రీబూట్)'),
  CANCEL: R('^(రద్దు|cancel|ఆపు|ఆపేయ్|ఆపండి|ఆపేయి|stop|abort|వద్దు|ఆగు)$'),
  TIME: R('^(టైమ్|టైం|time|సమయం|సమయమెంత|టైమెంత|టైమెంతైంది|గంటలు|గంట)'),
};
// "don't": వద్దు, ఆపొద్దు, ఆపకు, చేయకండి, don't, not, never, కాదు, ఆగలేదు …
const NEG_STEMS = '(ఆప|పెట్ట|తెరవ|తెరువ|మూయ|మూస|పెంచ|తగ్గించ|తగ్గ|చేయ|చెయ్య|మార్చ|తీయ|తియ్య|ప్లే చేయ|వినిపించ)';
const NEG = [R('వద్దు$'), R('ొద్దు$'), R('ోద్దు$'), R(`^${NEG_STEMS}(కు|కండి|కూడదు)$`), R('లేదు$'), R('^(vaddu|voddu|don\'?t|dont|not|never|no|కాదు|nahi|nahin)$')];

// numbers (spoken words → digits). Longest first so "పదిహేను" is not read as "పది".
const NUMS = [['పదిహేను', 15], ['వంద', 100], ['నూరు', 100], ['తొంభై', 90], ['తొంబై', 90], ['ఎనభై', 80], ['ఎనబై', 80], ['డెబ్భై', 70], ['డెబ్బై', 70],
  ['అరవై', 60], ['యాభై', 50], ['యాబై', 50], ['సగం', 50], ['నలభై', 40], ['నలబై', 40], ['ముప్పయి', 30], ['ముప్పై', 30], ['పాతిక', 25], ['ఇరవై', 20],
  ['పది', 10], ['ఐదు', 5], ['సున్నా', 0], ['hundred', 100], ['ninety', 90], ['eighty', 80], ['seventy', 70], ['sixty', 60], ['fifty', 50], ['half', 50],
  ['forty', 40], ['thirty', 30], ['twenty', 20], ['fifteen', 15], ['ten', 10], ['five', 5], ['zero', 0]];
const NUM_SUFFIX = /^(కి|కు|కీ|శాతం|శాతానికి|శాతంకి|%|ki|ku)?$/u;

// app names spoken in Telugu (or English) → the English name the Start menu knows
const APPS = {
  'నోట్ప్యాడ్': 'notepad', 'నోట్ ప్యాడ్': 'notepad', 'నోట్పాడ్': 'notepad', 'క్రోమ్': 'chrome', 'క్రోం': 'chrome', 'గూగుల్ క్రోమ్': 'chrome', 'ఎడ్జ్': 'edge',
  'క్యాలిక్యులేటర్': 'calculator', 'కాలిక్యులేటర్': 'calculator', 'కాల్కులేటర్': 'calculator', 'క్యాల్కులేటర్': 'calculator', 'సెట్టింగ్స్': 'settings', 'సెట్టింగులు': 'settings',
  'ఫైల్ ఎక్స్ప్లోరర్': 'file explorer', 'ఎక్స్ప్లోరర్': 'file explorer', 'ఫైల్స్': 'file explorer', 'ఫోల్డర్': 'file explorer', 'వర్డ్': 'word', 'ఎక్సెల్': 'excel',
  'పవర్ పాయింట్': 'powerpoint', 'పవర్పాయింట్': 'powerpoint', 'పెయింట్': 'paint', 'కెమెరా': 'camera', 'ఫోటోలు': 'photos', 'ఫోటోస్': 'photos', 'వాట్సాప్': 'whatsapp',
  'స్పాటిఫై': 'spotify', 'వీఎల్సీ': 'vlc', 'టెలిగ్రామ్': 'telegram', 'టాస్క్ మేనేజర్': 'task manager', 'కంట్రోల్ ప్యానెల్': 'control panel', 'టెర్మినల్': 'terminal',
  'క్లాక్': 'clock', 'గడియారం': 'clock', 'వీఎస్ కోడ్': 'vs code', 'స్నిప్పింగ్ టూల్': 'snipping tool',
};
const SITES = { 'యూట్యూబ్': 'youtube', 'జీమెయిల్': 'gmail', 'జిమెయిల్': 'gmail', 'గూగుల్': 'google', 'మ్యాప్స్': 'maps', 'గూగుల్ మ్యాప్స్': 'maps', 'వికీపీడియా': 'wikipedia',
  'న్యూస్': 'news', 'వార్తలు': 'news', 'డ్రైవ్': 'drive', 'గూగుల్ డ్రైవ్': 'drive', 'గిట్హబ్': 'github', 'ట్రాన్స్లేట్': 'translate',
  youtube: 'youtube', gmail: 'gmail', google: 'google', maps: 'maps', wikipedia: 'wikipedia', news: 'news', drive: 'drive', github: 'github', translate: 'translate', 'whatsapp web': 'whatsapp web' };
for (const m of [APPS, SITES]) for (const k of Object.keys(m)) { const v = m[k]; delete m[k]; m[nz(k)] = v; }   // keys without joiners, like the text
const LATIN_STOP = new Set(['the', 'a', 'an', 'my', 'it', 'this', 'that', 'please', 'all', 'file', 'files', 'folder', 'song', 'video']);

// ---------- text → tokens ----------
function normalize(text) {
  let s = String(text || '').normalize('NFD').replace(/[̀-ͯ]/g, '').normalize('NFC');   // vēāliņi → vealini (Telugu untouched)
  s = nz(s).toLowerCase().replace(/[౦-౯]/g, (d) => String(d.charCodeAt(0) - 0x0C66));
  s = s.replace(/[.,!?;:"“”‘’()[\]{}|/\\…।॥_*#-]+/g, ' ').replace(/'/g, "'");
  s = s.replace(/(\d+)\s*%/g, '$1 %').replace(/(\d+)([^\d\s%]+)/gu, '$1 $2');
  return s.replace(/\s+/g, ' ').trim();
}
function tokens(s) { return s ? s.split(' ') : []; }

function numberOf(tok) {
  if (/^\d{1,3}$/.test(tok)) return { n: Number(tok), to: false };
  for (const [w, n] of NUMS) {
    if (tok.startsWith(w)) {
      const rest = tok.slice(w.length);
      if (NUM_SUFFIX.test(rest)) return { n, to: /^(కి|కు|కీ|శాతానికి|శాతంకి|ki|ku)$/u.test(rest) };
    }
  }
  return null;
}

function tagOf(tok) {
  const s = new Set();
  for (const [k, re] of Object.entries(W)) if (re.test(tok)) s.add(k);
  if (NEG.some((re) => re.test(tok))) s.add('NEG');
  const num = numberOf(tok);
  if (num) { s.add('NUM'); }
  return { t: tok, s, n: num ? num.n : null, to: num ? num.to : false };
}

function isOdd(text) {
  const t = String(text || '');
  const arabic = (t.match(/[؀-ۿݐ-ݿࢠ-ࣿﭐ-﷿ﹰ-﻿]/g) || []).length;
  const telugu = (t.match(/[ఀ-౿]/g) || []).length;
  return arabic >= 2 && arabic > telugu;
}

const job = (name, args, extra) => Object.assign({ job: name, args: args || {} }, extra || {});
const stripSuffix = (w) => w.replace(/(లోని|లో|ని|ను|నే|నీ|కి|కు|తో)$/u, '');

function nameFrom(words) {
  const joined = words.join(' ');
  for (const cand of [joined, words.join(''), stripSuffix(joined), stripSuffix(words.join(''))]) {
    if (APPS[cand]) return { kind: 'app', name: APPS[cand] };
    if (SITES[cand]) return { kind: 'site', name: SITES[cand] };
  }
  if (words.length <= 3 && /^[a-z0-9+.' -]+$/.test(joined) && !words.every((w) => LATIN_STOP.has(w))) {
    if (SITES[joined]) return { kind: 'site', name: SITES[joined] };
    return { kind: 'app', name: joined };
  }
  return null;
}

// ---------- the rules ----------
// last: { noun: 'vol'|'bright', sign: 1|-1, at } — so "ఇంకా పెంచు" right after a volume / brightness job works.
function parse(text, last, now) {
  const clean = normalize(text);
  if (!clean || isOdd(text)) return null;
  const all = tokens(clean).map(tagOf);
  if (!all.length || all.length > 12) return null;
  const has = (k) => all.some((x) => x.s.has(k));
  const known = (x) => x.s.size > 0;
  const content = all.filter((x) => !(x.s.size === 1 && x.s.has('FILL')));   // fillers dropped
  const others = content.filter((x) => !known(x));
  const neg = has('NEG');
  const when = now || Date.now();

  // stop a waiting shutdown / restart (the one place a "వద్దు" is a job)
  if ((has('SHUT') || has('RESTART')) && (has('CANCEL') || neg) && !others.length) return job('cancel_shutdown');
  if (neg) return null;

  // power (always asks first — see jobs.js)
  const power = ['SLEEP', 'SHUT', 'RESTART'].filter(has);
  if (power.length === 1 && !others.length && !has('VOL') && !has('BRIGHT') && !has('SONG')) return job({ SLEEP: 'sleep', SHUT: 'shutdown', RESTART: 'restart' }[power[0]]);
  if (power.length) return null;

  if (has('LOCK') && !others.length && !has('VOL') && !has('SONG') && !has('OPEN')) return job('lock');
  if (has('BATT') && !others.length && !has('VOL') && !has('BRIGHT')) return job('status');
  if (has('TIME') && !others.length && !has('VOL') && !has('BRIGHT') && !has('SONG') && !has('BATT')) return job('time');

  // sound / brightness
  const isVol = has('VOL') || has('MUTE') || has('UNMUTE');
  const isBright = has('BRIGHT');
  if (isVol && isBright) return null;
  if (has('UNMUTE') || (has('MUTE') && has('REMOVE'))) return others.length ? null : job('volume', { mute: false }, { noun: 'vol' });
  if (has('MUTE')) return others.length || has('NUM') ? null : job('volume', { mute: true }, { noun: 'vol' });
  let noun = isVol ? 'vol' : isBright ? 'bright' : null;
  if (!noun && has('MORE') && (has('UP') || has('DOWN')) && last && last.noun && when - last.at < 120e3) noun = last.noun;
  if (noun) {
    if (others.length) return null;
    const nums = all.filter((x) => x.s.has('NUM'));
    let n = null;
    if (nums.length === 1) n = nums[0].n;
    else if (nums.length === 2 && nums[0].n % 10 === 0 && nums[0].n >= 20 && nums[1].n < 10) n = nums[0].n + nums[1].n;   // "twenty five", "ఇరవై ఐదు"
    else if (nums.length > 2) return null;
    const toLevel = all.some((x) => x.to || x.s.has('TO') || x.s.has('PCT_TO'));
    const up = has('UP'), down = has('DOWN');
    if (up && down) return null;
    const name = noun === 'vol' ? 'volume' : 'brightness';
    const dflt = noun === 'vol' ? 10 : 20;
    if (has('FULL')) return job(name, { to: 100 }, { noun });
    if (up || down) {
      if (n != null && toLevel) return job(name, { to: n }, { noun });
      const step = (n != null ? n : dflt) * (up ? 1 : -1);
      return job(name, { step }, { noun, sign: up ? 1 : -1 });
    }
    if (n != null) return job(name, { to: n }, { noun });
    if (noun === 'vol' && has('Q') && !has('SET')) return job('status');   // "వాల్యూమ్ ఎంత ఉంది?"
    return null;   // "వాల్యూమ్ పెట్టు": not sure what he wants → the brain
  }

  // songs / YouTube
  const yt = has('YT'), song = has('SONG');
  const play = has('PLAY') || has('AGAIN');
  if (yt || song) {
    if (yt && has('OPEN') && !others.length && !song) return job('open_site', { site: 'youtube' });
    if (has('PAUSE') && !play && !others.length) return job('media', { key: 'pause' });
    if (has('NEXT') && !others.length) return job('media', { key: 'next' });
    if (has('PREV') && !others.length) return job('media', { key: 'previous' });
    if (play && !has('PAUSE')) {
      if (!others.length) return job('media', { key: 'play' });
      // "<song name> పాట ప్లే చేయి (యూట్యూబ్లో)" / "play <name> songs on youtube": ONE unbroken run of unknown words = the name
      const idx = content.map((x, i) => (known(x) ? -1 : i)).filter((i) => i >= 0);
      const run = idx.every((v, k) => k === 0 || v === idx[k - 1] + 1);
      if (!run || idx.length > 8) return null;
      const end = idx[idx.length - 1];
      const words = content.slice(idx[0], end + 1).map((x) => x.t);
      if (content[end + 1] && content[end + 1].s.has('SONG')) words.push(content[end + 1].t);   // keep "పాట / songs" in the search
      if (!yt && !(content[end + 1] && content[end + 1].s.has('SONG'))) return null;            // a name without "పాట" or "YouTube": the brain decides
      return job('youtube', { query: words.join(' ') });
    }
    return null;
  }

  // plain English media words
  const plain = content.filter((x) => !x.s.has('HELP')).map((x) => x.t);
  if (plain.length === 1 && ['pause', 'play', 'resume', 'next', 'previous', 'skip'].includes(plain[0])) {
    return job('media', { key: { pause: 'pause', play: 'play', resume: 'play', next: 'next', skip: 'next', previous: 'previous' }[plain[0]] });
  }

  // open / close an app or a site by name
  const open = has('OPEN'), close = has('CLOSE');
  if ((open || close) && !(open && close) && others.length >= 1 && others.length <= 3) {
    const rest = content.filter((x) => known(x) && !x.s.has('OPEN') && !x.s.has('CLOSE') && !x.s.has('HELP'));
    if (rest.length) return null;
    const nm = nameFrom(others.map((x) => x.t));
    if (!nm) return null;
    if (open) return nm.kind === 'site' ? job('open_site', { site: nm.name }) : job('open_app', { name: nm.name });
    return job('close_app', { name: nm.name });
  }
  return null;
}

// What the Settings list shows (and the phone's words reach the same list through "ల్యాప్‌టాప్‌కి: …").
const LIST = [
  ['⏸ పాట ఆపు', 'పాట ఆపు · పాటని ఆపేయ్ · pause'],
  ['▶ పాట మళ్ళీ', 'పాట ప్లే చేయి · పాట మళ్ళీ పెట్టు · play'],
  ['⏭ / ⏮ పాట', 'తర్వాతి పాట · ముందు పాట · next'],
  ['🎵 YouTube పాట', 'బాసింగ బాసింగ పాట ప్లే చేయి యూట్యూబ్‌లో · తెలుగు పాటలు పెట్టు'],
  ['🔊 శబ్దం', 'వాల్యూమ్ పెంచు / తగ్గించు (10) · 20 శాతం పెంచు (+20) · 30 కి పెట్టు (=30) · ఫుల్ పెట్టు'],
  ['🔇 మ్యూట్', 'మ్యూట్ చేయి · మ్యూట్ తీసేయ్'],
  ['🔆 స్క్రీన్ వెలుగు', 'వెలుగు పెంచు / తగ్గించు (20) · వెలుగు 50 కి పెట్టు'],
  ['➕ ఇంకా', 'ఇంకా పెంచు / ఇంకొంచెం తగ్గించు (శబ్దం / వెలుగు తర్వాత 2 నిమిషాల్లో)'],
  ['🪟 apps', 'నోట్‌ప్యాడ్ తెరువు · క్రోమ్ మూసేయ్ · calculator open చేయి'],
  ['🌐 sites', 'యూట్యూబ్ ఓపెన్ చేయి · జీమెయిల్ తెరువు'],
  ['🔋 బ్యాటరీ', 'బ్యాటరీ ఎంత ఉంది'],
  ['🕐 సమయం', 'టైమ్ ఎంత'],
  ['🔒 లాక్', 'ల్యాప్‌టాప్ లాక్ చేయి'],
  ['😴 sleep / shutdown / restart', 'ముందు మిమ్మల్ని అడుగుతుంది; "అవును" అంటేనే'],
  ['❌ shutdown ఆపు', 'shutdown ఆపు · shutdown వద్దు'],
];

module.exports = { parse, normalize, isOdd, numberOf, LIST };
