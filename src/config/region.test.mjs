import assert from 'node:assert/strict';
import test from 'node:test';
import {
  REGION_BBOX,
  inRegion,
  regionCenter,
  regionFramingHeightM,
} from './region.js';

test('the region bbox is the agreed constant', () => {
  // Owner decision 2026-11-24: Israel plus a small margin (about 0.5 to 1 degree).
  assert.deepEqual(
    { ...REGION_BBOX },
    { south: 29.3, north: 33.5, west: 33.0, east: 36.8 },
  );
  assert.ok(Object.isFrozen(REGION_BBOX));
});

test('points on the bbox edge are inside', () => {
  assert.equal(inRegion(29.3, 33.0), true);
  assert.equal(inRegion(33.5, 36.8), true);
});

test('points just outside are outside', () => {
  assert.equal(inRegion(29.29, 35), false);
  assert.equal(inRegion(33, 36.81), false);
  assert.equal(inRegion(33.51, 35), false);
  assert.equal(inRegion(32, 32.99), false);
});

test('the whole of Israel, Gaza and the West Bank are inside the region', () => {
  const inside = {
    'Eilat': [29.5577, 34.9519],
    'Metula (northern tip)': [33.28, 35.58],
    'Tel Aviv': [32.0853, 34.7818],
    'Gaza City': [31.5, 34.47],
    'Rafah': [31.29, 34.25],
    'Ramallah': [31.9, 35.2],
    'Haifa': [32.794, 34.9896],
    'Be er Sheva': [31.253, 34.7915],
  };
  for (const [name, [lat, lon]] of Object.entries(inside))
    assert.equal(inRegion(lat, lon), true, name);
});

test('far neighbours are outside the region (no data there)', () => {
  const outside = {
    'Beirut': [33.8938, 35.5018],
    'Cairo': [30.0444, 31.2357],
    'Port Said': [31.2653, 32.3019],
    'Damascus': [33.5138, 36.2765],
    'Larnaca': [34.8751, 33.6249],
  };
  for (const [name, [lat, lon]] of Object.entries(outside))
    assert.equal(inRegion(lat, lon), false, name);
});

test('missing or non-finite coordinates are outside, never a crash', () => {
  assert.equal(inRegion(NaN, 35), false);
  assert.equal(inRegion(undefined, 35), false);
  assert.equal(inRegion(33, null), false);
  assert.equal(inRegion(Infinity, 35), false);
});

test('the region centre is the bbox midpoint', () => {
  const c = regionCenter();
  assert.ok(Math.abs(c.lat - 31.4) < 1e-9, `lat ${c.lat}`);
  assert.ok(Math.abs(c.lon - 34.9) < 1e-9, `lon ${c.lon}`);
});

test('framing height fits the larger side of the bbox in a 60 degree view', () => {
  const h = regionFramingHeightM();
  // North-south is about 468 km, east-west about 361 km at 31.4 N, so north-south governs.
  // half-extent / tan(30 deg), with the default 1.3 margin: about 527 km (an estimate).
  assert.ok(h > 450_000 && h < 650_000, `height ${h}`);
});

test('framing height grows with the margin and shrinks with a wider view', () => {
  assert.ok(regionFramingHeightM(REGION_BBOX, 60, 2) > regionFramingHeightM(REGION_BBOX, 60, 1));
  assert.ok(regionFramingHeightM(REGION_BBOX, 90, 1.3) < regionFramingHeightM(REGION_BBOX, 60, 1.3));
});

test('framing height rejects a degenerate view angle', () => {
  assert.throws(() => regionFramingHeightM(REGION_BBOX, 0), RangeError);
  assert.throws(() => regionFramingHeightM(REGION_BBOX, 180), RangeError);
});
