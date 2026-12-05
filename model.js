/* ==========================================================================
   КРИСТАЛЛЫ — чистые правила игры (без DOM)
   ========================================================================== */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.SamotsvetyModel = factory();
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const CLUSTER_MAX = 24;
  const TRAY_CAPACITY = 50;

  function makeMarbleColors(level) {
    const colors = [];
    for (let color = 0; color < level.counts.length; color++) {
      for (let count = 0; count < level.counts[color]; count++) colors.push(color);
    }

    let seed = (((level.n || 1) * 2654435761) ^ (level.total * 2246822519)) >>> 0;
    const random = () => {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      return seed / 0x100000000;
    };
    for (let i = colors.length - 1; i > 0; i--) {
      const j = Math.floor(random() * (i + 1));
      [colors[i], colors[j]] = [colors[j], colors[i]];
    }
    return Uint8Array.from(colors);
  }

  function findCluster(level, present, start, maxSize, colors) {
    if (!level || start < 0 || start >= level.total || !present[start]) return [];
    const cap = maxSize || CLUSTER_MAX;
    const colorAt = colors || level.cells.map((cell) => cell.v);
    const color = colorAt[start];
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
        if (seen[j] || !present[j] || colorAt[j] !== color) continue;
        seen[j] = 1;
        out.push(j);
        queue.push(j);
        if (out.length >= cap) break;
      }
    }
    return out;
  }

  class MarbleSortState {
    constructor(level) {
      this.level = level;
      this.targets = level.counts.slice();
      this.sorted = this.targets.map(() => 0);
      this.total = this.targets.reduce((sum, count) => sum + count, 0);
      this.sortedTotal = 0;
      this.colors = makeMarbleColors(level);
      this.sourcePresent = new Uint8Array(level.total).fill(1);
      this.sortedPresent = new Uint8Array(level.total);
      this.sourceRemaining = level.total;
      this.tray = [];
      this.trayTotal = 0;
      this.trayCounts = new Uint16Array(this.targets.length);
      this.openSlotCounts = new Uint16Array(this.targets.length);
    }

    canCollect(cells) {
      if (!Array.isArray(cells) || cells.length === 0 || cells.length > CLUSTER_MAX) return false;
      const firstIndex = cells[0];
      if (!Number.isInteger(firstIndex) || firstIndex < 0 || firstIndex >= this.level.total ||
          !this.sourcePresent[firstIndex]) return false;
      const color = this.colors[firstIndex];
      const unique = new Set();
      for (const index of cells) {
        if (!Number.isInteger(index) || index < 0 || index >= this.level.total ||
            !this.sourcePresent[index] || this.colors[index] !== color || unique.has(index)) return false;
        unique.add(index);
      }
      const connected = new Set([firstIndex]);
      const pending = [firstIndex];
      for (let head = 0; head < pending.length; head++) {
        for (const neighbor of this.level.neighbors[pending[head]]) {
          if (unique.has(neighbor) && !connected.has(neighbor)) {
            connected.add(neighbor);
            pending.push(neighbor);
          }
        }
      }
      return connected.size === unique.size &&
        this.projectedTrayTotal(cells) <= TRAY_CAPACITY;
    }

    projectedTrayTotal(cells) {
      if (!Array.isArray(cells)) return Infinity;
      const openSlots = this.openSlotCounts.slice();
      const queued = this.trayCounts.slice();
      for (const index of cells) {
        if (!Number.isInteger(index) || index < 0 || index >= this.level.total) return Infinity;
        openSlots[this.level.cells[index].v]++;
        queued[this.colors[index]]++;
      }
      let remaining = 0;
      for (let color = 0; color < queued.length; color++) {
        remaining += Math.max(0, queued[color] - openSlots[color]);
      }
      return remaining;
    }

    collect(cells) {
      if (!this.canCollect(cells)) return false;
      const color = this.colors[cells[0]];
      for (const index of cells) {
        this.sourcePresent[index] = 0;
        this.sourceRemaining--;
        this.openSlotCounts[this.level.cells[index].v]++;
      }
      for (const index of cells) this.tray.push(color);
      this.trayCounts[color] += cells.length;
      this.trayTotal = this.tray.length;
      this.sortIntoOpenSlots();
      return true;
    }

    sortIntoOpenSlots() {
      const openSlots = this.targets.map(() => []);
      for (let i = 0; i < this.level.total; i++) {
        if (!this.sourcePresent[i] && !this.sortedPresent[i]) {
          openSlots[this.level.cells[i].v].push(i);
        }
      }

      const filledByColor = new Uint32Array(this.targets.length);
      const remaining = [];
      for (const color of this.tray) {
        const slots = openSlots[color];
        const nextSlot = filledByColor[color];
        if (nextSlot >= slots.length) {
          remaining.push(color);
          continue;
        }
        this.sortedPresent[slots[nextSlot]] = 1;
        filledByColor[color]++;
        this.openSlotCounts[color]--;
        this.trayCounts[color]--;
        this.sorted[color]++;
        this.sortedTotal++;
      }
      this.tray = remaining;
      this.trayTotal = remaining.length;
    }

    hasPlayableMove() {
      const seen = new Uint8Array(this.level.total);
      for (let i = 0; i < this.level.total; i++) {
        if (!this.sourcePresent[i] || seen[i]) continue;
        const group = findCluster(this.level, this.sourcePresent, i, undefined, this.colors);
        for (const index of group) seen[index] = 1;
        if (this.canCollect(group)) return true;
      }
      return false;
    }

    isComplete() {
      return this.sourceRemaining === 0 && this.trayTotal === 0 && this.sortedTotal === this.total;
    }
  }

  return {
    CLUSTER_MAX, TRAY_CAPACITY, makeMarbleColors, findCluster, MarbleSortState
  };
});
