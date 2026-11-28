'use strict';
// Talks to build/ps/helper.ps1 (one long-running Windows PowerShell): one JSON line in, one JSON line out.
// Started on first use; started again if it stops. On other systems every call fails honestly.
const { spawn } = require('node:child_process');
const readline = require('node:readline');

class WinHelper {
  // opts: { script, log, platform, spawnFn }
  constructor(opts) {
    this.o = opts; this.p = null; this.ready = null; this.seq = 0; this.wait = new Map();
  }

  start() {
    if (this.ready) return this.ready;
    if ((this.o.platform || process.platform) !== 'win32') return Promise.reject(new Error('not_windows'));
    const sp = this.o.spawnFn || spawn;
    this.ready = new Promise((resolve, reject) => {
      let p;
      try {
        p = sp('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', this.o.script], { windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'] });
      } catch (e) { this.ready = null; reject(e); return; }
      this.p = p;
      const startTimer = setTimeout(() => { this.o.log.warn('helper: no "ready" in 20 s'); try { p.kill(); } catch { /* */ } }, 20e3);
      const rl = readline.createInterface({ input: p.stdout });
      rl.on('line', (line) => {
        let m; try { m = JSON.parse(line.replace(/^﻿/, '')); } catch { return; }
        if (m.id === 0 && m.ok) { clearTimeout(startTimer); this.o.log.info('helper: ready'); resolve(); return; }
        const w = this.wait.get(m.id);
        if (!w) return;
        this.wait.delete(m.id); if (w.t) clearTimeout(w.t);
        if (m.ok) w.res(m.data || {}); else w.rej(new Error(m.error || 'failed'));
      });
      let errText = '';
      p.stderr.on('data', (d) => { errText = (errText + d.toString()).slice(-600); });
      p.on('exit', (code) => {
        clearTimeout(startTimer);
        this.o.log.warn(`helper: stopped (code ${code})${errText ? ' ' + errText.replace(/\s+/g, ' ').slice(0, 300) : ''}`);
        for (const [, w] of this.wait) { if (w.t) clearTimeout(w.t); w.rej(new Error('helper stopped')); }
        this.wait.clear(); this.p = null; this.ready = null;
        reject(new Error('helper stopped'));
      });
      p.on('error', (e) => {   // e.g. powershell.exe not found: "exit" may never come, so settle here
        clearTimeout(startTimer);
        this.o.log.warn('helper: ' + e.message);
        for (const [, w] of this.wait) { if (w.t) clearTimeout(w.t); w.rej(e); }
        this.wait.clear(); this.p = null; this.ready = null;
        reject(e);
      });
      if (p.stdin && p.stdin.on) p.stdin.on('error', (e) => this.o.log.warn('helper stdin: ' + e.message));
    });
    return this.ready;
  }

  // The time limit covers starting the helper too (first call: PowerShell + C# compile, a few seconds).
  async call(cmd, args, ms) {
    const limit = (ms || 10e3) + (this.ready ? 0 : 25e3);
    let timer;
    const timeout = new Promise((_, rej) => { timer = setTimeout(() => rej(new Error(`${cmd}: no answer`)), limit); });
    timeout.catch(() => {});
    try {
      await Promise.race([this.start(), timeout]);
      const id = ++this.seq;
      const answer = new Promise((res, rej) => {
        this.wait.set(id, { res, rej, t: null });
        try { this.p.stdin.write(JSON.stringify({ id, cmd, args: args || {} }) + '\n'); }
        catch (e) { this.wait.delete(id); rej(e); }
      });
      answer.catch(() => {});   // if the time limit wins, a later "helper stopped" must not become an unhandled error
      return await Promise.race([answer, timeout]).finally(() => this.wait.delete(id));
    } finally { clearTimeout(timer); }
  }

  stop() { if (this.p) { try { this.p.stdin.end(); this.p.kill(); } catch { /* */ } } }
}

module.exports = { WinHelper };
