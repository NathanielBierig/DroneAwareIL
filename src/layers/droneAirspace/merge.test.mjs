import assert from 'node:assert/strict';
import test from 'node:test';
import { mergeByTier, tierOf } from './merge.js';

// A row's polygons are a list of [exterior, ...holes]; a square from x, y.
const square = (x, y, size = 2) => [
  [
    [x, y],
    [x + size, y],
    [x + size, y + size],
    [x, y + size],
    [x, y],
  ],
];
const row = (stableId, category, polygons) => ({ stableId, category, polygons });

test('red is the restricted category, everything else is orange', () => {
  assert.equal(tierOf({ category: 'restricted' }), 'red');
  for (const category of ['airport', 'control', 'other'])
    assert.equal(tierOf({ category }), 'orange');
});

test('two overlapping orange zones become one shape', () => {
  const merged = mergeByTier([
    row('a', 'control', [square(0, 0)]),
    row('b', 'other', [square(1, 0)]),
  ]);
  assert.equal(merged.orange.length, 1, 'one merged polygon');
  const xs = merged.orange[0][0].map(([x]) => x);
  assert.equal(Math.min(...xs), 0);
  assert.equal(Math.max(...xs), 3);
  assert.deepEqual(merged.red, []);
});

test('zones that do not touch stay separate shapes', () => {
  const merged = mergeByTier([
    row('a', 'control', [square(0, 0)]),
    row('b', 'control', [square(10, 10)]),
  ]);
  assert.equal(merged.orange.length, 2);
});

test('red and orange never merge into each other', () => {
  const merged = mergeByTier([
    row('r', 'restricted', [square(0, 0)]),
    row('o', 'control', [square(1, 0)]),
  ]);
  assert.equal(merged.red.length, 1);
  assert.equal(merged.orange.length, 1);
  const redXs = merged.red[0][0].map(([x]) => x);
  assert.equal(Math.max(...redXs), 2, 'red keeps its own edge');
});

test('if the merge throws, the tier falls back to the unmerged shapes', () => {
  const boom = () => {
    throw new Error('degenerate geometry');
  };
  const merged = mergeByTier(
    [
      row('a', 'control', [square(0, 0)]),
      row('b', 'control', [square(1, 0)]),
    ],
    boom,
  );
  assert.equal(merged.orange.length, 2, 'both original polygons kept');
});

test('a merge that returns nothing also falls back to the unmerged shapes', () => {
  const merged = mergeByTier(
    [row('a', 'control', [square(0, 0)]), row('b', 'control', [square(1, 0)])],
    () => null,
  );
  assert.equal(merged.orange.length, 2);
});

test('an empty input gives empty tiers', () => {
  assert.deepEqual(mergeByTier([]), { red: [], orange: [] });
});
