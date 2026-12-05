#!/usr/bin/env node
/* Модульные проверки правил на крошечном уровне, собранном вручную. */
const assert = require('assert');
const M = require('../model.js');
const E = require('../engine.js');

const EMPTY = M.EMPTY;

/* Уровень из двух «частей»: клетки 0-2 должны быть цвета 1 (жёлтые),
   3-5 — цвета 0 (малиновые). Соседство: 0-1-2 и 3-4-5. */
function mini(balls, cap) {
  const level = {
    n: 1, total: 6, colorCount: 2, clusterMax: 10, baseCap: 4,
    cells: [1, 1, 1, 0, 0, 0].map((t) => ({ target: t })),
    neighbors: [[1], [0, 2], [1], [4], [3, 5], [4]]
  };
  return M.createState(level, Uint8Array.from(balls), cap || 6);
}

/* 1. Выделение: только группа того же цвета, и только не на своём месте */
{
  const st = mini([0, 0, 1, 1, 0, 0]);
  const sel = M.selectBoard(st, 0);
  assert.ok(sel, 'группа выделяется');
  assert.deepStrictEqual(sel.cells.slice().sort(), [0, 1]);
  assert.strictEqual(sel.color, 0);
  assert.strictEqual(M.selectBoard(st, 2), null, 'кристалл на своём месте не выделяется');
  assert.strictEqual(st.sel, null);
  const again = M.selectBoard(st, 0);
  assert.ok(again);
  M.selectBoard(st, 0);
  assert.strictEqual(st.sel, null, 'повторный тап снимает выделение');
}

/* 2. «В лоток» отправляет выделенную группу; место освобождается */
{
  const st = mini([0, 0, 1, 1, 0, 0]);
  M.selectBoard(st, 0);
  const r = M.toTray(st);
  assert.ok(r.ok);
  assert.strictEqual(r.moved, 2);
  assert.strictEqual(st.balls[0], EMPTY);
  assert.strictEqual(st.balls[1], EMPTY);
  assert.deepStrictEqual(st.tray.map((t) => t.c), [0, 0]);
  assert.strictEqual(st.sel, null);
}

/* 3. Лоток не резиновый: влезает столько, сколько есть места */
{
  const st = mini([0, 0, 0, 1, 1, 1], 2);
  M.selectBoard(st, 0);
  const r = M.toTray(st);
  assert.ok(r.ok);
  assert.strictEqual(r.moved, 2);
  assert.strictEqual(r.left, 1, 'остаток остаётся выделенным');
  assert.strictEqual(st.tray.length, 2);
  assert.ok(st.sel, 'остаток группы остаётся выделенным');
  const r2 = M.toTray(st);
  assert.strictEqual(r2.ok, false);
  assert.strictEqual(r2.reason, 'full');
}

/* 4. Перенос на подложку: цвет обязан совпасть, иначе — отказ */
{
  const st = mini([0, 0, 0, 1, 1, 1], 6);
  /* убираем малиновые в лоток — клетки 0-2 пустеют, но они жёлтые (target 1) */
  M.selectBoard(st, 0);
  const r = M.toTray(st);
  assert.ok(r.ok);
  assert.strictEqual(st.balls[0], EMPTY);

  /* из лотка малиновые на жёлтую подложку не встают */
  M.selectTray(st, st.tray[0].id);
  const bad = M.toBoard(st, 0);
  assert.strictEqual(bad.ok, false);
  assert.strictEqual(bad.reason, 'wrong');
  assert.ok(st.sel, 'при отказе выделение сохраняется');
  assert.strictEqual(st.balls[0], EMPTY, 'место осталось пустым');
  assert.strictEqual(st.tray.length, 3, 'кристаллы остались в лотке');

  /* освобождаем малиновую часть и переносим малиновые туда — уже без лотка */
  M.selectBoard(st, 3);
  M.toTray(st);
  assert.strictEqual(st.balls[3], EMPTY);
  M.selectBoard(st, 0);
  assert.strictEqual(st.sel, null, 'в 0 уже пусто — выделять нечего');
}

/* 5. Кристаллы из лотка ставятся на подложку своего цвета */
{
  const st = mini([0, 0, 0, 1, 1, 1], 6);
  /* сначала малиновые (0-2) в лоток: их места станут пустыми жёлтыми */
  M.selectBoard(st, 0);
  M.toTray(st);
  /* потом жёлтые (3-5) в лоток: их места станут пустыми малиновыми */
  M.selectBoard(st, 3);
  M.toTray(st);
  assert.strictEqual(st.tray.length, 6, 'в лотке оба цвета');

  const yellow = st.tray.find((t) => t.c === 1);
  M.selectTray(st, yellow.id);
  assert.strictEqual(st.sel.from, 'tray');
  assert.strictEqual(st.sel.items.length, 3, 'выделяются все кристаллы цвета');

  /* на малиновую подложку (пустая клетка 3) жёлтые не встают */
  const bad = M.toBoard(st, 3);
  assert.strictEqual(bad.ok, false, 'на малиновую подложку жёлтые не встают');
  assert.strictEqual(st.tray.length, 6, 'кристаллы остаются в лотке');
  assert.ok(st.sel, 'выделение сохраняется');

  /* на жёлтую (пустая клетка 0) — встают */
  const ok = M.toBoard(st, 0);
  assert.ok(ok.ok);
  assert.deepStrictEqual([st.balls[0], st.balls[1], st.balls[2]], [1, 1, 1]);
  assert.strictEqual(st.tray.length, 3, 'в лотке остались только малиновые');
  assert.strictEqual(st.sel, null);
}

/* 6. Отмена возвращает и кристаллы, и лоток, и выделение */
{
  const st = mini([0, 0, 0, 1, 1, 1], 6);
  const before = Array.from(st.balls);
  M.selectBoard(st, 0);
  M.toTray(st);
  assert.ok(M.undo(st));
  assert.deepStrictEqual(Array.from(st.balls), before);
  assert.strictEqual(st.tray.length, 0);
  assert.strictEqual(M.undo(st), false);
}

/* 7. Реальный уровень: части, цвета, старт */
{
  const L = E.getLevel(1);
  const balls = E.startBalls(L);
  assert.strictEqual(L.parts.length, L.partCount);
  const seen = new Set();
  for (const part of L.parts) for (const i of part) { assert.ok(!seen.has(i)); seen.add(i); }
  assert.strictEqual(seen.size, L.total);
  assert.ok(L.partCount >= 7 && L.partCount <= 20);

  const cnt = new Array(L.colorCount).fill(0);
  for (const b of balls) cnt[b]++;
  assert.deepStrictEqual(cnt, L.counts, 'набор цветов совпадает с картинкой');

  for (const part of L.parts) {
    let wrong = 0;
    for (const i of part) if (balls[i] !== L.cells[i].target) wrong++;
    assert.ok(wrong > 0, 'ни одна часть не собрана на старте');
  }
}

console.log('Проверки правил пройдены.');
