/* ==========================================================================
   КРИСТАЛЛЫ — приложение
   Картинка собрана из шестигранных кристаллов, но цвета перемешаны.
   Тап по группе не на своём месте — она уходит в лоток. Тап по пустому
   месту — подходящие кристаллы из лотка встают туда.
   ========================================================================== */
(function () {
  'use strict';

  const E = window.KristallyEngine;
  const M = window.KristallyModel;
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
      if (!raw) raw = window.__KRISTALLY_STATE__ || null;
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
    complete() {
      [523.25, 659.25, 783.99, 1046.5, 1318.5].forEach((f, i) =>
        setTimeout(() => this.note(f, 0.55, 'triangle', 0.34), i * 95));
    },
    tap() { this.note(880, 0.06, 'sine', 0.1); },
    wrong() {
      this.note(210, 0.14, 'square', 0.1);
      setTimeout(() => this.note(160, 0.18, 'square', 0.09), 90);
    }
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
  function shade(h, amt) {
    const [r, g, b] = hexToRgb(h);
    const f = (v) => Math.round(clamp(amt > 0 ? v + (255 - v) * amt : v * (1 + amt), 0, 255));
    return 'rgb(' + f(r) + ',' + f(g) + ',' + f(b) + ')';
  }
  /* шестигранник с вершиной вверх; rot — небольшой поворот в радианах */
  function hexPath(ctx, cx, cy, r, rot) {
    ctx.beginPath();
    for (let i = 0; i < 6; i++) {
      const a = (rot || 0) - Math.PI / 2 + (i * Math.PI) / 3;
      const x = cx + Math.cos(a) * r, y = cy + Math.sin(a) * r;
      if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    }
    ctx.closePath();
  }
  const easeInOut = (t) => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2);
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

  function toast(msg, ms) {
    const el = $('#toast');
    el.textContent = msg;
    el.classList.add('show');
    clearTimeout(el._t);
    el._t = setTimeout(() => el.classList.remove('show'), ms || 2100);
  }

  /* --------------------------- гранёный кристалл -------------------------- */

  /* Шестигранный камень: 6 граней от центра, светлая площадка, блик. */
  const gemCache = new Map();

  function gemSprite(color, R, dpr, rotIdx) {
    const key = color + '|' + R.toFixed(1) + '|' + dpr + '|' + rotIdx;
    let g = gemCache.get(key);
    if (g) return g;
    const size = Math.ceil(R * 2.4);
    const cv = document.createElement('canvas');
    cv.width = cv.height = Math.ceil(size * dpr);
    const x = cv.getContext('2d');
    x.scale(dpr, dpr);
    const c = size / 2, r = R * 0.93;
    const rot = (rotIdx - 1) * 0.1;

    x.save();
    x.shadowColor = 'rgba(34,24,60,0.4)';
    x.shadowBlur = R * 0.3;
    x.shadowOffsetY = R * 0.12;
    hexPath(x, c, c, r, rot);
    x.fillStyle = shade(color, -0.25);
    x.fill();
    x.restore();

    const body = x.createLinearGradient(c - r, c - r, c + r, c + r);
    body.addColorStop(0, shade(color, 0.36));
    body.addColorStop(0.55, color);
    body.addColorStop(1, shade(color, -0.4));
    hexPath(x, c, c, r, rot);
    x.fillStyle = body;
    x.fill();

    x.save();
    hexPath(x, c, c, r, rot);
    x.clip();
    for (let i = 0; i < 6; i++) {
      const a0 = rot - Math.PI / 2 + (i * Math.PI) / 3, a1 = a0 + Math.PI / 3;
      x.beginPath();
      x.moveTo(c, c);
      x.lineTo(c + Math.cos(a0) * r * 1.06, c + Math.sin(a0) * r * 1.06);
      x.lineTo(c + Math.cos(a1) * r * 1.06, c + Math.sin(a1) * r * 1.06);
      x.closePath();
      const lit = Math.cos((a0 + a1) / 2 + Math.PI * 0.75); /* свет сверху-слева */
      x.fillStyle = lit > 0
        ? 'rgba(255,255,255,' + (0.05 + lit * 0.3) + ')'
        : 'rgba(20,8,40,' + (-lit * 0.3) + ')';
      x.fill();
    }
    const tr = r * 0.5;
    hexPath(x, c - r * 0.03, c - r * 0.05, tr, rot);
    const tg = x.createLinearGradient(c - tr, c - tr, c + tr, c + tr);
    tg.addColorStop(0, 'rgba(255,255,255,0.62)');
    tg.addColorStop(1, 'rgba(255,255,255,0.05)');
    x.fillStyle = tg;
    x.fill();
    x.beginPath();
    x.ellipse(c - r * 0.26, c - r * 0.34, r * 0.16, r * 0.09, -0.6, 0, Math.PI * 2);
    x.fillStyle = 'rgba(255,255,255,0.88)';
    x.fill();
    x.restore();

    hexPath(x, c, c, r * 0.985, rot);
    x.strokeStyle = 'rgba(22,12,44,0.42)';
    x.lineWidth = Math.max(0.7, R * 0.08);
    x.lineJoin = 'round';
    x.stroke();

    g = { cv: cv, size: size };
    gemCache.set(key, g);
    return g;
  }

  /* ------------------------ геометрия фигуры (контур) --------------------- */

  function traceShape(ctx, s, T) {
    const X = (v) => T.cx + (v - T.mx) * T.k * T.scale;
    const Y = (v) => T.cy + (v - T.my) * T.k * T.scale;
    ctx.beginPath();
    if (s.t === 'e') {
      ctx.ellipse(X(s.x), Y(s.y), s.rx * T.k * T.scale, s.ry * T.k * T.scale, 0, 0, Math.PI * 2);
    } else {
      for (let i = 0; i < s.pts.length; i += 2) {
        if (i === 0) ctx.moveTo(X(s.pts[0]), Y(s.pts[1])); else ctx.lineTo(X(s.pts[i]), Y(s.pts[i + 1]));
      }
      ctx.closePath();
    }
  }

  /* рамка фигуры в нормализованных координатах уровня */
  function figureBox(level) {
    const T = level.transform;
    let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
    level.figureDef.parts.forEach((part) => part.shapes.forEach((s) => {
      let b;
      if (s.t === 'e') b = [s.x - s.rx, s.y - s.ry, s.x + s.rx, s.y + s.ry];
      else {
        b = [1e9, 1e9, -1e9, -1e9];
        for (let i = 0; i < s.pts.length; i += 2) {
          b[0] = Math.min(b[0], s.pts[i]); b[2] = Math.max(b[2], s.pts[i]);
          b[1] = Math.min(b[1], s.pts[i + 1]); b[3] = Math.max(b[3], s.pts[i + 1]);
        }
      }
      x0 = Math.min(x0, b[0]); y0 = Math.min(y0, b[1]); x1 = Math.max(x1, b[2]); y1 = Math.max(y1, b[3]);
    }));
    return [(x0 - T.mx) * T.k, (y0 - T.my) * T.k, (x1 - T.mx) * T.k, (y1 - T.my) * T.k];
  }

  /* слой цветных областей и слой тёмного контура (рисуем один раз на размер) */
  function buildFigureLayers(level, T, W, H, dpr) {
    const mk = () => {
      const cv = document.createElement('canvas');
      cv.width = Math.round(W * dpr);
      cv.height = Math.round(H * dpr);
      const x = cv.getContext('2d');
      x.setTransform(dpr, 0, 0, dpr, 0, 0);
      return { cv: cv, x: x };
    };
    const reg = mk(), out = mk();
    const fig = level.figureDef;
    const lw = Math.max(2, T.R * 0.36);

    fig.parts.forEach((part) => {
      const col = level.colors[clamp(part.slot, 0, level.colors.length - 1)];
      part.shapes.forEach((s) => {
        traceShape(reg.x, s, T);
        reg.x.fillStyle = col;
        reg.x.fill();
      });

      /* контур этой части лежит СНАРУЖИ неё и перекрывает старые линии под ней */
      out.x.save();
      out.x.globalCompositeOperation = 'destination-out';
      part.shapes.forEach((s) => { traceShape(out.x, s, T); out.x.fill(); });
      out.x.restore();

      out.x.save();
      out.x.lineJoin = 'round';
      out.x.lineCap = 'round';
      out.x.lineWidth = lw * 2;
      out.x.strokeStyle = '#2a2236';
      part.shapes.forEach((s) => { traceShape(out.x, s, T); out.x.stroke(); });
      out.x.globalCompositeOperation = 'destination-out';
      part.shapes.forEach((s) => { traceShape(out.x, s, T); out.x.fill(); });
      out.x.restore();
    });
    return { region: reg.cv, outline: out.cv };
  }

  /* ------------------------------- доска --------------------------------- */

  class Board {
    constructor(canvas) {
      this.canvas = canvas;
      this.ctx = canvas.getContext('2d');
      this.level = null;
      this.st = null;
      this.game = null;
      this.dpr = Math.min(window.devicePixelRatio || 1, 2.5);
      this.vis = null;      /* что реально нарисовано в клетке: 0 пусто, иначе цвет+1 */
      this.popAt = null;
      this.px = null; this.py = null;
      this.hintOn = true;
      this.hintCells = null; this.hintUntil = 0;
      this.flashCells = null; this.flashUntil = 0; this.flashColor = '#ff5a5a';
      this.bind();
    }

    bind() {
      this.canvas.addEventListener('contextmenu', (e) => e.preventDefault());
      /* тап — группа уходит в лоток; перетаскивание на пустое место
         подходящего цвета — прямой перенос из части в часть */
      const at = (e) => {
        const r = this.canvas.getBoundingClientRect();
        return { x: e.clientX - r.left, y: e.clientY - r.top };
      };
      this.canvas.addEventListener('pointerdown', (e) => {
        if (!this.level || !this.game) return;
        e.preventDefault();
        const p = at(e);
        const i = this.pick(p.x, p.y);
        if (i < 0) return;
        this.drag = { i: i, x0: p.x, y0: p.y, moved: false, id: e.pointerId };
        try { this.canvas.setPointerCapture(e.pointerId); } catch (err) { /* ок */ }
      });
      this.canvas.addEventListener('pointermove', (e) => {
        const d = this.drag;
        if (!d || d.id !== e.pointerId) return;
        const p = at(e);
        if (!d.moved && Math.hypot(p.x - d.x0, p.y - d.y0) > 12) {
          if (!this.game.canDrag(d.i)) { this.drag = null; return; }
          d.moved = true;
          d.cells = this.game.dragGroup(d.i);
        }
        if (d.moved) { d.x = p.x; d.y = p.y; }
      });
      const finish = (e, cancel) => {
        const d = this.drag;
        if (!d || d.id !== e.pointerId) return;
        this.drag = null;
        if (cancel) return;
        const p = at(e);
        if (!d.moved) { this.game.boardTap(d.i); return; }
        const to = this.pick(p.x, p.y);
        this.game.boardDrop(d.i, to);
      };
      this.canvas.addEventListener('pointerup', (e) => finish(e, false));
      this.canvas.addEventListener('pointercancel', (e) => finish(e, true));
      const ro = new ResizeObserver(() => this.layout());
      ro.observe(this.canvas.parentElement);
    }

    start() { if (this.game) this.game.startLoop(); }
    stop() { if (this.game) this.game.stopLoop(); }

    setLevel(level, st) {
      this.level = level;
      this.st = st;
      this.hintCells = null;
      this.flashCells = null;
      this.drag = null;
      this.shineAt = 0;
      this.syncAll();
      /* на старте все кристаллы «живые»: части становятся плоской мозаикой
         только когда игрок действительно их собрал */
      this.zoneDone = new Uint8Array(level.partCount);
      this.zoneAt = new Float64Array(level.partCount);
      this.layout();
      this.kick(3000);
    }

    /* перерисовываем только пока что-то меняется */
    kick(ms) { this.animUntil = Math.max(this.animUntil || 0, performance.now() + (ms || 800)); }

    needsDraw(now) {
      if (!this.level) return false;
      if (now < (this.animUntil || 0)) return true;
      if (this.drag && this.drag.moved) return true;
      if (this.hintCells && now < this.hintUntil) return true;
      if (this.flashCells && now < this.flashUntil) return true;
      if (this.shineAt && now - this.shineAt < 1200) return true;
      return now - (this.lastDraw || 0) > 400;
    }

    syncAll() {
      const L = this.level, st = this.st;
      this.vis = new Uint8Array(L.total);
      for (let i = 0; i < L.total; i++) this.vis[i] = st.balls[i] === M.EMPTY ? 0 : st.balls[i] + 1;
    }

    /* кристаллы «сыплются» сверху вниз при старте уровня */
    intro(now) {
      const L = this.level;
      this.kick(2600);
      this.popAt = new Float64Array(L.total);
      for (let i = 0; i < L.total; i++) {
        this.popAt[i] = now + 120 + (L.cells[i].y + 1) * 260 + ((i * 37) % 11) * 8;
      }
    }

    layout() {
      if (!this.level) return;
      const wrap = this.canvas.parentElement;
      const rect = wrap.getBoundingClientRect();
      const W = Math.max(1, Math.round(rect.width));
      const H = Math.max(1, Math.round(rect.height));
      this.W = W; this.H = H;
      this.dpr = Math.min(window.devicePixelRatio || 1, 2.5);
      this.canvas.width = Math.round(W * this.dpr);
      this.canvas.height = Math.round(H * this.dpr);
      this.canvas.style.width = W + 'px';
      this.canvas.style.height = H + 'px';

      const L = this.level, u = L.beadUnit;
      /* границы берём по КОНТУРУ фигуры и по клеткам — что шире */
      const fb = figureBox(L);
      let minX = fb[0], maxX = fb[2], minY = fb[1], maxY = fb[3];
      for (const c of L.cells) {
        minX = Math.min(minX, c.x - (Math.sqrt(3) / 2) * u); maxX = Math.max(maxX, c.x + (Math.sqrt(3) / 2) * u);
        minY = Math.min(minY, c.y - u); maxY = Math.max(maxY, c.y + u);
      }
      const bw = Math.max(0.001, maxX - minX);
      const bh = Math.max(0.001, maxY - minY);
      const pad = 22;
      const scale = Math.min((W - pad * 2) / bw, (H - pad * 2) / bh);
      this.scale = scale;
      this.cx = W / 2 - ((minX + maxX) / 2) * scale;
      this.cy = H / 2 - ((minY + maxY) / 2) * scale;
      this.R = u * scale;

      this.px = new Float32Array(L.total);
      this.py = new Float32Array(L.total);
      for (let i = 0; i < L.total; i++) {
        this.px[i] = this.cx + L.cells[i].x * scale;
        this.py[i] = this.cy + L.cells[i].y * scale;
      }
      gemCache.clear();
      const T = { cx: this.cx, cy: this.cy, scale: scale, mx: L.transform.mx, my: L.transform.my, k: L.transform.k, R: this.R };
      const layers = buildFigureLayers(L, T, W, H, this.dpr);
      this.regionCv = layers.region;
      this.outlineCv = layers.outline;

      /* швы между частями фигуры: тонкие тёмные линии по рёбрам сот там,
         где область одного цвета разрезана на отдельные части */
      const ox = layers.outline.getContext('2d');
      ox.save();
      ox.lineCap = 'round';
      ox.strokeStyle = '#2a2236';
      ox.lineWidth = Math.max(1.4, this.R * 0.2);
      ox.beginPath();
      for (let i = 0; i < L.total; i++) {
        const nb = L.neighbors[i];
        for (let k = 0; k < nb.length; k++) {
          const j = nb[k];
          if (j < i) continue;
          if (L.cells[i].zone === L.cells[j].zone) continue;
          const mx = (this.px[i] + this.px[j]) / 2, my = (this.py[i] + this.py[j]) / 2;
          const dx = this.px[j] - this.px[i], dy = this.py[j] - this.py[i];
          const len = Math.hypot(dx, dy) || 1;
          const nx = -dy / len, ny = dx / len;
          const h = this.R / 2;
          ox.moveTo(mx - nx * h, my - ny * h);
          ox.lineTo(mx + nx * h, my + ny * h);
        }
      }
      ox.stroke();
      ox.restore();
      /* слой сцены: сюда рисуем кристаллы, потом обрезаем по силуэту */
      const sc = document.createElement('canvas');
      sc.width = this.canvas.width;
      sc.height = this.canvas.height;
      const sx = sc.getContext('2d');
      sx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
      this.sceneCv = sc;
      this.sceneX = sx;
      this.kick(1200);
    }

    cellPoint(i) { return { x: this.px[i], y: this.py[i] }; }

    pick(x, y) {
      if (!this.level) return -1;
      const L = this.level;
      let best = -1, bestD = this.R * this.R * 3.2;
      for (let i = 0; i < L.total; i++) {
        const dx = x - this.px[i], dy = y - this.py[i];
        const d = dx * dx + dy * dy;
        if (d < bestD) { bestD = d; best = i; }
      }
      return best;
    }

    hint(cells, ms) { this.hintCells = new Set(cells); this.hintUntil = performance.now() + (ms || 2600); this.kick(ms || 2600); }
    flash(cells, ms) { this.flashCells = new Set(cells); this.flashUntil = performance.now() + (ms || 450); this.kick(ms || 450); }

    draw(now) {
      const L = this.level;
      if (!L || !this.px) return;
      this.lastDraw = now;
      this.drawCount = (this.drawCount || 0) + 1;
      const R = this.R;
      const out = this.ctx, ctx = this.sceneX;
      const dpr = this.dpr;
      out.setTransform(dpr, 0, 0, dpr, 0, 0);
      out.clearRect(0, 0, this.W, this.H);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, this.W, this.H);

      /* полупрозрачная подложка цвета областей */
      ctx.globalAlpha = 0.4;
      ctx.drawImage(this.regionCv, 0, 0, this.W, this.H);
      ctx.globalAlpha = 1;

      /* пустые места: подложка в цвет камней, полупрозрачная */
      for (let i = 0; i < L.total; i++) {
        if (this.vis[i]) continue;
        const col = L.colors[L.cells[i].target];
        hexPath(ctx, this.px[i], this.py[i], R * 0.94, 0);
        ctx.fillStyle = rgba(col, 0.5);
        ctx.fill();
        ctx.strokeStyle = rgba('#ffffff', 0.55);
        ctx.lineWidth = Math.max(1, R * 0.08);
        ctx.stroke();
      }

      /* какие части фигуры уже собраны — те становятся плоской мозаикой */
      const zoneDone = new Uint8Array(L.partCount).fill(1);
      for (let i = 0; i < L.total; i++) {
        if (this.vis[i] !== L.cells[i].target + 1) zoneDone[L.cells[i].zone] = 0;
      }

      /* переход «часть собрана» — запоминаем момент для вспышки */
      let allDone = true;
      for (let z = 0; z < L.partCount; z++) {
        if (zoneDone[z] && !this.zoneDone[z]) {
          this.zoneDone[z] = 1;
          this.zoneAt[z] = now;
          this.kick(900);
          if (this.game) this.game.onPartDone(z);
        } else if (!zoneDone[z] && this.zoneDone[z]) {
          this.zoneDone[z] = 0;   /* отмена хода вернула кристаллы */
        }
        if (!this.zoneDone[z]) allDone = false;
      }
      if (allDone && !this.shineAt) this.shineAt = now;

      /* собранные части: плоские соты */
      for (let i = 0; i < L.total; i++) {
        const v = this.vis[i];
        if (!v) continue;
        if (!this.zoneDone[L.cells[i].zone]) continue;
        const col = L.colors[v - 1];
        const t = clamp((now - Math.max(this.popAt[i], this.zoneAt[L.cells[i].zone])) / 320, 0, 1);
        if (now < this.popAt[i]) continue;
        const k = 0.86 + 0.14 * easeOutBack(t);
        hexPath(ctx, this.px[i], this.py[i], R * 0.985 * k, 0);
        ctx.fillStyle = col;
        ctx.fill();
        hexPath(ctx, this.px[i], this.py[i], R * 0.62 * k, 0);
        ctx.fillStyle = 'rgba(255,255,255,' + (0.14 + 0.5 * (1 - t)) + ')';
        ctx.fill();
        hexPath(ctx, this.px[i], this.py[i], R * 0.985 * k, 0);
        ctx.strokeStyle = 'rgba(255,255,255,0.5)';
        ctx.lineWidth = Math.max(0.8, R * 0.07);
        ctx.stroke();
      }

      /* «живые» кристаллы */
      for (let i = 0; i < L.total; i++) {
        const v = this.vis[i];
        if (!v) continue;
        if (this.zoneDone[L.cells[i].zone]) continue;
        const t = clamp((now - this.popAt[i]) / 300, 0, 1);
        if (now < this.popAt[i]) continue;
        /* под объёмным кристаллом — плоская подложка того же цвета:
           между «живыми» кристаллами не остаётся дыр */
        hexPath(ctx, this.px[i], this.py[i], R * 0.99, 0);
        ctx.fillStyle = L.colors[v - 1];
        ctx.fill();
        const sp = gemSprite(L.colors[v - 1], R, dpr, i % 3);
        const k = t < 1 ? 0.3 + 0.7 * easeOutBack(t) : 1;
        const sz = sp.size * k;
        ctx.drawImage(sp.cv, this.px[i] - sz / 2, this.py[i] - sz / 2, sz, sz);
      }

      /* перетаскивание: «призрак» группы под пальцем */
      const dg = this.drag;
      if (dg && dg.moved && dg.cells && dg.cells.length) {
        const color = this.st.balls[dg.i];
        dg.cells.forEach((c) => {
          hexPath(ctx, this.px[c], this.py[c], R * 1.05, 0);
          ctx.fillStyle = 'rgba(255,255,255,0.32)';
          ctx.fill();
        });
        const sp = gemSprite(L.colors[color], R, this.dpr, 1);
        const gs = sp.size * 1.5;
        ctx.globalAlpha = 0.95;
        ctx.drawImage(sp.cv, dg.x - gs / 2, dg.y - gs / 2 - R * 1.6, gs, gs);
        ctx.globalAlpha = 1;
      }

      /* блик по готовой картинке */
      if (this.shineAt) {
        const k = (now - this.shineAt) / 1100;
        if (k >= 0 && k <= 1) {
          const x = -this.W * 0.4 + k * this.W * 1.8;
          const g = ctx.createLinearGradient(x - this.W * 0.18, 0, x + this.W * 0.18, this.H * 0.4);
          g.addColorStop(0, 'rgba(255,255,255,0)');
          g.addColorStop(0.5, 'rgba(255,255,255,0.7)');
          g.addColorStop(1, 'rgba(255,255,255,0)');
          ctx.fillStyle = g;
          ctx.fillRect(0, 0, this.W, this.H);
        }
      }

      /* обрезаем всё по силуэту: за контур ничего не выходит */
      ctx.globalCompositeOperation = 'destination-in';
      ctx.drawImage(this.regionCv, 0, 0, this.W, this.H);
      ctx.globalCompositeOperation = 'source-over';

      out.drawImage(this.sceneCv, 0, 0, this.W, this.H);

      /* подсказка и вспышка — уже поверх, их тоже держим внутри силуэта */
      if (this.hintCells && now < this.hintUntil && this.hintOn) {
        const pulse = 0.5 + 0.5 * Math.sin(now / 150);
        this.hintCells.forEach((i) => {
          hexPath(out, this.px[i], this.py[i], R * 1.04, 0);
          out.fillStyle = 'rgba(255,255,255,' + (0.18 + 0.25 * pulse) + ')';
          out.fill();
          out.strokeStyle = 'rgba(255,255,255,0.95)';
          out.lineWidth = Math.max(1.5, R * 0.14);
          out.stroke();
        });
      }
      if (this.flashCells && now < this.flashUntil) {
        const k = (this.flashUntil - now) / 450;
        this.flashCells.forEach((i) => {
          hexPath(out, this.px[i], this.py[i], R * 1.02, 0);
          out.strokeStyle = 'rgba(255,70,90,' + clamp(k, 0, 1) + ')';
          out.lineWidth = Math.max(1.5, R * 0.16);
          out.stroke();
        });
      }

      /* тёмный контур картинки сверху */
      out.drawImage(this.outlineCv, 0, 0, this.W, this.H);

      /* выделение — поверх всего, чтобы его было видно на любом фоне */
      const sel = this.st && this.st.sel;
      if (sel) {
        const pulse = 0.5 + 0.5 * Math.sin(now / 160);
        if (sel.from === 'board') {
          for (const c of sel.cells) {
            /* тёмный обод + белый блик: выделение видно на любом цвете */
            hexPath(out, this.px[c], this.py[c], R * 1.08, 0);
            out.strokeStyle = 'rgba(24,18,44,' + (0.7 + 0.3 * pulse) + ')';
            out.lineWidth = Math.max(3, R * 0.24);
            out.stroke();
            hexPath(out, this.px[c], this.py[c], R * 1.04, 0);
            out.strokeStyle = 'rgba(255,255,255,' + (0.85 + 0.15 * pulse) + ')';
            out.lineWidth = Math.max(1.6, R * 0.12);
            out.stroke();
          }
        }
        /* куда можно поставить — пульсирующая подсветка */
        for (let i = 0; i < L.total; i++) {
          if (this.vis[i] || L.cells[i].target !== sel.color) continue;
          hexPath(out, this.px[i], this.py[i], R * 1.0, 0);
          out.fillStyle = 'rgba(255,255,255,' + (0.10 + 0.16 * pulse) + ')';
          out.fill();
          out.strokeStyle = 'rgba(24,18,44,' + (0.45 + 0.25 * pulse) + ')';
          out.lineWidth = Math.max(1.4, R * 0.12);
          out.stroke();
        }
      }


    }
  }

  /* ----------------------------- миниатюры ------------------------------- */

  /* Готовая картинка уровня: собранная мозаика из сот с тёмным контуром —
     то, что видит игрок в конце уровня. */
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

    const u = level.beadUnit;
    const fb = figureBox(level);
    let minX = fb[0], maxX = fb[2], minY = fb[1], maxY = fb[3];
    for (const c of level.cells) {
      minX = Math.min(minX, c.x - (Math.sqrt(3) / 2) * u); maxX = Math.max(maxX, c.x + (Math.sqrt(3) / 2) * u);
      minY = Math.min(minY, c.y - u); maxY = Math.max(maxY, c.y + u);
    }
    const bw = Math.max(0.001, maxX - minX);
    const bh = Math.max(0.001, maxY - minY);
    const pad = opts.pad == null ? 7 : opts.pad;
    const scale = Math.min((w - pad * 2) / bw, (h - pad * 2) / bh);
    const cx = w / 2 - ((minX + maxX) / 2) * scale;
    const cy = h / 2 - ((minY + maxY) / 2) * scale;
    const R = u * scale;
    const T = { cx: cx, cy: cy, scale: scale, mx: level.transform.mx, my: level.transform.my, k: level.transform.k, R: Math.max(R, 3) };
    const layers = buildFigureLayers(level, T, w, h, dpr);

    /* соты рисуем на отдельном слое и режем по силуэту — как на доске */
    const sc = document.createElement('canvas');
    sc.width = canvas.width; sc.height = canvas.height;
    const sx = sc.getContext('2d');
    sx.setTransform(dpr, 0, 0, dpr, 0, 0);
    sx.drawImage(layers.region, 0, 0, w, h);
    for (const c of level.cells) {
      const px = cx + c.x * scale, py = cy + c.y * scale;
      hexPath(sx, px, py, R * 0.985, 0);
      sx.fillStyle = level.colors[c.target];
      sx.fill();
      if (R > 2.2) {
        hexPath(sx, px, py, R * 0.985, 0);
        sx.strokeStyle = 'rgba(255,255,255,0.5)';
        sx.lineWidth = Math.max(0.6, R * 0.07);
        sx.stroke();
      }
    }
    sx.globalCompositeOperation = 'destination-in';
    sx.drawImage(layers.region, 0, 0, w, h);
    ctx.drawImage(sc, 0, 0, w, h);
    ctx.drawImage(layers.outline, 0, 0, w, h);
  }

  /* -------------------------------- лоток -------------------------------- */

  class Tray {
    constructor(canvas) {
      this.canvas = canvas;
      this.ctx = canvas.getContext('2d');
      this.st = null;
      this.dpr = Math.min(window.devicePixelRatio || 1, 2.5);
      this.disp = new Map();     /* id → {x,y}: где кристалл нарисован сейчас */
      this.arrive = new Map();   /* id → время прилёта (до него не рисуем) */
      this.landed = new Map();   /* id → когда приземлился (для пружинки) */
      this.W = 300; this.H = 80; this.rt = 10;
      const ro = new ResizeObserver(() => this.resize());
      ro.observe(canvas.parentElement);
    }

    setState(st) {
      this.st = st;
      this.disp.clear();
      this.arrive.clear();
      this.landed.clear();
      this.resize();
      this.snap();
      this.bindTap();
    }

    kickSel() { this.selUntil = performance.now() + 600; }

    /* тап по лотку: выделить кристаллы этого цвета */
    bindTap() {
      if (this._bound) return;
      this._bound = true;
      this.canvas.addEventListener('pointerdown', (e) => {
        if (!this.st || !this.game) return;
        const r = this.canvas.getBoundingClientRect();
        const x = e.clientX - r.left, y = e.clientY - r.top;
        let best = null, bestD = 1e9;
        for (const it of this.st.tray) {
          const p = this.displayPoint(it.id, 0);
          const d = (p.x - x) * (p.x - x) + (p.y - y) * (p.y - y);
          if (d < bestD) { bestD = d; best = it; }
        }
        if (!best || bestD > (this.rt * 2.2) * (this.rt * 2.2)) {
          this.game.trayTapEmpty();
          return;
        }
        e.preventDefault();
        this.game.trayTap(best.id);
      });
    }

    resize() {
      const wrap = this.canvas.parentElement;
      const r = wrap.getBoundingClientRect();
      this.W = Math.max(1, Math.round(r.width));
      this.H = Math.max(1, Math.round(r.height));
      this.dpr = Math.min(window.devicePixelRatio || 1, 2.5);
      this.canvas.width = Math.round(this.W * this.dpr);
      this.canvas.height = Math.round(this.H * this.dpr);
      this.canvas.style.width = this.W + 'px';
      this.canvas.style.height = this.H + 'px';
      this.calc();
    }

    /* число рядов подбираем так, чтобы кристаллы были как можно крупнее */
    calc() {
      const cap = this.st ? this.st.cap : 40;
      const padX = 10, padY = 8;
      const iw = Math.max(10, this.W - padX * 2), ih = Math.max(10, this.H - padY * 2);
      let best = null;
      for (let rows = 1; rows <= 4; rows++) {
        const perRow = Math.ceil(cap / rows);
        const rt = Math.min(iw / ((perRow + 0.5) * Math.sqrt(3)), ih / (1.5 * rows + 0.5));
        if (!best || rt > best.rt * 1.02) best = { rows: rows, perRow: perRow, rt: rt };
      }
      this.rows = best.rows; this.perRow = best.perRow; this.rt = best.rt;
      this.padX = padX; this.padY = padY;
      this.stepX = Math.sqrt(3) * this.rt;
      this.stepY = 1.5 * this.rt;
      const usedW = (this.perRow + 0.5) * this.stepX;
      this.x0 = (this.W - usedW) / 2 + this.stepX / 2;
      this.y0 = this.H - padY - this.rt;
    }

    slotPoint(k) {
      const row = Math.floor(k / this.perRow), col = k % this.perRow;
      return { x: this.x0 + col * this.stepX + (row & 1 ? this.stepX / 2 : 0), y: this.y0 - row * this.stepY };
    }

    /* мгновенно расставить всех по местам (после отмены, нового уровня) */
    snap() {
      this.arrive.clear();
      const tray = this.st ? this.st.tray : [];
      const keep = new Set();
      tray.forEach((t, k) => { keep.add(t.id); this.disp.set(t.id, this.slotPoint(k)); });
      this.disp.forEach((v, id) => { if (!keep.has(id)) this.disp.delete(id); });
    }

    /* после анимации падения все кристаллы считаются прилетевшими */
    snapArrivals() {
      const now = performance.now();
      this.arrive.forEach((t, id) => { if (t <= now) this.arrive.delete(id); });
    }

    displayPoint(id, fallbackIndex) {
      const d = this.disp.get(id);
      return d ? { x: d.x, y: d.y } : this.slotPoint(fallbackIndex || 0);
    }

    draw(now, dt) {
      const ctx = this.ctx;
      ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
      ctx.clearRect(0, 0, this.W, this.H);
      if (!this.st) return;
      const L = this.st.level;
      const ease = 1 - Math.exp(-dt * 16);
      const tray = this.st.tray;
      for (let k = 0; k < tray.length; k++) {
        const it = tray[k];
        const target = this.slotPoint(k);
        let d = this.disp.get(it.id);
        if (!d) { d = { x: target.x, y: target.y }; this.disp.set(it.id, d); }
        d.x += (target.x - d.x) * ease;
        d.y += (target.y - d.y) * ease;
        const at = this.arrive.get(it.id);
        if (at && now < at) continue;
        const sp = gemSprite(L.colors[it.c], this.rt, this.dpr, it.id % 3);
        const selNow = this.st.sel && this.st.sel.from === 'tray' && this.st.sel.items.indexOf(it.id) >= 0;
        if (selNow) {
          const pulse = 0.5 + 0.5 * Math.sin(now / 160);
          ctx.beginPath();
          ctx.arc(d.x, d.y, this.rt * 1.15, 0, Math.PI * 2);
          ctx.strokeStyle = 'rgba(255,255,255,' + (0.75 + 0.25 * pulse) + ')';
          ctx.lineWidth = Math.max(2, this.rt * 0.3);
          ctx.stroke();
        }
        const ld = this.landed.get(it.id);
        let sc = 1, lift = 0;
        if (ld) {
          const q = (now - ld) / 280;
          if (q >= 0 && q < 1) { sc = 1 + 0.22 * Math.sin(q * Math.PI); lift = -Math.sin(q * Math.PI) * this.rt * 0.35; }
          else if (q >= 1) this.landed.delete(it.id);
        }
        const sz = sp.size * sc;
        ctx.drawImage(sp.cv, d.x - sz / 2, d.y - sz / 2 + lift, sz, sz);
      }
    }
  }

  /* ----------------------- полёты кристаллов (поверх всего) ---------------- */

  class FX {
    constructor(canvas) {
      this.canvas = canvas;
      this.ctx = canvas.getContext('2d');
      this.list = [];
      this.epoch = 0;
      this.W = 1; this.H = 1;
      this.dpr = Math.min(window.devicePixelRatio || 1, 2.5);
      const ro = new ResizeObserver(() => this.resize());
      ro.observe(canvas.parentElement);
    }

    resize() {
      const r = this.canvas.parentElement.getBoundingClientRect();
      this.W = Math.max(1, Math.round(r.width));
      this.H = Math.max(1, Math.round(r.height));
      this.dpr = Math.min(window.devicePixelRatio || 1, 2.5);
      this.canvas.width = Math.round(this.W * this.dpr);
      this.canvas.height = Math.round(this.H * this.dpr);
      this.canvas.style.width = this.W + 'px';
      this.canvas.style.height = this.H + 'px';
    }

    clear() { this.list.length = 0; this.epoch++; }

    /* координаты холста → координаты слоя полётов */
    toFx(el, p) {
      const a = el.getBoundingClientRect(), b = this.canvas.getBoundingClientRect();
      return { x: a.left - b.left + p.x, y: a.top - b.top + p.y };
    }

    add(f) {
      f.epoch = this.epoch;
      this.list.push(f);
    }

    draw(now, spriteFor) {
      const ctx = this.ctx;
      ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
      ctx.clearRect(0, 0, this.W, this.H);
      for (let k = this.list.length - 1; k >= 0; k--) {
        const f = this.list[k];
        const t = (now - f.t0) / f.dur;
        if (t >= 0 && !f.started) { f.started = true; if (f.epoch === this.epoch && f.onStart) f.onStart(); }
        if (t >= 1) {
          this.list.splice(k, 1);
          if (f.epoch === this.epoch && f.onLand) f.onLand();
          continue;
        }
        const sp = spriteFor(f.color);
        if (t < 0) {
          if (f.holdStart) ctx.drawImage(sp.cv, f.x0 - (sp.size * f.s0) / 2, f.y0 - (sp.size * f.s0) / 2, sp.size * f.s0, sp.size * f.s0);
          continue;
        }
        let x, y, e;
        if (f.fall) {
          /* падает как живой: x выравнивается плавно, y разгоняется (t²) */
          e = t * t * (1.6 - 0.6 * t);
          x = f.x0 + (f.x1 - f.x0) * easeInOut(Math.min(1, t * 1.15));
          y = f.y0 + (f.y1 - f.y0) * e - Math.sin(Math.PI * Math.min(1, t * 2.2)) * f.arc * (t < 0.45 ? 1 : 0);
        } else {
          e = easeInOut(t);
          x = f.x0 + (f.x1 - f.x0) * e;
          y = f.y0 + (f.y1 - f.y0) * e - Math.sin(Math.PI * t) * f.arc;
        }
        const s = f.s0 + (f.s1 - f.s0) * Math.min(1, e);
        const sz = sp.size * s;
        ctx.drawImage(sp.cv, x - sz / 2, y - sz / 2, sz, sz);
      }
    }

    update() {
      if (!this.sorter) return;
      this.count.textContent = this.sorter.trayTotal + ' / ' + this.sorter.trayCapacity;
      this.grid.style.setProperty('--tray-columns', Math.ceil(this.sorter.trayCapacity / 2));
      this.grid.replaceChildren();
      for (const color of this.sorter.tray) {
        const bead = document.createElement('i');
        bead.className = 'tray-marble';
        bead.style.setProperty('--sort-color', this.level.colors[color]);
        bead.setAttribute('aria-hidden', 'true');
        this.grid.appendChild(bead);
      }
      this.grid.setAttribute('aria-label', 'Шариков в лотке: ' + this.sorter.trayTotal);
    }
  }

  /* -------------------------------- игра --------------------------------- */

  const capCache = new Map();

  const game = {
    board: null, tray: null, fx: null,
    st: null, level: null, par: 0,
    hintsUsed: 0, finished: false, returnTo: 'home',
    running: false, lastT: 0, raf: 0,

    init() {
      this.board = new Board($('#board'));
      this.board.game = this;
      this.tray = new Tray($('#tray'));
      this.tray.game = this;
      this.fx = new FX($('#fx'));
      this.loop = this.loop.bind(this);
    },

    startLoop() {
      if (this.running) return;
      this.running = true;
      this.lastT = performance.now();
      this.raf = requestAnimationFrame(this.loop);
    },
    stopLoop() { this.running = false; cancelAnimationFrame(this.raf); },

    loop() {
      if (!this.running) return;
      const t = performance.now();
      const dt = Math.min(0.05, Math.max(0, (t - this.lastT) / 1000));
      this.lastT = t;
      const busy = this.fx.list.length > 0;
      if (busy) this.board.kick(300);
      if (busy || this.board.needsDraw(t)) this.board.draw(t);
      this.tray.draw(t, dt);
      this.fx.draw(t, (color) => gemSprite(color, this.board.R || 12, this.fx.dpr, 1));
      this.raf = requestAnimationFrame(this.loop);
    },

    start(n, from) {
      n = clamp(n, 1, LEVELS);
      this.returnTo = from || 'home';
      const L = E.getLevel(n);
      const balls = E.startBalls(L);
      let info = capCache.get(n);
      if (!info) { info = M.findCap(L, balls); capCache.set(n, info); }

      this.level = L;
      this.par = info.par;
      this.st = M.createState(L, balls, info.cap);
      this.hintsUsed = 0;
      this.finished = false;
      this.fx.clear();
      this.board.hintOn = !!S.hints;
      this.board.setLevel(L, this.st);
      this.board.intro(performance.now());
      this.tray.setState(this.st);
      this.updateHUD();
      $('#level-label').textContent = 'Уровень ' + n;
      show('game');
      Sound.resume();
      requestAnimationFrame(() => {
        this.board.layout();
        this.tray.resize();
        this.tray.snap();
        this.fx.resize();
        this.board.intro(performance.now());
        this.board.start();
      });
      if (n === 1 && !Object.keys(S.stars).length) {
        setTimeout(() => toast('Тап по кристаллам не на своём месте — они упадут в лоток. Тап по пустому месту — подходящие встанут туда. Можно перетащить группу сразу на пустую подложку нужного цвета', 6500), 1500);
      }
    },

    updateHUD() {
      const L = this.level, st = this.st;
      if (!L || !st) return;
      const ok = M.correctCount(L, st.balls);
      $('#level-count').textContent = ok + ' / ' + L.total;
      $('#bar-fill').style.width = (ok / L.total) * 100 + '%';
      $('#tray-count').textContent = st.tray.length + ' / ' + st.cap;
      $('#tray-box').classList.toggle('full', st.tray.length >= st.cap - 2);
      $('#btn-totray').classList.toggle('active', !!(st.sel && st.sel.from === 'board'));
    },

    boardTap(i) {
      if (!this.st || this.finished) return;
      const L = this.level, st = this.st;
      this.board.kick(1600);
      const cur = st.balls[i];

      if (cur === M.EMPTY) { this.tapEmpty(i); return; }

      if (cur === L.cells[i].target) {
        /* свой цвет — только снимаем выделение */
        M.clearSelection(st);
        this.tray.kickSel();
        Sound.note(320, 0.05, 'sine', 0.07);
        return;
      }
      const sel = M.selectBoard(st, i);
      if (sel) {
        Sound.tap();
        vibe(8);
        this.board.hint(sel.cells, 600);
      }
      this.tray.kickSel();
    },

    /* тап по пустому месту: переносим туда выделенное, если цвет совпал */
    tapEmpty(i) {
      const st = this.st, L = this.level, board = this.board, tray = this.tray, fx = this.fx;
      if (!st.sel) {
        toast('Сначала выделите группу кристаллов или кристаллы в лотке');
        Sound.wrong(); vibe(10);
        board.flash([i], 350);
        return;
      }
      if (L.cells[i].target !== st.sel.color) {
        toast('Подложка другого цвета — сюда эти кристаллы не встанут');
        Sound.wrong(); vibe(14);
        board.flash([i], 500);
        return;
      }
      const fromTray = st.sel.from === 'tray';
      const startPoints = fromTray
        ? st.sel.items.map((id) => tray.displayPoint(id, 0))
        : st.sel.cells.map((c) => board.cellPoint(c));
      const res = M.toBoard(st, i);
      if (!res.ok) {
        if (res.reason === 'noroom') toast('Свободного места этого цвета нет');
        else if (res.reason === 'occupied') toast('Это место уже занято');
        Sound.wrong(); vibe(12);
        return;
      }
      const now = performance.now();
      const col = L.colors[res.color];
      res.pairs.forEach((pr, j) => {
        const a = fromTray
          ? fx.toFx(tray.canvas, startPoints[j] || startPoints[0])
          : fx.toFx(board.canvas, board.cellPoint(pr.from));
        const b = fx.toFx(board.canvas, board.cellPoint(pr.to));
        const delay = Math.min(j * 16, 300), dur = 470;
        fx.add({
          x0: a.x, y0: a.y, x1: b.x, y1: b.y,
          s0: fromTray ? tray.rt / (board.R || tray.rt) : 1, s1: 1,
          t0: now + delay, dur: dur, arc: board.R * 1.8,
          color: col, holdStart: fromTray,
          onStart: () => { if (!fromTray) board.vis[pr.from] = 0; },
          onLand: () => { board.vis[pr.to] = pr.color + 1; Sound.plink(clamp(Math.floor(j / 2), 0, 9)); }
        });
      });
      vibe(12);
      this.board.kick(1200);
      this.tray.kickSel();
      this.updateHUD();
      if (res.win) this.scheduleWin(560 + Math.min(res.pairs.length * 16, 280));
    },

    /* тап по кристаллу в лотке — выделить его цвет */
    trayTap(id) {
      if (!this.st || this.finished) return;
      M.selectTray(this.st, id);
      Sound.tap();
      vibe(8);
      this.tray.kickSel();
      this.board.kick(600);
    },

    /* тап по пустой части лотка — снять выделение */
    trayTapEmpty() {
      if (!this.st) return;
      M.clearSelection(this.st);
      this.tray.kickSel();
      this.board.kick(400);
    },

    /* отправить выделенную группу в лоток */
    sendToTray() {
      const st = this.st, L = this.level, board = this.board, tray = this.tray, fx = this.fx;
      if (!st || this.finished) return;
      if (!st.sel || st.sel.from !== 'board') {
        toast('Выделите группу кристаллов на картинке');
        return;
      }
      const cells = st.sel.cells.slice();
      const color = st.sel.color;
      const res = M.toTray(st);
      if (!res.ok) {
        if (res.reason === 'full') { toast('Лоток полон — сначала поставьте кристаллы на места'); Sound.wrong(); vibe(14); }
        return;
      }
      const now = performance.now();
      const col = L.colors[color];
      res.cells.forEach((cell, j) => {
        /* куда именно прилетит: считаем по будущей позиции в лотке */
        const idx = j;
        const a = fx.toFx(board.canvas, board.cellPoint(cell));
        const b = fx.toFx(tray.canvas, tray.slotPoint(idx));
        const delay = Math.min(j * 16, 300), dur = 520;
        fx.add({
          x0: a.x, y0: a.y, x1: b.x, y1: b.y,
          s0: 1, s1: tray.rt / (board.R || tray.rt),
          t0: now + delay, dur: dur, arc: board.R * 1.4, fall: true,
          color: col,
          onStart: () => { board.vis[cell] = 0; }
        });
      });
      Sound.plink(clamp(Math.floor(res.cells.length / 3), 0, 8));
      vibe(10);
      this.board.kick(1000);
      tray.kickSel();
      this.updateHUD();
      if (res.left > 0) toast('В лоток ушло ' + res.moved + ', осталось ' + res.left);
      /* лоток должен показать прилёт: снимем «прибытие» после анимации */
      setTimeout(() => tray.snapArrivals(), 560);
    },

    /* можно ли тащить: только кристалл не на своём месте */
    canDrag(i) {
      if (!this.st || this.finished) return false;
      const v = this.st.balls[i];
      return v !== M.EMPTY && v !== this.level.cells[i].target;
    },

    dragGroup(i) {
      return M.findCluster(this.level, this.st.balls, i);
    },

    /* перетащили группу на пустое место — это выделение + перенос */
    boardDrop(from, to) {
      if (!this.st || this.finished) return;
      if (to < 0) { M.clearSelection(this.st); this.tray.kickSel(); return; }
      M.selectBoard(this.st, from);
      this.tapEmpty(to);
    },

    onPartDone() {
      Sound.complete();
      vibe(16);
    },

    scheduleWin(ms) {
      this.finished = true;
      /* пауза: игрок видит собранную картинку целиком, потом — окно победы */
      setTimeout(() => this.complete(), ms + 1300);
    },

    hint() {
      if (!this.st || this.finished) return;
      if (!S.hints) { toast('Подсказки выключены в настройках'); return; }
      const mv = M.hint(this.st);
      this.hintsUsed++;
      if (!mv) { toast('Ходов нет — отмените последний ход'); return; }
      if (mv.type === 'move') {
        const L = this.level, st = this.st;
        this.board.hint(M.findCluster(L, st.balls, mv.from).concat([mv.to]), 3000);
        toast('Выделите подсвеченную группу и тапните по пустому месту того же цвета');
        return;
      }
      if (mv.type === 'place') {
        const L = this.level, st = this.st;
        const comp = [mv.cell];
        for (let h = 0; h < comp.length && comp.length < 30; h++) {
          for (const j of L.neighbors[comp[h]]) {
            if (st.balls[j] === M.EMPTY && L.cells[j].target === L.cells[mv.cell].target && comp.indexOf(j) < 0) comp.push(j);
          }
        }
        this.board.hint(comp, 2600);
        toast('Выделите в лотке кристаллы этого цвета и тапните по подсвеченному месту');
      } else {
        this.board.hint(mv.cells, 2600);
        toast('Выделите подсвеченную группу, затем нажмите «В лоток»');
      }
    },

    undo() {
      if (!this.st || this.finished) return;
      this.board.kick(1500);
      if (!M.undo(this.st)) { toast('Нечего отменять'); return; }
      this.fx.clear();
      this.board.syncAll();
      this.board.popAt.fill(0);
      this.tray.snap();
      this.updateHUD();
      Sound.tap();
    },

    clearTray() {
      if (!this.level || this.busy || this.finished) return;
      const restored = this.sorter.returnTrayToBoard();
      if (restored.length === 0) {
        toast('Лоток уже пуст');
        return;
      }
      this.board.syncState(this.sorter, restored);
      this.sortView.update();
      this.updateHUD();
      toast('Шарики случайно возвращены на поле');
    },

    startAreaSort() {
      if (!this.level || this.busy || this.finished) return;
      this.selectingArea = !this.selectingArea;
      this.board.areaRect = null;
      this.board.dragStart = null;
      toast(this.selectingArea
        ? 'Проведите по участку поля: не больше 5% шариков'
        : 'Выбор участка отменён');
    },

    finishAreaSelection(indices) {
      if (!this.selectingArea) return;
      this.selectingArea = false;
      const completedBefore = this.sorter.completedSections;
      const moved = this.sorter.autoSortArea(indices);
      if (moved === 0) {
        toast('В этом участке пока нечего разложить');
        return;
      }
      this.board.syncState(this.sorter, indices);
      this.sortView.update();
      this.updateHUD();
      Sound.plink(Math.min(6, moved));
      if (this.sorter.completedSections > completedBefore) {
        toast('Собрана часть мозаики: ' + this.sorter.completedSections +
          ' / ' + this.sorter.sectionCount);
      }
      if (this.sorter.isComplete()) setTimeout(() => this.finish(), 420);
      else if (this.sorter.completedSections === completedBefore) {
        toast('Шарики участка заняли верные места');
      }
    },

    expandTray() {
      if (!this.level || this.busy || this.finished) return;
      const capacity = this.sorter.increaseTrayCapacity();
      this.sortView.update();
      toast('Вместимость лотка: ' + capacity);
    },

    restart() {
      if (!this.level) return;
      this.start(this.level.n, this.returnTo);
    },

    starsFor() {
      const moves = this.st.moves;
      if (this.hintsUsed === 0 && moves <= this.par * 1.25 + 6) return 3;
      if (moves <= this.par * 1.8 + 10) return 2;
      return 1;
    },

    complete() {
      const L = this.level;
      if (!L) return;
      const n = L.n;
      const stars = this.starsFor();
      const old = S.stars[n] || 0;
      S.stars[n] = Math.max(old, stars);
      if (n >= S.current) S.current = clamp(n + 1, 1, LEVELS);
      Store.save();
      Sound.complete();
      vibe(18);
      drawThumb($('#win-art'), L, { pad: 6 });
      $('#win-title').textContent = 'Уровень собран!';
      $('#win-sub').textContent = 'Уровень ' + n + ' · ' + L.figureTitle + ' · ходов: ' + this.st.moves;
      const starEls = $$('#win-stars i');
      starEls.forEach((el, k) => el.classList.toggle('on', k < stars));
      openModal('modal-win');
      refreshHome();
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
    if (name !== 'game') game.board.stop();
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
        if (t === 'totray') game.sendToTray();
        if (t === 'undo') game.undo();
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
      if (document.hidden) game.board.stop();
      else if (currentScreen === 'game') game.board.start();
    });

    window.addEventListener('resize', () => {
      if (currentScreen === 'game') game.board.layout();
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
      if (h.get('diag') === '1') {
        setTimeout(() => {
          const b = game.board;
          let vis = 0; for (let i = 0; i < b.vis.length; i++) if (b.vis[i]) vis++;
          let minP = 1e12, maxP = 0; for (let i = 0; i < b.popAt.length; i++) { minP = Math.min(minP, b.popAt[i]); maxP = Math.max(maxP, b.popAt[i]); }
          document.title = 'DIAG running=' + game.running + ' vis=' + vis + '/' + b.vis.length + ' now=' + Math.round(performance.now()) +
            ' popMin=' + Math.round(minP) + ' popMax=' + Math.round(maxP) + ' R=' + (b.R || 0).toFixed(1) + ' W=' + b.W + ' H=' + b.H;
        }, 2500);
      }
      if (parseInt(h.get('play') || '0', 10) > 0) {
        /* сыграть N ходов лучшим ходом и остановиться — для скриншотов */
        let left = parseInt(h.get('play'), 10);
        const stepN = () => {
          if (left-- <= 0 || game.finished) return;
          const mv = M.bestMove(game.st);
          if (!mv) return;
          if (mv.type === 'move') game.boardDrop(mv.from, mv.to); else game.boardTap(mv.type === 'place' ? mv.cell : mv.cells[0]);
          setTimeout(stepN, 700);
        };
        setTimeout(stepN, 1300);
      }
      if (h.get('pick') === '1') {
        /* для скриншотов: выделить группу, как это делает игрок */
        setTimeout(() => {
          const st = game.st, L = game.level;
          const groups = M.allClusters(L, st.balls).sort((a, b) => b.length - a.length);
          if (groups.length) {
            const sel = M.selectBoard(st, groups[0][0]);
            game.board.kick(4000);
            game.tray.kickSel();
            /* headless-браузер не крутит rAF без композита — рисуем кадр сами */
            game.board.draw(performance.now());
          } else document.title = 'PICK none';
        }, 1400);
      }
      if (h.get('mt') === '1') {
        /* прогон через те же методы, что вызывает тап, но без pointer-событий */
        let guard = 0;
        const step = () => {
          try {
          if (guard++ > 600) { document.title = 'MT timeout'; return; }
          if (game.finished) { document.title = 'MT win moves=' + game.st.moves; return; }
          const st = game.st, L = game.level, mv = M.bestMove(st);
          if (!mv) { document.title = 'MT stuck'; return; }
          if (mv.type === 'move') { M.selectBoard(st, mv.from); game.boardTap(mv.to); }
          else if (mv.type === 'place') {
            const it = st.tray.find((t) => t.c === L.cells[mv.cell].target);
            if (!it) { document.title = 'MT no item'; return; }
            M.selectTray(st, it.id); game.boardTap(mv.cell);
          } else { M.selectBoard(st, mv.cells[0]); game.sendToTray(); }
          } catch (err) { document.title = 'MT ERROR: ' + (err && err.message) + ' @ ' + (err && err.stack ? err.stack.split('\n')[1] : ''); return; }
          setTimeout(step, 4);
        };
        setTimeout(step, 400);
      }
      if (h.get('ptest') === '1') {
        /* проверка настоящих pointer-событий: тап по кристаллу, тап по пустому
           месту и перетаскивание группы на подложку — как делает палец */
        const out = [];
        const cv = game.board.canvas;
        const ev = (type, x, y) => {
          const r = cv.getBoundingClientRect();
          cv.dispatchEvent(new PointerEvent(type, { clientX: r.left + x, clientY: r.top + y, pointerId: 7, bubbles: true, isPrimary: true }));
        };
        const tapAt = (i) => { const b = game.board; ev('pointerdown', b.px[i], b.py[i]); ev('pointerup', b.px[i], b.py[i]); };
        const dragFromTo = (a, c) => {
          const b = game.board;
          ev('pointerdown', b.px[a], b.py[a]);
          ev('pointermove', b.px[a] + 20, b.py[a] + 20);
          ev('pointermove', b.px[c], b.py[c]);
          ev('pointerup', b.px[c], b.py[c]);
        };
        setTimeout(() => {
          const st = game.st, L = game.level;
          let tapped = 0, placed = 0, dragged = 0, guard = 0;
          while (guard++ < 400 && !game.finished) {
            const mv = M.bestMove(st);
            if (!mv) break;
            const before = M.correctCount(L, st.balls);
            if (mv.type === 'move') {
              const color = st.balls[mv.from];
              dragFromTo(mv.from, mv.to);
              if (st.balls[mv.to] === color) dragged++;
            } else if (mv.type === 'place') {
              const t0 = st.tray.length; tapAt(mv.cell); if (st.tray.length < t0) placed++;
            } else {
              const t0 = st.tray.length; tapAt(mv.cells[0]); if (st.tray.length > t0) tapped++;
            }
            /* кристаллы «в полёте» — отдать анимации долететь */
            game.fx.list.forEach((f) => { f.t0 = -1e9; });
            game.fx.draw(performance.now() + 1e6, () => ({ cv: document.createElement('canvas'), size: 1 }));
            if (guard > 60 && dragged > 0 && placed > 0 && tapped > 0) break;
          }
          document.title = 'PTEST tapped=' + tapped + ' placed=' + placed + ' dragged=' + dragged + ' tray=' + st.tray.length;
        }, 900);
      }
      if (h.get('auto') === '1') {
        /* автоигра: те же шаги, что делает игрок — выделить и переместить */
        let guard = 0;
        const step = () => {
          if (guard++ > 6000) { document.title = 'AUTO timeout left=' + (game.level.total - M.correctCount(game.level, game.st.balls)); return; }
          if (game.finished) {
            document.title = 'AUTO win moves=' + game.st.moves + ' par=' + game.par + ' stars=' + game.starsFor() + ' cap=' + game.st.cap;
            return;
          }
          const st = game.st, L = game.level;
          const mv = M.bestMove(st);
          if (!mv) { document.title = 'AUTO stuck tray=' + st.tray.length + '/' + st.cap; return; }
          if (mv.type === 'move') {
            M.selectBoard(st, mv.from);
            game.boardTap(mv.to);
          } else if (mv.type === 'place') {
            const want = L.cells[mv.cell].target;
            const it = st.tray.find((t) => t.c === want);
            if (!it) { document.title = 'AUTO stuck: нет цвета в лотке'; return; }
            M.selectTray(st, it.id);
            game.boardTap(mv.cell);
          } else {
            M.selectBoard(st, mv.cells[0]);
            game.sendToTray();
          }
          setTimeout(step, 6);
        };
        setTimeout(step, 400);
      }
      if (h.get('ptest') === '1') {
        const out = [];
        const cv = game.board.canvas;
        const ev = (type, x, y) => {
          const r = cv.getBoundingClientRect();
          cv.dispatchEvent(new PointerEvent(type, { clientX: r.left + x, clientY: r.top + y, pointerId: 7, bubbles: true, isPrimary: true }));
        };
        const tapAt = (i) => { const b = game.board; ev('pointerdown', b.px[i], b.py[i]); ev('pointerup', b.px[i], b.py[i]); };
        setTimeout(() => {
          const st = game.st, L = game.level;
          let selected = 0, placed = 0, trayed = 0, guard = 0;
          while (guard++ < 400 && !game.finished) {
            const mv = M.bestMove(st);
            if (!mv) break;
            if (mv.type === 'move') {
              tapAt(mv.from);
              if (st.sel && st.sel.from === 'board') selected++;
              tapAt(mv.to);
              if (!st.sel && st.balls[mv.to] === L.cells[mv.to].target) placed++;
            } else if (mv.type === 'grab') {
              tapAt(mv.cells[0]);
              if (st.sel && st.sel.from === 'board') selected++;
              const t0 = st.tray.length;
              document.querySelector('#btn-totray').click();
              if (st.tray.length > t0) trayed++;
            } else {
              const want = L.cells[mv.cell].target;
              const it = st.tray.find((t) => t.c === want);
              if (!it) break;
              M.selectTray(st, it.id);
              tapAt(mv.cell);
              if (st.balls[mv.cell] === want) placed++;
            }
            game.fx.list.forEach((f) => { f.t0 = -1e9; });
            game.fx.draw(performance.now() + 1e6, () => ({ cv: document.createElement('canvas'), size: 1 }));
            if (guard > 80 && selected && placed && trayed) break;
          }
          document.title = 'PTEST selected=' + selected + ' placed=' + placed + ' trayed=' + trayed + ' tray=' + st.tray.length;
        }, 900);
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
