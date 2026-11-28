'use strict';
// Day log files in <data>\logs. Keys / tokens are cut out before anything is written.
const fs = require('node:fs');
const path = require('node:path');

const KEEP_DAYS = 14;

const PATTERNS = [
  /sk[-_][A-Za-z0-9_\-]{12,}/g,             // OpenAI / Anthropic (sk-) and Sarvam (sk_) style keys
  /AIza[0-9A-Za-z_\-]{20,}/g,                // Google keys
  /\b(api[-_ ]?key|key|token|password|secret|authorization|x-api-key|api-subscription-key)\b(\s*[:=]\s*)("?)[^\s",}]+/gi,
  /\bBearer\s+[A-Za-z0-9._\-]{8,}/gi,
  /jarvispc:1:[A-Za-z0-9_-]{20,}[^\s]*/g,    // the pairing QR text (holds the link key)
];

function redact(text) {
  let s = String(text);
  s = s.replace(PATTERNS[0], 'sk•••');
  s = s.replace(PATTERNS[1], 'AIza•••');
  s = s.replace(PATTERNS[2], (_, name, sep, q) => `${name}${sep}${q}•••`);
  s = s.replace(PATTERNS[3], 'Bearer •••');
  s = s.replace(PATTERNS[4], 'jarvispc:1:•••');
  if (s.length > 2000) s = s.slice(0, 2000) + ' …(cut)';
  return s;
}

function pad(n, w = 2) { return String(n).padStart(w, '0'); }

class Log {
  constructor(dir, now = () => new Date()) {
    this.dir = dir; this.now = now; this.mirror = null;
    try { fs.mkdirSync(dir, { recursive: true }); } catch { /* shown on first write */ }
    this.prune();
  }
  file(d = this.now()) { return path.join(this.dir, `jarvis-${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}.log`); }
  write(level, ...parts) {
    const d = this.now();
    const msg = parts.map((p) => (p instanceof Error ? (p.stack || p.message) : typeof p === 'string' ? p : safeJson(p))).join(' ');
    const line = `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}.${pad(d.getMilliseconds(), 3)} [${level}] ${redact(msg)}\n`;
    try { fs.appendFileSync(this.file(d), line, 'utf8'); } catch { /* disk issue: nothing else to do */ }
    if (this.mirror) this.mirror(line);
  }
  info(...p) { this.write('info', ...p); }
  warn(...p) { this.write('warn', ...p); }
  error(...p) { this.write('ERROR', ...p); }
  prune() {
    try {
      const cut = this.now().getTime() - KEEP_DAYS * 86400e3;
      for (const f of fs.readdirSync(this.dir)) {
        if (!/^jarvis-\d{4}-\d{2}-\d{2}\.log$/.test(f)) continue;
        const p = path.join(this.dir, f);
        if (fs.statSync(p).mtimeMs < cut) fs.unlinkSync(p);
      }
    } catch { /* folder missing: fine */ }
  }
}

function safeJson(v) { try { return JSON.stringify(v); } catch { return String(v); } }

module.exports = { Log, redact };
