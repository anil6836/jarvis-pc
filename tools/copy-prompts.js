'use strict';
// 🎨 3.3C: copies the phone studios' AI briefs (the system prompts) into src/main/studioprompts.json, so the laptop asks the
// AI exactly what the phone asks — word for word, never rewritten here. Run it again whenever the phone's briefs change:
//   node tools/copy-prompts.js /path/to/jarvis-android
// It reads `static final String NAME = String.join("\n", "…", "…");` constants (string literals only) from the phone's Java.
const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

const WANT = {
  pcb: ['Pcb.java', ['SYSTEM', 'HELP_SYSTEM', 'PINS_SYSTEM', 'SOLDER_SYSTEM', 'REVIEW_SYSTEM', 'SCAN_EXTRA']],
  lab: ['CircuitLab.java', ['SYSTEM', 'SLD_FORMAT', 'SLD_LINKS']],
  workshop: ['Workshop.java', ['SYSTEM']],   // (3.3C C2: the 3D workshop)
  game: ['GameStudio.java', ['SYSTEM']],     // (3.3C C3: the game studio)
};

/** One Java string literal's text (\" \\ \n \t \' \uXXXX). */
function unescape(lit) {
  let out = '';
  for (let i = 0; i < lit.length; i++) {
    const c = lit[i];
    if (c !== '\\') { out += c; continue; }
    const n = lit[++i];
    if (n === 'n') out += '\n'; else if (n === 't') out += '\t'; else if (n === 'r') out += '\r';
    else if (n === 'u') { out += String.fromCharCode(parseInt(lit.slice(i + 1, i + 5), 16)); i += 4; }
    else if (n === '"' || n === '\\' || n === '\'') out += n;
    else throw new Error('unknown escape \\' + n);
  }
  return out;
}

/** The value of `static final String NAME = String.join("\n", …);` in this Java source. */
function constant(src, name) {
  const head = new RegExp('static final String ' + name + ' = String\\.join\\("\\\\n",');
  const m = head.exec(src);
  if (!m) throw new Error(name + ': not found (or not a String.join of literals)');
  const parts = [];
  let cur = null, i = m.index + m[0].length;
  for (; i < src.length; i++) {
    const c = src[i];
    if (/\s/.test(c) || c === '+') continue;
    if (c === '"') {
      let j = i + 1, lit = '';
      for (; src[j] !== '"'; j++) { if (src[j] === '\\') { lit += src[j] + src[j + 1]; j++; } else lit += src[j]; }
      cur = (cur || '') + unescape(lit);
      i = j;
    } else if (c === ',') { if (cur === null) throw new Error(name + ': empty element'); parts.push(cur); cur = null; }
    else if (c === ')') { if (cur !== null) parts.push(cur); break; }
    else if (c === '/' && src[i + 1] === '/') { while (src[i] !== '\n') i++; }
    else throw new Error(`${name}: not a plain literal near "${src.slice(i, i + 30)}"`);
  }
  return parts.join('\n');
}

function main() {
  const phone = process.argv[2];
  if (!phone) { console.error('usage: node tools/copy-prompts.js <jarvis-android folder>'); process.exit(2); }
  const dir = path.join(phone, 'app', 'src', 'main', 'java', 'com', 'anil', 'jarvis');
  const out = {};
  for (const [k, [file, names]] of Object.entries(WANT)) {
    const src = fs.readFileSync(path.join(dir, file), 'utf8');
    out[k] = {};
    for (const n of names) out[k][n] = constant(src, n);
  }
  let commit = '?';
  try { commit = execFileSync('git', ['-C', phone, 'rev-parse', '--short', 'HEAD'], { encoding: 'utf8' }).trim(); } catch { /* */ }
  out.source = `anil6836/jarvis-android ${commit} (Pcb.java, CircuitLab.java, Workshop.java, GameStudio.java), copied by tools/copy-prompts.js — do not edit here`;
  fs.writeFileSync(path.join(__dirname, '..', 'src', 'main', 'studioprompts.json'), JSON.stringify(out, null, 1) + '\n');
  console.log('copied', Object.entries(out).filter(([k]) => k !== 'source').map(([k, v]) => `${k}: ${Object.keys(v).length}`).join(', '), 'from', commit);
}

if (require.main === module) main();
module.exports = { constant, unescape };
