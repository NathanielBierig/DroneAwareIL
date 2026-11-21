import assert from 'node:assert/strict';
import test from 'node:test';
import { REGION_BBOX, inRegion, regionCenter } from './region.js';

test('the region bbox is the agreed constant', () => {
  assert.deepEqual(
    { ...REGION_BBOX },
    { south: 29, north: 35.5, west: 32, east: 37.5 },
  );
  assert.ok(Object.isFrozen(REGION_BBOX));
});

test('points on the bbox edge are inside', () => {
  assert.equal(inRegion(29, 32), true);
  assert.equal(inRegion(35.5, 37.5), true);
});

test('points just outside are outside', () => {
  assert.equal(inRegion(28.99, 35), false);
  assert.equal(inRegion(33, 37.51), false);
});

test('missing or non-finite coordinates are outside, never a crash', () => {
  assert.equal(inRegion(NaN, 35), false);
  assert.equal(inRegion(undefined, 35), false);
  assert.equal(inRegion(33, null), false);
  assert.equal(inRegion(Infinity, 35), false);
});

test('the region centre is the bbox midpoint', () => {
  assert.deepEqual(regionCenter(), { lat: 32.25, lon: 34.75 });
});
