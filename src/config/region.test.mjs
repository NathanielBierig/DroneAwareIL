import assert from 'node:assert/strict';
import test from 'node:test';
import {
  REGION_BBOX,
  inRegion,
  regionCenter,
  regionFramingHeightM,
} from './region.js';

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

test('framing height fits the larger side of the bbox in a 60 degree view', () => {
  const h = regionFramingHeightM();
  // North-south is about 723 km, east-west about 521 km at 32 N, so north-south governs.
  // half-extent / tan(30 deg), with the default 1.3 margin: about 813 km.
  assert.ok(h > 700_000 && h < 1_000_000, `height ${h}`);
});

test('framing height grows with the margin and shrinks with a wider view', () => {
  assert.ok(regionFramingHeightM(REGION_BBOX, 60, 2) > regionFramingHeightM(REGION_BBOX, 60, 1));
  assert.ok(regionFramingHeightM(REGION_BBOX, 90, 1.3) < regionFramingHeightM(REGION_BBOX, 60, 1.3));
});

test('framing height rejects a degenerate view angle', () => {
  assert.throws(() => regionFramingHeightM(REGION_BBOX, 0), RangeError);
  assert.throws(() => regionFramingHeightM(REGION_BBOX, 180), RangeError);
});
