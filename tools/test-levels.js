// Проверка всех 2400 уровней: целостность мозаики, цвета, соседи, уникальность.
const E = require('../engine.js');

let fails = 0;
const stats = { minCells: 1e9, maxCells: 0, total: 0, palettes: {} };
const t0 = Date.now();
const seen = new Set();

for (let n = 1; n <= E.LEVEL_COUNT; n++) {
  const L = E.getLevel(n);
  stats.total++;
  stats.minCells = Math.min(stats.minCells, L.total);
  stats.maxCells = Math.max(stats.maxCells, L.total);
  stats.palettes[L.paletteName] = (stats.palettes[L.paletteName] || 0) + 1;

  const err = [];
  if (!L.cells.length) err.push('нет ячеек');
  if (L.total < 80) err.push('мало ячеек: ' + L.total);
  if (L.colors.length < 3) err.push('мало цветов: ' + L.colors.length);
  if (L.colorCount !== L.colors.length) err.push('colorCount mismatch');
  if (L.colors.some((c) => !/^#[0-9a-fA-F]{6}$/.test(c))) err.push('плохой цвет ' + L.colors);
  const used = new Set(L.cells.map((c) => c.v));
  if (used.size < 3) err.push('использовано ' + used.size + ' цветов');
  for (const u of used) if (u < 0 || u >= L.colors.length) err.push('индекс цвета ' + u);
  const sum = L.counts.reduce((a, b) => a + b, 0);
  if (sum !== L.total) err.push('счётчики ' + sum + ' != ' + L.total);
  if (!isFinite(L.beadUnit) || L.beadUnit <= 0) err.push('beadUnit');
  for (const c of L.cells) if (!isFinite(c.x) || !isFinite(c.y)) { err.push('NaN координаты'); break; }
  for (let i = 0; i < L.total; i++) {
    for (const j of L.neighbors[i]) {
      if (!L.neighbors[j].includes(i)) { err.push('асимметричные соседи'); break; }
    }
  }

  /* сигнатура уровня: фигура, палитра, размер и раскладка цветов */
  let hsig = 2166136261;
  for (let i = 0; i < L.total; i++) {
    const c = L.cells[i];
    hsig = Math.imul(hsig ^ (Math.round(c.x * 1000) + Math.round(c.y * 1000) * 7 + c.v * 131), 16777619);
  }
  const sig = L.figure + '|' + L.paletteName + '|' + L.total + '|' + L.colors.join(',') + '|' + (hsig >>> 0);
  if (seen.has(sig)) err.push('дубликат сигнатуры ' + sig);
  seen.add(sig);

  if (err.length) {
    fails++;
    if (fails <= 12) console.log('FAIL', n, err.join('; '));
  }
}

if (E.getLevel(74).figureTitle !== 'Подарок с шариком') {
  fails++;
  console.log('FAIL', 74, 'нет тематической фигуры подарка с шариком');
}

const dt = Date.now() - t0;
const avg = Math.round(E.LEVEL_COUNT / Math.max(1, Object.keys(stats.palettes).length));
console.log('уровней:', stats.total, 'ошибок:', fails);
console.log('ячеек: min', stats.minCells, 'max', stats.maxCells);
console.log('время:', dt + 'ms', 'на уровень:', (dt / E.LEVEL_COUNT).toFixed(2) + 'ms');
console.log('палитры использованы:', Object.keys(stats.palettes).length, 'из', E.PALETTES.length);
console.log('разных сигнатур:', seen.size);
if (fails) process.exit(1);
