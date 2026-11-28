'use strict';
// ⚡ quick words: Anil's REAL sentences from his laptop log (28 Nov 2026) and the rules around them.
const test = require('node:test');
const assert = require('node:assert');
const quick = require('../src/main/quick');

const P = (s, last) => quick.parse(s, last, 1000000);
const J = (s, last) => { const r = P(s, last); return r && { job: r.job, ...r.args }; };

test('his real sentences that v1.0.2\'s brain only pretended to do', () => {
  assert.deepStrictEqual(J('పాట ప్లే చేయి.'), { job: 'media', key: 'play' });
  assert.deepStrictEqual(J('పాటని ప్లే చేయి.'), { job: 'media', key: 'play' });
  assert.deepStrictEqual(J('పాటని ఆపు.'), { job: 'media', key: 'pause' });
  assert.deepStrictEqual(J('Partanhi aap shay.'), { job: 'media', key: 'pause' }, 'romanized "పాటని ఆపేయ్"');
  assert.deepStrictEqual(J('వాల్యూమ్ ఫుల్ పెట్టు.'), { job: 'volume', to: 100 });
  assert.deepStrictEqual(J('Volume daggi twenty percent.'), { job: 'volume', step: -20 });
  assert.deepStrictEqual(J('Mute che mute.'), { job: 'volume', mute: true });
  assert.deepStrictEqual(J('చెప్పండి, సర్. స్క్రీన్ వెలుగు పెంచు.'), { job: 'brightness', step: 20 });
  assert.deepStrictEqual(J('స్క్రీన్ వెలువు తగ్గించు.'), { job: 'brightness', step: -20 }, 'the ears wrote వెలువు');
  assert.deepStrictEqual(J('బ్యాటరీ అంతుంది ఇప్పుడు.'), { job: 'status' });
  assert.deepStrictEqual(J('బాసింగా బాసింగా పాట ప్లే చేయి యూట్యూబ్లో.'), { job: 'youtube', query: 'బాసింగా బాసింగా పాట' });
  assert.deepStrictEqual(J('నోట్‌ప్యాడ్ తెరువు'), { job: 'open_app', name: 'notepad' });
});

test('not sure → the brain (never guessed here)', () => {
  for (const s of ['వాల్యుమ్ పెట్టు.', 'yaalimu moomutdaan dagize.', 'vēāliņi fullbettu.', 'Part of', 'ఈ స్క్రీన్లో ఏముంది?',
    'నిన్ను పాటను ప్లే చేయమని చెప్పా.', 'గోరువెచ్చని ఉప్పు నీలతో ఒకసారి పొక్కిడించండి.', 'ఆపు', 'మా ఊరి ఫోటోలు తెరువు',
    'పది నిమిషాల్లో shutdown చేయి', 'ఈ పాట ఎవరిది?', 'వాల్యూమ్ పెంచి వెలుగు తగ్గించు', 'ల్యాప్‌టాప్ ఆఫ్ చేయి'])
    assert.strictEqual(P(s), null, s);
});

test('Urdu / Arabic letters are never acted on', () => {
  for (const s of ['پاٹنر آپسے', 'نوٹ پیڈ تر', 'پاٹن پلے جائے', 'گالیم نیوت چھے', 'فولوي عالم پیٹھو']) {
    assert.ok(quick.isOdd(s), s); assert.strictEqual(P(s), null, s);
  }
  assert.ok(!quick.isOdd('పాట ఆపు')); assert.ok(!quick.isOdd('notepad open'));
});

test('a "don\'t" is never done', () => {
  for (const s of ['పాట ఆపొద్దు', 'పాట ఆపకు', 'నోట్‌ప్యాడ్ తెరవకు', 'వాల్యూమ్ పెంచొద్దు', 'వాల్యూమ్ తగ్గించకండి', 'ల్యాప్‌టాప్ లాక్ చేయకు', "don't pause",
    'do not mute', 'పాట ఆగలేదు', 'notepad తెరవద్దు', 'sleep చేయొద్దు'])
    assert.strictEqual(P(s), null, s);
  assert.deepStrictEqual(J('shutdown వద్దు'), { job: 'cancel_shutdown' }, 'the one place "వద్దు" is a job');
  assert.deepStrictEqual(J('restart ఆపు'), { job: 'cancel_shutdown' });
});

