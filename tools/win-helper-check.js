'use strict';
// CI only (windows-latest): starts the real build/ps/helper.ps1 and checks the C# part compiles and the
// JSON-lines loop answers. Things a server has no hardware for (sound, battery, brightness) may fail: printed only.
const path = require('node:path');
const { WinHelper } = require('../src/main/winhelper');
const log = { info: (m) => console.log('  ' + m), warn: (m) => console.log('  WARN ' + m) };
(async () => {
  const h = new WinHelper({ script: path.join(__dirname, '..', 'build', 'ps', 'helper.ps1'), log });
  const must = async (cmd, args) => { const r = await h.call(cmd, args, 30e3); console.log(`OK  ${cmd}: ${JSON.stringify(r).slice(0, 160)}`); return r; };
  const may = async (cmd, args) => { try { const r = await h.call(cmd, args, 30e3); console.log(`ok  ${cmd}: ${JSON.stringify(r).slice(0, 160)}`); } catch (e) { console.log(`--  ${cmd}: ${e.message}`); } };
  try {
    await must('ping');
    await must('windows');
    await must('front');
    await may('apps');
    await may('volume_get');
    await may('battery');
    await may('brightness_get');
    let bad = false;
    try { await h.call('nope', {}, 10e3); bad = true; } catch (e) { console.log(`OK  unknown command refused: ${e.message}`); }
    if (bad) throw new Error('unknown command was accepted');
    h.stop();
    console.log('helper check: ALL OK');
    process.exit(0);
  } catch (e) {
    console.error('helper check FAILED: ' + e.message);
    h.stop();
    process.exit(1);
  }
})();
