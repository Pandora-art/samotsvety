/* ==========================================================================
   ШАРИКИ — движок уровней
   Уровень = плоская «карамельная» картинка, разбитая на области-цвета.
   Области засыпаны круглыми шариками, разложенными вперемешку.

   Для каждой клетки храним target — цвет ОБЛАСТИ (то есть каким шарик должен
   стать), и отдельно balls[] — цвет шарика, который сейчас в клетке.
   ========================================================================== */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory(require('./figures.js'));
  } else {
    root.KristallyEngine = factory(root.KristallyFigures);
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

  /* --------------------------- палитры ----------------------------------- */

  /* Роли: 0 — главный яркий, 1 — жёлтый, 2 — светлый, 3 — акцент,
     4 — тёплый, 5 — холодный. Все шесть яркие и различимы между собой;
     тёмный цвет — только контур картинки. */
  const PALETTE_SRC = [
    { name: 'Подарок', a: ['#e0318f', '#f2c11a', '#f8f2e2', '#e8482a', '#c8762a', '#8a3fc0'] },
    { name: 'Карамель', a: ['#8a3fd0', '#f7d84a', '#fff4e2', '#e8552a', '#e0457a', '#2f9ec0'] },
    { name: 'Клубника', a: ['#e0303a', '#f2b21a', '#fdeee6', '#e04a8a', '#c86a2a', '#7a3fb0'] },
    { name: 'Изумруд', a: ['#1fa05a', '#f2c11a', '#eef8f2', '#e8482a', '#2f7fc0', '#c03a8a'] },
    { name: 'Лазурь', a: ['#2f6fd0', '#f2c11a', '#eef2fb', '#e8482a', '#2fb0a0', '#a03ac0'] },
    { name: 'Закат', a: ['#e8482a', '#f2c11a', '#fff2e0', '#c03a7a', '#e08a2a', '#6a3fc0'] },
    { name: 'Вишня', a: ['#c0224a', '#f2c11a', '#fff0ee', '#e8672a', '#8a3fb0', '#2f9ea0'] },
    { name: 'Мята', a: ['#22b59a', '#f2d11a', '#f0fff8', '#e8482a', '#3a7fd0', '#d6407a'] }
  ];

  const PALETTES = PALETTE_SRC.map((p) => ({ name: p.name, colors: p.a.slice() }));

  function hexToHsl(hex) {
    const r = parseInt(hex.slice(1, 3), 16) / 255, g = parseInt(hex.slice(3, 5), 16) / 255, b = parseInt(hex.slice(5, 7), 16) / 255;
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

  /* сдвиг оттенка: роли цветов сохраняются, а каждая картинка получает свой вид */
  function shiftHue(hex, deg) {
    if (!deg) return hex;
    const h = hexToHsl(hex);
    return hslToHex(h[0] + deg / 360, h[1], h[2]);
  }

  const HUES = Array.from({ length: 16 }, (_, i) => (i - 8) * 5);

  function mirrorFigure(fig) {
    return {
      id: fig.id, title: fig.title, slots: fig.slots,
      parts: fig.parts.map((p) => ({
        slot: p.slot,
        shapes: p.shapes.map((sh) => (sh.t === 'e'
          ? { t: 'e', x: -sh.x, y: sh.y, rx: sh.rx, ry: sh.ry }
          : { t: 'p', pts: sh.pts.map((v, i) => (i % 2 === 0 ? -v : v)) }))
      }))
    };
  }

  /* ------------------------------ фигуры --------------------------------- */

  const FIG_ORDER = FIGURES.slice().sort((a, b) => {
    const sa = a.parts.length * 2 + a.slots;
    const sb = b.parts.length * 2 + b.slots;
    return sa - sb;
  });
  const REFERENCE_FIGURE = FIGURES.find((figure) => figure.id === 'gift-balloon');

  function pickFigure(n, stage, idx) {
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

  /* k-е появление фигуры среди всех уровней: по нему подбираем палитру и оттенок,
     так что каждый уровень получает свой уникальный вид */
  let occTable = null;
  function figureOccurrence(n) {
    if (!occTable) {
      occTable = new Int32Array(LEVEL_COUNT + 1);
      const cnt = {};
      for (let k = 1; k <= LEVEL_COUNT; k++) {
        const f = pickFigure(k, Math.ceil(k / LEVELS_PER_STAGE), (k - 1) % LEVELS_PER_STAGE);
        cnt[f.id] = (cnt[f.id] || 0) + 1;
        occTable[k] = cnt[f.id] - 1;
      }
    }
    return occTable[n];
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

  /* Шестигранные кристаллы вплотную друг к другу (остроконечные шестиугольники):
     ряды со сдвигом на полшага, шаг по X = √3·R, по Y = 1.5·R. */
  const NB_EVEN = [[1, 0], [-1, 0], [0, -1], [-1, -1], [0, 1], [-1, 1]];
  const NB_ODD = [[1, 0], [-1, 0], [1, -1], [0, -1], [1, 1], [0, 1]];

  function rasterize(fig, rows) {
    const b = figureBounds(fig);
    const h = Math.max(0.001, b[3] - b[1]);
    const w = Math.max(0.001, b[2] - b[0]);
    let R = h / (1.5 * Math.max(3, rows - 1) + 2);

    /* вершины шестигранника — для проверки «клетка почти внутри фигуры» */
    const VX = [], VY = [];
    for (let i = 0; i < 6; i++) {
      const a = -Math.PI / 2 + (i * Math.PI) / 3;
      VX.push(Math.cos(a)); VY.push(Math.sin(a));
    }

    let cells = [];
    for (let attempt = 0; attempt < 6; attempt++) {
      cells = [];
      const stepX = Math.sqrt(3) * R, stepY = 1.5 * R;
      /* сетка выровнена по рамке фигуры и центрирована в ней */
      const cols = Math.max(1, Math.round(w / stepX));
      const usedW = (cols + 0.5) * stepX;
      const ox = b[0] + (w - usedW) / 2 + stepX / 2;
      const nRows = Math.max(1, Math.round((h - 2 * R) / stepY) + 1);
      const usedH = (nRows - 1) * stepY + 2 * R;
      const oy = b[1] + (h - usedH) / 2 + R;
      for (let r = -1; r <= nRows; r++) {
        for (let q = -1; q <= cols + 1; q++) {
          const gx = ox + (q + (r & 1) * 0.5) * stepX;
          const gy = oy + r * stepY;
          let p = partAt(fig, gx, gy);
          if (p < 0) {
            /* центр вне фигуры, но клетка на краю: берём, если не меньше
               трёх вершин внутри — край будет аккуратно срезан маской */
            const votes = new Map();
            let inside = 0;
            for (let k = 0; k < 6; k++) {
              const pp = partAt(fig, gx + VX[k] * R * 0.9, gy + VY[k] * R * 0.9);
              if (pp >= 0) { inside++; votes.set(pp, (votes.get(pp) || 0) + 1); }
            }
            if (inside < 3) continue;
            let bestV = 0;
            votes.forEach((v, part) => { if (v > bestV) { bestV = v; p = part; } });
          }
          cells.push({ gq: q + 1, gr: r + 1, x: gx, y: gy, part: p });
        }
      }
      if (cells.length >= 55 || attempt === 5) break;
      R *= 0.85;
    }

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

  /* ------------------------- части фигуры (зоны) ------------------------- */
  /* Часть фигуры (зона) — связная область ОДНОГО цвета, вырезанная из векторной
     части фигуры ПРЯМЫМИ разрезами. Соседние зоны всегда разного цвета, поэтому
     каждый шов — это граница цветов, и на экране он рисуется гладкой линией. */

  function components(group, neighbors, sameZone) {
    const inSet = new Set(group);
    const seen = new Set();
    const out = [];
    for (const start of group) {
      if (seen.has(start)) continue;
      const comp = [start];
      seen.add(start);
      for (let h = 0; h < comp.length; h++) {
        for (const j of neighbors[comp[h]]) {
          if (!inSet.has(j) || seen.has(j) || !sameZone(comp[h], j)) continue;
          seen.add(j);
          comp.push(j);
        }
      }
      out.push(comp);
    }
    return out;
  }

  /* режем область пополам по серединному перпендикуляру двух крайних клеток */
  function bisect(cells, group) {
    let cx = 0, cy = 0;
    for (const i of group) { cx += cells[i].x; cy += cells[i].y; }
    cx /= group.length; cy /= group.length;
    let a = group[0], da = -1;
    for (const i of group) { const d = (cells[i].x - cx) ** 2 + (cells[i].y - cy) ** 2; if (d > da) { da = d; a = i; } }
    let b = group[0], db = -1;
    for (const i of group) { const d = (cells[i].x - cells[a].x) ** 2 + (cells[i].y - cells[a].y) ** 2; if (d > db) { db = d; b = i; } }
    const nx = cells[b].x - cells[a].x, ny = cells[b].y - cells[a].y;
    const mx = (cells[a].x + cells[b].x) / 2, my = (cells[a].y + cells[b].y) / 2;
    const g1 = [], g2 = [];
    for (const i of group) ((cells[i].x - mx) * nx + (cells[i].y - my) * ny >= 0 ? g1 : g2).push(i);
    return [g1, g2];
  }

  /* сколько зон выделить каждой части фигуры: крупным — больше */
  function allocateZones(sizes, target) {
    const MINCELLS = 24;
    const alloc = sizes.map(() => 1);
    const cap = sizes.map((s) => Math.max(1, Math.floor(s / MINCELLS)));
    let sum = alloc.length;
    while (sum < target) {
      let best = -1, bestV = 0;
      for (let p = 0; p < sizes.length; p++) {
        if (alloc[p] >= cap[p]) continue;
        const v = sizes[p] / alloc[p];
        if (v > bestV) { bestV = v; best = p; }
      }
      if (best < 0) break;
      alloc[best]++;
      sum++;
    }
    return alloc;
  }

  /* рекурсивные прямые разрезы по главной оси разброса клеток */
  function cutRegion(cells, idxs, count, partIdx, rng, cuts) {
    if (count <= 1 || idxs.length < 24) return [idxs];
    let cx = 0, cy = 0;
    for (const i of idxs) { cx += cells[i].x; cy += cells[i].y; }
    cx /= idxs.length; cy /= idxs.length;
    let sxx = 0, sxy = 0, syy = 0;
    for (const i of idxs) {
      const dx = cells[i].x - cx, dy = cells[i].y - cy;
      sxx += dx * dx; sxy += dx * dy; syy += dy * dy;
    }
    const ang = 0.5 * Math.atan2(2 * sxy, sxx - syy) + (rng() - 0.5) * 0.9;
    const nx = Math.cos(ang), ny = Math.sin(ang);
    const proj = idxs.map((i) => ({ i: i, t: cells[i].x * nx + cells[i].y * ny }));
    proj.sort((p, q) => p.t - q.t);
    const leftCount = Math.floor(count / 2);
    const share = clamp(leftCount / count + (rng() - 0.5) * 0.14, 0.25, 0.75);
    const k = clamp(Math.round(proj.length * share), 10, proj.length - 10);
    const thr = (proj[k - 1].t + proj[k].t) / 2;
    const A = proj.slice(0, k).map((o) => o.i);
    const B = proj.slice(k).map((o) => o.i);
    /* отрезок шва вдоль линии разреза (в нормализованных координатах уровня) */
    const dx = -ny, dy = nx;
    let lo = 1e9, hi = -1e9;
    for (const i of idxs) {
      const sPos = cells[i].x * dx + cells[i].y * dy;
      if (sPos < lo) lo = sPos;
      if (sPos > hi) hi = sPos;
    }
    const bx = nx * thr, by = ny * thr;
    cuts.push({
      part: partIdx,
      x0: bx + dx * (lo - 0.04), y0: by + dy * (lo - 0.04),
      x1: bx + dx * (hi + 0.04), y1: by + dy * (hi + 0.04)
    });
    return cutRegion(cells, A, leftCount, partIdx, rng, cuts)
      .concat(cutRegion(cells, B, count - leftCount, partIdx, rng, cuts));
  }

  function buildZones(cells, neighbors, fig, colorCount, minParts, maxParts, rng) {
    const n = cells.length;
    const byPart = new Map();
    cells.forEach((c, i) => {
      if (!byPart.has(c.part)) byPart.set(c.part, []);
      byPart.get(c.part).push(i);
    });
    const partIds = [...byPart.keys()];
    const alloc = allocateZones(partIds.map((p) => byPart.get(p).length), minParts);

    const cuts = [];
    let zones = [];
    partIds.forEach((p, k) => {
      cutRegion(cells, byPart.get(p), alloc[k], p, rng, cuts).forEach((g) => {
        components(g, neighbors, () => true).forEach((comp) => zones.push({ idxs: comp, part: p }));
      });
    });

    /* мелкие зоны (< 8 клеток) и лишние зоны приклеиваем к самому тесному соседу */
    const zoneOf = new Int32Array(n).fill(-1);
    const reindex = () => zones.forEach((z, zi) => z.idxs.forEach((i) => { zoneOf[i] = zi; }));
    reindex();
    for (let guard = 0; guard < 500; guard++) {
      let victim = -1, vSize = 1e9;
      zones.forEach((z, zi) => { if (z.idxs.length < vSize) { vSize = z.idxs.length; victim = zi; } });
      if (victim < 0) break;
      if (vSize >= 8 && zones.length <= maxParts) break;
      if (vSize >= 8 && zones.length <= Math.max(minParts, 1)) break;
      const contact = new Map();
      for (const i of zones[victim].idxs) {
        for (const j of neighbors[i]) {
          const z = zoneOf[j];
          if (z === victim || z < 0) continue;
          contact.set(z, (contact.get(z) || 0) + (zones[z].part === zones[victim].part ? 1.5 : 1));
        }
      }
      let host = -1, best = 0;
      contact.forEach((v, z) => { if (v > best) { best = v; host = z; } });
      if (host < 0) break;   /* одинокая зона — оставляем как есть */
      zones[host].idxs = zones[host].idxs.concat(zones[victim].idxs);
      zones.splice(victim, 1);
      reindex();
    }

    /* страховка: каждая клетка обязана попасть в зону */
    let lost = 0;
    for (let i = 0; i < n; i++) {
      if (zoneOf[i] >= 0) continue;
      lost++;
      for (const j of neighbors[i]) {
        if (zoneOf[j] >= 0) { zones[zoneOf[j]].idxs.push(i); zoneOf[i] = zoneOf[j]; break; }
      }
    }
    if (lost && zoneOf.indexOf(-1) >= 0) {
      /* совсем изолированные клетки — в самую большую зону */
      let big = 0;
      zones.forEach((z, zi) => { if (z.idxs.length > zones[big].idxs.length) big = zi; });
      for (let i = 0; i < n; i++) if (zoneOf[i] < 0) { zones[big].idxs.push(i); zoneOf[i] = big; }
    }

    /* слишком мало зон — режем самые крупные прямыми разрезами */
    for (let guard = 0; guard < 40 && zones.length < minParts; guard++) {
      zones.sort((x, y) => y.idxs.length - x.idxs.length);
      const big = zones[0];
      if (!big || big.idxs.length < 24) break;
      const halves = bisect(cells, big.idxs);
      if (halves[0].length < 8 || halves[1].length < 8) break;
      const nx = cells[halves[1][0]].x - cells[halves[0][0]].x;
      const ny = cells[halves[1][0]].y - cells[halves[0][0]].y;
      const mx = (cells[halves[1][0]].x + cells[halves[0][0]].x) / 2;
      const my = (cells[halves[1][0]].y + cells[halves[0][0]].y) / 2;
      big.idxs = halves[0];
      zones.push({ idxs: halves[1], part: big.part });
      cuts.push({ part: big.part, x0: mx - nx * 0.6, y0: my - ny * 0.6, x1: mx + nx * 0.6, y1: my + ny * 0.6 });
      reindex();
    }

    /* соседство зон и жадная раскраска: соседи всегда разных цветов */
    const adj = zones.map(() => new Set());
    for (let i = 0; i < n; i++) {
      for (const j of neighbors[i]) {
        if (zoneOf[i] !== zoneOf[j] && zoneOf[i] >= 0 && zoneOf[j] >= 0) adj[zoneOf[i]].add(zoneOf[j]);
      }
    }
    /* Цвет зоны = роль её векторной части + редкий сдвиг на соседний цвет.
       Так силуэт читается как картинка (шар жёлтый, коробка малиновая),
       но мозаика остаётся пёстрой и её есть что разбирать. */
    const col = new Array(zones.length).fill(0);
    const SHIFTS = [0, 0, 0, 1, -1, 2, 0, 1];
    zones.forEach((z, zi) => {
      const base = clamp(fig.parts[z.part].slot, 0, colorCount - 1);
      const h = hash(zi * 131 + z.idxs.length * 17 + n * 7 + 3);
      const shift = SHIFTS[h % SHIFTS.length];
      col[zi] = ((base + shift) % colorCount + colorCount) % colorCount;
    });

    /* если в картинке мало цветов — разбавляем: самые мелкие зоны
       получают цвета, которых пока нет */
    for (let pass = 0; pass < colorCount; pass++) {
      const usedSet = new Set(col);
      if (usedSet.size >= Math.min(4, colorCount)) break;
      const missing = [];
      for (let c = 0; c < colorCount; c++) if (!usedSet.has(c)) missing.push(c);
      const order = zones.map((z, zi) => zi).sort((a, b) => zones[a].idxs.length - zones[b].idxs.length);
      for (let k = 0; k < order.length && missing.length; k++) {
        const zi = order[k];
        if (usedSet.has(col[zi]) && usedSet.size >= 2) {
          if (missing.length) { col[zi] = missing.pop(); }
        }
      }
      if (new Set(col).size === usedSet.size) break;
    }

    /* финальная страховка: каждая зона обязана быть связной;
       оторванные куски присоединяем к соседней зоне */
    {
      const zi = new Int32Array(n).fill(-1);
      zones.forEach((z, k) => z.idxs.forEach((i) => { zi[i] = k; }));
      const same = (a, b) => zi[a] === zi[b];
      for (let k = 0; k < zones.length; k++) {
        const comps = components(zones[k].idxs, neighbors, same);
        if (comps.length <= 1) continue;
        comps.sort((a, b) => b.length - a.length);
        zones[k].idxs = comps[0];
        for (let t = 1; t < comps.length; t++) {
          const contact = new Map();
          for (const i of comps[t]) {
            for (const j of neighbors[i]) {
              const z = zi[j];
              if (z < 0 || z === k) continue;
              contact.set(z, (contact.get(z) || 0) + 1);
            }
          }
          let host = -1, best = 0;
          contact.forEach((v, z) => { if (v > best) { best = v; host = z; } });
          if (host < 0) { zones.push({ idxs: comps[t], part: zones[k].part }); }
          else { zones[host].idxs = zones[host].idxs.concat(comps[t]); }
          comps[t].forEach((i) => { zi[i] = host < 0 ? zones.length - 1 : host; });
        }
      }
    }

    zones.forEach((z, zi2) => z.idxs.forEach((i) => { cells[i].zone = zi2; cells[i].target = col[Math.min(zi2, col.length - 1)]; }));
    /* если зон стало больше, чем цветов в col — докрашиваем новые */
    if (zones.length > col.length) {
      zones.forEach((z, k) => {
        if (k < col.length) return;
        const base = clamp(fig.parts[z.part].slot, 0, colorCount - 1);
        z.idxs.forEach((i) => { cells[i].target = base; });
      });
    }
    return { parts: zones.map((z) => z.idxs), cuts: cuts };
  }

  const cache = new Map();

  function getLevel(n) {
    n = clamp(Math.round(n), 1, LEVEL_COUNT);
    const hit = cache.get(n);
    if (hit) return hit;
    const lvl = buildLevel(n);
    if (cache.size > 60) cache.delete(cache.keys().next().value);
    cache.set(n, lvl);
    return lvl;
  }

  function buildLevel(n) {
    const stage = Math.ceil(n / LEVELS_PER_STAGE);
    const idx = (n - 1) % LEVELS_PER_STAGE;
    const t = (n - 1) / (LEVEL_COUNT - 1);
    const rng = mulberry32(hash(n));

    const baseFig = pickFigure(n, stage, idx);
    const occ = figureOccurrence(n);
    const fig = (hash(n * 17 + 3) & 1) ? mirrorFigure(baseFig) : baseFig;
    const palette = PALETTES[(hash(baseFig.id.length * 31 + baseFig.parts.length * 7) + occ) % PALETTES.length];
    const hue = HUES[(occ >> 3) % HUES.length];
    const colors = palette.colors.map((c) => shiftHue(c, hue));

    /* чем дальше, тем плотнее картинка */
    const target = Math.round(620 + Math.pow(t, 0.6) * 640 + rng() * 60);
    let rows = Math.round(26 + Math.pow(t, 0.55) * 14 + rng() * 2);
    let rast = rasterize(fig, rows);
    for (let guard = 0; guard < 4; guard++) {
      const ratio = target / Math.max(1, rast.cells.length);
      if (ratio > 1.2 && rows < 70) rows = Math.round(rows * Math.min(1.3, Math.sqrt(ratio)));
      else if (ratio < 0.8 && rows > 10) rows = Math.round(rows * Math.max(0.75, Math.sqrt(ratio)));
      else break;
      rast = rasterize(fig, rows);
    }

    let cells = rast.cells;

    /* выбрасываем мусорные области из 1–2 кристаллов */
    const sizes = new Map();
    for (const c of cells) sizes.set(c.part, (sizes.get(c.part) || 0) + 1);
    const MAXPART = Math.max.apply(null, [...sizes.values()]);
    cells = cells.filter((c) => (sizes.get(c.part) || 0) >= 3 || sizes.get(c.part) === MAXPART);

    /* мелкие «острова» (усики, брызги) из 1–5 клеток — это мусор, убираем */
    {
      const idx0 = new Map();
      cells.forEach((c, i) => idx0.set(c.gq * 4096 + c.gr, i));
      const seen0 = new Uint8Array(cells.length);
      const drop = new Uint8Array(cells.length);
      for (let i = 0; i < cells.length; i++) {
        if (seen0[i]) continue;
        const comp = [i];
        seen0[i] = 1;
        for (let h = 0; h < comp.length; h++) {
          const c = cells[comp[h]];
          const dirs = (c.gr & 1) ? NB_ODD : NB_EVEN;
          for (const d of dirs) {
            const j = idx0.get((c.gq + d[0]) * 4096 + (c.gr + d[1]));
            if (j !== undefined && !seen0[j]) { seen0[j] = 1; comp.push(j); }
          }
        }
        if (comp.length < 6) for (const k of comp) drop[k] = 1;
      }
      if (drop.some((v) => v)) cells = cells.filter((c, i) => !drop[i]);
    }

    /* соседи по правильной шестигранной сетке */
    const index = new Map();
    cells.forEach((c, i) => index.set(c.gq * 4096 + c.gr, i));
    const neighbors = new Array(cells.length);
    for (let i = 0; i < cells.length; i++) {
      const c = cells[i];
      const dirs = (c.gr & 1) ? NB_ODD : NB_EVEN;
      const nb = [];
      for (const d of dirs) {
        const j = index.get((c.gq + d[0]) * 4096 + (c.gr + d[1]));
        if (j !== undefined) nb.push(j);
      }
      neighbors[i] = nb;
    }

    /* Части и цвета: прямые разрезы векторных частей фигуры, соседи — разных цветов.
       Всего частей: от 7 на первых уровнях до 20 к сотому, дальше — всё больше. */
    const extra = n <= 100 ? 0 : Math.floor((n - 100) / 140);
    const minParts = 7 + Math.floor((Math.min(n, 100) / 100) * 8) + extra;
    const maxParts = 20 + extra;
    const zr = buildZones(cells, neighbors, fig, colors.length, minParts, maxParts, mulberry32(hash(n * 977 + 5)));
    const parts = zr.parts;

    const counts = new Array(colors.length).fill(0);
    for (const c of cells) counts[c.target]++;

    return {
      n: n, stage: stage, seed: hash(n),
      figure: baseFig.id, figureTitle: baseFig.title, figureDef: fig,
      paletteName: palette.name,
      colors: colors, colorCount: colors.length, counts: counts,
      cells: cells, neighbors: neighbors,
      parts: parts, partCount: parts.length, cuts: zr.cuts,
      beadUnit: rast.beadUnit,
      transform: { mx: rast.mx, my: rast.my, k: rast.k },
      total: cells.length,
      clusterMax: clamp(Math.round(cells.length / 26), 14, 44),
      baseCap: clamp(Math.round(cells.length * 0.085), 40, 110),
      name: fig.title + ' · ' + palette.name
    };
  }

  /* Перекрашивает значения в наборе клеток так, чтобы каждая получила ЧУЖОЙ
     цвет; мультимножество цветов сохраняется. Обмениваем цвета между
     группами одинакового цвета: A↔B, B↔C и т. д. */
  function repaintWrong(cells, idxs, colorsOf) {
    const vals = idxs.map((i) => colorsOf[i]);
    let best = null, bestBad = 1e9;
    for (let attempt = 0; attempt < 400; attempt++) {
      for (let i = vals.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1) * 0 + Math.floor(Math.random() * (i + 1)));
        const t = vals[i]; vals[i] = vals[j]; vals[j] = t;
      }
      let bad = 0;
      for (let k = 0; k < idxs.length; k++) if (vals[k] === cells[idxs[k]].target) bad++;
      if (bad < bestBad) { bestBad = bad; best = vals.slice(); }
      if (bad === 0) break;
    }
    if (!best) return;
    for (let k = 0; k < idxs.length; k++) colorsOf[idxs[k]] = best[k];
  }

  /* Стартовая раскладка (как в референсе): картинка почти собрана, но
     часть кристаллов сбита в «пятна» — их цвет чужой. Игрок разбирает пятна
     в лоток и ставит кристаллы на их места.

     Мультимножество цветов сохраняется один в один, поэтому уровень всегда
     решаем: сколько кристаллов каждого цвета нужно, столько и есть. */
  function startBalls(level, salt) {
    const n = level.total;
    const rng = mulberry32(hash(level.n * 131 + (salt || 0) * 7919 + 11));
    const tgt = new Uint8Array(n);
    for (let i = 0; i < n; i++) tgt[i] = level.cells[i].target;
    const a = tgt.slice();

    /* сколько кристаллов сбить: 18–34 % — с ростом уровня пятен больше */
    const share = 0.18 + ((hash(level.n * 37) % 1000) / 1000) * 0.16;
    let need = Math.max(12, Math.round(n * share));

    /* Ни одна часть не должна быть собрана на старте: иначе картинка
       с первых секунд выглядит наполовину готовой. Берём по клетке из каждой. */
    const picked = [];
    const chosen = new Uint8Array(n);
    for (let z = 0; z < level.parts.length; z++) {
      const cellsZ = level.parts[z];
      for (let t = 0; t < 2 && t < cellsZ.length; t++) {
        const i = cellsZ[Math.floor(rng() * cellsZ.length)];
        if (chosen[i]) continue;
        chosen[i] = 1;
        picked.push(i);
      }
    }
    const seeds = Math.max(2, Math.round(need / 26));
    let guard = 0;
    while (picked.length < need && guard++ < need * 40) {
      const s0 = Math.floor(rng() * n);
      if (chosen[s0]) continue;
      const want = Math.max(6, Math.round(need / seeds));
      const stack = [s0];
      chosen[s0] = 1;
      let took = 0;
      while (stack.length && took < want && picked.length < need) {
        const k = stack.splice(Math.floor(rng() * stack.length), 1)[0];
        picked.push(k);
        took++;
        const nb = level.neighbors[k];
        for (let t = 0; t < nb.length; t++) {
          const j = nb[t];
          if (chosen[j]) continue;
          if (rng() > 0.42) continue;
          chosen[j] = 1;
          stack.push(j);
        }
      }
    }

    /* добираем пятно до нужного размера, если обход упёрся в край */
    if (picked.length < need) {
      for (let i = 0; i < n && picked.length < need; i++) {
        if (chosen[i]) continue;
        chosen[i] = 1;
        picked.push(i);
      }
    }

    /* Перекрашиваем ТОЛЬКО выбранные клетки: набор цветов сохраняется,
       а каждая получает чужой цвет. */
    repaintWrong(level.cells, picked, a);

    /* если картинка всё ещё почти собрана — досыпаем пятен (до 4 заходов) */
    for (let round = 0; round < 4; round++) {
    let correctNow = 0;
    for (let i = 0; i < n; i++) if (a[i] === tgt[i]) correctNow++;
    if (correctNow <= n * 0.9) break;
      const extra = [];
      for (let i = 0; i < n && extra.length < n * 0.12; i++) {
        if (chosen[i]) continue;
        chosen[i] = 1;
        extra.push(i);
      }
      repaintWrong(level.cells, extra, a);
    }

    /* финальная страховка: ни одна часть не должна быть собрана на старте */
    for (const g of level.parts) {
      let wrong = 0;
      for (const i of g) if (a[i] !== tgt[i]) wrong++;
      if (wrong) continue;
      let done = false;
      /* сначала ищем пару внутри части */
      for (let t = 0; t < g.length && !done; t++) {
        for (let u = t + 1; u < g.length && !done; u++) {
          const i = g[t], j = g[u];
          if (a[i] === a[j]) continue;
          if (a[i] === tgt[j] || a[j] === tgt[i]) continue;
          const tmp = a[i]; a[i] = a[j]; a[j] = tmp;
          done = true;
        }
      }
      /* часть одноцветная — берём «донора» из любой другой части */
      for (let t = 0; t < g.length && !done; t += Math.max(1, Math.floor(g.length / 24))) {
        const i = g[t];
        for (let j = 0; j < n && !done; j++) {
          if (a[j] === a[i]) continue;
          if (a[i] === tgt[j] || a[j] === tgt[i]) continue;
          const tmp = a[i]; a[i] = a[j]; a[j] = tmp;
          done = true;
        }
      }
    }

    return a;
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
    getLevel, startBalls, stageLevels,
    hash, mulberry32, clamp
  };
});
