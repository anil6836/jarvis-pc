'use strict';
// "Ask first" for sleep / shutdown / restart. The brain may only go ahead when ANIL said yes in a later
// message than the question (the same place: window or phone), within 2 minutes. A model that sets
// confirmed=true by itself gets the question back instead.

// A yes is a SHORT reply made only of yes-words (and a few harmless words around them), e.g. "అవును",
// "సరే చేయి", "ok Jarvis", "yes, shutdown". A normal command like "notepad ఓపెన్ చేయి" is NOT a yes.
const YES = new Set(['అవును', 'ఔను', 'అవునవును', 'సరే', 'సర్లే', 'కానివ్వు', 'తప్పకుండా', 'హా', 'హాఁ', 'ok', 'okay', 'okk', 'yes', 'yeah', 'yep', 'sure', 'avunu', 'sare']);
const AROUND = new Set(['jarvis', 'జార్విస్', 'anil', 'please', 'ప్లీజ్', 'చేయి', 'చెయ్', 'చేసెయ్', 'చేసేయ్', 'చేసేయి', 'చేయండి', 'go', 'ahead', 'do', 'it',
  'ఆపేయ్', 'ఆపేయి', 'ఆపెయ్', 'పెట్టు', 'పెట్టేయ్', 'పెట్టండి', 'shutdown', 'restart', 'sleep', 'స్లీప్', 'షట్డౌన్', 'రీస్టార్ట్', 'లో', 'ల్యాప్టాప్', 'లాప్టాప్',
  'ల్యాప్టాప్ని', 'లాప్టాప్ని', 'laptop', 'ఇప్పుడే', 'now', 'సర్', 'sir']);
const NO_WORDS = ['వద్దు', 'వద్దులే', 'కాదు', 'ఆగు', 'రద్దు', 'no', 'not', 'dont', "don't", 'cancel', 'stop', 'నో', 'vaddu'];
const words = (t) => String(t || '').toLowerCase().replace(/[\u200b-\u200d\ufeff]/g, '').replace(/[.,!?।"'“”‘’()\-]+/g, ' ').trim().split(/\s+/).filter(Boolean);
function isYes(t) {
  const w = words(t);
  if (!w.length || w.length > 7) return false;
  if (w.some((x) => NO_WORDS.includes(x) || /ొద్దు$|వద్దు$/.test(x))) return false;
  return w.some((x) => YES.has(x)) && w.every((x) => YES.has(x) || AROUND.has(x));
}
// A short "no" to a waiting question: "వద్దు", "no", "వద్దులే Jarvis", "cancel".
function isNo(t) {
  const w = words(t);
  if (!w.length || w.length > 4) return false;
  return w.some((x) => NO_WORDS.includes(x) || /ొద్దు$/.test(x)) && w.every((x) => NO_WORDS.includes(x) || /ొద్దు$/.test(x) || AROUND.has(x));
}

class Gate {
  constructor(now) { this.now = now || (() => Date.now()); this.pending = null; }
  // Called with the brain's request. Returns 'go' (do it now) or the pending question record.
  request(action, confirmed, turn, source, text) {
    const p = this.pending;
    if (confirmed === true && p && p.action === action && p.source === source && p.turn < turn && this.now() - p.at < 120e3 && isYes(text)) {
      this.pending = null;
      return 'go';
    }
    this.pending = { id: this.now() + Math.floor(Math.random() * 1000), action, turn, source, at: this.now() };
    return this.pending;
  }
  // His plain "అవును" / "వద్దు" in a later message from the same place (window or phone), within 2 minutes.
  // Returns { action, yes } or null. No brain is needed for this.
  reply(source, turn, text) {
    const p = this.pending;
    if (!p || p.source !== source || p.turn >= turn || this.now() - p.at > 120e3) return null;
    if (isYes(text)) { this.pending = null; return { action: p.action, yes: true, id: p.id }; }
    if (isNo(text)) { this.pending = null; return { action: p.action, yes: false, id: p.id }; }
    return null;
  }
  // The window's ✅ / ❌ buttons.
  answer(id) {
    const p = this.pending;
    if (!p || p.id !== id || this.now() - p.at > 120e3) return null;
    this.pending = null;
    return p.action;
  }
}

module.exports = { isYes, isNo, Gate };
