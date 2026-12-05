const assert = require('assert');
const M = require('../model.js');

const level = {
  n: 1,
  total: 4,
  counts: [2, 2],
  cells: [{ v: 0 }, { v: 0 }, { v: 1 }, { v: 1 }],
  neighbors: [[1], [0], [3], [2]]
};

const present = new Uint8Array([1, 1, 1, 1]);
assert.deepStrictEqual(M.findCluster(level, present, 0), [0, 1]);
assert.deepStrictEqual(M.findCluster(level, present, 0, 1), [0]);
assert.deepStrictEqual(M.findCluster(level, present, 0, undefined, [1, 1, 0, 0]), [0, 1]);

const state = new M.MarbleSortState(level);
state.colors = Uint8Array.from([1, 1, 0, 0]);
assert.strictEqual(state.isComplete(), false);
assert.strictEqual(state.canCollect([]), false);
assert.strictEqual(state.canCollect([0, 2]), false);
assert.strictEqual(state.canCollect([0, 0]), false);
assert.strictEqual(state.collect([0, 1]), true);
assert.deepStrictEqual(state.tray, [1, 1]);
assert.strictEqual(state.sortedTotal, 0);
assert.strictEqual(state.collect([2, 3]), true);
assert.deepStrictEqual(state.tray, []);
assert.strictEqual(state.sortedTotal, 4);
assert.deepStrictEqual(Array.from(state.sortedPresent), [1, 1, 1, 1]);
assert.strictEqual(state.isComplete(), true);

const partialLevel = {
  n: 4,
  total: 4,
  counts: [0, 4],
  cells: Array.from({ length: 4 }, () => ({ v: 0, facet: 0 })),
  neighbors: [[1], [0, 2], [1, 3], [2]]
};
const partialState = new M.MarbleSortState(partialLevel);
partialState.colors.fill(1);
partialState.trayCapacity = 2;
const partialCluster = M.findCluster(
  partialLevel, partialState.sourcePresent, 0, undefined, partialState.colors
);
assert.strictEqual(partialState.canCollect(partialCluster), true);
assert.strictEqual(partialState.collectableGroup(partialCluster).length, 2);
assert.strictEqual(partialState.collect(partialCluster), true);
assert.strictEqual(partialState.sourceRemaining, 2);
assert.strictEqual(partialState.trayTotal, 2);
assert.deepStrictEqual(Array.from(partialState.sourcePresent), [0, 0, 1, 1]);

const substrateLevel = {
  n: 5,
  total: 2,
  counts: [1, 1],
  cells: [{ v: 0, facet: 0 }, { v: 1, facet: 1 }],
  neighbors: [[1], [0]]
};
const substrateState = new M.MarbleSortState(substrateLevel);
substrateState.colors = Uint8Array.from([1, 0]);
assert.strictEqual(substrateState.collect([0]), true);
assert.deepStrictEqual(Array.from(substrateState.sortedPresent), [0, 0]);
assert.strictEqual(substrateState.trayTotal, 1);
assert.strictEqual(substrateState.collect([1]), true);
assert.deepStrictEqual(Array.from(substrateState.sortedPresent), [1, 1]);
assert.strictEqual(substrateState.completedSections, 2);
assert.strictEqual(substrateState.isComplete(), true);

const colors1 = M.makeMarbleColors(level);
const colors2 = M.makeMarbleColors(level);
assert.deepStrictEqual(Array.from(colors1), Array.from(colors2));
assert.deepStrictEqual(Array.from(colors1).sort(), [0, 0, 1, 1]);

const returnState = new M.MarbleSortState(level);
returnState.colors = Uint8Array.from([1, 1, 0, 0]);
assert.strictEqual(returnState.collect([0, 1]), true);
assert.strictEqual(returnState.trayTotal, 2);
assert.strictEqual(returnState.returnTrayToBoard(() => 0).length, 2);
assert.strictEqual(returnState.trayTotal, 0);
assert.strictEqual(returnState.sourceRemaining, level.total);
assert.deepStrictEqual(Array.from(returnState.sourcePresent), [1, 1, 1, 1]);
assert.deepStrictEqual(Array.from(returnState.trayCounts), [0, 0]);
assert.deepStrictEqual(Array.from(returnState.openSlotCounts), [0, 0]);

const areaLevel = {
  n: 3,
  total: 100,
  counts: [100],
  cells: Array.from({ length: 100 }, () => ({ v: 0 })),
  neighbors: Array.from({ length: 100 }, () => [])
};
const areaState = new M.MarbleSortState(areaLevel);
areaState.colors.fill(0);
assert.strictEqual(areaState.autoSortArea(Array.from({ length: 10 }, (_, i) => i)), 5);
assert.strictEqual(areaState.sortedTotal, 5);
assert.strictEqual(areaState.sourceRemaining, 95);
assert.strictEqual(areaState.trayTotal, 0);
assert.strictEqual(areaState.increaseTrayCapacity(), M.TRAY_CAPACITY + 10);
assert.strictEqual(areaState.increaseTrayCapacity(), M.TRAY_CAPACITY + 20);

const capacityLevel = {
  n: 2,
  total: 31,
  counts: [0, 31],
  cells: Array.from({ length: 31 }, () => ({ v: 1 })),
  neighbors: Array.from({ length: 31 }, () => [])
};
const fullTray = new M.MarbleSortState(capacityLevel);
fullTray.colors.fill(0);
fullTray.tray = new Array(M.TRAY_CAPACITY).fill(0);
fullTray.trayTotal = M.TRAY_CAPACITY;
fullTray.trayCounts[0] = M.TRAY_CAPACITY;
assert.strictEqual(fullTray.canCollect([0]), false);
fullTray.colors[0] = 1;
assert.strictEqual(fullTray.canCollect([0]), true);
assert.strictEqual(fullTray.projectedTrayTotal([0]), M.TRAY_CAPACITY);
assert.strictEqual(fullTray.collect([0]), true);
assert.strictEqual(fullTray.hasPlayableMove(), false);

console.log('Проверки правил лотка и сортировки пройдены.');
