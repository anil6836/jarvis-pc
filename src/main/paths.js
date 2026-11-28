'use strict';
// Where Jarvis PC keeps its things.
// Installed by Jarvis-PC-Setup.exe into  D:\Jarvis-App\Jarvis-PC\app\Jarvis PC.exe
//   -> data (settings, locked keys, logs, Chromium storage) in  D:\Jarvis-App\Jarvis-PC\data
// The data folder sits NEXT TO the app folder, so installing a new version never touches it.
// Anywhere else (a test run): the normal Windows place for app data.
const path = require('node:path');

function dataDirFor(exePath, platform, appDataDir) {
  const P = platform === 'win32' ? path.win32 : path.posix;
  const exeDir = P.dirname(exePath);
  const name = P.basename(exeDir).toLowerCase();
  if (name === 'app') return P.join(P.dirname(exeDir), 'data');
  // safety: if an installer ever put it one level deeper (...\app\Jarvis PC\), keep the same data folder
  if (name === 'jarvis pc' && P.basename(P.dirname(exeDir)).toLowerCase() === 'app') return P.join(P.dirname(P.dirname(exeDir)), 'data');
  return P.join(appDataDir, 'Jarvis PC');
}

module.exports = { dataDirFor };
