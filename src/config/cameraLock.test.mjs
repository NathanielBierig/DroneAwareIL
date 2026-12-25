import assert from 'node:assert/strict';
import test from 'node:test';
import { REGION_BBOX } from './region.js';
import { HOME_HASH } from './homeView.js';
import {
  FULL_PAN_HEIGHT_M,
  LOCK_MARGIN_DEG,
  clampToLockBox,
  lockBox,
  lockBoxForView,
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

const near = (actual, expected, message) =>
  assert.ok(Math.abs(actual - expected) < 1e-9, message ?? `${actual}`);

test('up to the home view height the camera may pan over the whole box', () => {
  assert.deepEqual(
    lockBoxForView({ height: FULL_PAN_HEIGHT_M, fovy: 1, aspectRatio: 1 }),
    lockBox(),
  );
});

test('fully zoomed out, the camera may pan only as far as the box fills the view', () => {
  const box = lockBox();
  // A laptop map pane: the whole box is in view, so there is nowhere to pan.
  const laptop = lockBoxForView({
    height: lockMaxHeightM(),
    fovy: Math.PI / 3,
    aspectRatio: 652 / 900,
    heading: 0,
  });
  near(laptop.south, (box.south + box.north) / 2);
  near(laptop.north, (box.south + box.north) / 2);
  // A phone is narrower than the box, so it may still pan sideways.
  const phone = lockBoxForView({
    height: lockMaxHeightM(),
    fovy: Math.PI / 3,
    aspectRatio: 375 / 812,
    heading: 0,
  });
  assert.ok(phone.east - phone.west > 0.3, 'some room sideways');
  assert.ok(phone.east - phone.west < 2, 'but not off the region');
  near(phone.south, phone.north);
  // Turned a quarter, the long side of the screen lies east to west.
  const turned = lockBoxForView({
    height: lockMaxHeightM(),
    fovy: Math.PI / 3,
    aspectRatio: 375 / 812,
    heading: Math.PI / 2,
  });
  near(turned.east, turned.west);
  assert.ok(turned.north > turned.south);
});

test('the pan room narrows steadily as the camera climbs', () => {
  let last = Infinity;
  for (let height = FULL_PAN_HEIGHT_M; height <= 600_000; height += 30_000) {
    const { east, west } = lockBoxForView({
      height,
      fovy: Math.PI / 3,
      aspectRatio: 0.7,
      heading: 0,
    });
    assert.ok(east - west < last, `at ${height}`);
    last = east - west;
  }
});

test('a view with no usable shape still gives a sane box', () => {
  const { south, north, east, west } = lockBoxForView({
    height: lockMaxHeightM(),
  });
  assert.ok(south <= north && west <= east);
});
