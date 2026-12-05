/* ==========================================================================
   КРИСТАЛЛЫ — правила игры (чистая логика, без DOM)

   • Клетка «правильная», если цвет кристалла совпал с цветом её области.
     Такие кристаллы заперты: они уже часть картинки.
   • Тап по неправильному кристаллу снимает связную группу того же цвета
     (до CLUSTER_MAX штук) и отправляет её в лоток. Клетки становятся пустыми,
     на них видна полупрозрачная подложка цвета области.
   • Тап по ПУСТОМУ месту: кристаллы этого цвета из лотка встают на пустую
     область вокруг тапнутой клетки — но только если цвет места совпадает
     с цветом кристаллов. Нет подходящих в лотке — ход не засчитывается.
     Сами по себе кристаллы из лотка никуда не встают.
   • Лоток вмещает cap кристаллов. Не влезает группа — тап блокируется.
   • Уровень пройден, когда каждый кристалл лежит на своём цвете.
   ========================================================================== */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.KristallyModel = factory();
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const EMPTY = 255;
  const CLUSTER_MAX = 18;

  /* ---------------------------- группы ---------------------------------- */

  /* Связная группа неправильных кристаллов того же цвета, что и start. */
  function findCluster(level, balls, start, max) {
    const cap = max || level.clusterMax || CLUSTER_MAX;
    if (start < 0 || start >= level.total) return [];
    const color = balls[start];
    if (color === EMPTY || color === level.cells[start].target) return [];

    const seen = new Uint8Array(level.total);
    const out = [];
    const queue = [start];
    seen[start] = 1;
    for (let h = 0; h < queue.length && out.length < cap; h++) {
      const i = queue[h];
      out.push(i);
      const nb = level.neighbors[i];
      for (let k = 0; k < nb.length; k++) {
        const j = nb[k];
        if (seen[j] || balls[j] !== color || balls[j] === level.cells[j].target) continue;
        seen[j] = 1;
        queue.push(j);
      }
    }
    return out;
  }

  function allClusters(level, balls, max) {
    const done = new Uint8Array(level.total);
    const res = [];
    for (let i = 0; i < level.total; i++) {
      if (done[i]) continue;
      const color = balls[i];
      if (color === EMPTY || color === level.cells[i].target) continue;
      const cl = findCluster(level, balls, i, max);
      for (const c of cl) done[c] = 1;
      if (cl.length) res.push(cl);
    }
    return res;
  }

  function solved(level, balls) {
    for (let i = 0; i < level.total; i++) if (balls[i] !== level.cells[i].target) return false;
    return true;
  }

  function correctCount(level, balls) {
    let n = 0;
    for (let i = 0; i < level.total; i++) if (balls[i] === level.cells[i].target) n++;
    return n;
  }

  /* ---------------------------- состояние -------------------------------- */

  function createState(level, balls, cap) {
    return {
      level: level,
      balls: Uint8Array.from(balls),
      cap: cap || level.baseCap,
      tray: [],            /* [{c: цвет, id}] — сгруппированы по цвету */
      nextId: 1,
      undo: [],
      moves: 0,
      hints: 0
    };
  }

  function snapshot(st) {
    return { balls: st.balls.slice(), tray: st.tray.slice(), nextId: st.nextId, moves: st.moves };
  }

  function restore(st, snap) {
    st.balls = snap.balls.slice();
    st.tray = snap.tray.slice();
    st.nextId = snap.nextId;
    st.moves = snap.moves;
  }

  function pushUndo(st) {
    st.undo.push(snapshot(st));
    if (st.undo.length > 60) st.undo.shift();
  }

  function undo(st) {
    if (!st.undo.length) return false;
    restore(st, st.undo.pop());
    return true;
  }

  /* В лотке одинаковые цвета стоят рядом. */
  function trayInsert(st, color) {
    const item = { c: color, id: st.nextId++ };
    let at = -1;
    for (let i = st.tray.length - 1; i >= 0; i--) if (st.tray[i].c === color) { at = i; break; }
    if (at < 0) st.tray.push(item); else st.tray.splice(at + 1, 0, item);
    return item;
  }

  function trayCounts(st) {
    const c = new Array(st.level.colorCount).fill(0);
    for (const t of st.tray) c[t.c]++;
    return c;
  }

  /* ------------------------------ ходы ----------------------------------- */

  /* Снять группу в лоток. */
  function grab(st, i) {
    const L = st.level;
    const res = { ok: false, reason: '', cluster: [], color: -1, items: [] };
    if (i < 0 || i >= L.total) return res;
    const color = st.balls[i];
    if (color === EMPTY) { res.reason = 'empty'; return res; }
    if (color === L.cells[i].target) { res.reason = 'locked'; return res; }

    let cluster = findCluster(L, st.balls, i);
    res.cluster = cluster;
    res.color = color;
    if (!cluster.length) { res.reason = 'none'; return res; }

    /* в лоток уходит столько кристаллов, сколько там осталось места */
    const room = st.cap - st.tray.length;
    if (room <= 0) { res.reason = 'full'; return res; }
    if (cluster.length > room) {
      cluster = cluster.slice(0, room);
      res.partial = true;
      res.left = res.cluster.length - room;
    }
    res.cluster = cluster;

    pushUndo(st);
    for (const c of cluster) {
      st.balls[c] = EMPTY;
      res.items.push(trayInsert(st, color));
    }
    st.moves++;
    res.ok = true;
    return res;
  }

  /* Тап по пустому месту: подходящие кристаллы из лотка занимают пустую область. */
  function fillAt(st, i) {
    const L = st.level;
    const res = { ok: false, reason: '', pairs: [], color: -1, win: false };
    if (i < 0 || i >= L.total) return res;
    if (st.balls[i] !== EMPTY) { res.reason = 'occupied'; return res; }

    const color = L.cells[i].target;
    res.color = color;
    const have = st.tray.filter((t) => t.c === color);
    if (!have.length) { res.reason = 'none'; return res; }

    const seen = new Uint8Array(L.total);
    const order = [];
    const queue = [i];
    seen[i] = 1;
    for (let h = 0; h < queue.length && order.length < have.length; h++) {
      const c = queue[h];
      order.push(c);
      const nb = L.neighbors[c];
      for (let k = 0; k < nb.length; k++) {
        const j = nb[k];
        if (seen[j] || st.balls[j] !== EMPTY || L.cells[j].target !== color) continue;
        seen[j] = 1;
        queue.push(j);
      }
    }

    pushUndo(st);
    const used = new Set();
    for (let k = 0; k < order.length; k++) {
      const item = have[k];
      used.add(item.id);
      st.balls[order[k]] = color;
      res.pairs.push({ id: item.id, cell: order[k], color: color });
    }
    st.tray = st.tray.filter((t) => !used.has(t.id));
    st.moves++;
    res.ok = true;
    res.win = solved(L, st.balls);
    return res;
  }

  /* Перенос напрямую: группу неправильных кристаллов из одной части фигуры
     в пустое место ДРУГОЙ части, если цвет подложки совпадает. Лоток не нужен. */
  function moveDirect(st, from, to) {
    const L = st.level;
    const res = { ok: false, reason: '', pairs: [], color: -1, win: false };
    if (from < 0 || from >= L.total || to < 0 || to >= L.total) return res;
    const color = st.balls[from];
    if (color === EMPTY || color === L.cells[from].target) { res.reason = 'src'; return res; }
    if (st.balls[to] !== EMPTY) { res.reason = 'occupied'; return res; }
    if (L.cells[to].target !== color) { res.reason = 'wrong'; return res; }
    res.color = color;

    const cluster = findCluster(L, st.balls, from);
    const dest = [];
    const seen = new Uint8Array(L.total);
    const q = [to];
    seen[to] = 1;
    for (let h = 0; h < q.length && dest.length < cluster.length; h++) {
      const c = q[h];
      dest.push(c);
      const nb = L.neighbors[c];
      for (let k = 0; k < nb.length; k++) {
        const j = nb[k];
        if (seen[j] || st.balls[j] !== EMPTY || L.cells[j].target !== color) continue;
        seen[j] = 1;
        q.push(j);
      }
    }
    const n = Math.min(cluster.length, dest.length);
    if (!n) { res.reason = 'none'; return res; }

    pushUndo(st);
    for (let k = 0; k < n; k++) {
      st.balls[cluster[k]] = EMPTY;
      st.balls[dest[k]] = color;
      res.pairs.push({ from: cluster[k], to: dest[k], color: color });
    }
    st.moves++;
    res.ok = true;
    res.win = solved(L, st.balls);
    return res;
  }

  /* --------------------------- лучший ход -------------------------------- */

  function emptyByTarget(st) {
    const L = st.level;
    const cnt = new Array(L.colorCount).fill(0);
    const first = new Array(L.colorCount).fill(-1);
    for (let i = 0; i < L.total; i++) {
      if (st.balls[i] !== EMPTY) continue;
      const t = L.cells[i].target;
      cnt[t]++;
      if (first[t] < 0) first[t] = i;
    }
    return { cnt: cnt, first: first };
  }

  /* Самый полезный ход: сначала поставить, что можно; иначе снять группу,
     после которой больше всего лежащего в лотке встанет на место. */
  function bestMove(st) {
    const L = st.level;
    const inTray = trayCounts(st);
    const empt = emptyByTarget(st);

    let bestPlace = -1, bestScore = 0;
    for (let c = 0; c < L.colorCount; c++) {
      if (inTray[c] > 0 && empt.cnt[c] > 0) {
        const sc = Math.min(inTray[c], empt.cnt[c]);
        if (sc > bestScore) { bestScore = sc; bestPlace = empt.first[c]; }
      }
    }
    if (bestPlace >= 0) return { type: 'place', cell: bestPlace };

    const groups = allClusters(L, st.balls);

    /* прямой перенос: самая выгодная группа, для чьего цвета есть пустые клетки */
    let bestMv = null, bestMvScore = 0;
    for (const cl of groups) {
      const color = st.balls[cl[0]];
      if (empt.cnt[color] <= 0) continue;
      const sc = Math.min(cl.length, empt.cnt[color]);
      if (sc > bestMvScore) { bestMvScore = sc; bestMv = { type: 'move', from: cl[0], to: empt.first[color] }; }
    }
    if (bestMv) return bestMv;

    let best = null, bestG = -1e9;
    for (const cl of groups) {
      if (st.tray.length >= st.cap) continue;
      const color = st.balls[cl[0]];
      const take = Math.min(cl.length, st.cap - st.tray.length);
      const vac = new Array(L.colorCount).fill(0);
      for (let k = 0; k < take; k++) vac[L.cells[cl[k]].target]++;
      let placeable = 0;
      for (let t = 0; t < L.colorCount; t++) placeable += Math.min(vac[t], inTray[t]);
      const wantsHome = Math.min(take, empt.cnt[color]);
      const g = 3 * placeable + 2 * wantsHome - 0.5 * take;
      if (g > bestG) { bestG = g; best = cl; }
    }
    return best ? { type: 'grab', cells: best } : null;
  }

  function hint(st) {
    st.hints++;
    return bestMove(st);
  }

  /* Жадный решатель: проверяет, что уровень проходится при данном лотке. */
  function solve(level, balls, cap) {
    const st = createState(level, balls, cap);
    let guard = 0, maxTray = 0;
    while (!solved(level, st.balls) && guard++ < 6000) {
      const mv = bestMove(st);
      if (!mv) return { ok: false, moves: st.moves, maxTray: maxTray, left: level.total - correctCount(level, st.balls) };
      if (mv.type === 'place') fillAt(st, mv.cell);
      else if (mv.type === 'move') moveDirect(st, mv.from, mv.to);
      else grab(st, mv.cells[0]);
      if (st.tray.length > maxTray) maxTray = st.tray.length;
      st.undo.length = 0;
    }
    return { ok: solved(level, st.balls), moves: st.moves, maxTray: maxTray, left: 0 };
  }

  /* Минимальный лоток, при котором жадный решатель проходит уровень. */
  function findCap(level, balls) {
    let cap = level.baseCap;
    let r = solve(level, balls, cap);
    for (let tries = 0; !r.ok && tries < 14; tries++) {
      cap += 4;
      r = solve(level, balls, cap);
    }
    return { cap: cap, ok: r.ok, par: r.moves, maxTray: r.maxTray };
  }

  return {
    EMPTY, CLUSTER_MAX,
    findCluster, allClusters, solved, correctCount,
    createState, grab, fillAt, moveDirect, undo, hint, bestMove, solve, findCap,
    trayCounts, trayInsert, snapshot, restore, pushUndo
  };
});
