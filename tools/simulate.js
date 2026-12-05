#!/usr/bin/env node
/* ==========================================================================
   Симуляция «Самоцветов»: сама играет все 2400 уровней по новым правилам.
   Проверяет, что все цветовые цели на уровнях можно полностью отсортировать.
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
  const present = new Uint8Array(L.total).fill(1);
  const sorter = new M.ColorSorter(L);
  let left = L.total;
  let moves = 0;
  let biggest = 0;
  const colorUse = new Array(L.colorCount).fill(0);

  const guard = L.total + 1;
  while (left > 0) {
    if (moves > guard) throw new Error('зациклились на уровне ' + n);

    let group = null;
    for (let i = 0; i < L.total; i++) {
      if (!present[i]) continue;
      group = M.findCluster(L, present, i);
      break;
    }
    if (!group || !sorter.sort(group, L)) throw new Error('невозможно отсортировать группу, уровень ' + n);
    biggest = Math.max(biggest, group.length);
    for (const j of group) {
      present[j] = 0;
      colorUse[L.cells[j].v]++;
    }
    left -= group.length;
    moves++;
  }

  if (!sorter.isComplete() || sorter.sortedTotal !== L.total) {
    throw new Error('не все цвета отсортированы: ' + sorter.sortedTotal + ' != ' + L.total);
  }

  return {
    n, total: L.total, figure: L.figure, colors: L.colorCount,
    moves, biggest, colorUse
  };
}

function main() {
  const count = SAMPLE || E.LEVEL_COUNT;
  const t0 = Date.now();
  const rows = [];
  let failures = 0;
  let totalBeads = 0, totalMoves = 0, biggest = 0;
  let minTotal = 1e9, maxTotal = 0;

  for (let n = 1; n <= count; n++) {
    try {
      const r = playLevel(n);
      rows.push(r);
      totalBeads += r.total;
      totalMoves += r.moves;
      biggest = Math.max(biggest, r.biggest);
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
  console.log('Время: ' + secs + ' с.' + (NO_REPORT ? '' : ' Отчёт: tools/simulation-report.json'));
  if (failures) process.exit(1);
}

main();
