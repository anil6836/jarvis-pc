'use strict';
// "Ask first" for sleep / shutdown / restart. The brain may only go ahead when ANIL said yes in a later
// message than the question (the same place: window or phone), within 2 minutes. A model that sets
// confirmed=true by itself gets the question back instead.

// A yes is a SHORT reply made only of yes-words (and a few harmless words around them), e.g. "అవును",
// "సరే చేయి", "ok Jarvis", "yes, shutdown". A normal command like "notepad ఓపెన్ చేయి" is NOT a yes.
const YES = new Set(['అవును', 'ఔను', 'అవునవును', 'సరే', 'సర్లే', 'కానివ్వు', 'తప్పకుండా', 'హా', 'హాఁ', 'ok', 'okay', 'okk', 'yes', 'yeah', 'yep', 'sure', 'avunu', 'sare']);
const AROUND = new Set(['jarvis', 'జార్విస్', 'anil', 'please', 'ప్లీజ్', 'చేయి', 'చెయ్', 'చేసెయ్', 'చేసేయ్', 'చేసేయి', 'go', 'ahead', 'do', 'it',
  'ఆపేయ్', 'ఆపేయి', 'ఆపెయ్', 'పెట్టు', 'పెట్టేయ్', 'shutdown', 'restart', 'sleep', 'ల్యాప్‌టాప్', 'లాప్‌టాప్', 'laptop', 'ఇప్పుడే', 'now']);
function isYes(t) {
  const s = String(t || '').toLowerCase().replace(/[.,!?।"'“”‘’()\-]+/g, ' ').trim();
  if (!s) return false;
  const words = s.split(/\s+/);
  if (words.length > 5) return false;
  if (words.some((w) => ['వద్దు', 'కాదు', 'ఆగు', 'రద్దు', 'no', 'not', 'dont', "don't", 'cancel', 'stop'].includes(w))) return false;
  return words.some((w) => YES.has(w)) && words.every((w) => YES.has(w) || AROUND.has(w));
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
  // The window's ✅ / ❌ buttons.
  answer(id) {
    const p = this.pending;
    if (!p || p.id !== id || this.now() - p.at > 120e3) return null;
    this.pending = null;
    return p.action;
  }
}

module.exports = { isYes, Gate };
