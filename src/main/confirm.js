'use strict';
// "Ask first" for sleep / shutdown / restart. The brain may only go ahead when ANIL said yes in a later
// message than the question (the same place: window or phone), within 2 minutes. A model that sets
// confirmed=true by itself gets the question back instead.

function isYes(t) {
  const s = String(t || '').toLowerCase();
  if (/వద్దు|కాదు|ఆగు|రద్దు|\bno\b|\bnot\b|don'?t|cancel/.test(s)) return false;
  return /అవును|ఔను|సరే|చేయి|చెయ్|కానివ్వు|హా|ఆపేయ్|ఆపేయి|పెట్టు|\bok\b|okay|\byes\b|yeah|\byep\b|\bsure\b|go ahead/.test(s);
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
