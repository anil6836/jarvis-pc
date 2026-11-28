// Small pure helpers for sound: WAV making and "has he finished speaking?" (also used by desk tests).
(function (root) {
  'use strict';

  // Float32 chunks (−1..1) -> 16-bit mono WAV bytes.
  function wav(chunks, rate) {
    let n = 0; for (const c of chunks) n += c.length;
    const buf = new ArrayBuffer(44 + n * 2);
    const v = new DataView(buf);
    const w = (o, s) => { for (let i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i)); };
    w(0, 'RIFF'); v.setUint32(4, 36 + n * 2, true); w(8, 'WAVE');
    w(12, 'fmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
    v.setUint32(24, rate, true); v.setUint32(28, rate * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true);
    w(36, 'data'); v.setUint32(40, n * 2, true);
    let o = 44;
    for (const c of chunks) for (let i = 0; i < c.length; i++) { const s = Math.max(-1, Math.min(1, c[i])); v.setInt16(o, s < 0 ? s * 0x8000 : s * 0x7fff, true); o += 2; }
    return new Uint8Array(buf);
  }

  function rms(a) { let s = 0; for (let i = 0; i < a.length; i++) s += a[i] * a[i]; return Math.sqrt(s / (a.length || 1)); }

  // Decides when his question has ended. Feed it the loudness of each chunk and the chunk length in ms.
  // Results: 'wait' (no speech yet), 'talk' (speaking), 'end' (stopped talking), 'none' (said nothing), 'max' (too long).
  class EndOfSpeech {
    constructor(o) {
      o = o || {};
      this.floor = o.floor || 0.004;          // room noise estimate
      this.minTalkMs = o.minTalkMs || 240;    // this much loud sound = he started talking
      this.endQuietMs = o.endQuietMs || 1100; // this much quiet after talking = finished
      this.noneMs = o.noneMs || 7000;         // no talk at all in this time = nothing said
      this.maxMs = o.maxMs || 15000;
      this.t = 0; this.loud = 0; this.quiet = 0; this.talking = false;
    }
    threshold() { return Math.max(0.012, this.floor * 3.2); }
    push(level, ms) {
      this.t += ms;
      const loud = level > this.threshold();
      if (!this.talking) {
        if (loud) { this.loud += ms; if (this.loud >= this.minTalkMs) { this.talking = true; this.quiet = 0; } }
        else { this.loud = Math.max(0, this.loud - ms); this.floor = this.floor * 0.9 + level * 0.1; }
        if (this.t >= this.noneMs && !this.talking) return 'none';
      } else {
        this.quiet = loud ? 0 : this.quiet + ms;
        if (this.quiet >= this.endQuietMs) return 'end';
      }
      if (this.t >= this.maxMs) return this.talking ? 'max' : 'none';
      return this.talking ? 'talk' : 'wait';
    }
  }

  const api = { wav, rms, EndOfSpeech };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Sound = api;
})(typeof self !== 'undefined' ? self : this);
