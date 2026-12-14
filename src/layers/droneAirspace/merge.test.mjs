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
// Red is only for official areas (typeCode C); every other row is unofficial (U).
const row = (stableId, category, polygons) => ({
  stableId,
  category,
  typeCode: category === 'restricted' ? 'C' : 'U',
  polygons,
});

test('red is an official area, everything else is orange', () => {
  assert.equal(tierOf({ typeCode: 'C', category: 'restricted' }), 'red');
  for (const category of ['airport', 'control', 'other', 'restricted'])
    assert.equal(tierOf({ typeCode: 'U', category }), 'orange');
});

test('an unofficial restricted area (OpenAIP) is orange, never red', () => {
  assert.equal(tierOf({ typeCode: 'U', category: 'restricted' }), 'orange');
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
  const orangeXs = merged.orange[0][0].map(([x]) => x);
  assert.equal(Math.min(...orangeXs), 2, 'orange is cut back to the red edge');
});

test('orange wholly inside red is not drawn', () => {
  const merged = mergeByTier([
    row('r', 'restricted', [square(0, 0, 10)]),
    row('o', 'control', [square(2, 2)]),
  ]);
  assert.deepEqual(merged.orange, []);
});

test('red inside orange leaves a hole in the orange', () => {
  const merged = mergeByTier([
    row('r', 'restricted', [square(2, 2)]),
    row('o', 'control', [square(0, 0, 10)]),
  ]);
  assert.equal(merged.orange.length, 1);
  assert.equal(merged.orange[0].length, 2, 'exterior plus one hole');
});

test('if cutting red out throws, orange is kept unclipped', () => {
  const boom = () => {
    throw new Error('degenerate geometry');
  };
  const merged = mergeByTier(
    [row('r', 'restricted', [square(0, 0)]), row('o', 'control', [square(1, 0)])],
    undefined,
    boom,
  );
  assert.deepEqual(merged.orange, [square(1, 0)]);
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
