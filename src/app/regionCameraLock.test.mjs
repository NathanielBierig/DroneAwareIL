import assert from 'node:assert/strict';
import test from 'node:test';
import { REGION_BBOX } from '../config/region.js';
import { lockMaxHeightM } from '../config/cameraLock.js';
import { installRegionCameraLock } from './regionCameraLock.js';

function fakeCamera(pose = {}) {
  let current = {
    lon: 34.9,
    lat: 31.4,
    height: 500_000,
    heading: 0.2,
    pitch: -Math.PI / 2,
    roll: 0,
    frameIsIdentity: true,
    ...pose,
  };
  const listeners = new Map();
  const views = [];
  const controls = {
    enableTilt: true,
    enableRotate: true,
    enableZoom: true,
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
    on(event, cb) {
      if (!listeners.has(event)) listeners.set(event, new Set());
      listeners.get(event).add(cb);
      return () => listeners.get(event).delete(cb);
    },
  };
  return {
    camera,
    controls,
    views,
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
  assert.equal(f.controls.maxDistance, Infinity);
  assert.equal(f.count('changed') + f.count('moveEnd'), 0);
  f.move({ lat: 60 });
  assert.equal(f.views.length, 0);
});
