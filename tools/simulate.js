#!/usr/bin/env node
/* Симулятор: сам играет уровни по правилам (снять группу, поставить, перенести)
   и проверяет, что каждый уровень проходим при его лотке.
   Использование: node tools/simulate.js [--sample N] [--quiet] */
const fs = require('fs');
const path = require('path');
const E = require('../engine.js');
const M = require('../model.js');

const QUIET = process.argv.includes('--quiet');
const si = process.argv.indexOf('--sample');
const STEP = si >= 0 ? Math.max(1, parseInt(process.argv[si + 1], 10) || 1) : 1;

let ok = 0, bad = [], moves = 0, played = 0, maxTray = 0, kinds = { place: 0, move: 0, grab: 0 };
const t0 = Date.now();
for (let n = 1; n <= E.LEVEL_COUNT; n += STEP) {
  const L = E.getLevel(n);
  const balls = E.startBalls(L);
  const info = M.findCap(L, balls);
  const st = M.createState(L, balls, info.cap);
  let guard = 0;
  while (!M.solved(L, st.balls) && guard++ < 20000) {
    const mv = M.bestMove(st);
    if (!mv) break;
    if (mv.type === 'place') {
      const want = L.cells[mv.cell].target;
      const it = st.tray.find((t) => t.c === want);
      if (!it) break;
      M.selectTray(st, it.id);
      M.toBoard(st, mv.cell);
      kinds.place++;
    } else if (mv.type === 'move') {
      M.selectBoard(st, mv.from);
      M.toBoard(st, mv.to);
      kinds.move++;
    } else {
      M.selectBoard(st, mv.cells[0]);
      M.toTray(st);
      kinds.grab++;
    }
    maxTray = Math.max(maxTray, st.tray.length);
    if (st.tray.length > st.cap) { bad.push([n, 'лоток вышел за предел']); break; }
    st.undo.length = 0;
  }
  played++;
  if (M.solved(L, st.balls)) { ok++; moves += st.moves; } else bad.push([n, 'не решён']);
}

console.log('Симуляция:', ok + ' из ' + played + ' уровней пройдено, ошибок ' + bad.length);
if (bad.length) console.log('Проблемные:', bad.slice(0, 10).map((b) => b.join(' ')).join('; '));
console.log('Ходов в среднем:', (moves / Math.max(1, ok)).toFixed(1), '· ходы: поставить', kinds.place, ', перенести', kinds.move, ', снять', kinds.grab);
console.log('Максимум кристаллов в лотке:', maxTray, '· время', ((Date.now() - t0) / 1000).toFixed(1) + ' с');
if (!QUIET) {
  fs.writeFileSync(path.join(__dirname, 'simulation-report.json'), JSON.stringify({ played, ok, bad: bad.slice(0, 50), avgMoves: moves / Math.max(1, ok), kinds, maxTray }, null, 2));
}
process.exit(bad.length ? 1 : 0);
