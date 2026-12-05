/* ==========================================================================
   САМОЦВЕТЫ — приложение
   Внизу — поле с горками кристаллов. Горку перетаскиваем в фигуру:
   кристаллы занимают свои места в области того же цвета.
   ========================================================================== */
(function () {
  'use strict';

  const E = window.SamotsvetyEngine;
  const M = window.SamotsvetyModel;
  const LEVELS = E.LEVEL_COUNT;
  const $ = (s, r) => (r || document).querySelector(s);
  const $$ = (s, r) => Array.from((r || document).querySelectorAll(s));
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

  /* ------------------------------ хранилище ------------------------------ */

  const DEFAULT_STATE = { current: 1, stars: {}, sound: true, vibe: true, hints: true };

  const Store = {
    data: Object.assign({}, DEFAULT_STATE),
    load() {
      let raw = null;
      try { if (window.AndroidStore && window.AndroidStore.load) raw = window.AndroidStore.load(); } catch (e) { raw = null; }
      if (!raw) raw = window.__SAMOTSVETY_STATE__ || null;
      if (!raw) {
        try { raw = localStorage.getItem('kristally.v1'); } catch (e) { raw = null; }
      }
      if (raw && typeof raw === 'string') {
        try { raw = JSON.parse(raw); } catch (e) { raw = null; }
      }
      if (raw && typeof raw === 'object') {
        this.data = Object.assign({}, DEFAULT_STATE, raw);
        if (!this.data.stars || typeof this.data.stars !== 'object') this.data.stars = {};
      }
      this.data.current = clamp(Math.round(+this.data.current || 1), 1, LEVELS);
    },
    save() {
      const json = JSON.stringify(this.data);
      try { localStorage.setItem('kristally.v1', json); } catch (e) { /* ок */ }
      try { if (window.AndroidStore && window.AndroidStore.save) window.AndroidStore.save(json); } catch (e) { /* ок */ }
      try {
        if (window.webkit && window.webkit.messageHandlers && window.webkit.messageHandlers.store) {
          window.webkit.messageHandlers.store.postMessage(json);
        }
      } catch (e) { /* ок */ }
    }
  };

  Store.load();
  const S = Store.data;

  /* -------------------------------- звук --------------------------------- */

  const Sound = {
    ctx: null, master: null,
    ensure() {
      if (this.ctx) return;
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      try {
        this.ctx = new AC();
        this.master = this.ctx.createGain();
        this.master.gain.value = 0.22;
        this.master.connect(this.ctx.destination);
      } catch (e) { this.ctx = null; }
    },
    resume() {
      if (!this.ctx) this.ensure();
      if (this.ctx && this.ctx.state === 'suspended') this.ctx.resume();
    },
    note(freq, dur, type, gain) {
      if (!S.sound) return;
      this.resume();
      if (!this.ctx) return;
      const t = this.ctx.currentTime;
      const o = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      o.type = type || 'triangle';
      o.frequency.setValueAtTime(freq, t);
      g.gain.setValueAtTime(0, t);
      g.gain.linearRampToValueAtTime(gain == null ? 0.5 : gain, t + 0.008);
      g.gain.exponentialRampToValueAtTime(0.0008, t + dur);
      o.connect(g); g.connect(this.master);
      o.start(t); o.stop(t + dur + 0.02);
    },
    plink(step) {
      const scale = [0, 2, 4, 7, 9, 12, 14, 16, 19, 21, 24];
      const semi = scale[clamp(step, 0, scale.length - 1)];
      const f = 523.25 * Math.pow(2, semi / 12);
      this.note(f, 0.3, 'triangle', 0.3);
      this.note(f * 2.01, 0.15, 'sine', 0.09);
    },
    wrong() { this.note(146.8, 0.2, 'sine', 0.36); this.note(138.6, 0.24, 'triangle', 0.16); },
    complete() {
      [523.25, 659.25, 783.99, 1046.5, 1318.5].forEach((f, i) =>
        setTimeout(() => this.note(f, 0.55, 'triangle', 0.34), i * 95));
    },
    collect() {
      [392, 523.25, 659.25, 783.99].forEach((f, i) =>
        setTimeout(() => this.note(f, 0.34, 'sine', 0.22), i * 55));
    },
    tap() { this.note(880, 0.06, 'sine', 0.1); }
  };

  /* ------------------------------- утилиты ------------------------------- */

  function hexToRgb(h) {
    h = h.replace('#', '');
    return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
  }
  function rgba(h, a) {
    const [r, g, b] = hexToRgb(h);
    return 'rgba(' + r + ',' + g + ',' + b + ',' + a + ')';
  }
  function mixHex(a, b, t) {
    const A = hexToRgb(a), B = hexToRgb(b);
    const f = (i) => Math.round(A[i] + (B[i] - A[i]) * t).toString(16).padStart(2, '0');
    return '#' + f(0) + f(1) + f(2);
  }
  function shade(h, amt) {
    const [r, g, b] = hexToRgb(h);
    const f = (v) => Math.round(clamp(amt > 0 ? v + (255 - v) * amt : v * (1 + amt), 0, 255));
    return 'rgb(' + f(r) + ',' + f(g) + ',' + f(b) + ')';
  }
  function beadPath(ctx, cx, cy, r) {
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.closePath();
  }

  /* гранёный камень: шестиугольник, повёрнутый на произвольный угол */
  function gemPath(ctx, cx, cy, r, rot, n) {
    const sides = n || 6;
    ctx.beginPath();
    for (let i = 0; i < sides; i++) {
      const a = rot + (i * Math.PI * 2) / sides;
      const x = cx + Math.cos(a) * r, y = cy + Math.sin(a) * r;
      if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    }
    ctx.closePath();
  }
  const easeOutBack = (t) => {
    const c1 = 1.70158, c3 = c1 + 1;
    return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);
  };

  function vibe(pattern) {
    if (!S.vibe) return;
    try {
      if (window.AndroidStore && window.AndroidStore.vibrate) {
        window.AndroidStore.vibrate(typeof pattern === 'number' ? pattern : (pattern && pattern[0]) || 20);
      } else if (navigator.vibrate) navigator.vibrate(pattern);
    } catch (e) { /* ок */ }
  }

  function toast(msg) {
    const el = $('#toast');
    el.textContent = msg;
    el.classList.add('show');
    clearTimeout(el._t);
    el._t = setTimeout(() => el.classList.remove('show'), 1900);
  }

  /* ------------------------------- доска --------------------------------- */

  const DIRS = [[1, 0], [1, -1], [0, -1], [-1, 0], [-1, 1], [0, 1]];

  class Board {
    constructor(canvas) {
      this.canvas = canvas;
      this.ctx = canvas.getContext('2d');
      this.level = null;
      this.dpr = Math.min(window.devicePixelRatio || 1, 2.5);
      this.sprites = new Map();
      this.particles = [];
      this.fly = [];
      this.sel = null;
      this.selT = 0;
      this.hintCells = null;
      this.hintUntil = 0;
      this.hintOn = true;
      this.hoverPart = -1;
      this.running = false;
      this.lastT = 0;
      this.game = null;
      this.loop = this.loop.bind(this);
      this.bind();
    }

    bind() {
      const c = this.canvas;
      c.addEventListener('contextmenu', (e) => e.preventDefault());
      c.addEventListener('pointerdown', (e) => {
        if (!this.level || !this.game) return;
        e.preventDefault();
        const p = this.pos(e);
        const i = this.pick(p.x, p.y);
        if (i >= 0) this.game.boardTap(i);
      });
      c.addEventListener('pointermove', (e) => {
        if (!this.level) return;
        const p = this.pos(e);
        const cell = this.pick(p.x, p.y);
        this.hoverPart = cell >= 0 ? this.level.cells[cell].part : -1;
      });
      c.addEventListener('pointerleave', () => { this.hoverPart = -1; });
      const ro = new ResizeObserver(() => this.layout());
      ro.observe(this.canvas.parentElement);
    }

    pos(e) {
      const r = this.canvas.getBoundingClientRect();
      return { x: e.clientX - r.left, y: e.clientY - r.top };
    }

    setLevel(level) {
      this.level = level;
      this.filled = new Uint8Array(level.total).fill(1);
      this.animAt = new Float64Array(level.total);
      this.remaining = level.counts.slice();
      this.filledCount = level.total;
      this.particles.length = 0;
      this.fly.length = 0;
      this.sel = null;
      this.hintCells = null;
      this.sprites.clear();
      this.layout();
      this.start();
    }

    layout() {
      if (!this.level) return;
      const wrap = this.canvas.parentElement;
      const rect = wrap.getBoundingClientRect();
      const w = Math.max(1, Math.round(rect.width));
      const h = Math.max(1, Math.round(rect.height));
      this.W = w; this.H = h;
      this.dpr = Math.min(window.devicePixelRatio || 1, 2.5);
      this.canvas.width = Math.round(w * this.dpr);
      this.canvas.height = Math.round(h * this.dpr);
      this.canvas.style.width = w + 'px';
      this.canvas.style.height = h + 'px';

      const cells = this.level.cells;
      let minX = 1e9, maxX = -1e9, minY = 1e9, maxY = -1e9;
      for (const c of cells) {
        minX = Math.min(minX, c.x); maxX = Math.max(maxX, c.x);
        minY = Math.min(minY, c.y); maxY = Math.max(maxY, c.y);
      }
      const bw = Math.max(0.001, maxX - minX), bh = Math.max(0.001, maxY - minY);
      const u = this.level.beadUnit;
      const pad = 10;
      const scale = Math.min((w - pad * 2) / (bw + 2 * u), (h - pad * 2) / (bh + 2 * u));
      this.scale = scale;
      this.cx = w / 2 - ((minX + maxX) / 2) * scale;
      this.cy = h / 2 - ((minY + maxY) / 2) * scale;
      this.beadPix = u * scale;

      this.sprites.clear();
      this.buildPaths();
    }

    edgePath(edges) {
      const s = this.scale, cx = this.cx, cy = this.cy;
      const p = new Path2D();
      for (const e of edges) {
        if (!this.filled || (!this.filled[e.a] && !(e.b >= 0 && this.filled[e.b]))) continue;
        const px = cx + e.x * s, py = cy + e.y * s;
        const nx = Math.cos(e.ang), ny = Math.sin(e.ang);
        const ex = -ny, ey = nx;
        const half = (this.level.beadUnit * s) / 2;
        p.moveTo(px + ex * half, py + ey * half);
        p.lineTo(px - ex * half, py - ey * half);
      }
      return p;
    }

    buildPaths() {
      this.pathPart = this.edgePath(this.level.edgesPart);
      this.pathFacet = this.edgePath(this.level.edgesFacet);
    }

    makeBead(color, tone, gem, variant) {
      const R = Math.max(2, this.beadPix);
      const size = Math.ceil(R * 3.1);
      const dpr = this.dpr;
      const cv = document.createElement('canvas');
      cv.width = cv.height = Math.ceil(size * dpr);
      const x = cv.getContext('2d');
      x.scale(dpr, dpr);
      const c = size / 2;
      const r = R * (gem ? 1.06 : 1.02);
      const body = mixHex(color, tone > 1 ? '#ffffff' : '#221636', Math.abs(tone - 1) * 0.5);
      const rot = 0.22 + ((variant || 0) * Math.PI) / 3;

      /* мягкая тень под камнем */
      x.save();
      x.shadowColor = 'rgba(36,26,64,0.38)';
      x.shadowBlur = R * 0.5;
      x.shadowOffsetY = R * 0.22;
      gemPath(x, c, c, r * 0.98, rot);
      x.fillStyle = shade(body, -0.2);
      x.fill();
      x.restore();

      /* тело камня */
      const base = x.createRadialGradient(c - r * 0.22, c - r * 0.28, r * 0.08, c, c, r * 1.08);
      base.addColorStop(0, shade(body, 0.42));
      base.addColorStop(0.5, body);
      base.addColorStop(1, shade(body, -0.5));
      gemPath(x, c, c, r, rot);
      x.fillStyle = base;
      x.fill();

      x.save();
      gemPath(x, c, c, r, rot);
      x.clip();

      /* радиальные грани */
      for (let i = 0; i < 6; i++) {
        const a0 = rot + (i * Math.PI) / 3;
        const a1 = a0 + Math.PI / 3;
        x.beginPath();
        x.moveTo(c, c);
        x.lineTo(c + Math.cos(a0) * r * 1.2, c + Math.sin(a0) * r * 1.2);
        x.lineTo(c + Math.cos(a1) * r * 1.2, c + Math.sin(a1) * r * 1.2);
        x.closePath();
        const mid = (a0 + a1) / 2;
        const lit = Math.cos(mid + Math.PI / 2);
        if (lit > 0) {
          x.fillStyle = 'rgba(255,255,255,' + (0.04 + lit * 0.3) + ')';
        } else {
          x.fillStyle = 'rgba(18,10,36,' + (-lit * 0.3) + ')';
        }
        x.fill();
      }

      /* центральная площадка (table) — самая светлая грань */
      const tr = r * 0.44;
      const tx = c - r * 0.1, ty = c - r * 0.12;
      gemPath(x, tx, ty, tr, rot);
      const tg = x.createLinearGradient(tx - tr, ty - tr, tx + tr, ty + tr);
      tg.addColorStop(0, 'rgba(255,255,255,0.8)');
      tg.addColorStop(0.45, 'rgba(255,255,255,0.22)');
      tg.addColorStop(1, 'rgba(255,255,255,0.03)');
      x.fillStyle = tg;
      x.fill();

      /* яркий треугольный блик, как у настоящей огранки */
      const ba = rot + 0.4;
      x.beginPath();
      x.moveTo(tx + Math.cos(ba) * tr * 0.7, ty + Math.sin(ba) * tr * 0.7);
      x.lineTo(tx + Math.cos(ba + 1.9) * tr * 0.62, ty + Math.sin(ba + 1.9) * tr * 0.62);
      x.lineTo(tx + Math.cos(ba + 3.4) * tr * 0.5, ty + Math.sin(ba + 3.4) * tr * 0.5);
      x.closePath();
      x.fillStyle = 'rgba(255,255,255,0.9)';
      x.fill();

      /* отражённый свет снизу */
      const rim = x.createRadialGradient(c + r * 0.1, c + r * 0.58, r * 0.02, c + r * 0.1, c + r * 0.36, r * 0.92);
      rim.addColorStop(0, 'rgba(255,255,255,0.26)');
      rim.addColorStop(0.55, 'rgba(255,255,255,0.06)');
      rim.addColorStop(1, 'rgba(255,255,255,0)');
      x.fillStyle = rim;
      x.fillRect(c - r, c - r, r * 2, r * 2);
      x.restore();

      /* тёмный кант — грани читаются */
      gemPath(x, c, c, r * 0.97, rot);
      x.strokeStyle = 'rgba(24,16,44,0.34)';
      x.lineWidth = Math.max(0.6, R * 0.06);
      x.stroke();

      return { cv, size };
    }

    sprite(color, tone, gem, variant) {
      const bucket = Math.round(clamp(tone, 0.72, 1.16) * 10);
      const v = variant || 0;
      const key = color + ':' + bucket + ':' + (gem ? 1 : 0) + ':' + v;
      let sp = this.sprites.get(key);
      if (!sp) {
        sp = this.makeBead(color, bucket / 10, gem, v);
        this.sprites.set(key, sp);
      }
      return sp;
    }

    start() {
      if (this.running) return;
      this.running = true;
      this.lastT = performance.now();
      requestAnimationFrame(this.loop);
    }

    stop() { this.running = false; }

    loop(t) {
      if (!this.running) return;
      const dt = Math.min(48, t - this.lastT) / 1000;
      this.lastT = t;
      this.draw(t, dt);
      requestAnimationFrame(this.loop);
    }

    draw(now, dt) {
      if (!this.level) return;
      const ctx = this.ctx, L = this.level;
      const R = this.beadPix;
      ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
      ctx.clearRect(0, 0, this.W, this.H);

      /* мягкое свечение под картинкой */
      const bg = ctx.createRadialGradient(this.W / 2, this.H * 0.46, R, this.W / 2, this.H * 0.46, Math.max(this.W, this.H) * 0.62);
      bg.addColorStop(0, 'rgba(255,255,255,0.72)');
      bg.addColorStop(0.6, 'rgba(255,255,255,0.16)');
      bg.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, this.W, this.H);

      const pulse = 0.55 + 0.45 * Math.sin(now / 210);
      const hintOn = this.hintOn && this.hintCells && now < this.hintUntil;
      const hintSet = hintOn ? new Set(this.hintCells) : null;

      /* бусины */
      for (let i = 0; i < L.total; i++) {
        if (!this.filled[i]) continue;
        const c = L.cells[i];
        const px = this.cx + c.x * this.scale;
        const py = this.cy + c.y * this.scale;
        const t = clamp((now - this.animAt[i]) / 240, 0, 1);
        const sp = this.sprite(L.colors[c.v], c.tone, false, i % 3);
        const k = 0.86 + 0.14 * easeOutBack(t);
        const sz = sp.size * k;
        ctx.drawImage(sp.cv, px - sz / 2, py - sz / 2, sz, sz);
        if (hintSet && hintSet.has(i)) {
          ctx.globalAlpha = 0.35 + 0.4 * pulse;
          ctx.beginPath();
          ctx.arc(px, py, R * 1.35, 0, Math.PI * 2);
          ctx.fillStyle = rgba(L.colors[c.v], 0.8);
          ctx.fill();
          ctx.globalAlpha = 1;
        }
      }

      /* тёмный контур фигуры, как обводка на картинке-референсе */
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      if (this.pathFacet) {
        ctx.strokeStyle = 'rgba(255,255,255,0.16)';
        ctx.lineWidth = Math.max(0.7, R * 0.07);
        ctx.stroke(this.pathFacet);
      }
      ctx.strokeStyle = 'rgba(30,26,52,0.46)';
      ctx.lineWidth = Math.max(1.2, R * 0.18);
      ctx.stroke(this.pathPart);

      /* выбранная группа: мягкая подсветка перед сбором */
      if (this.sel && now - this.selT < 190) {
        const k = 1 - (now - this.selT) / 190;
        for (const i of this.sel) {
          if (!this.filled[i]) continue;
          const c = L.cells[i];
          const px = this.cx + c.x * this.scale;
          const py = this.cy + c.y * this.scale;
          ctx.globalAlpha = 0.55 * k;
          ctx.beginPath();
          ctx.arc(px, py, R * (1.3 + 0.5 * (1 - k)), 0, Math.PI * 2);
          ctx.fillStyle = '#ffffff';
          ctx.fill();
        }
        ctx.globalAlpha = 1;
      }

      this.drawFly(ctx, dt);
      this.drawParticles(ctx, dt);
    }

    spawn(x, y, color, count, power) {
      for (let i = 0; i < count; i++) {
        const a = Math.random() * Math.PI * 2;
        const v = (0.4 + Math.random() * 1.1) * (power || 1);
        this.particles.push({
          x, y,
          vx: Math.cos(a) * v * 90,
          vy: Math.sin(a) * v * 90 - 40,
          life: 0,
          ttl: 0.45 + Math.random() * 0.5,
          size: this.beadPix * (0.12 + Math.random() * 0.2),
          color
        });
      }
    }

    flyOut(i, color) {
      const c = this.level.cells[i];
      const px = this.cx + c.x * this.scale;
      const py = this.cy + c.y * this.scale;
      this.fly.push({
        x: px, y: py,
        x1: this.W * (0.35 + Math.random() * 0.3),
        y1: this.H + this.beadPix * 2,
        life: 0,
        ttl: 0.42 + Math.random() * 0.18,
        color
      });
    }

    drawFly(ctx, dt) {
      for (let i = this.fly.length - 1; i >= 0; i--) {
        const f = this.fly[i];
        f.life += dt;
        const t = f.life / f.ttl;
        if (t >= 1) { this.fly.splice(i, 1); continue; }
        const e = t * t;
        const x = f.x + (f.x1 - f.x) * e;
        const y = f.y + (f.y1 - f.y) * e;
        ctx.globalAlpha = 1 - t * 0.7;
        ctx.beginPath();
        ctx.arc(x, y, this.beadPix * (0.7 - t * 0.25), 0, Math.PI * 2);
        ctx.fillStyle = f.color;
        ctx.fill();
        ctx.globalAlpha = 1;
      }
    }

    drawParticles(ctx, dt) {
      const ps = this.particles;
      for (let i = ps.length - 1; i >= 0; i--) {
        const p = ps[i];
        p.life += dt;
        if (p.life >= p.ttl) { ps.splice(i, 1); continue; }
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.vy += 320 * dt;
        p.vx *= 0.99;
        const k = 1 - p.life / p.ttl;
        ctx.globalAlpha = k;
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size * k, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
    }

    pick(x, y) {
      if (!this.level) return -1;
      const L = this.level;
      let best = -1, bestD = this.beadPix * this.beadPix * 1.9;
      for (let i = 0; i < L.total; i++) {
        if (!this.filled[i]) continue;
        const c = L.cells[i];
        const dx = x - (this.cx + c.x * this.scale);
        const dy = y - (this.cy + c.y * this.scale);
        const d = dx * dx + dy * dy;
        if (d < bestD) { bestD = d; best = i; }
      }
      return best;
    }

    select(cells) {
      this.sel = cells;
      this.selT = performance.now();
      for (const i of cells) this.animAt[i] = performance.now();
    }

    removeCluster(cells) {
      for (const i of cells) {
        if (!this.filled[i]) continue;
        this.filled[i] = 0;
        this.filledCount--;
        this.remaining[this.level.cells[i].v]--;
        this.flyOut(i, this.level.colors[this.level.cells[i].v]);
        this.spawn(this.cx + this.level.cells[i].x * this.scale,
          this.cy + this.level.cells[i].y * this.scale,
          this.level.colors[this.level.cells[i].v], 3, 0.8);
      }
      this.sel = null;
      this.pathPart = this.edgePath(this.level.edgesPart);
      this.pathFacet = this.edgePath(this.level.edgesFacet);
    }

    hint(cells, ms) {
      this.hintCells = cells;
      this.hintUntil = performance.now() + (ms || 2600);
    }

    clearHint() {
      this.hintCells = null;
      this.hintUntil = 0;
    }

    celebrate() {
      const colors = this.level.colors;
      for (let k = 0; k < 90; k++) {
        const i = Math.floor(Math.random() * this.level.total);
        const c = this.level.cells[i];
        this.spawn(this.cx + c.x * this.scale, this.cy + c.y * this.scale, colors[c.v], 1, 2.6);
      }
    }
  }

  /* ------------------------------ миниатюры ------------------------------ */

  function drawThumb(canvas, level, opts) {
    opts = opts || {};
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = canvas.clientWidth || 120;
    const h = canvas.clientHeight || 120;
    canvas.width = Math.max(1, Math.round(w * dpr));
    canvas.height = Math.max(1, Math.round(h * dpr));
    const ctx = canvas.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);

    let minX = 1e9, maxX = -1e9, minY = 1e9, maxY = -1e9;
    for (const c of level.cells) {
      if (c.x < minX) minX = c.x; if (c.x > maxX) maxX = c.x;
      if (c.y < minY) minY = c.y; if (c.y > maxY) maxY = c.y;
    }
    const bw = Math.max(0.001, maxX - minX), bh = Math.max(0.001, maxY - minY);
    const u = level.beadUnit;
    const pad = opts.pad == null ? 7 : opts.pad;
    const scale = Math.min((w - pad * 2) / (bw + 2 * u), (h - pad * 2) / (bh + 2 * u));
    const cx = w / 2 - ((minX + maxX) / 2) * scale;
    const cy = h / 2 - ((minY + maxY) / 2) * scale;
    const R = u * scale;

    for (const c of level.cells) {
      const px = cx + c.x * scale, py = cy + c.y * scale;
      const rot = 0.22 + ((c.gq * 7 + c.gr * 3) % 3) * (Math.PI / 3);
      gemPath(ctx, px, py, R, rot);
      ctx.fillStyle = shade(level.colors[c.v], c.tone > 1 ? 0.18 : -0.12);
      ctx.fill();
      gemPath(ctx, px - R * 0.06, py - R * 0.08, R * 0.46, rot);
      ctx.fillStyle = 'rgba(255,255,255,0.5)';
      ctx.fill();
    }
  }

  /* -------------------------------- мешок -------------------------------- */

  class BagView {
    constructor(canvas) {
      this.canvas = canvas;
      this.ctx = canvas.getContext('2d');
      this.level = null;
      this.bag = null;
      this.dpr = Math.min(window.devicePixelRatio || 1, 2.5);
      this.flashT = 0;
      this.collectT = 0;
      this.running = false;
      this.lastT = 0;
      this.loop = this.loop.bind(this);
      this.resize();
      window.addEventListener('resize', () => this.resize());
    }

    resize() {
      const bin = this.canvas.parentElement;
      const r = bin ? bin.getBoundingClientRect() : { width: 340, height: 132 };
      this.w = Math.max(1, Math.round(r.width));
      this.h = Math.max(1, Math.round(r.height));
      this.dpr = Math.min(window.devicePixelRatio || 1, 2.5);
      this.canvas.width = Math.round(this.w * this.dpr);
      this.canvas.height = Math.round(this.h * this.dpr);
      this.canvas.style.width = this.w + 'px';
      this.canvas.style.height = this.h + 'px';
      this.draw(performance.now());
    }

    setBag(bag, level) {
      this.bag = bag;
      this.level = level;
      this.start();
    }

    burst() { this.flashT = performance.now(); }
    collectFlash() { this.collectT = performance.now(); }

    start() {
      if (this.running) return;
      this.running = true;
      this.lastT = performance.now();
      requestAnimationFrame(this.loop);
    }

    stop() { this.running = false; }

    loop(t) {
      if (!this.running) return;
      const dt = Math.min(48, t - this.lastT) / 1000;
      this.lastT = t;
      this.draw(t, dt);
      requestAnimationFrame(this.loop);
    }

    layout() {
      const n = this.bag ? this.bag.items.length : 0;
      const rows = n > 36 ? 3 : n > 18 ? 2 : 1;
      const COLS = 18;
      const pad = 20;
      const x0 = pad, x1 = this.w - pad;
      const step = (x1 - x0) / (COLS - 1);
      const r = Math.min(13, Math.max(5, Math.min(step * 0.5, this.h * 0.16)));
      const rowY = rows === 3
        ? [this.h * 0.30, this.h * 0.56, this.h * 0.82]
        : rows === 2 ? [this.h * 0.44, this.h * 0.76] : [this.h * 0.56];
      return { n, rows, COLS, x0, step, r, rowY };
    }

    draw(now, dt) {
      if (!this.bag) return;
      const ctx = this.ctx;
      ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
      ctx.clearRect(0, 0, this.w, this.h);
      const W = this.w, H = this.h;

      if (this.bag.items.length === 0) {
        ctx.fillStyle = 'rgba(114,124,156,0.8)';
        ctx.font = '700 11px ui-rounded, -apple-system, system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText('тапните по группе одного цвета', W / 2, H / 2 + 4);
        ctx.textAlign = 'left';
        return;
      }

      const L = this.layout();
      const flash = now - this.flashT;
      const collecting = now - this.collectT;
      for (let i = 0; i < this.bag.items.length; i++) {
        const it = this.bag.items[i];
        const row = Math.floor(i / L.COLS);
        const col = i % L.COLS;
        const inRow = Math.min(L.COLS, this.bag.items.length - row * L.COLS);
        const startX = (W - (Math.max(1, inRow) - 1) * L.step) / 2;
        const x = startX + col * L.step;
        const y = L.rowY[row];
        let r = L.r * 0.94;
        let alpha = 1;
        if (collecting < 380) {
          const k = collecting / 380;
          r *= 1 - k * 0.55;
          alpha = 1 - k;
        } else if (flash < 220) {
          const k = flash / 220;
          r *= 1 + Math.sin(k * Math.PI) * 0.16;
        }
        const color = this.level.colors[it.v];
        ctx.globalAlpha = alpha;
        this.drawSmall(ctx, x, y, r, color);
        ctx.globalAlpha = 1;
      }

    }

    drawSmall(ctx, x, y, r, color) {
      ctx.save();
      ctx.shadowColor = 'rgba(30,44,88,0.22)';
      ctx.shadowBlur = r * 0.5;
      ctx.shadowOffsetY = r * 0.18;
      beadPath(ctx, x, y, r * 0.98);
      ctx.fillStyle = color;
      ctx.fill();
      ctx.restore();

      const rot = 0.22 + ((Math.round(x + y) >> 1) % 3) * (Math.PI / 3);
      const g = ctx.createRadialGradient(x - r * 0.25, y - r * 0.3, r * 0.05, x, y, r * 1.05);
      g.addColorStop(0, shade(color, 0.5));
      g.addColorStop(0.5, color);
      g.addColorStop(1, shade(color, -0.46));
      gemPath(ctx, x, y, r * 0.98, rot);
      ctx.fillStyle = g;
      ctx.fill();

      gemPath(ctx, x - r * 0.08, y - r * 0.1, r * 0.46, rot);
      ctx.fillStyle = 'rgba(255,255,255,0.55)';
      ctx.fill();
      gemPath(ctx, x, y, r * 0.94, rot);
      ctx.strokeStyle = 'rgba(24,16,44,0.3)';
      ctx.lineWidth = Math.max(0.6, r * 0.07);
      ctx.stroke();
    }

  }

  /* -------------------------------- игра --------------------------------- */

  const game = {
    board: null,
    bagView: null,
    bag: null,
    level: null,
    hintsUsed: 0,
    blocked: 0,
    bagsCollected: 0,
    busy: false,
    finished: false,
    returnTo: 'home',

    init() {
      this.board = new Board($('#board'));
      this.board.game = this;
      this.bagView = new BagView($('#bag'));
      const bin = $('#bag-bin');
      if (bin) bin.addEventListener('click', () => this.collectBag());
    },

    start(n, from) {
      n = clamp(n, 1, LEVELS);
      this.returnTo = from || 'home';
      this.level = E.getLevel(n);
      this.hintsUsed = 0;
      this.blocked = 0;
      this.bagsCollected = 0;
      this.busy = false;
      this.finished = false;
      this.bag = new M.Bag(M.BAG_SLOTS);
      this.board.hintOn = !!S.hints;
      this.board.setLevel(this.level);
      this.bagView.setBag(this.bag, this.level);
      this.updateHUD();
      $('#level-label').textContent = 'Уровень ' + n;
      $('#combo').classList.remove('show');
      show('game');
      Sound.resume();
      requestAnimationFrame(() => {
        this.board.layout();
        this.bagView.resize();
        this.bagView.draw(performance.now(), 0);
      });
    },

    boardTap(i) {
      if (!this.level || this.busy) return;
      const L = this.level;
      const cell = L.cells[i];
      if (!cell || !this.board.filled[i]) return;
      const cluster = M.findCluster(L, this.board.filled, i, M.CLUSTER_MAX);
      if (!cluster.length) return;
      if (!this.bag.canAddAll(cluster, L)) {
        this.blocked++;
        this.board.hint(cluster, 500);
        this.bagView.burst();
        Sound.wrong();
        vibe(12);
        toast('Лоток полон — нажмите «Забрать»');
        return;
      }
      this.busy = true;
      this.board.select(cluster);
      Sound.plink(Math.min(6, cluster.length));
      vibe(6);
      setTimeout(() => {
        if (!this.level) return;
        this.bag.addAll(cluster, L);
        this.board.removeCluster(cluster);
        this.bagView.burst();
        this.bagView.draw(performance.now(), 0);
        this.busy = false;
        this.updateHUD();
        if (this.board.filledCount === 0) {
          setTimeout(() => this.finish(), 420);
        }
      }, 150);
    },

    collectBag() {
      if (!this.level || this.busy || !this.bag || this.bag.slots() === 0) return;
      const got = this.bag.collect();
      this.bagsCollected++;
      this.bagView.collectFlash();
      this.bagView.burst();
      this.updateHUD();
      Sound.collect();
      vibe(14);
      toast('+' + got.total + ' самоцветов');
      if (this.board.filledCount === 0) setTimeout(() => this.finish(), 420);
    },

    updateHUD() {
      const total = this.level ? this.level.total : 1;
      const done = this.level ? total - this.board.filledCount : 0;
      $('#level-count').textContent = done + ' / ' + total;
      $('#bar-fill').style.width = (done / total) * 100 + '%';
      if (this.bag) {
        const n = this.bag.slots();
        $('#bag-count').textContent = n + ' / ' + M.BAG_SLOTS;
        const full = n >= M.BAG_SLOTS;
        $('#bag-bin').classList.toggle('full', full);
        const main = document.querySelector('.tool-main');
        if (main) main.classList.toggle('full', full);
      }
    },

    finish() {
      if (!this.level || this.busy || this.finished) return;
      this.finished = true;
      if (this.bag.slots() > 0) {
        const got = this.bag.collect();
        this.bagsCollected++;
        this.bagView.collectFlash();
        this.updateHUD();
      }
      this.complete();
    },

    hint() {
      if (!this.level || this.busy) return;
      if (this.bag.slots() >= M.BAG_SLOTS) { toast('Сначала заберите кристаллы из лотка'); return; }
      let best = null;
      const seen = new Uint8Array(this.level.total);
      for (let i = 0; i < this.level.total; i++) {
        if (!this.board.filled[i] || seen[i]) continue;
        const cl = M.findCluster(this.level, this.board.filled, i, M.CLUSTER_MAX);
        for (const j of cl) seen[j] = 1;
        if (!best || cl.length > best.length) best = cl;
      }
      if (!best) return;
      this.hintsUsed++;
      this.board.hint(best, 2600);
      Sound.tap();
      toast('Соберите группу одного цвета');
    },

    restart() {
      if (!this.level) return;
      this.bagsCollected = 0;
      this.busy = false;
      this.finished = false;
      this.bag = new M.Bag(M.BAG_SLOTS);
      this.board.setLevel(this.level);
      this.bagView.setBag(this.bag, this.level);
      this.bagView.draw(performance.now(), 0);
      this.hintsUsed = 0;
      this.blocked = 0;
      this.updateHUD();
      toast('Уровень заново');
    },

    preview() {
      const canvas = $('#preview-canvas');
      drawThumb(canvas, this.level, { pad: 12 });
      $('#preview-title').textContent = 'Уровень ' + this.level.n;
      $('#preview-sub').textContent = this.level.figureTitle + ' · ' + this.level.paletteName + ' · ' + this.level.total + ' бусин';
      openModal('modal-preview');
    },

    complete() {
      if (!this.level) return;
      const n = this.level.n;
      const stars = this.starsFor();
      const old = S.stars[n] || 0;
      S.stars[n] = Math.max(old, stars);
      if (n >= S.current) S.current = clamp(n + 1, 1, LEVELS);
      Store.save();
      this.board.celebrate();
      Sound.complete();
      vibe(18);
      drawThumb($('#win-art'), this.level, { pad: 6 });
      $('#win-title').textContent = 'Уровень собран!';
      $('#win-sub').textContent = 'Уровень ' + n + ' · ' + this.level.figureTitle + ' · лотков: ' + this.bagsCollected;
      const starEls = $$('#win-stars i');
      starEls.forEach((el) => el.classList.remove('on'));
      openModal('modal-win');
      starEls.forEach((el, k) => { if (k < stars) el.classList.add('on'); });
      refreshHome();
    },

    starsFor() {
      /* при мешке на 50 бусин и группе до 24 в мешок обычно влезает
         чуть меньше 50 бусин; целевое число мешков — с небольшим запасом */
      const target = Math.max(2, Math.ceil(this.level.total / 55));
      if (this.hintsUsed === 0 && this.bagsCollected <= target + 1) return 3;
      if (this.hintsUsed <= 2 && this.bagsCollected <= target + 3) return 2;
      return 1;
    },

    next() {
      closeModal('modal-win');
      const n = this.level.n + 1;
      if (n > LEVELS) { toast('Это был последний уровень. Невероятно!'); return; }
      this.start(n, this.returnTo);
    }
  };

  /* ------------------------------- экраны -------------------------------- */

  let currentScreen = 'home';
  const screenStack = [];

  function show(name, opts) {
    opts = opts || {};
    if (!opts.replace && name !== currentScreen) screenStack.push(currentScreen);
    if (screenStack.length > 12) screenStack.shift();
    currentScreen = name;
    $$('.screen').forEach((el) => el.classList.toggle('active', el.id === 'screen-' + name));
    if (name !== 'game') { game.board.stop(); game.bagView.stop(); }
    if (name === 'home') refreshHome();
    if (name === 'stages') renderStages();
    if (name === 'settings') syncSettings();
  }

  function back(fallback) {
    const prev = screenStack.pop();
    if (prev && prev !== 'game') show(prev, { replace: true });
    else show(fallback || 'home');
  }

  function doneCount() { return Object.keys(S.stars).length; }

  function refreshHome() {
    const n = clamp(S.current, 1, LEVELS);
    const L = E.getLevel(n);
    $('#home-level').textContent = 'Уровень ' + n;
    $('#home-stage').textContent = 'Этап ' + L.stage + ' из ' + E.STAGE_COUNT + ' · ' + L.figureTitle;
    $('#home-progress').textContent = doneCount() + ' из ' + LEVELS + ' пройдено';
    const cv = $('#home-preview');
    const r = cv.getBoundingClientRect();
    if (r.width > 0) drawThumb(cv, L, { pad: 8 });
    else requestAnimationFrame(() => drawThumb(cv, L, { pad: 8 }));
  }

  let stagesRendered = false;

  function renderStages() {
    const grid = $('#stages-grid');
    $('#stages-progress').textContent = doneCount() + ' из ' + LEVELS + ' · ' + E.STAGE_COUNT + ' этапов';
    if (!stagesRendered) {
      const frag = document.createDocumentFragment();
      for (let s = 1; s <= E.STAGE_COUNT; s++) {
        const first = E.getLevel((s - 1) * E.LEVELS_PER_STAGE + 1);
        const col = first.colors[Math.min(2, first.colors.length - 1)];
        const levels = E.stageLevels(s);
        const done = levels.filter((n) => S.stars[n]).length;
        const el = document.createElement('button');
        el.className = 'stage-card' + (done === levels.length ? ' done' : '');
        el.style.setProperty('--tint', col);
        el.dataset.stage = s;
        el.innerHTML =
          '<div class="sc-top"><span class="sc-label">Этап</span><span class="sc-total">' + done + '/8</span></div>' +
          '<div class="sc-num">' + s + '</div>' +
          '<div class="sc-fig">' + first.figureTitle + '</div>' +
          '<div class="dots">' + levels.map((n) => '<i class="' + (S.stars[n] ? 'on' : '') + '"></i>').join('') + '</div>';
        el.addEventListener('click', () => openStage(s));
        frag.appendChild(el);
      }
      grid.appendChild(frag);
      stagesRendered = true;
    } else {
      $$('.stage-card', grid).forEach((el) => {
        const s = +el.dataset.stage;
        const levels = E.stageLevels(s);
        const done = levels.filter((n) => S.stars[n]).length;
        el.classList.toggle('done', done === levels.length);
        el.querySelector('.sc-total').textContent = done + '/8';
        $$('.dots i', el).forEach((d, i) => d.classList.toggle('on', !!S.stars[levels[i]]));
      });
    }
  }

  let stageIndex = 1;

  function openStage(s) {
    stageIndex = clamp(s, 1, E.STAGE_COUNT);
    renderStage();
    show('stage');
  }

  function renderStage() {
    const s = stageIndex;
    const levels = E.stageLevels(s);
    const done = levels.filter((n) => S.stars[n]).length;
    $('#stage-title').textContent = 'Этап ' + s;
    $('#stage-sub').textContent = done + ' из ' + levels.length + ' пройдено';
    const grid = $('#stage-grid');
    grid.innerHTML = '';
    levels.forEach((n) => {
      const L = E.getLevel(n);
      const el = document.createElement('button');
      el.className = 'level-card' + (n === S.current ? ' current' : '');
      const st = S.stars[n] || 0;
      el.innerHTML =
        '<canvas width="1" height="1"></canvas>' +
        (st ? '<span class="badge-done">✓</span>' : '') +
        '<div class="lc-foot"><span class="lc-num">' + n + ' · ' + L.figureTitle + '</span>' +
        '<span class="lc-stars"><i class="' + (st > 0 ? 'on' : '') + '">★</i><i class="' + (st > 1 ? 'on' : '') + '">★</i><i class="' + (st > 2 ? 'on' : '') + '">★</i></span></div>';
      el.addEventListener('click', () => game.start(n, 'stage'));
      grid.appendChild(el);
      const cv = el.querySelector('canvas');
      requestAnimationFrame(() => drawThumb(cv, L, { pad: 4 }));
    });
  }

  /* ------------------------------ настройки ------------------------------ */

  function syncSettings() {
    $('#sw-sound').setAttribute('aria-checked', String(!!S.sound));
    $('#sw-vibe').setAttribute('aria-checked', String(!!S.vibe));
    $('#sw-hint').setAttribute('aria-checked', String(!!S.hints));
    updateSoundIcon();
  }

  function toggle(key, el) {
    S[key] = !S[key];
    el.setAttribute('aria-checked', String(!!S[key]));
    Store.save();
    if (key === 'hints') game.board.hintOn = !!S.hints;
    if (key === 'sound') { updateSoundIcon(); if (S.sound) Sound.tap(); }
  }

  function updateSoundIcon() {
    const b = $('#btn-sound');
    if (!b) return;
    b.innerHTML = S.sound
      ? '<svg viewBox="0 0 24 24"><path d="M5 10v4h3l4 3V7L8 10H5Z"/><path d="M16 9a4 4 0 0 1 0 6"/><path d="M18.5 6.5a7.5 7.5 0 0 1 0 11"/></svg>'
      : '<svg viewBox="0 0 24 24"><path d="M5 10v4h3l4 3V7L8 10H5Z"/><path d="m16 10 4 4m0-4-4 4"/></svg>';
  }

  /* ------------------------------- модалки -------------------------------- */

  function openModal(id) {
    const m = $('#' + id);
    m.classList.add('show');
    m.setAttribute('aria-hidden', 'false');
  }
  function closeModal(id) {
    const m = $('#' + id);
    m.classList.remove('show');
    m.setAttribute('aria-hidden', 'true');
  }

  /* ------------------------------- события -------------------------------- */

  function bindUI() {
    $('#btn-settings').innerHTML = '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="3.2"/><path d="M19.5 12a7.5 7.5 0 0 0-.1-1.2l2-1.5-2-3.4-2.3 1a7.4 7.4 0 0 0-2-1.2L14.7 3h-4l-.4 2.5a7.4 7.4 0 0 0-2 1.2l-2.3-1-2 3.4 2 1.5A7.5 7.5 0 0 0 6 12c0 .4 0 .8.1 1.2l-2 1.5 2 3.4 2.3-1a7.4 7.4 0 0 0 2 1.2l.4 2.5h4l.4-2.5a7.4 7.4 0 0 0 2-1.2l2.3 1 2-3.4-2-1.5c.1-.4.1-.8.1-1.2Z"/></svg>';

    $('#btn-continue').addEventListener('click', () => { Sound.resume(); game.start(S.current, 'home'); });
    $('#btn-stages').addEventListener('click', () => show('stages'));
    $('#btn-random').addEventListener('click', () => {
      const n = 1 + Math.floor(Math.random() * LEVELS);
      game.start(n, 'home');
      toast('Случайный уровень ' + n);
    });
    $('#btn-settings').addEventListener('click', () => show('settings'));

    $('#btn-game-back').addEventListener('click', () => back('home'));
    $('#btn-stages-back').addEventListener('click', () => back('home'));
    $('#btn-stage-back').addEventListener('click', () => back('stages'));
    $('#btn-settings-back').addEventListener('click', () => back('home'));
    $('#btn-sound').addEventListener('click', () => toggle('sound'));

    $('#btn-stage-prev').addEventListener('click', () => { if (stageIndex > 1) { stageIndex--; renderStage(); } });
    $('#btn-stage-next').addEventListener('click', () => { if (stageIndex < E.STAGE_COUNT) { stageIndex++; renderStage(); } });

    $$('.tool').forEach((b) => {
      b.addEventListener('click', () => {
        const t = b.dataset.tool;
        if (t === 'hint') game.hint();
        if (t === 'collect') game.collectBag();
        if (t === 'restart') game.restart();
      });
    });

    $('#btn-preview-close').addEventListener('click', () => closeModal('modal-preview'));
    $('#btn-next').addEventListener('click', () => game.next());
    $('#btn-to-map').addEventListener('click', () => {
      closeModal('modal-win');
      openStage(Math.floor((game.level.n - 1) / 8) + 1);
    });

    $('#btn-stage-search').addEventListener('click', () => {
      $('#jump-input').value = '';
      openModal('modal-jump');
      setTimeout(() => $('#jump-input').focus(), 120);
    });
    $('#btn-jump-cancel').addEventListener('click', () => closeModal('modal-jump'));
    $('#btn-jump-go').addEventListener('click', () => {
      const v = parseInt($('#jump-input').value, 10);
      if (!v || v < 1 || v > LEVELS) { toast('Введите число от 1 до ' + LEVELS); return; }
      closeModal('modal-jump');
      game.start(v, 'home');
    });
    $('#jump-input').addEventListener('keydown', (e) => { if (e.key === 'Enter') $('#btn-jump-go').click(); });

    $$('.modal').forEach((m) => {
      m.addEventListener('click', (e) => { if (e.target === m) closeModal(m.id); });
    });

    $('#sw-sound').addEventListener('click', (e) => toggle('sound', e.currentTarget));
    $('#sw-vibe').addEventListener('click', (e) => toggle('vibe', e.currentTarget));
    $('#sw-hint').addEventListener('click', (e) => toggle('hints', e.currentTarget));

    let resetArmed = false, resetT = 0;
    $('#btn-reset').addEventListener('click', () => {
      const b = $('#btn-reset');
      if (!resetArmed) {
        resetArmed = true;
        b.textContent = 'Точно сбросить? Нажмите ещё раз';
        clearTimeout(resetT);
        resetT = setTimeout(() => { resetArmed = false; b.textContent = 'Сбросить прогресс'; }, 3200);
      } else {
        S.stars = {};
        S.current = 1;
        Store.save();
        resetArmed = false;
        b.textContent = 'Сбросить прогресс';
        stagesRendered = false;
        refreshHome();
        show('home');
        toast('Прогресс сброшен');
      }
    });

    document.addEventListener('keydown', (e) => {
      if (e.target && e.target.tagName === 'INPUT') return;
      if (currentScreen !== 'game') return;
      if (e.key === 'r' || e.key === 'R' || e.key === 'к' || e.key === 'К') game.restart();
      if (e.key === 'Escape') back('home');
      if (e.key === 'h' || e.key === 'р') game.hint();
    });

    document.addEventListener('visibilitychange', () => {
      if (document.hidden) { game.board.stop(); game.bagView.stop(); }
      else if (currentScreen === 'game') { game.board.start(); game.bagView.start(); }
    });

    window.addEventListener('resize', () => {
      if (currentScreen === 'game') { game.board.layout(); game.bagView.resize(); }
    });
  }

  /* -------------------------------- запуск -------------------------------- */

  game.init();
  bindUI();
  updateSoundIcon();
  refreshHome();

  /* отладочные ссылки: #level=29&fill=0.6, #screen=stages, #diag=1 */
  (function devHash() {
    try {
      const h = new URLSearchParams(location.hash.replace(/^#/, ''));
      if (h.get('screen') === 'stages') show('stages');
      const lv = parseInt(h.get('level') || '', 10);
      if (lv) game.start(lv, 'home');
      if (h.get('auto') === '1') {
        /* автоигра: проходит уровень через тот же обработчик, что и тап */
        let guard = 0;
        const step = () => {
          if (guard++ > 6000) { document.title = 'AUTO timeout left=' + game.board.filledCount; return; }
          if (game.finished) { document.title = 'AUTO win moves=' + guard + ' bags=' + game.bagsCollected + ' stars=' + game.starsFor() + ' hints=' + game.hintsUsed + ' target=' + Math.ceil(game.level.total / 55); return; }
          if (game.busy) { setTimeout(step, 8); return; }
          const b = game.board, L = game.level;
          let i = -1;
          for (let k = 0; k < b.filled.length; k++) {
            if (!b.filled[k]) continue;
            const cl = M.findCluster(L, b.filled, k, M.CLUSTER_MAX);
            if (game.bag.canAddAll(cl, L)) { i = k; break; }
          }
          if (i < 0) { game.collectBag(); setTimeout(step, 8); return; }
          game.boardTap(i);
          setTimeout(step, 8);
        };
        setTimeout(step, 300);
      }
    } catch (e) { /* ок */ }
  })();

  window.__androidBack = function () {
    const open = $$('.modal.show');
    if (open.length) { open.forEach((m) => closeModal(m.id)); return true; }
    if (currentScreen !== 'home') { back('home'); return true; }
    return false;
  };

  window.__game = game;
  window.__M = M;
  window.__E = E;
})();
