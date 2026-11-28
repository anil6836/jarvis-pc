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
  if (P.basename(exeDir).toLowerCase() === 'app') return P.join(P.dirname(exeDir), 'data');
  return P.join(appDataDir, 'Jarvis PC');
}

module.exports = { dataDirFor };
