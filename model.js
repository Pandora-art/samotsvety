/* ==========================================================================
   САМОЦВЕТЫ — чистые правила игры (без DOM)
   Один и тот же код используют приложение и симулятор.
   ========================================================================== */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.SamotsvetyModel = factory();
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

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

  class ColorSorter {
    constructor(level) {
      this.targets = level.counts.slice();
      this.sorted = this.targets.map(() => 0);
      this.total = this.targets.reduce((sum, count) => sum + count, 0);
      this.sortedTotal = 0;
    }

    sort(cells, level) {
      if (!Array.isArray(cells) || cells.length === 0) return false;
      const first = level.cells[cells[0]];
      if (!first) return false;
      const color = first.v;
      if (this.targets[color] === undefined || this.sorted[color] + cells.length > this.targets[color]) return false;
      const unique = new Set();
      for (const index of cells) {
        const cell = level.cells[index];
        if (!cell || cell.v !== color || unique.has(index)) return false;
        unique.add(index);
      }
      this.sorted[color] += cells.length;
      this.sortedTotal += cells.length;
      return true;
    }

    isComplete() { return this.sortedTotal === this.total; }
  }

  return {
    CLUSTER_MAX, findCluster, ColorSorter
  };
});
