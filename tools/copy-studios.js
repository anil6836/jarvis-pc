'use strict';
// 🗂️ Phase 3.2: copies the phone studios' own pages (jarvis-android app/src/main/assets) into src/studios, so the laptop
// opens what he made on the phone with the very same code, big. Run it again whenever the phone's studio pages change:
//   node tools/copy-studios.js /path/to/jarvis-android
// Only the files each phone screen itself serves are copied (the same lists as WorkshopActivity / GameStudioActivity /
// CircuitLabActivity / PcbActivity). One change only: the sealed stages' Content-Security-Policy names the phone's asset
// address (https://appassets.androidplatform.net); on the laptop the same files come from jstudio://<folder>.
const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { FILES } = require('../src/main/studio');

const src = process.argv[2];
if (!src) { console.error('usage: node tools/copy-studios.js <jarvis-android folder>'); process.exit(2); }
const assets = path.join(src, 'app', 'src', 'main', 'assets');
const out = path.join(__dirname, '..', 'src', 'studios');
const PHONE = 'https://appassets.androidplatform.net';

let n = 0;
for (const [folder, names] of Object.entries(FILES)) {
  if (folder === 'host') continue;   // (the laptop's own viewer page, written here, not copied)
  fs.mkdirSync(path.join(out, folder), { recursive: true });
  for (const name of names) {
    let body = fs.readFileSync(path.join(assets, folder, name));
    if (name === 'stage.html') {
      const t = body.toString('utf8');
      if (!t.includes(PHONE)) throw new Error(`${folder}/stage.html: the phone address is not in its CSP any more — check the copy`);
      body = Buffer.from(t.split(PHONE).join(`jstudio://${folder}`), 'utf8');
    }
    fs.writeFileSync(path.join(out, folder, name), body);
    n++;
  }
}
// 🏆 3.3A: the hand-made 3D showpieces (₹0), opened read-only on the laptop (read by Jarvis PC itself, never served to a page)
const spFrom = path.join(assets, 'workshop', 'showpieces'), spTo = path.join(out, 'showpieces');
fs.mkdirSync(spTo, { recursive: true });
for (const f of fs.readdirSync(spFrom).filter((n) => /^[a-z0-9_-]{1,40}\.json$/.test(n))) { fs.copyFileSync(path.join(spFrom, f), path.join(spTo, f)); n++; }
let commit = '?';
try { commit = execFileSync('git', ['-C', src, 'rev-parse', '--short', 'HEAD'], { encoding: 'utf8' }).trim(); } catch { /* */ }
fs.writeFileSync(path.join(out, 'SOURCE.txt'),
  `These studio pages are copies of anil6836/jarvis-android app/src/main/assets (commit ${commit}),\n` +
  'made by tools/copy-studios.js. Do not edit them here: change them on the phone side and copy again.\n' +
  'Only change: in workshop/stage.html and games/stage.html the CSP names jstudio://<folder> instead of the phone address.\n' +
  'showpieces/: the hand-made 3D showpieces (workshop/showpieces on the phone), read by Jarvis PC itself.\n' +
  'three.js (workshop/three.module.min.js, OrbitControls.js, RoundedBoxGeometry.js): MIT licence, see workshop/THREE-LICENSE.txt.\n');
console.log(`copied ${n} files from ${commit}`);
