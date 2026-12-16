import assert from 'node:assert/strict';
import test from 'node:test';
import { PANEL_CHANGE_EVENT, heightKeepingScale, installPanelScaleKeeper } from './panelScale.js';

test('a narrower wide canvas lowers the camera so the ground scale stays', () => {
  const h = heightKeepingScale(300000, { width: 1000, height: 800 }, { width: 800, height: 800 });
  assert.equal(h, 240000);
});

test('a tall canvas keeps its height when only the width changes', () => {
  assert.equal(heightKeepingScale(1000, { width: 500, height: 900 }, { width: 400, height: 900 }), 1000);
});

test('unusable sizes give no change', () => {
  assert.equal(heightKeepingScale(1000, { width: 0, height: 0 }, { width: 400, height: 900 }), null);
  assert.equal(heightKeepingScale(NaN, { width: 10, height: 10 }, { width: 400, height: 900 }), null);
});

function fakeWindow() {
  const listeners = new Map();
  let observerCb = null;
  return {
    addEventListener: (type, fn) => listeners.set(type, fn),
    removeEventListener: (type) => listeners.delete(type),
    fire: (type) => listeners.get(type)?.(),
    resize: (width, height) => observerCb([{ contentRect: { width, height } }]),
    ResizeObserver: class {
      constructor(cb) {
        observerCb = cb;
      }
      observe() {}
      disconnect() {}
    },
  };
}

test('only a resize a panel caused moves the camera, keeping its centre', () => {
  const win = fakeWindow();
  const views = [];
  const camera = {
    flying: false,
    followed: null,
    pose: () => ({ lon: 34.9, lat: 31.8, height: 300000, heading: 0, pitch: -1.57, roll: 0, frameIsIdentity: true }),
    setView: (view) => views.push(view),
  };
  installPanelScaleKeeper({ camera, container: {}, win });
  win.resize(1000, 800);
  win.resize(1100, 800); // a window resize: left alone
  assert.equal(views.length, 0);
  win.fire(PANEL_CHANGE_EVENT);
  win.resize(880, 800);
  assert.equal(views.length, 1);
  assert.deepEqual(views[0].destination, { lon: 34.9, lat: 31.8, height: 240000 });
});
