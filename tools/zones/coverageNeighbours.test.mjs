import assert from 'node:assert/strict';
import test from 'node:test';
import { REGION_BBOX } from '../../src/config/region.js';
import {
  MIN_NEIGHBOUR_ZONES,
  clipToRegion,
  coveredNeighbours,
  neighbourCounts,
} from './coverageNeighbours.mjs';

const square = (west, south, size = 0.1) => [
  [west, south],
  [west + size, south],
  [west + size, south + size],
  [west, south + size],
  [west, south],
];
const item = (id, country, ring) => ({
  _id: id,
  name: id,
  type: 4,
  country,
  geometry: { type: 'Polygon', coordinates: [ring] },
});
const many = (country, count, ring = square(35.4, 33.0)) =>
  Array.from({ length: count }, (_, i) => item(`${country}${i}`, country, ring));

test('the minimum is 5 zones touching the region (an estimate of "not one stray zone")', () => {
  assert.equal(MIN_NEIGHBOUR_ZONES, 5);
});

test('counts per neighbour country count only zones that touch the region', () => {
  const far = square(45, 20);
  const counts = neighbourCounts(
    [...many('LB', 6), ...many('SY', 2), ...many('EG', 4, far), ...many('IL', 3)],
    REGION_BBOX,
  );
  assert.deepEqual(counts, { LB: 6, SY: 2, EG: 0 });
});

test('a neighbour is covered at the minimum, not below it', () => {
  assert.deepEqual(coveredNeighbours({ LB: 5, SY: 4, EG: 0 }), ['LB']);
  assert.deepEqual(coveredNeighbours({ LB: 0, SY: 0, EG: 0 }), []);
  assert.deepEqual(coveredNeighbours({ LB: 9, SY: 9, EG: 9 }), ['LB', 'SY', 'EG']);
  assert.deepEqual(coveredNeighbours({ LB: 3, SY: 3 }, 3), ['LB', 'SY']);
});

test('clipToRegion cuts a country polygon down to the region box', () => {
  const big = [square(25, 22, 15)]; // [ring] polygon, much larger than the region
  const out = clipToRegion([big], REGION_BBOX);
  assert.equal(out.length, 1);
  const xs = out[0][0].map(([lon]) => lon);
  const ys = out[0][0].map(([, lat]) => lat);
  assert.equal(Math.min(...xs), REGION_BBOX.west);
  assert.equal(Math.max(...xs), REGION_BBOX.east);
  assert.equal(Math.min(...ys), REGION_BBOX.south);
  assert.equal(Math.max(...ys), REGION_BBOX.north);
});

test('a polygon fully outside the region clips to nothing', () => {
  assert.deepEqual(clipToRegion([[square(60, 10)]], REGION_BBOX), []);
});

test('if the clipper throws, the result is empty (fail closed: no coverage claimed)', () => {
  const boom = () => {
    throw new Error('degenerate');
  };
  assert.deepEqual(clipToRegion([[square(35, 33)]], REGION_BBOX, boom), []);
});
