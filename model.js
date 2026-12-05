/* ==========================================================================
   КРИСТАЛЛЫ — чистые правила игры (без DOM)
   ========================================================================== */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.SamotsvetyModel = factory();
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const CLUSTER_MAX = 30;
  const TRAY_CAPACITY = 30;
  const AREA_SORT_LIMIT_RATIO = 0.05;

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
      this.trayCapacity = TRAY_CAPACITY;
      this.trayCounts = new Uint16Array(this.targets.length);
      this.openSlotCounts = new Uint16Array(this.targets.length);
      this.sectionTargets = [];
      this.sectionSorted = [];
      for (const cell of level.cells) {
        const section = Number.isInteger(cell.facet) ? cell.facet : 0;
        this.sectionTargets[section] = (this.sectionTargets[section] || 0) + 1;
      }
      this.sectionCount = this.sectionTargets.filter((count) => count > 0).length;
      this.sectionSorted = this.sectionTargets.map(() => 0);
      this.sectionComplete = this.sectionTargets.map(() => false);
      this.completedSections = 0;
    }

    isValidCluster(cells) {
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
      return connected.size === unique.size;
    }

    collectableGroup(cells) {
      if (!this.isValidCluster(cells)) return [];
      let maxCollectible = 0;
      for (let count = 1; count <= cells.length; count++) {
        if (this.projectedTrayTotal(cells.slice(0, count)) <= this.trayCapacity) {
          maxCollectible = count;
        }
      }
      return cells.slice(0, maxCollectible);
    }

    canCollect(cells) {
      return this.collectableGroup(cells).length > 0;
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
      const selected = this.collectableGroup(cells);
      if (selected.length === 0) return false;
      const color = this.colors[selected[0]];
      for (const index of selected) {
        this.sourcePresent[index] = 0;
        this.sourceRemaining--;
        this.openSlotCounts[this.level.cells[index].v]++;
      }
      for (const index of selected) this.tray.push(color);
      this.trayCounts[color] += selected.length;
      this.trayTotal = this.tray.length;
      this.sortIntoOpenSlots();
      return true;
    }

    increaseTrayCapacity() {
      this.trayCapacity += 10;
      return this.trayCapacity;
    }

    returnTrayToBoard(random) {
      if (this.tray.length === 0) return [];
      const rng = random || Math.random;
      const open = [];
      for (let i = 0; i < this.level.total; i++) {
        if (!this.sourcePresent[i] && !this.sortedPresent[i]) open.push(i);
      }
      if (open.length !== this.tray.length) {
        throw new Error('Лоток и свободные места не совпадают');
      }
      const colors = this.tray.slice();
      const shuffle = (items) => {
        for (let i = items.length - 1; i > 0; i--) {
          const j = Math.floor(Math.max(0, Math.min(0.999999999, rng())) * (i + 1));
          [items[i], items[j]] = [items[j], items[i]];
        }
      };
      shuffle(open);
      shuffle(colors);
      for (let i = 0; i < open.length; i++) {
        const index = open[i];
        const color = colors[i];
        this.sourcePresent[index] = 1;
        this.colors[index] = color;
        this.sourceRemaining++;
        this.openSlotCounts[this.level.cells[index].v]--;
        this.trayCounts[color]--;
      }
      this.tray = [];
      this.trayTotal = 0;
      return open;
    }

    autoSortArea(indices) {
      if (!Array.isArray(indices)) return 0;
      const limit = Math.max(1, Math.floor(this.total * AREA_SORT_LIMIT_RATIO));
      const unique = [];
      const seen = new Set();
      for (const index of indices) {
        if (!Number.isInteger(index) || index < 0 || index >= this.level.total ||
            seen.has(index) || !this.sourcePresent[index]) continue;
        seen.add(index);
        unique.push(index);
        if (unique.length >= limit) break;
      }

      let moved = 0;
      let changed = true;
      while (changed) {
        changed = false;
        for (const index of unique) {
          if (!this.sourcePresent[index]) continue;
          const color = this.colors[index];
          const targetColor = this.level.cells[index].v;
          this.sourcePresent[index] = 0;
          this.sourceRemaining--;
          this.openSlotCounts[targetColor]++;

          let target = -1;
          for (let i = 0; i < this.level.total; i++) {
            if (!this.sourcePresent[i] && !this.sortedPresent[i] &&
                this.level.cells[i].v === color) {
              target = i;
              break;
            }
          }
          if (target < 0) {
            this.sourcePresent[index] = 1;
            this.sourceRemaining++;
            this.openSlotCounts[targetColor]--;
            continue;
          }

          this.sortedPresent[target] = 1;
          this.sorted[color]++;
          this.sortedTotal++;
          this.markSectionSorted(target);
          this.openSlotCounts[color]--;
          moved++;
          changed = true;
        }
      }
      return moved;
    }

    markSectionSorted(index) {
      const section = Number.isInteger(this.level.cells[index].facet)
        ? this.level.cells[index].facet : 0;
      if (this.sectionComplete[section]) return;
      this.sectionSorted[section]++;
      if (this.sectionSorted[section] === this.sectionTargets[section]) {
        this.sectionComplete[section] = true;
        this.completedSections++;
      }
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
        this.markSectionSorted(slots[nextSlot]);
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
      return this.sourceRemaining === 0 && this.trayTotal === 0 &&
        this.sortedTotal === this.total && this.completedSections === this.sectionCount;
    }
  }

  return {
    CLUSTER_MAX, TRAY_CAPACITY, AREA_SORT_LIMIT_RATIO,
    makeMarbleColors, findCluster, MarbleSortState
  };
});
