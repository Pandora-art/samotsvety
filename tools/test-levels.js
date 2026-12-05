#!/usr/bin/env node
/* Проверка всех 2400 уровней: целостность картинки, части фигуры, соседи, уникальность. */
const E = require('../engine.js');

let fails = 0;
const t0 = Date.now();
const seen = new Set();
const st = { minCells: 1e9, maxCells: 0, minParts: 99, maxParts: 0, bands: { a: [99, 0], b: [99, 0], c: [99, 0], d: [99, 0] } };

function fail(n, msg) { fails++; if (fails <= 20) console.log('FAIL', n, msg); }

for (let n = 1; n <= E.LEVEL_COUNT; n++) {
  const L = E.getLevel(n);
  st.minCells = Math.min(st.minCells, L.total);
  st.maxCells = Math.max(st.maxCells, L.total);
  st.minParts = Math.min(st.minParts, L.partCount);
  st.maxParts = Math.max(st.maxParts, L.partCount);
  const band = n <= 100 ? 'a' : n <= 500 ? 'b' : n <= 1500 ? 'c' : 'd';
  st.bands[band][0] = Math.min(st.bands[band][0], L.partCount);
  st.bands[band][1] = Math.max(st.bands[band][1], L.partCount);

  if (L.total < 300) fail(n, 'мало кристаллов: ' + L.total);
  if (L.colors.length < 5) fail(n, 'мало цветов');
  if (L.colors.some((c) => !/^#[0-9a-fA-F]{6}$/.test(c))) fail(n, 'плохой цвет');
  if (L.counts.reduce((a, b) => a + b, 0) !== L.total) fail(n, 'счётчики цветов не сходятся');
  if (L.neighbors.length !== L.total) fail(n, 'neighbors');

  /* соседство симметрично и без самоссылок */
  for (let i = 0; i < L.total; i++) {
    for (const j of L.neighbors[i]) {
      if (j === i) { fail(n, 'сосед сам себе'); break; }
      if (L.neighbors[j].indexOf(i) < 0) { fail(n, 'несимметричное соседство ' + i + '-' + j); break; }
    }
  }

  /* части: непересекающиеся, связные, одного цвета, не мельче 4 */
  const owner = new Int32Array(L.total).fill(-1);
  L.parts.forEach((g, p) => g.forEach((i) => { if (owner[i] >= 0) fail(n, 'клетка в двух частях'); owner[i] = p; }));
  if (owner.some((v) => v < 0)) fail(n, 'клетка без части');
  L.parts.forEach((g, p) => {
    if (g.length < 4) fail(n, 'крошечная часть ' + p + ': ' + g.length);
    const color = L.cells[g[0]].target;
    const set = new Set(g);
    const q = [g[0]], vis = new Set([g[0]]);
    for (let h = 0; h < q.length; h++) for (const j of L.neighbors[q[h]]) if (set.has(j) && !vis.has(j)) { vis.add(j); q.push(j); }
    if (vis.size !== g.length) fail(n, 'часть ' + p + ' не связна');
    if (g.some((i) => L.cells[i].target !== color)) fail(n, 'часть ' + p + ' разноцветная');
  });
  if (n <= 100 && (L.partCount < 7 || L.partCount > 20)) fail(n, 'частей на 1–100: ' + L.partCount);

  /* перемешанный старт: цвета те же, что в картинке, и не «уже собрано» */
  const b = E.startBalls(L);
  const cnt = new Array(L.colorCount).fill(0);
  for (const v of b) cnt[v]++;
  if (cnt.some((v, i) => v !== L.counts[i])) fail(n, 'раскладка меняет число цветов');
  let correct = 0;
  for (let i = 0; i < L.total; i++) if (b[i] === L.cells[i].target) correct++;
  const shareOk = correct / L.total;
  if (shareOk < 0.55) fail(n, 'слишком сильно перемешано: ' + correct + '/' + L.total);
  if (shareOk > 0.95) fail(n, 'почти собрано на старте: ' + correct + '/' + L.total);

  const sig = [L.figure, L.paletteName, L.total, L.colors.join(','), E.hash(L.cells.map((c) => c.target).join(''))].join('|');
  if (seen.has(sig)) fail(n, 'дубликат сигнатуры');
  seen.add(sig);
}

console.log('уровней:', E.LEVEL_COUNT, 'ошибок:', fails);
console.log('кристаллов: min', st.minCells, 'max', st.maxCells);
console.log('частей: min', st.minParts, 'max', st.maxParts, '| по диапазонам 1–100 / 101–500 / 501–1500 / 1501–2400:', JSON.stringify(st.bands));
console.log('разных сигнатур:', seen.size, 'время:', Date.now() - t0, 'мс');
process.exit(fails ? 1 : 0);
