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

const colors1 = M.makeMarbleColors(level);
const colors2 = M.makeMarbleColors(level);
assert.deepStrictEqual(Array.from(colors1), Array.from(colors2));
assert.deepStrictEqual(Array.from(colors1).sort(), [0, 0, 1, 1]);

const capacityLevel = {
  n: 2,
  total: 4,
  counts: [2, 2],
  cells: [{ v: 0 }, { v: 0 }, { v: 1 }, { v: 1 }],
  neighbors: [[1], [0], [3], [2]]
};
const capacityState = new M.MarbleSortState(capacityLevel);
capacityState.colors = Uint8Array.from([0, 0, 0, 0]);
capacityState.tray = new Array(M.TRAY_CAPACITY).fill(0);
capacityState.trayTotal = capacityState.tray.length;
assert.strictEqual(capacityState.canCollect([2, 3]), false);
assert.strictEqual(capacityState.canCollect([0, 1]), true);
assert.strictEqual(capacityState.collect([0, 1]), true);
assert.strictEqual(capacityState.trayTotal, M.TRAY_CAPACITY);
capacityState.tray.push(0);
capacityState.trayTotal = capacityState.tray.length;
assert.strictEqual(capacityState.canCollect([2, 3]), false);

const shuffleState = new M.MarbleSortState(level);
const originalDistribution = Array.from(shuffleState.colors).sort();
assert.strictEqual(shuffleState.shuffleRemaining(() => 0), true);
assert.deepStrictEqual(Array.from(shuffleState.colors).sort(), originalDistribution);

console.log('Проверки правил лотка и сортировки пройдены.');
