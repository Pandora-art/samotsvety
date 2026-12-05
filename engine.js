/* ==========================================================================
   САМОЦВЕТЫ — движок уровней
   Уровень = фигура (гном, гриб, маяк…), разбитая на цветные области из
   шестиугольных бусин. Всё детерминировано номером уровня.
   ========================================================================== */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory(require('./figures.js'));
  } else {
    root.SamotsvetyEngine = factory(root.SamotsvetyFigures);
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function (FIG) {
  'use strict';

  const LEVEL_COUNT = 2400;
  const LEVELS_PER_STAGE = 8;
  const STAGE_COUNT = Math.ceil(LEVEL_COUNT / LEVELS_PER_STAGE);

  const FIGURES = FIG.FIGURES;
  const SIMPLE = FIG.SIMPLE;

  /* ------------------------------ утилиты ------------------------------- */

  function mulberry32(a) {
    return function () {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function hash(n) {
    let h = 2166136261 ^ (n * 374761393);
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    h = Math.imul(h ^ (h >>> 16), 2246822519);
    return (h ^ (h >>> 13)) >>> 0;
  }

  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

  /* ------------------------------ палитры ------------------------------- */

  /* Порядок цветов в палитре: 0 тёмный, 1 яркий, 2 светлый, 3 акцент, 4 средний, 5 белый */
  const PALETTE_SRC = [
    { name: 'Медь', a: ['#7a3520', '#c9502f', '#e8b23a', '#2f9e6b', '#3a6fd0', '#f6efe2'] },
    { name: 'Лазурь', a: ['#243a86', '#3a6fd0', '#e8b23a', '#d6407a', '#2fa87a', '#eef3ff'] },
    { name: 'Рубин', a: ['#8c1f34', '#d6324e', '#f0b23a', '#3a8fd8', '#2fa87a', '#fff0f2'] },
    { name: 'Аметист', a: ['#5a2a9c', '#7f45d8', '#f2b23a', '#35c2a0', '#d6407a', '#f7f0ff'] },
    { name: 'Изумруд', a: ['#136b45', '#1f9e63', '#f2c23a', '#3a8fd8', '#d6602f', '#f0fff6'] },
    { name: 'Янтарь', a: ['#8c5a12', '#e09a1c', '#3a9e8a', '#c2542f', '#3a6fd0', '#fff7e6'] },
    { name: 'Океан', a: ['#155a80', '#1f7fb0', '#f2b23a', '#d6407a', '#2f8f6b', '#eefcff'] },
    { name: 'Закат', a: ['#8c2464', '#d6407a', '#f7b23a', '#3a6fd0', '#2fa87a', '#fff2f8'] },
    { name: 'Терракота', a: ['#7d3a1c', '#c2582f', '#4a8f6b', '#3a6fb0', '#e0a83a', '#fdf3ea'] },
    { name: 'Роза', a: ['#8e1f42', '#d63a6a', '#e8c23a', '#2fa08a', '#6a5ad0', '#fff5f9'] },
    { name: 'Графит', a: ['#3a4256', '#5a6478', '#f0b23a', '#3a6fd0', '#d6602f', '#f6f8fc'] },
    { name: 'Неон', a: ['#0f6b58', '#12b57a', '#f0d03a', '#3a8ff0', '#d6407a', '#f0fff8'] }
  ];

  function hexToRgb(hex) {
    return [parseInt(hex.slice(1, 3), 16), parseInt(hex.slice(3, 5), 16), parseInt(hex.slice(5, 7), 16)];
  }

  function hexToHsl(hex) {
    let r = parseInt(hex.slice(1, 3), 16) / 255;
    let g = parseInt(hex.slice(3, 5), 16) / 255;
    let b = parseInt(hex.slice(5, 7), 16) / 255;
    const mx = Math.max(r, g, b), mn = Math.min(r, g, b);
    let h = 0, s = 0;
    const l = (mx + mn) / 2;
    if (mx !== mn) {
      const d = mx - mn;
      s = l > 0.5 ? d / (2 - mx - mn) : d / (mx + mn);
      if (mx === r) h = (g - b) / d + (g < b ? 6 : 0);
      else if (mx === g) h = (b - r) / d + 2;
      else h = (r - g) / d + 4;
      h /= 6;
    }
    return [h, s, l];
  }

  function hslToHex(h, s, l) {
    const hue = ((h % 1) + 1) % 1;
    const f = (n) => {
      const k = (n + hue * 12) % 12;
      const a = s * Math.min(l, 1 - l);
      const v = l - a * Math.max(-1, Math.min(k - 3, Math.min(9 - k, 1)));
      return Math.round(255 * Math.max(0, Math.min(1, v))).toString(16).padStart(2, '0');
    };
    return '#' + f(0) + f(8) + f(4);
  }

  function shiftHue(hex, deg) {
    if (!deg) return hex;
    const h = hexToHsl(hex);
    return hslToHex(h[0] + deg / 360, h[1], h[2]);
  }

  function makeRamp(anchors, n) {
    const hs = anchors.map(hexToHsl);
    const out = [];
    for (let i = 0; i < n; i++) {
      const t = (i / (n - 1)) * (hs.length - 1);
      const k = Math.min(hs.length - 2, Math.floor(t));
      const f = t - k;
      const a = hs[k], b = hs[k + 1];
      let dh = b[0] - a[0];
      if (dh > 0.5) dh -= 1;
      if (dh < -0.5) dh += 1;
      out.push(hslToHex(a[0] + dh * f, a[1] + (b[1] - a[1]) * f, a[2] + (b[2] - a[2]) * f));
    }
    return out;
  }

  const PALETTES = PALETTE_SRC.map((p) => ({ name: p.name, colors: p.a.slice() }));
  /* совсем серые палитры оставляем в библиотеке, но не выдаём уровням:
     «Самоцветы» должны быть цветными */
  const VIVID = PALETTES.filter((p) => p.name !== 'Гранит' && p.name !== 'Графит');

  /* ------------------------------ фигуры --------------------------------- */

  const FIG_ORDER = FIGURES.slice().sort((a, b) => {
    const sa = a.parts.length * 2 + a.slots;
    const sb = b.parts.length * 2 + b.slots;
    return sa - sb;
  });
  const REFERENCE_FIGURE = FIGURES.find((figure) => figure.id === 'gift-balloon');

  function pickFigure(n, stage, idx) {
    if (n === 74) return REFERENCE_FIGURE;
    if (stage === 1) {
      const list = SIMPLE.map((id) => FIGURES.find((f) => f.id === id)).filter(Boolean);
      return list[idx % list.length];
    }
    if (stage <= 3) {
      const list = FIG_ORDER.slice(0, 10);
      const base = hash(stage * 131);
      return list[(base + idx * 3) % list.length];
    }
    const base = hash(stage * 7919 + 13);
    return FIG_ORDER[(base + idx * 5) % FIG_ORDER.length];
  }

  /* ---------------------------- растеризация ----------------------------- */

  function shapeBounds(s) {
    if (s.t === 'e') return [s.x - s.rx, s.y - s.ry, s.x + s.rx, s.y + s.ry];
    let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
    for (let i = 0; i < s.pts.length; i += 2) {
      x0 = Math.min(x0, s.pts[i]); x1 = Math.max(x1, s.pts[i]);
      y0 = Math.min(y0, s.pts[i + 1]); y1 = Math.max(y1, s.pts[i + 1]);
    }
    return [x0, y0, x1, y1];
  }

  function figureBounds(fig) {
    let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
    for (const p of fig.parts) {
      for (const s of p.shapes) {
        const b = shapeBounds(s);
        x0 = Math.min(x0, b[0]); y0 = Math.min(y0, b[1]);
        x1 = Math.max(x1, b[2]); y1 = Math.max(y1, b[3]);
      }
    }
    return [x0, y0, x1, y1];
  }

  function partAt(fig, x, y) {
    for (let i = fig.parts.length - 1; i >= 0; i--) {
      for (const s of fig.parts[i].shapes) {
        if (FIG.inside(s, x, y)) return i;
      }
    }
    return -1;
  }

  /* Сетка шестиугольников, накрывающая фигуру. */
  function rasterize(fig, rows) {
    const b = figureBounds(fig);
    const h = Math.max(0.001, b[3] - b[1]);
    /* радиус бусины в координатах фигуры: rows бусин по высоте */
    let R = (2 * (h / Math.max(b[2] - b[0], h))) / (1.5 * Math.max(3, rows - 1) + 2);

    let cells = [];
    for (let attempt = 0; attempt < 6; attempt++) {
      cells = [];
      const stepX = Math.sqrt(3) * R, stepY = 1.5 * R;
      const nx = Math.ceil(2.4 / stepX) + 1;
      const ny = Math.ceil(2.4 / stepY) + 1;
      for (let r = 0; r <= ny; r++) {
        for (let q = 0; q <= nx; q++) {
          const gx = -1.2 + (q + (r % 2) * 0.5) * stepX;
          const gy = -1.2 + r * stepY;
          const p = partAt(fig, gx, gy);
          if (p >= 0) cells.push({ gq: q, gr: r, x: gx, y: gy, part: p });
        }
      }
      if (cells.length >= 55 || attempt === 5) break;
      R *= 0.85;
    }

    /* «галечная» укладка: сдвигаем бусины, чтобы сетка не читалась.
       Смещение детерминировано и меньше перекрытия кругов. */
    for (let i = 0; i < cells.length; i++) {
      const c = cells[i];
      const j = hash(c.gq * 7919 + c.gr * 104729 + 17);
      c.x += (((j & 255) / 255) - 0.5) * R * 0.34;
      c.y += ((((j >>> 8) & 255) / 255) - 0.5) * R * 0.34;
    }

    /* нормализация в [-1,1] */
    let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
    for (const c of cells) {
      x0 = Math.min(x0, c.x); x1 = Math.max(x1, c.x);
      y0 = Math.min(y0, c.y); y1 = Math.max(y1, c.y);
    }
    const mx = (x0 + x1) / 2, my = (y0 + y1) / 2;
    const span = Math.max(x1 - x0, y1 - y0) || 1;
    const k = 2 / span;
    for (const c of cells) {
      c.x = (c.x - mx) * k;
      c.y = (c.y - my) * k;
    }
    return { cells: cells, beadUnit: R * k, mx: mx, my: my, k: k };
  }

  /* --------------------------- уровень ----------------------------------- */

  const cache = new Map();

  function getLevel(n) {
    n = clamp(Math.round(n), 1, LEVEL_COUNT);
    const hit = cache.get(n);
    if (hit) return hit;
    const lvl = buildLevel(n);
    if (cache.size > 80) cache.delete(cache.keys().next().value);
    cache.set(n, lvl);
    return lvl;
  }

  function shuffleSeeded(arr, rng) {
    for (let i = arr.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      const t = arr[i]; arr[i] = arr[j]; arr[j] = t;
    }
    return arr;
  }

  function buildLevel(n) {
    const stage = Math.ceil(n / LEVELS_PER_STAGE);
    const idx = (n - 1) % LEVELS_PER_STAGE;
    const t = (n - 1) / (LEVEL_COUNT - 1);
    const rng = mulberry32(hash(n));

    const fig = pickFigure(n, stage, idx);
    const palette = VIVID[hash(stage * 31 + 7) % VIVID.length];

    /* В мозаике всегда шесть цветов: тёмный, яркий, светлый, акцент,
       средний и белый. Части фигуры и витражные фрагменты получают
       соседние цвета — получается пёстрая картинка, как в референсе. */
    /* порядок как в палитре: 0 тень, 1 основной, 2 светлый, 3 акцент, 4 средний, 5 белый.
       Небольшой сдвиг оттенка делает каждый уровень уникальным, сохраняя роли. */
    const hueShift = ((hash(stage * 71 + n * 13) % 7) - 3) * 7;
    const colors = palette.colors.map((hex) => shiftHue(hex, hueShift));

    /* Плотная мозаика: от ~320 бусин на первых уровнях до ~760 на поздних. */
    const target = Math.round(300 + Math.pow(t, 0.65) * 350 + rng() * 40);
    let rows = Math.round(17 + Math.pow(t, 0.6) * 10 + rng() * 2);
    let rast = rasterize(fig, rows);
    for (let guard = 0; guard < 4; guard++) {
      const ratio = target / Math.max(1, rast.cells.length);
      if (ratio > 1.24 && rows < 46) rows = Math.round(rows * Math.min(1.32, Math.sqrt(ratio)));
      else if (ratio < 0.78 && rows > 10) rows = Math.round(rows * Math.max(0.72, Math.sqrt(ratio)));
      else break;
      rast = rasterize(fig, rows);
    }
    const cells = rast.cells;
    const beadUnit = rast.beadUnit;

    /* выбрасываем совсем мелкие области (мусор из 1–3 бусин) */
    const sizes = new Map();
    for (const c of cells) sizes.set(c.part, (sizes.get(c.part) || 0) + 1);
    const MAXPART = Math.max.apply(null, [...sizes.values()]);
    const keep = cells.filter((c) => (sizes.get(c.part) || 0) >= 4 || sizes.get(c.part) === MAXPART);
    if (keep.length !== cells.length) {
      cells.length = 0;
      for (const c of keep) cells.push(c);
    }

    /* грани внутри крупных частей — «витражные» швы */
    const byPart = new Map();
    for (let i = 0; i < cells.length; i++) {
      const p = cells[i].part;
      if (!byPart.has(p)) byPart.set(p, []);
      byPart.get(p).push(i);
    }

    let facetSeq = 0;
    const partFacets = new Map();
    for (const [p, list] of byPart) {
      const need = list.length > 200 ? 6 : list.length > 120 ? 5 : list.length > 70 ? 4 : list.length > 34 ? 3 : list.length > 12 ? 2 : 1;
      const base = facetSeq;
      if (need === 1) {
        for (const i of list) cells[i].facet = facetSeq;
        facetSeq++;
      } else {
        const seeds = [];
        let best = list[0], bestD = -1;
        for (const i of list) {
          const d = (cells[i].x * cells[i].x + cells[i].y * cells[i].y);
          if (d > bestD) { bestD = d; best = i; }
        }
        seeds.push(cells[best]);
        while (seeds.length < need) {
          let pick = list[0], pickD = -1;
          for (const i of list) {
            const c = cells[i];
            let dmin = 1e9;
            for (const s of seeds) {
              const dx = c.x - s.x, dy = c.y - s.y;
              dmin = Math.min(dmin, dx * dx + dy * dy);
            }
            if (dmin > pickD) { pickD = dmin; pick = i; }
          }
          seeds.push(cells[pick]);
        }
        for (const i of list) {
          const c = cells[i];
          let bi = 0, bd = 1e9;
          for (let s = 0; s < seeds.length; s++) {
            const dx = c.x - seeds[s].x, dy = c.y - seeds[s].y;
            const d = dx * dx + dy * dy;
            if (d < bd) { bd = d; bi = s; }
          }
          c.facet = facetSeq + bi;
        }
        facetSeq += need;
      }
      partFacets.set(p, { base: base, need: need });
    }

    /* индексы, соседи, контуры */
    const index = new Map();
    cells.forEach((c, i) => index.set(c.gq * 4096 + c.gr, i));
    const neighbors = new Array(cells.length);
    const edgesPart = [];
    const edgesFacet = [];
    const DIRS = [[1, 0], [1, -1], [0, -1], [-1, 0], [-1, 1], [0, 1]];
    for (let i = 0; i < cells.length; i++) {
      const c = cells[i];
      const nb = [];
      for (const d of DIRS) {
        const j = index.get((c.gq + d[0]) * 4096 + (c.gr + d[1]));
        if (j !== undefined) nb.push(j);
      }
      neighbors[i] = nb;
    }
    for (let i = 0; i < cells.length; i++) {
      const c = cells[i];
      for (let d = 0; d < 3; d++) {
        const dq = [1, 0, -1][d], dr = [0, 1, 1][d];
        const j = index.get((c.gq + dq) * 4096 + (c.gr + dr));
        const ang = [0, Math.PI / 3, (2 * Math.PI) / 3][d];
        const ex = Math.cos(ang), ey = Math.sin(ang);
        if (j === undefined) {
          edgesPart.push({
            a: i, b: -1, ang: ang,
            x: c.x + ex * Math.sqrt(3) * beadUnit * 0.5,
            y: c.y + ey * Math.sqrt(3) * beadUnit * 0.5
          });
        } else if (cells[j].part !== c.part) {
          if (i < j) edgesPart.push({ a: i, b: j, ang: ang, x: (c.x + cells[j].x) / 2, y: (c.y + cells[j].y) / 2 });
        } else if (cells[j].facet !== c.facet) {
          if (i < j) edgesFacet.push({ a: i, b: j, ang: ang, x: (c.x + cells[j].x) / 2, y: (c.y + cells[j].y) / 2 });
        }
      }
    }

    /* цвет каждой бусины: основной цвет части + сдвиг на витражный фрагмент.
       Перестановка палитры делает каждый уровень визуально уникальным. */
    /* Роли цвета закреплены: 0 — тень/контур, 1 — основной, 2 — светлый,
       3 — акцент, 4 — средний, 5 — почти белый. Так картинка читается. */
    const perm = [0, 1, 2, 3, 4, 5];
    for (const c of cells) {
      let slot = clamp(fig.parts[c.part].slot, 0, colors.length - 1);
      /* редкие вкрапления другого цвета — как случайные камни в партии */
      if ((hash(c.gq * 31 + c.gr * 17 + n * 7) % 100) < 5) {
        slot = (slot + 2) % colors.length;
      }
      c.v = perm[slot];
      const pf = partFacets.get(c.part) || { base: 0, need: 1 };
      const facetTone = pf.need > 1 ? ((c.facet - pf.base) / pf.need - 0.5) * 0.1 : 0;
      const ny = clamp((c.y + 1) / 2, 0, 1);
      c.tone = clamp(0.94 + (1 - ny) * 0.12 + facetTone + (rng() - 0.5) * 0.07, 0.74, 1.16);
    }

    const counts = new Array(colors.length).fill(0);
    for (const c of cells) counts[c.v]++;

    return {
      n, stage, seed: hash(n),
      figure: fig.id, figureTitle: fig.title,
      paletteName: palette.name,
      colors, colorCount: colors.length, counts,
      cells, neighbors, edgesPart, edgesFacet,
      beadUnit,
      figureDef: fig,
      transform: { mx: rast.mx, my: rast.my, k: rast.k },
      regions: [],
      total: cells.length,
      wrongCount: 0,
      name: fig.title + ' · ' + palette.name
    };
  }

  function stageLevels(stage) {
    const s = clamp(Math.round(stage), 1, STAGE_COUNT);
    const start = (s - 1) * LEVELS_PER_STAGE + 1;
    const arr = [];
    for (let i = 0; i < LEVELS_PER_STAGE; i++) {
      const n = start + i;
      if (n > LEVEL_COUNT) break;
      arr.push(n);
    }
    return arr;
  }

  return {
    LEVEL_COUNT, LEVELS_PER_STAGE, STAGE_COUNT,
    PALETTES, FIGURES, SIMPLE,
    getLevel, stageLevels, buildFigure: (fig, rows) => rasterize(fig, rows || 18),
    hash, mulberry32
  };
});