test('"20 శాతం పెంచు" is +20; "20 కి / శాతానికి / to 20" is = 20', () => {
  assert.deepStrictEqual(J('వాల్యూమ్ 20 శాతం పెంచు'), { job: 'volume', step: 20 });
  assert.deepStrictEqual(J('వాల్యూమ్‌ను 20 శాతానికి తగ్గించు'), { job: 'volume', to: 20 });
  assert.deepStrictEqual(J('వాల్యూమ్ 30 కి పెట్టు'), { job: 'volume', to: 30 });
  assert.deepStrictEqual(J('వాల్యూమ్ 30కి పెట్టు'), { job: 'volume', to: 30 });
  assert.deepStrictEqual(J('వాల్యూమ్ ఇరవైకి పెట్టు'), { job: 'volume', to: 20 });
  assert.deepStrictEqual(J('volume to 40'), { job: 'volume', to: 40 });
  assert.deepStrictEqual(J('volume 50'), { job: 'volume', to: 50 });
  assert.deepStrictEqual(J('volume up'), { job: 'volume', step: 10 });
  assert.deepStrictEqual(J('శబ్దం కొంచెం తగ్గించు'), { job: 'volume', step: -10 });
  assert.deepStrictEqual(J('volume twenty five'), { job: 'volume', to: 25 });
  assert.deepStrictEqual(J('వాల్యూమ్ ఇరవై ఐదు శాతానికి పెట్టు'), { job: 'volume', to: 25 });
  assert.deepStrictEqual(J('వెలుగు 50 కి పెట్టు'), { job: 'brightness', to: 50 });
  assert.deepStrictEqual(J('brightness 30 percent increase'), { job: 'brightness', step: 30 });
  assert.deepStrictEqual(J('మ్యూట్ తీసేయ్'), { job: 'volume', mute: false });
  assert.deepStrictEqual(J('unmute'), { job: 'volume', mute: false });
  assert.deepStrictEqual(J('వాల్యూమ్ ఎంత ఉంది'), { job: 'status' });
});

test('"ఇంకా పెంచు" right after a volume / brightness job', () => {
  const now = 1000000;
  assert.deepStrictEqual(J('ఇంకా పెంచు', { noun: 'vol', at: now - 30e3 }), { job: 'volume', step: 10 });
  assert.deepStrictEqual(J('ఇంకొంచెం తగ్గించు', { noun: 'bright', at: now - 30e3 }), { job: 'brightness', step: -20 });
  assert.strictEqual(P('ఇంకా పెంచు', { noun: 'vol', at: now - 5 * 60e3 }), null, 'too long ago: the brain decides');
  assert.strictEqual(P('ఇంకా పెంచు'), null);
});

test('songs, apps, sites, battery, time, lock, power', () => {
  assert.deepStrictEqual(J('ఇంకో పాట పెట్టు'), { job: 'media', key: 'next' });
  assert.deepStrictEqual(J('తర్వాతి పాట'), { job: 'media', key: 'next' });
  assert.deepStrictEqual(J('ముందు పాట పెట్టు'), { job: 'media', key: 'previous' });
  assert.deepStrictEqual(J('pause'), { job: 'media', key: 'pause' });
  assert.deepStrictEqual(J('పాట మళ్ళీ పెట్టు'), { job: 'media', key: 'play' });
  assert.deepStrictEqual(J('తెలుగు పాటలు పెట్టు'), { job: 'youtube', query: 'తెలుగు పాటలు' });
  assert.deepStrictEqual(J('play telugu songs on youtube'), { job: 'youtube', query: 'telugu songs' });
  assert.deepStrictEqual(J('యూట్యూబ్‌లో ఘంటసాల పాటలు పెట్టు'), { job: 'youtube', query: 'ఘంటసాల పాటలు' });
  assert.deepStrictEqual(J('యూట్యూబ్ ఆపు'), { job: 'media', key: 'pause' });
  assert.deepStrictEqual(J('యూట్యూబ్ ఓపెన్ చేయి'), { job: 'open_site', site: 'youtube' });
  assert.deepStrictEqual(J('జీమెయిల్ తెరువు'), { job: 'open_site', site: 'gmail' });
  assert.deepStrictEqual(J('క్రోమ్ మూసేయ్'), { job: 'close_app', name: 'chrome' });
  assert.deepStrictEqual(J('calculator open చేయి'), { job: 'open_app', name: 'calculator' });
  assert.deepStrictEqual(J('open vs code'), { job: 'open_app', name: 'vs code' });
  assert.deepStrictEqual(J('నోట్ ప్యాడ్ మూసేయ్'), { job: 'close_app', name: 'notepad' });
  assert.deepStrictEqual(J('బ్యాటరీ ఎంత ఉంది'), { job: 'status' });
  assert.deepStrictEqual(J('టైమ్ ఎంత'), { job: 'time' });
  assert.deepStrictEqual(J('ల్యాప్‌టాప్ లాక్ చేయి'), { job: 'lock' });
  assert.deepStrictEqual(J('ల్యాప్‌టాప్ sleep లో పెట్టు'), { job: 'sleep' });
  assert.deepStrictEqual(J('shutdown చేయి'), { job: 'shutdown' });
  assert.deepStrictEqual(J('రీస్టార్ట్ చేయి'), { job: 'restart' });
  assert.strictEqual(P('బ్యాంక్ యాప్ తెరువు'), null, 'unknown Telugu app names go to the brain (which refuses banking)');
});

test('the Settings list is there', () => {
  assert.ok(quick.LIST.length >= 12);
  for (const [k, v] of quick.LIST) assert.ok(k && v);
});
