import assert from 'node:assert/strict';
import test from 'node:test';
import { REGION_BBOX } from './region.js';
import { HOME_HASH } from './homeView.js';
import {
  LOCK_MARGIN_DEG,
  clampToLockBox,
  lockBox,
  lockMaxHeightM,
} from './cameraLock.js';

test('the lock box is the region plus a margin of about 0.3 degrees', () => {
  const box = lockBox();
  assert.equal(LOCK_MARGIN_DEG, 0.3);
  assert.ok(Math.abs(box.south - (REGION_BBOX.south - 0.3)) < 1e-9);
  assert.ok(Math.abs(box.north - (REGION_BBOX.north + 0.3)) < 1e-9);
  assert.ok(Math.abs(box.west - (REGION_BBOX.west - 0.3)) < 1e-9);
  assert.ok(Math.abs(box.east - (REGION_BBOX.east + 0.3)) < 1e-9);
});

test('a point inside the box is left alone, one outside is pulled to the edge', () => {
  assert.deepEqual(clampToLockBox(31.4, 34.9), {
    lat: 31.4,
    lon: 34.9,
    moved: false,
  });
  const north = clampToLockBox(40, 34.9);
  assert.equal(north.moved, true);
  assert.ok(Math.abs(north.lat - (REGION_BBOX.north + 0.3)) < 1e-9);
  assert.equal(north.lon, 34.9);
  const far = clampToLockBox(-10, 120);
  assert.equal(far.moved, true);
  assert.ok(Math.abs(far.lat - (REGION_BBOX.south - 0.3)) < 1e-9);
  assert.ok(Math.abs(far.lon - (REGION_BBOX.east + 0.3)) < 1e-9);
});

test('bad input is pulled to the box centre, never passed through', () => {
  const bad = clampToLockBox(Number.NaN, undefined);
  assert.equal(bad.moved, true);
  assert.ok(Number.isFinite(bad.lat) && Number.isFinite(bad.lon));
});

test('the height ceiling keeps the home view and stays far below a globe', () => {
  const homeAlt = Number(
    new URLSearchParams(HOME_HASH.slice(1)).get('alt'),
  );
  assert.ok(lockMaxHeightM() >= homeAlt, 'home view fits');
  assert.ok(lockMaxHeightM() < 1_000_000, 'no globe view');
});
