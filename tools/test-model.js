const assert = require('assert');
const M = require('../model.js');

const level = {
  total: 4,
  counts: [2, 2],
  cells: [{ v: 0 }, { v: 0 }, { v: 1 }, { v: 1 }],
  neighbors: [[1], [0], [3], [2]]
};

const present = new Uint8Array([1, 1, 1, 1]);
assert.deepStrictEqual(M.findCluster(level, present, 0), [0, 1]);
assert.deepStrictEqual(M.findCluster(level, present, 0, 1), [0]);

const sorter = new M.ColorSorter(level);
assert.strictEqual(sorter.sort([], level), false);
assert.strictEqual(sorter.sort([0, 2], level), false);
assert.strictEqual(sorter.sort([0, 0], level), false);
assert.deepStrictEqual(sorter.sorted, [0, 0]);
assert.strictEqual(sorter.sort([0, 1], level), true);
assert.strictEqual(sorter.isComplete(), false);
assert.strictEqual(sorter.sort([0], level), false);
assert.deepStrictEqual(sorter.sorted, [2, 0]);
assert.strictEqual(sorter.sort([2, 3], level), true);
assert.strictEqual(sorter.sortedTotal, 4);
assert.strictEqual(sorter.isComplete(), true);

console.log('Проверки правил сортировки пройдены.');
