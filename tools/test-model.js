#!/usr/bin/env node
/* Модульные проверки правил (model.js) на крошечном уровне вручную. */
const assert = require('assert');
const M = require('../model.js');

/* Две «части»: клетки 0-2 жёлтые (цвет 1), 3-5 розовые (цвет 0).
   Соседство — две цепочки 0-1-2 и 3-4-5. */
function mini(balls, cap) {
  const level = {
    n: 1, total: 6, colorCount: 2, clusterMax: 10, baseCap: 4,
    cells: [1, 1, 1, 0, 0, 0].map((t) => ({ target: t })),
    neighbors: [[1], [0, 2], [1], [4], [3, 5], [4]]
  };
  return M.createState(level, Uint8Array.from(balls), cap || 4);
}

const E = M.EMPTY;

/* 1. Правильные кристаллы заперты, неправильные берутся группой */
{
  const st = mini([0, 0, 1, 1, 0, 0]);          /* 0,1 — розовые на жёлтом; 3 — жёлтый на розовом */
  assert.deepStrictEqual(M.findCluster(st.level, st.balls, 0), [0, 1]);
  assert.deepStrictEqual(M.findCluster(st.level, st.balls, 2), [], 'правильный кристалл заперт');
  assert.deepStrictEqual(M.findCluster(st.level, st.balls, 3), [3]);
  assert.strictEqual(M.grab(st, 2).reason, 'locked');
}

/* 2. Снятие в лоток; одинаковые цвета стоят рядом; клетка пустая */
{
  const st = mini([0, 0, 1, 1, 0, 0]);
  const r = M.grab(st, 0);
  assert.ok(r.ok);
  assert.deepStrictEqual(r.cluster.slice().sort(), [0, 1]);
  assert.strictEqual(st.balls[0], E);
  assert.strictEqual(st.balls[1], E);
  assert.deepStrictEqual(st.tray.map((t) => t.c), [0, 0]);
  assert.ok(M.grab(st, 3).ok);
  assert.deepStrictEqual(st.tray.map((t) => t.c), [0, 0, 1], 'цвета в лотке по группам');
}

/* 3. Лоток не резиновый: берётся столько, сколько есть места */
{
  const st = mini([0, 0, 0, 1, 1, 1], 2);       /* 0,1,2 — три розовых на жёлтой подложке */
  const r = M.grab(st, 0);
  assert.ok(r.ok);
  assert.strictEqual(r.cluster.length, 2, 'взято ровно по остатку места');
  assert.ok(r.partial);
  assert.strictEqual(r.left, 1);
  assert.strictEqual(st.tray.length, 2);
  assert.strictEqual(M.grab(st, 2).reason, 'full', 'лоток полон — больше не берёт');
}

/* 4. Тап по пустому месту ставит только кристаллы цвета подложки */
{
  const st = mini([0, 0, 0, 1, 1, 1], 6);
  M.grab(st, 0);                                 /* в лотке 3 розовых; пустые 0,1,2 с жёлтой подложкой */
  const bad = M.fillAt(st, 0);
  assert.strictEqual(bad.ok, false);
  assert.strictEqual(bad.reason, 'none', 'розовые на жёлтую подложку не встают');
  assert.strictEqual(st.tray.length, 3);
  M.grab(st, 3);                                 /* жёлтые из розовой части → в лоток */
  assert.strictEqual(st.balls[3], E);
  const ok = M.fillAt(st, 0);
  assert.ok(ok.ok, 'жёлтые встают на жёлтую подложку');
  assert.strictEqual(ok.pairs.length, 3);
  assert.deepStrictEqual([st.balls[0], st.balls[1], st.balls[2]], [1, 1, 1]);
  const ok2 = M.fillAt(st, 3);
  assert.ok(ok2.ok, 'розовые встают на розовую подложку');
  assert.ok(M.solved(st.level, st.balls));
  assert.strictEqual(ok2.win, true);
}

/* 5. Прямой перенос из части в часть без лотка */
{
  const st = mini([1, E, E, 0, 1, 1], 6);       /* жёлтый в клетке 0 — свой; 4,5 жёлтые на розовой */
  /* освободим розовую часть */
  const st2 = mini([E, E, E, 1, 1, 1], 6);
  const r = M.moveDirect(st2, 3, 0);
  assert.ok(r.ok);
  assert.strictEqual(r.pairs.length, 3);
  assert.deepStrictEqual([st2.balls[0], st2.balls[1], st2.balls[2]], [1, 1, 1]);
  assert.deepStrictEqual([st2.balls[3], st2.balls[4], st2.balls[5]], [E, E, E], 'откуда взяли — пусто');
  assert.strictEqual(st2.tray.length, 0, 'лоток не задействован');
  const wrong = mini([E, E, E, 1, 1, 1], 6);
  assert.strictEqual(M.moveDirect(wrong, 3, 4).ok, false, 'на занятую клетку нельзя');
  const wrongColor = mini([0, 0, 0, E, E, E], 6);
  assert.strictEqual(M.moveDirect(wrongColor, 0, 3).ok, true, 'розовые на пустую розовую подложку — можно');
  void st;
}

/* 6. Отмена возвращает всё как было */
{
  const st = mini([0, 0, 0, 1, 1, 1], 6);
  const snapBalls = Array.from(st.balls);
  M.grab(st, 0);
  assert.ok(M.undo(st));
  assert.deepStrictEqual(Array.from(st.balls), snapBalls);
  assert.strictEqual(st.tray.length, 0);
  assert.strictEqual(M.undo(st), false);
}

/* 7. Сборка части определяется по зонам уровня */
{
  const E2 = require('../engine.js');
  const L = E2.getLevel(1);
  const balls = E2.startBalls(L);
  assert.strictEqual(L.parts.length, L.partCount);
  const seen = new Set();
  for (const part of L.parts) for (const i of part) { assert.ok(!seen.has(i)); seen.add(i); }
  assert.strictEqual(seen.size, L.total, 'каждая клетка принадлежит ровно одной части');
  assert.ok(L.partCount >= 7 && L.partCount <= 20, 'на первых уровнях 7–20 частей');
  /* цвета перемешаны, но их количество совпадает с картинкой */
  const cnt = new Array(L.colorCount).fill(0);
  for (const b of balls) cnt[b]++;
  assert.deepStrictEqual(cnt, L.counts);
}

console.log('Проверки правил пройдены.');
