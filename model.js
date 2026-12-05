/* ==========================================================================
   САМОЦВЕТЫ — чистые правила игры (без DOM)
   Один и тот же код используют приложение и симулятор.
   ========================================================================== */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.SamotsvetyModel = factory();
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  /* Мешок вмещает ровно 50 бусин. Бусины не сливаются: это сортировка,
     одинаковые цвета просто встают рядом. */
  const BAG_SLOTS = 50;
  const CLUSTER_MAX = 24;

  /**
   * Связная группа бусин одного цвета от точки start.
   * present — Uint8Array: 1, если бусина ещё в фигуре.
   */
  function findCluster(level, present, start, maxSize) {
    if (!level || start < 0 || start >= level.total || !present[start]) return [];
    const cap = maxSize || CLUSTER_MAX;
    const v = level.cells[start].v;
    const seen = new Uint8Array(level.total);
    const out = [start];
    const queue = [start];
    seen[start] = 1;
    let head = 0;
    while (head < queue.length && out.length < cap) {
      const i = queue[head++];
      const nb = level.neighbors[i];
      for (let k = 0; k < nb.length; k++) {
        const j = nb[k];
        if (seen[j] || !present[j]) continue;
        if (level.cells[j].v !== v) continue;
        seen[j] = 1;
        out.push(j);
        queue.push(j);
        if (out.length >= cap) break;
      }
    }
    return out;
  }

  class Bag {
    constructor(capacity) {
      this.capacity = capacity || BAG_SLOTS;
      this.items = []; /* { v } — одна бусина */
    }

    slots() { return this.items.length; }
    free() { return Math.max(0, this.capacity - this.items.length); }

    count(v) {
      let n = 0;
      for (const it of this.items) if (it.v === v) n++;
      return n;
    }

    colors() {
      const out = [];
      for (const it of this.items) if (out.indexOf(it.v) < 0) out.push(it.v);
      return out;
    }

    canAdd() {
      return this.items.length < this.capacity;
    }

    add(v) {
      if (!this.canAdd()) return false;
      /* одинаковые цвета встают рядом, порядок групп — по первому появлению */
      let at = this.items.length;
      for (let i = this.items.length - 1; i >= 0; i--) {
        if (this.items[i].v === v) { at = i + 1; break; }
      }
      this.items.splice(at, 0, { v: v });
      return true;
    }

    /* Положить всю группу. Возвращает false, если не помещается целиком. */
    canAddAll(cells) {
      return this.items.length + cells.length <= this.capacity;
    }

    addAll(cells, level) {
      if (!this.canAddAll(cells)) return false;
      for (let i = 0; i < cells.length; i++) this.add(level.cells[cells[i]].v);
      return true;
    }

    collect() {
      const out = { total: this.items.length, colors: this.colors() };
      this.items = [];
      return out;
    }

    clone() {
      const b = new Bag(this.capacity);
      b.items = this.items.map((it) => ({ v: it.v }));
      return b;
    }
  }

  return {
    BAG_SLOTS, CLUSTER_MAX,
    findCluster, Bag
  };
});
