'use strict';
// Jarvis PC <-> phone lock (end-to-end). Pure Node crypto, no Electron.
// Same style as the plant board's lock, with its own labels so the two never mix:
//   K      = 32 random bytes made on the PC, shown only inside the pairing QR
//   kEnc   = SHA256(K | "pc-enc")[0..16)          AES-128-CBC, PKCS7
//   kMac   = SHA256(K | "pc-mac")                 HMAC-SHA256, tag = first 16 bytes
//   tag    = HMAC(kMac, dir | IV | CT)[0..16)     dir = 'c' (to the PC) / 'p' (to the phone)
//   wire   = base64( IV(16) | CT | tag(16) )      standard base64 with padding
//   topics = "jc" + hex(SHA256(K | "to-pc"))[0..30)   and   "jc" + hex(SHA256(K | "to-phone"))[0..30)
// Plain text inside = UTF-8 JSON {"v":1,"id":"<16 hex>","t":<unix s>,"k":"<kind>", ...}.

const crypto = require('node:crypto');

const DIR_TO_PC = 0x63;    // 'c'
const DIR_TO_PHONE = 0x70; // 'p'
const MAX_SKEW_S = 300;

function sha256(...parts) {
  const h = crypto.createHash('sha256');
  for (const p of parts) h.update(typeof p === 'string' ? Buffer.from(p, 'utf8') : p);
  return h.digest();
}

function derive(K) {
  if (!Buffer.isBuffer(K) || K.length !== 32) throw new Error('link key must be 32 bytes');
  return {
    enc: sha256(K, 'pc-enc').subarray(0, 16),
    mac: sha256(K, 'pc-mac'),
    topicToPc: 'jc' + sha256(K, 'to-pc').toString('hex').slice(0, 30),
    topicToPhone: 'jc' + sha256(K, 'to-phone').toString('hex').slice(0, 30),
  };
}

function tagOf(keys, dir, iv, ct) {
  return crypto.createHmac('sha256', keys.mac)
    .update(Buffer.from([dir])).update(iv).update(ct)
    .digest().subarray(0, 16);
}

// obj -> wire string. iv may be given only by tests.
function seal(keys, dir, obj, iv) {
  const IV = iv || crypto.randomBytes(16);
  const pt = Buffer.from(typeof obj === 'string' ? obj : JSON.stringify(obj), 'utf8');
  const c = crypto.createCipheriv('aes-128-cbc', keys.enc, IV);
  const ct = Buffer.concat([c.update(pt), c.final()]);
  return Buffer.concat([IV, ct, tagOf(keys, dir, IV, ct)]).toString('base64');
}

// wire string -> obj, or null when it is not ours / tampered / broken.
function open(keys, dir, wire) {
  let raw;
  try { raw = Buffer.from(String(wire || '').trim(), 'base64'); } catch { return null; }
  if (raw.length < 48 || (raw.length - 32) % 16 !== 0) return null;
  const iv = raw.subarray(0, 16);
  const ct = raw.subarray(16, raw.length - 16);
  const tag = raw.subarray(raw.length - 16);
  const want = tagOf(keys, dir, iv, ct);
  if (!crypto.timingSafeEqual(tag, want)) return null;
  try {
    const d = crypto.createDecipheriv('aes-128-cbc', keys.enc, iv);
    const pt = Buffer.concat([d.update(ct), d.final()]).toString('utf8');
    const obj = JSON.parse(pt);
    return obj && typeof obj === 'object' ? obj : null;
  } catch { return null; }
}

function newId() { return crypto.randomBytes(8).toString('hex'); }
function newKey() { return crypto.randomBytes(32); }

function b64url(buf) { return Buffer.from(buf).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); }
function fromB64url(s) {
  const t = String(s).replace(/-/g, '+').replace(/_/g, '/');
  return Buffer.from(t + '='.repeat((4 - (t.length % 4)) % 4), 'base64');
}

// QR text: jarvispc:1:<K base64url, 43 chars>:<PC name, URI-encoded>
function qrText(K, pcName) {
  return 'jarvispc:1:' + b64url(K) + ':' + encodeURIComponent(String(pcName || 'PC').slice(0, 40));
}
function parseQr(text) {
  const m = /^jarvispc:1:([A-Za-z0-9_-]{43}):(.*)$/.exec(String(text || '').trim());
  if (!m) return null;
  const K = fromB64url(m[1]);
  if (K.length !== 32) return null;
  let name = '';
  try { name = decodeURIComponent(m[2]); } catch { return null; }
  return { K, name };
}

// Replay / age check. seen = Set-like with add/has; ntfyTime = the relay's own "time" (unix s).
function fresh(obj, ntfyTime, nowS, seen) {
  if (!obj || obj.v !== 1 || typeof obj.id !== 'string' || !/^[0-9a-f]{16}$/.test(obj.id)) return 'bad';
  if (typeof obj.k !== 'string' || !obj.k) return 'bad';
  if (typeof obj.t !== 'number' || !isFinite(obj.t)) return 'bad';
  if (Math.abs(obj.t - ntfyTime) > MAX_SKEW_S) return 'old';
  if (Math.abs(nowS - obj.t) > MAX_SKEW_S) return 'old';
  if (seen.has(obj.id)) return 'again';
  seen.add(obj.id);
  return 'ok';
}

// Small bounded set for message ids.
class IdCache {
  constructor(max = 200) { this.max = max; this.list = []; this.set = new Set(); }
  has(id) { return this.set.has(id); }
  add(id) {
    if (this.set.has(id)) return;
    this.set.add(id); this.list.push(id);
    while (this.list.length > this.max) this.set.delete(this.list.shift());
  }
}

module.exports = {
  DIR_TO_PC, DIR_TO_PHONE, MAX_SKEW_S,
  derive, seal, open, newId, newKey, qrText, parseQr, fresh, IdCache, b64url, fromB64url,
};
