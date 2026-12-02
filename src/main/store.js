'use strict';
// Settings (plain JSON) and secrets (locked with Windows' own lock through Electron safeStorage, async API).
// Secrets never go to the window, never to logs: the window only learns "a key is there: yes / no".
const fs = require('node:fs');
const path = require('node:path');

const PROVIDERS = ['openai', 'gemini', 'anthropic', 'venice', 'sarvam'];

const DEFAULTS = Object.freeze({
  brain: { provider: '', model: '' },
  ears: { provider: '', model: '', retry: false },   // retry: Telugu came back in Urdu / Arabic letters → send the same sound once more
  voice: { provider: '', model: '', voice: '' },
  wake: { on: true, level: 'normal' },   // level: easy | normal | strict
  city: '',
  speakTyped: false,                      // also speak answers to typed questions
  startWithWindows: false,
  startHidden: true,                      // when started with Windows, stay in the tray
  pc: { allowPhone: true, phonePower: false },   // phase 2: phone / watch may run laptop jobs; shutdown / restart from the phone only if he allows
  quick: { on: true },                    // ⚡ quick words: everyday laptop jobs without any AI
  studio: { workshop: '', pcb: '', lab: '', game: '' },   // 🎨 3.3C: each studio's AI, his pick ('' = the workshop's; both '' = not picked)
});

function clone(o) { return JSON.parse(JSON.stringify(o)); }

function merge(base, extra) {
  const out = clone(base);
  if (!extra || typeof extra !== 'object') return out;
  for (const k of Object.keys(base)) {
    if (!(k in extra)) continue;
    const b = base[k], e = extra[k];
    if (b && typeof b === 'object' && !Array.isArray(b)) {
      if (e && typeof e === 'object') for (const kk of Object.keys(b)) if (kk in e && typeof e[kk] === typeof b[kk]) out[k][kk] = e[kk];
    } else if (typeof e === typeof b) out[k] = e;
  }
  return out;
}

function writeAtomic(file, text) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = file + '.tmp';
  fs.writeFileSync(tmp, text, 'utf8');
  fs.renameSync(tmp, file);
}

function readJson(file, fallback) {
  try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return fallback; }
}

class Store {
  // crypt: { available(): Promise<bool>, encrypt(str): Promise<Buffer>, decrypt(Buffer): Promise<str> }
  constructor(dataDir, crypt) {
    this.dir = dataDir; this.crypt = crypt;
    this.settingsFile = path.join(dataDir, 'settings.json');
    this.keysFile = path.join(dataDir, 'keys.json');
    this.settings = merge(DEFAULTS, readJson(this.settingsFile, {}));
    this.queue = Promise.resolve();   // secret files are changed one at a time
  }
  get() { return clone(this.settings); }
  save(partial) {
    this.settings = merge(this.settings, partial);
    writeAtomic(this.settingsFile, JSON.stringify(this.settings, null, 2));
    return this.get();
  }
  // ---- secrets ----
  lockedRead(file) { return readJson(file, {}); }
  setSecret(file, name, value) {
    const run = this.queue.then(() => this.writeSecret(file, name, value));
    this.queue = run.catch(() => {});
    return run;
  }
  async writeSecret(file, name, value) {
    const all = this.lockedRead(file);
    if (value == null || value === '') delete all[name];
    else {
      if (!(await this.crypt.available())) throw new Error('Windows lock (safeStorage) is not available');
      all[name] = (await this.crypt.encrypt(String(value))).toString('base64');
    }
    writeAtomic(file, JSON.stringify(all));
  }
  async getSecret(file, name) {
    const all = this.lockedRead(file);
    if (!all[name]) return '';
    try { return await this.crypt.decrypt(Buffer.from(all[name], 'base64')); } catch { return ''; }
  }
  async setKey(provider, key) {
    if (!PROVIDERS.includes(provider)) throw new Error('unknown provider');
    const k = String(key || '').trim();
    if (k && (k.length < 8 || /\s/.test(k))) throw new Error('key looks wrong');
    await this.setSecret(this.keysFile, provider, k);
  }
  key(provider) { return this.getSecret(this.keysFile, provider); }
  keysHave() {
    const all = this.lockedRead(this.keysFile);
    const out = {};
    for (const p of PROVIDERS) out[p] = !!all[p];
    return out;
  }
}

module.exports = { Store, DEFAULTS, PROVIDERS, merge, readJson, writeAtomic };
