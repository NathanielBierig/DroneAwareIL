import assert from 'node:assert/strict';
import test from 'node:test';
import {
  ZONE_FILL_ALPHA,
  ZONE_LINE_WIDTH_PX,
  categoryCounts,
  rowsToDraw,
} from './categories.js';

const square = (size) => [
  [
    [
      [0, 0],
      [size, 0],
      [size, size],
      [0, size],
      [0, 0],
    ],
  ],
];
const row = (id, category, size) => ({
  stableId: id,
  category,
  polygons: square(size),
});

test('hidden categories are not drawn', () => {
  const rows = [row('a', 'airport', 1), row('b', 'control', 1)];
  const drawn = rowsToDraw(rows, new Set(['airport']));
  assert.deepEqual(
    drawn.map((r) => r.stableId),
    ['b'],
  );
});

test('largest zones are drawn first so small ones end up on top', () => {
  const rows = [row('s', 'control', 1), row('l', 'other', 5), row('m', 'control', 2)];
  assert.deepEqual(
    rowsToDraw(rows, new Set()).map((r) => r.stableId),
    ['l', 'm', 's'],
  );
});

test('the input order is left alone', () => {
  const rows = [row('s', 'control', 1), row('l', 'other', 5)];
  rowsToDraw(rows, new Set());
  assert.equal(rows[0].stableId, 's');
});

test('fills are light so overlapping zones stay readable', () => {
  assert.ok(ZONE_FILL_ALPHA <= 0.06, 'calm fill');
  assert.ok(ZONE_LINE_WIDTH_PX <= 1.5, 'thin outline');
});

test('counts cover every category, zero when empty', () => {
  const counts = categoryCounts([row('a', 'airport', 1), row('b', 'airport', 1)]);
  assert.deepEqual(counts, { airport: 2, control: 0, restricted: 0, other: 0 });
});

test('airport rings show up to 150 km and when the height is unknown', async () => {
  const { airportsVisibleAt } = await import('./categories.js');
  assert.equal(airportsVisibleAt(100_000), true);
  assert.equal(airportsVisibleAt(150_000), true);
  assert.equal(airportsVisibleAt(150_001), false);
  assert.equal(airportsVisibleAt(undefined), true);
  assert.equal(airportsVisibleAt(Number.NaN), true);
});
