#!/usr/bin/env node
/* ==========================================================================
   Симуляция сортировки шариков через лоток на всех уровнях.
   ========================================================================== */
const E = require('../engine.js');
const M = require('../model.js');

const QUIET = process.argv.includes('--quiet');
const NO_REPORT = process.argv.includes('--no-report');
const SAMPLE = (() => {
  const i = process.argv.indexOf('--sample');
  return i >= 0 ? Math.max(1, parseInt(process.argv[i + 1], 10) || 0) : 0;
})();

function playLevel(n) {
  const L = E.getLevel(n);
  const sorter = new M.MarbleSortState(L);
  let moves = 0;
  let biggest = 0;
  let maxTray = 0;
  const colorUse = new Array(L.colorCount).fill(0);

  const guard = L.total + 1;
  while (!sorter.isComplete()) {
    if (moves > guard) throw new Error('зациклились на уровне ' + n);

    let best = null, bestTray = Infinity, bestFill = -1;
    const seen = new Uint8Array(L.total);
    for (let i = 0; i < L.total; i++) {
      if (!sorter.sourcePresent[i] || seen[i]) continue;
      const group = M.findCluster(L, sorter.sourcePresent, i, undefined, sorter.colors);
      for (const index of group) seen[index] = 1;
      const movable = sorter.collectableGroup(group);
      if (!movable.length) continue;
      const trayAfter = sorter.projectedTrayTotal(movable);
      const filled = sorter.trayTotal + movable.length - trayAfter;
      if (trayAfter < bestTray || (trayAfter === bestTray && filled > bestFill)) {
        best = movable;
        bestTray = trayAfter;
        bestFill = filled;
      }
    }
    if (!best || !sorter.collect(best)) throw new Error('нет допустимого хода, уровень ' + n);
    biggest = Math.max(biggest, best.length);
    for (const index of best) {
      colorUse[sorter.colors[index]]++;
    }
    maxTray = Math.max(maxTray, sorter.trayTotal);
    moves++;
  }

  return {
    n, total: L.total, figure: L.figure, colors: L.colorCount,
    moves, biggest, colorUse, maxTray
  };
}

function main() {
  const count = SAMPLE || E.LEVEL_COUNT;
  const t0 = Date.now();
  const rows = [];
  let failures = 0;
  let totalBeads = 0, totalMoves = 0, biggest = 0, maxTray = 0;
  let minTotal = 1e9, maxTotal = 0;

  for (let n = 1; n <= count; n++) {
    try {
      const r = playLevel(n);
      rows.push(r);
      totalBeads += r.total;
      totalMoves += r.moves;
      biggest = Math.max(biggest, r.biggest);
      maxTray = Math.max(maxTray, r.maxTray);
      minTotal = Math.min(minTotal, r.total);
      maxTotal = Math.max(maxTotal, r.total);
      if (!QUIET && n % 300 === 0) {
        process.stdout.write('  ... ' + n + '/' + count + ' уровней\n');
      }
    } catch (e) {
      failures++;
      console.error(' FAIL уровень ' + n + ': ' + e.message);
    }
  }

  const secs = ((Date.now() - t0) / 1000).toFixed(1);
  const report = {
    generatedAt: new Date().toISOString(),
    engine: { levels: E.LEVEL_COUNT },
    checked: rows.length,
    failures,
    beads: { total: totalBeads, min: minTotal, max: maxTotal, avg: Math.round(totalBeads / Math.max(1, rows.length)) },
    moves: { total: totalMoves, avg: +(totalMoves / Math.max(1, rows.length)).toFixed(1), biggestCluster: biggest },
    seconds: +secs
  };

  if (!NO_REPORT) {
    const fs = require('fs');
    const path = require('path');
    const out = path.join(__dirname, 'simulation-report.json');
    fs.writeFileSync(out, JSON.stringify({ report, levels: rows }, null, 1) + '\n');
  }

  console.log('');
  console.log('Симуляция: ' + rows.length + ' из ' + count + ' уровней, ошибок ' + failures + '.');
  console.log('Бусин: ' + report.beads.min + '…' + report.beads.max + ', в среднем ' + report.beads.avg + '.');
  console.log('Ходов: в среднем ' + report.moves.avg + ', самая большая группа ' + biggest + '.');
  console.log('Максимум шариков в лотке: ' + maxTray + '.');
  console.log('Время: ' + secs + ' с.' + (NO_REPORT ? '' : ' Отчёт: tools/simulation-report.json'));
  if (failures) process.exit(1);
}

main();
