import assert from 'node:assert/strict';
import test from 'node:test';
import { REGION_BBOX } from '../config/region.js';
import {
  LOCK_MIN_HEIGHT_M,
  lockMaxHeightM,
} from '../config/cameraLock.js';
import { installRegionCameraLock } from './regionCameraLock.js';

function fakeCamera(pose = {}) {
  let current = {
    lon: 34.9,
    lat: 31.4,
    height: 500_000,
    heading: 0.2,
    pitch: -Math.PI / 2,
    roll: 0,
    fovy: Math.PI / 3,
    aspectRatio: 652 / 900,
    frameIsIdentity: true,
    ...pose,
  };
  const listeners = new Map();
  const views = [];
  const subscriptions = [];
  const controls = {
    enableTilt: true,
    enableRotate: true,
    enableZoom: true,
    minDistance: 1,
    maxDistance: Infinity,
    keepEarthFramed: true,
  };
  const camera = {
    controls,
    flying: false,
    followed: null,
    pose: () => ({ ...current }),
    setView(view) {
      views.push(view);
      current = {
        ...current,
        ...view.destination,
        ...view.orientation,
      };
    },
    on(event, cb, options) {
      subscriptions.push({ event, options });
      if (!listeners.has(event)) listeners.set(event, new Set());
      listeners.get(event).add(cb);
      return () => listeners.get(event).delete(cb);
    },
  };
  return {
    camera,
    controls,
    views,
    subscriptions,
    move: (fields, event = 'changed') => {
      current = { ...current, ...fields };
      for (const cb of listeners.get(event) ?? []) cb();
    },
    pose: () => current,
    count: (event) => listeners.get(event)?.size ?? 0,
  };
}

test('locking stops tilting and the globe framing, and caps zoom-out', () => {
  const f = fakeCamera();
  installRegionCameraLock(f.camera);
  assert.equal(f.controls.enableTilt, false);
  assert.equal(f.controls.keepEarthFramed, false);
  assert.equal(f.controls.maxDistance, lockMaxHeightM());
  assert.equal(f.controls.enableZoom, true, 'zoom stays');
});

test('a camera inside the box and under the ceiling is never touched', () => {
  const f = fakeCamera();
  installRegionCameraLock(f.camera);
  f.move({ lat: 32, lon: 35, height: 20_000 });
  assert.equal(f.views.length, 0);
});

test('panning out of the box is pulled back to the edge, keeping heading and height', () => {
  const f = fakeCamera();
  installRegionCameraLock(f.camera);
  f.move({ lat: 45, lon: 34.9, height: 30_000 });
  assert.equal(f.views.length, 1);
  const pose = f.pose();
  assert.ok(Math.abs(pose.lat - (REGION_BBOX.north + 0.3)) < 1e-9);
  assert.equal(pose.height, 30_000);
  assert.equal(pose.heading, 0.2);
});

test('zooming past the ceiling is held at the ceiling', () => {
  const f = fakeCamera();
  installRegionCameraLock(f.camera);
  f.move({ height: 20_000_000 }, 'moveEnd');
  assert.equal(f.pose().height, lockMaxHeightM());
});

test('zooming in stops while the street tiles are still sharp (issue 98)', () => {
  // OpenStreetMap's deepest level (19) is about 0.25 m a pixel here. On a
  // laptop or a phone this floor shows it at about its own size.
  assert.equal(LOCK_MIN_HEIGHT_M, 200);
  const f = fakeCamera();
  installRegionCameraLock(f.camera);
  assert.equal(f.controls.minDistance, LOCK_MIN_HEIGHT_M, 'wheel and pinch');
});

test('the floor is measured from the ground, so the lock never lifts by height', () => {
  // Pose heights are above the ellipsoid, and the Dead Sea's ground is about
  // 414 m under it: a camera 200 m over that ground reads as -214. The
  // controller's `minDistance` is what Cesium measures from the terrain.
  const f = fakeCamera();
  installRegionCameraLock(f.camera);
  f.move({ lat: 31.5, lon: 35.47, height: -214 }, 'moveEnd');
  assert.equal(f.views.length, 0);
});

test('zooming out off-centre ends over Israel, not in a corner of the box', () => {
  // Zoom holds the ground under the pointer still, so a pointer up and to the
  // left pushes the middle of the map down and to the right on every step.
  const f = fakeCamera({ lat: 31.8, height: 215_000 });
  installRegionCameraLock(f.camera);
  for (let step = 0; step < 20; step += 1) {
    const { lat, lon, height } = f.pose();
    f.move({ lat: lat - 0.5, lon: lon + 0.5, height: height * 1.2 });
  }
  const { lat, lon, height } = f.pose();
  assert.equal(height, lockMaxHeightM());
  assert.ok(Math.abs(lat - 31.4) < 0.01, `lat ${lat}`);
  assert.ok(Math.abs(lon - 34.9) < 0.3, `lon ${lon}`);
});

test('the lock watches small moves, so the map glides instead of snapping', () => {
  const f = fakeCamera();
  installRegionCameraLock(f.camera);
  const changed = f.subscriptions.find(({ event }) => event === 'changed');
  assert.ok(changed.options.threshold <= 0.02);
});

test('a flight, a follow, or a moved reference frame is left alone', () => {
  const f = fakeCamera();
  installRegionCameraLock(f.camera);
  f.camera.flying = true;
  f.move({ lat: 60 });
  f.camera.flying = false;
  f.camera.followed = { key: 'x' };
  f.move({ lat: 60 });
  f.camera.followed = null;
  f.move({ lat: 60, frameIsIdentity: false });
  assert.equal(f.views.length, 0);
});

test('dispose restores the controls and stops listening', () => {
  const f = fakeCamera();
  const off = installRegionCameraLock(f.camera);
  off();
  assert.equal(f.controls.enableTilt, true);
  assert.equal(f.controls.keepEarthFramed, true);
  assert.equal(f.controls.minDistance, 1);
  assert.equal(f.controls.maxDistance, Infinity);
  assert.equal(f.count('changed') + f.count('moveEnd'), 0);
  f.move({ lat: 60 });
  assert.equal(f.views.length, 0);
});
