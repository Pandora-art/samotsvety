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
      hints: 0,
      sel: null            /* выделение: {from:'board'|'tray', cells|cells+items, color} */
    };
  }

  function snapshot(st) {
    return {
      balls: st.balls.slice(), tray: st.tray.slice(), nextId: st.nextId,
      moves: st.moves, sel: st.sel ? JSON.parse(JSON.stringify(st.sel)) : null
    };
  }

  function restore(st, snap) {
    st.balls = snap.balls.slice();
    st.tray = snap.tray.slice();
    st.nextId = snap.nextId;
    st.moves = snap.moves;
    st.sel = snap.sel ? JSON.parse(JSON.stringify(snap.sel)) : null;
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

  /* ------------------------------ выделение ------------------------------ */

  function clearSelection(st) { st.sel = null; }

  function selectedCells(st) {
    return st.sel && st.sel.from === 'board' ? st.sel.cells : [];
  }

  function selectedItems(st) {
    return st.sel && st.sel.from === 'tray' ? st.sel.items : [];
  }

  /* Тап по кристаллу на картинке: выделяем связную группу того же цвета.
     Если кристалл уже на своём цвете — снимаем выделение. */
  function selectBoard(st, i) {
    const L = st.level;
    if (i < 0 || i >= L.total) return null;
    const color = st.balls[i];
    if (color === EMPTY) return null;
    if (color === L.cells[i].target) { st.sel = null; return null; }
    /* тап по уже выделенной группе — снять выделение */
    if (st.sel && st.sel.from === 'board' && st.sel.cells.indexOf(i) >= 0) {
      st.sel = null;
      return null;
    }
    const cells = findCluster(L, st.balls, i);
    st.sel = cells.length ? { from: 'board', cells: cells, color: color } : null;
    return st.sel;
  }

  /* Тап по кристаллу в лотке: выделяем все кристаллы этого цвета. */
  function selectTray(st, id) {
    const item = st.tray.find((t) => t.id === id);
    if (!item) return null;
    if (st.sel && st.sel.from === 'tray' && st.sel.items.indexOf(id) >= 0) {
      st.sel = null;
      return null;
    }
    const items = st.tray.filter((t) => t.c === item.c).map((t) => t.id);
    st.sel = { from: 'tray', items: items, color: item.c };
    return st.sel;
  }

  /* --------------------------- перемещения -------------------------------- */

  /* Свободные клетки цвета color, связанные с клеткой start (BFS). */
  function freeRun(st, start, color) {
    const L = st.level;
    const out = [];
    const seen = new Uint8Array(L.total);
    if (st.balls[start] !== EMPTY || L.cells[start].target !== color) return out;
    const q = [start];
    seen[start] = 1;
    for (let h = 0; h < q.length; h++) {
      const i = q[h];
      out.push(i);
      for (const j of L.neighbors[i]) {
        if (seen[j] || st.balls[j] !== EMPTY || L.cells[j].target !== color) continue;
        seen[j] = 1;
        q.push(j);
      }
    }
    return out;
  }

  /* Выделенную группу — в лоток. Берётся столько, сколько есть места. */
  function toTray(st) {
    const L = st.level;
    const res = { ok: false, reason: '', moved: 0, left: 0 };
    if (!st.sel || st.sel.from !== 'board') { res.reason = 'nosel'; return res; }
    const room = st.cap - st.tray.length;
    if (room <= 0) { res.reason = 'full'; return res; }
    const cells = st.sel.cells.slice();
    const take = cells.slice(0, room);
    pushUndo(st);
    for (const i of take) {
      st.balls[i] = EMPTY;
      trayInsert(st, st.sel.color);
    }
    st.moves++;
    res.ok = true;
    res.moved = take.length;
    res.left = cells.length - take.length;
    res.cells = take;
    res.color = st.sel.color;
    if (res.left > 0) st.sel = { from: 'board', cells: cells.slice(take.length), color: st.sel.color };
    else st.sel = null;
    return res;
  }

  /* Выделенную группу — на свободное место картинки (цвет обязан совпасть). */
  function toBoard(st, cell) {
    const L = st.level;
    const res = { ok: false, reason: '', pairs: [], color: -1, win: false };
    if (!st.sel) { res.reason = 'nosel'; return res; }
    if (cell < 0 || cell >= L.total) { res.reason = 'noboard'; return res; }
    if (st.balls[cell] !== EMPTY) { res.reason = 'occupied'; return res; }
    const color = st.sel.color;
    res.color = color;
    if (L.cells[cell].target !== color) { res.reason = 'wrong'; return res; }

    const dest = freeRun(st, cell, color);
    if (!dest.length) { res.reason = 'noroom'; return res; }

    pushUndo(st);
    if (st.sel.from === 'board') {
      const src = st.sel.cells;
      const n = Math.min(src.length, dest.length);
      for (let k = 0; k < n; k++) {
        st.balls[src[k]] = EMPTY;
        st.balls[dest[k]] = color;
        res.pairs.push({ from: src[k], to: dest[k], color: color });
      }
      st.sel = null;
      res.moved = n;
    } else {
      const items = st.sel.items.slice();
      const n = Math.min(items.length, dest.length);
      const used = new Set();
      for (let k = 0; k < n; k++) {
        st.balls[dest[k]] = color;
        used.add(items[k]);
        res.pairs.push({ id: items[k], to: dest[k], color: color });
      }
      st.tray = st.tray.filter((t) => !used.has(t.id));
      st.sel = null;
      res.moved = n;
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

    /* 1. можно поставить из лотка — ставим */
    let bestPlace = -1, bestScore = 0;
    for (let c = 0; c < L.colorCount; c++) {
      if (inTray[c] > 0 && empt.cnt[c] > 0) {
        const sc = Math.min(inTray[c], empt.cnt[c]);
        if (sc > bestScore) { bestScore = sc; bestPlace = empt.first[c]; }
      }
    }
    if (bestPlace >= 0) return { type: 'place', cell: bestPlace };

    const groups = allClusters(L, st.balls);

    /* 2. можно перенести группу на свободное место её цвета */
    let bestMv = null, bestMvScore = 0;
    for (const cl of groups) {
      const color = st.balls[cl[0]];
      if (empt.cnt[color] <= 0) continue;
      const sc = Math.min(cl.length, empt.cnt[color]);
      if (sc > bestMvScore) { bestMvScore = sc; bestMv = { type: 'move', from: cl[0], to: empt.first[color] }; }
    }
    if (bestMv) return bestMv;

    /* 3. иначе — в лоток */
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
      if (mv.type === 'place') {
        const wantColor = level.cells[mv.cell].target;
        const it = st.tray.find((t) => t.c === wantColor);
        if (it) selectTray(st, it.id);
        toBoard(st, mv.cell);
      } else if (mv.type === 'move') {
        selectBoard(st, mv.from);
        toBoard(st, mv.to);
      } else {
        selectBoard(st, mv.cells[0]);
        toTray(st);
      }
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
    createState, undo, hint, bestMove, solve, findCap,
    selectBoard, selectTray, clearSelection, selectedCells, selectedItems,
    toTray, toBoard, freeRun,
    trayCounts, trayInsert, snapshot, restore, pushUndo
  };
});
