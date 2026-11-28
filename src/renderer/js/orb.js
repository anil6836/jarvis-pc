// Our own Jarvis orb for the PC: rings, ticks and a glowing core. Cyan family only.
(function () {
  'use strict';
  const COLORS = {
    idle: ['#49d9ff', '#2ff3d0'],
    listen: ['#5ef7ff', '#7dffcf'],
    think: ['#6aa8ff', '#49d9ff'],
    speak: ['#49d9ff', '#b6f4ff'],
    error: ['#ffb84d', '#ffd79a'],
    off: ['#3c6378', '#5a8096'],
  };

  function Orb(canvas) {
    this.c = canvas; this.g = canvas.getContext('2d');
    this.state = 'idle'; this.level = 0; this.target = 0; this.t = 0;
    this.dots = Array.from({ length: 70 }, () => ({ a: Math.random() * Math.PI * 2, r: 0.55 + Math.random() * 0.4, s: 0.0015 + Math.random() * 0.004, z: Math.random() }));
    this.resize(); window.addEventListener('resize', () => this.resize());
    const loop = () => { this.draw(); requestAnimationFrame(loop); };
    requestAnimationFrame(loop);
  }
  Orb.prototype.resize = function () {
    const r = this.c.getBoundingClientRect(); const d = window.devicePixelRatio || 1;
    this.c.width = Math.max(10, r.width * d); this.c.height = Math.max(10, r.height * d);
  };
  Orb.prototype.set = function (state) { this.state = COLORS[state] ? state : 'idle'; };
  Orb.prototype.setLevel = function (v) { this.target = Math.max(0, Math.min(1, v)); };

  Orb.prototype.draw = function () {
    const g = this.g, W = this.c.width, H = this.c.height, cx = W / 2, cy = H / 2;
    const R = Math.min(W, H) * 0.42;
    const [a, b] = COLORS[this.state];
    const speed = { idle: 1, listen: 2.2, think: 3.4, speak: 1.8, error: 0.6, off: 0.3 }[this.state];
    this.t += 0.016 * speed;
    this.level += (this.target - this.level) * 0.25;
    const pulse = this.state === 'idle' ? 0.04 * Math.sin(this.t * 1.3) : this.state === 'think' ? 0.06 * Math.sin(this.t * 4) : 0;
    const lv = this.level + pulse;
    g.clearRect(0, 0, W, H);

    // glow
    const glow = g.createRadialGradient(cx, cy, R * 0.05, cx, cy, R * 1.25);
    glow.addColorStop(0, hexA(b, 0.22 + lv * 0.35)); glow.addColorStop(0.45, hexA(a, 0.08 + lv * 0.12)); glow.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = glow; g.beginPath(); g.arc(cx, cy, R * 1.25, 0, Math.PI * 2); g.fill();

    // outer tick ring
    g.save(); g.translate(cx, cy); g.rotate(this.t * 0.12);
    for (let i = 0; i < 120; i++) {
      const ang = (i / 120) * Math.PI * 2, long = i % 10 === 0;
      g.strokeStyle = hexA(a, long ? 0.8 : 0.32); g.lineWidth = long ? 2.2 : 1;
      g.beginPath(); g.moveTo(Math.cos(ang) * R * 0.98, Math.sin(ang) * R * 0.98);
      g.lineTo(Math.cos(ang) * R * (long ? 0.9 : 0.94), Math.sin(ang) * R * (long ? 0.9 : 0.94)); g.stroke();
    }
    g.restore();

    // segmented arcs
    const arcs = [[0.82, 6, 0.55, 3.5], [0.7, 4, -0.8, 5], [0.6, 9, 1.2, 2]];
    for (const [rr, n, sp, w] of arcs) {
      g.save(); g.translate(cx, cy); g.rotate(this.t * sp);
      g.strokeStyle = hexA(rr > 0.75 ? a : b, 0.75); g.lineWidth = w * (W / 700) + 1; g.lineCap = 'round';
      for (let i = 0; i < n; i++) {
        const s = (i / n) * Math.PI * 2; const len = (Math.PI * 2 / n) * 0.62;
        g.beginPath(); g.arc(0, 0, R * rr * (1 + lv * 0.05), s, s + len); g.stroke();
      }
      g.restore();
    }

    // floating dots
    for (const d of this.dots) {
      d.a += d.s * speed;
      const rr = R * d.r * (1 + lv * 0.08);
      g.fillStyle = hexA(d.z > 0.5 ? a : b, 0.25 + d.z * 0.5);
      g.beginPath(); g.arc(cx + Math.cos(d.a) * rr, cy + Math.sin(d.a) * rr * 0.98, 1 + d.z * 1.8, 0, Math.PI * 2); g.fill();
    }

    // core
    const cr = R * (0.24 + lv * 0.12);
    const core = g.createRadialGradient(cx, cy, 0, cx, cy, cr);
    core.addColorStop(0, '#ffffff'); core.addColorStop(0.25, hexA(b, 0.95)); core.addColorStop(0.7, hexA(a, 0.55)); core.addColorStop(1, hexA(a, 0));
    g.fillStyle = core; g.beginPath(); g.arc(cx, cy, cr, 0, Math.PI * 2); g.fill();
    g.strokeStyle = hexA(b, 0.9); g.lineWidth = 2 * (W / 700) + 1;
    g.beginPath(); g.arc(cx, cy, R * 0.34, 0, Math.PI * 2); g.stroke();

    // speaking wave ring
    if (this.state === 'speak' || this.state === 'listen') {
      g.strokeStyle = hexA(b, 0.7); g.lineWidth = 1.5;
      g.beginPath();
      for (let i = 0; i <= 160; i++) {
        const ang = (i / 160) * Math.PI * 2;
        const wob = 1 + Math.sin(ang * 8 + this.t * 6) * 0.03 * (0.3 + lv * 2);
        const x = cx + Math.cos(ang) * R * 0.45 * wob, y = cy + Math.sin(ang) * R * 0.45 * wob;
        i ? g.lineTo(x, y) : g.moveTo(x, y);
      }
      g.stroke();
    }
  };

  function hexA(hex, alpha) {
    const n = parseInt(hex.slice(1), 16);
    return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${Math.max(0, Math.min(1, alpha))})`;
  }

  window.Orb = Orb;
})();
