#!/usr/bin/env node
/* ==========================================================================
   Симуляция «Самоцветов»: сама играет все 2400 уровней по новым правилам.
   Проверяет, что каждый уровень проходим, мешок не переполняется,
   а все бусины учитываются ровно один раз.
   ========================================================================== */
const fs = require('fs');
const path = require('path');
const E = require('../engine.js');
const M = require('../model.js');

const QUIET = process.argv.includes('--quiet');
const SAMPLE = (() => {
  const i = process.argv.indexOf('--sample');
  return i >= 0 ? Math.max(1, parseInt(process.argv[i + 1], 10) || 0) : 0;
})();

function playLevel(n) {
  const L = E.getLevel(n);
  const present = new Uint8Array(L.total).fill(1);
  const bag = new M.Bag(M.BAG_SLOTS);
  let left = L.total;
  let moves = 0;
  let bags = 0;
  let biggest = 0;
  let fullRejects = 0;
  let used = 0;
  const colorUse = new Array(L.colorCount).fill(0);

  const guard = L.total * 4 + 100;
  while (left > 0) {
    if (moves > guard) throw new Error('зациклились на уровне ' + n);

    /* собрать все доступные группы и выбрать самую большую, которая влезает */
    let best = null;
    let seen = new Uint8Array(L.total);
    for (let i = 0; i < L.total; i++) {
      if (!present[i] || seen[i]) continue;
      const cl = M.findCluster(L, present, i, M.CLUSTER_MAX);
      for (const j of cl) seen[j] = 1;
      if (!best || cl.length > best.length) {
        if (bag.canAddAll(cl, L)) best = cl;
      }
    }

    if (!best) {
      if (bag.slots() === 0) {
        /* теоретически невозможно: CLUSTER_MAX < BAG_SLOTS */
        throw new Error('нет хода при пустом мешке, уровень ' + n);
      }
      const got = bag.collect();
      bags++;
      used += got.total;
      fullRejects++;
      continue;
    }

    biggest = Math.max(biggest, best.length);
    for (const j of best) {
      present[j] = 0;
      colorUse[L.cells[j].v]++;
    }
    if (!bag.addAll(best, L)) throw new Error('мешок переполнился, уровень ' + n);
    left -= best.length;
    moves++;

    if (bag.slots() >= bag.capacity) {
      const got = bag.collect();
      bags++;
      used += got.total;
    }
  }

  if (bag.slots() > 0) {
    const got = bag.collect();
    bags++;
    used += got.total;
  }
  if (used !== L.total) throw new Error('потеряны бусины: ' + used + ' != ' + L.total);

  return {
    n, total: L.total, figure: L.figure, colors: L.colorCount,
    moves, bags, biggest, colorUse
  };
}

function main() {
  const count = SAMPLE || E.LEVEL_COUNT;
  const t0 = Date.now();
  const rows = [];
  let failures = 0;
  let totalBeads = 0, totalMoves = 0, totalBags = 0, biggest = 0;
  let minTotal = 1e9, maxTotal = 0;

  for (let n = 1; n <= count; n++) {
    try {
      const r = playLevel(n);
      rows.push(r);
      totalBeads += r.total;
      totalMoves += r.moves;
      totalBags += r.bags;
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
  const bagHist = {};
  for (const r of rows) bagHist[r.bags] = (bagHist[r.bags] || 0) + 1;

  const report = {
    generatedAt: new Date().toISOString(),
    engine: { levels: E.LEVEL_COUNT, bagSlots: M.BAG_SLOTS, clusterMax: M.CLUSTER_MAX },
    checked: rows.length,
    failures,
    beads: { total: totalBeads, min: minTotal, max: maxTotal, avg: Math.round(totalBeads / Math.max(1, rows.length)) },
    moves: { total: totalMoves, avg: +(totalMoves / Math.max(1, rows.length)).toFixed(1), biggestCluster: biggest },
    bags: { total: totalBags, avg: +(totalBags / Math.max(1, rows.length)).toFixed(2), histogram: bagHist },
    seconds: +secs
  };

  const out = path.join(__dirname, 'simulation-report.json');
  fs.writeFileSync(out, JSON.stringify({ report, levels: rows }, null, 1) + '\n');

  console.log('');
  console.log('Симуляция: ' + rows.length + ' из ' + count + ' уровней, ошибок ' + failures + '.');
  console.log('Бусин: ' + report.beads.min + '…' + report.beads.max + ', в среднем ' + report.beads.avg + '.');
  console.log('Ходов: в среднем ' + report.moves.avg + ', самая большая группа ' + biggest + '.');
  console.log('Мешков: в среднем ' + report.bags.avg + ', всего ' + totalBags + '.');
  console.log('Время: ' + secs + ' с. Отчёт: tools/simulation-report.json');
  if (failures) process.exit(1);
}

main();
