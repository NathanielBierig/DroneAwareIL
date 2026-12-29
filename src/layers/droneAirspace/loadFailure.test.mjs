// Issue 111: a failed zone load never switches the layer off, never reads as
// "no zones", retries gently, and the map still takes taps. Issue 116: a spot
// that stops showing when the phone turns is brought back.
import assert from 'node:assert/strict';
import test from 'node:test';
import { createDroneAirspaceLayer, ZONE_LOAD_TIMEOUT_MS } from './index.js';
import { spotOnScreen } from './spotView.js';
import { LayerLifecycle } from '../../data/lifecycle.js';
import { fromDegrees } from '../../geo/ellipsoid.js';
import { bindFakeDraw } from '../../testSupport/fakeDrawPort.mjs';

const square = [
  [34.5, 31.0],
  [35.5, 31.0],
  [35.5, 32.0],
  [34.5, 31.0],
];
const row = {
  stableId: 'aip:1',
  name: 'Restricted area LLR1',
  typeCode: 'C',
  category: 'restricted',
  polygons: [[square]],
};

function setup({ source, camera, canvas } = {}) {
  const cards = [];
  const viewer = { scene: { pick: () => null } };
  if (canvas) viewer.canvas = viewer.scene.canvas = canvas;
  const { draw } = bindFakeDraw(viewer, camera ? { camera } : {});
  let handler = null;
  const spots = [];
  const states = [];
  const feed = { fail: true, calls: 0 };
  const layer = createDroneAirspaceLayer({
    source: source ?? {
      getSnapshot: async () => {
        feed.calls += 1;
        if (feed.fail) throw new Error('Drone zones HTTP 503');
        return [row];
      },
    },
    overlayHost: {
      setEntries: (id, entries) => cards.push(entries.length),
      setVisible() {},
      clearSource() {},
    },
    inputFor: () => ({
      onClick(fn) {
        handler = fn;
        return () => (handler = null);
      },
    }),
    picking: {
      resolvePickId: () => null,
      isOwnedByOtherLayer: () => false,
      clickCard: () => null,
    },
    onGroundClick: (spot) => spots.push(spot),
    onLoadState: (failed) => states.push(failed),
  });
  const tap = () =>
    handler?.({
      topHit: null,
      drawHit: null,
      ground: () => fromDegrees(34.8, 32.1, 0),
    });
  const items = (suffix) =>
    [...draw.sets.values()].find((s) => s.spec.id.endsWith(suffix));
  return {
    layer,
    viewer,
    feed,
    spots,
    states,
    cards,
    tap,
    items,
    click: (event) => handler(event),
  };
}

const settle = () => new Promise((resolve) => setImmediate(resolve));
async function wait(t, ms) {
  t.mock.timers.tick(ms);
  await settle();
  await settle();
}

function managed(harness) {
  const manager = new LayerLifecycle(harness.viewer);
  manager.register(harness.layer);
  harness.layer.attachDataManager(manager);
  return manager;
}

test('a failed load keeps the layer on, says so, and retries with growing pauses until it works', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const h = setup();
  const manager = managed(h);
  await manager.setEnabled('drone-airspace', true, { origin: 'user' });
  assert.equal(manager.isEnabled('drone-airspace'), true);
  assert.equal(h.states.at(-1), true, 'the map says the load failed');
  assert.equal(h.layer.getStats().error, 'Drone zones HTTP 503');
  assert.equal(h.feed.calls, 1);
  await wait(t, 2_000);
  assert.equal(h.feed.calls, 2);
  await wait(t, 3_999);
  assert.equal(h.feed.calls, 2, 'the second pause is longer');
  await wait(t, 1);
  assert.equal(h.feed.calls, 3);
  h.feed.fail = false;
  await wait(t, 8_000);
  assert.equal(h.feed.calls, 4);
  assert.equal(h.states.at(-1), false);
  assert.equal(h.layer.getStats().error, null);
  assert.equal(h.layer.getStats().count, 1);
  assert.equal(
    manager.getAll().find((l) => l.id === 'drone-airspace').stats
      .managerRefreshError,
    null,
  );
  await wait(t, 120_000);
  assert.equal(h.feed.calls, 4, 'no more retries once loaded');
  await manager.destroyAll();
});

for (const action of ['switched off', 'removed']) {
  test(`retries stop when the layer is ${action}`, async (t) => {
    t.mock.timers.enable({ apis: ['setTimeout'] });
    const h = setup();
    const manager = managed(h);
    await manager.setEnabled('drone-airspace', true, { origin: 'user' });
    await wait(t, 2_000);
    if (action === 'removed') await manager.destroyAll();
    else await manager.setEnabled('drone-airspace', false, { origin: 'user' });
    assert.equal(h.states.at(-1), false, 'no warning for a layer that is off');
    const calls = h.feed.calls;
    await wait(t, 300_000);
    assert.equal(h.feed.calls, calls);
    if (action === 'switched off') {
      const [entry] = manager.getAll();
      assert.equal(entry.enabled, false);
      assert.equal(entry.stats.error, null);
      assert.equal(entry.stats.managerRefreshError, null);
    }
  });
}

test('switched off and on again, the retries start from the shortest pause', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const h = setup();
  const manager = managed(h);
  await manager.setEnabled('drone-airspace', true, { origin: 'user' });
  await wait(t, 2_000);
  await wait(t, 4_000);
  await manager.setEnabled('drone-airspace', false, { origin: 'user' });
  await manager.setEnabled('drone-airspace', true, { origin: 'user' });
  const calls = h.feed.calls;
  await wait(t, 2_000);
  assert.equal(h.feed.calls, calls + 1);
  await manager.destroyAll();
});

test('zones loaded before stay drawn when a refresh fails, with no "failed load" warning', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const h = setup();
  h.layer.init(h.viewer);
  h.layer.enable();
  h.feed.fail = false;
  await h.layer.update();
  h.feed.fail = true;
  await h.layer.update();
  assert.equal(h.states.at(-1), false);
  assert.equal(h.items(':fills').items.size, 1);
  h.layer.destroy();
});

test('before any load the layer row counts nothing, so it cannot read "0 zones"', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const h = setup();
  h.layer.init(h.viewer);
  h.layer.enable();
  await h.layer.update();
  const controls = h.layer.getRowControls();
  assert.deepEqual(controls.legend, []);
  assert.equal(controls.info, '');
  h.feed.fail = false;
  await h.layer.update();
  assert.ok(h.layer.getRowControls().legend.length);
  h.layer.destroy();
});

test('a load with no answer counts as failed', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const h = setup({
    source: {
      getSnapshot: ({ signal }) =>
        new Promise((resolve, reject) =>
          signal.addEventListener('abort', () => reject(new Error('timeout'))),
        ),
    },
  });
  h.layer.init(h.viewer);
  h.layer.enable();
  const pending = h.layer.update();
  await wait(t, ZONE_LOAD_TIMEOUT_MS);
  assert.equal(await pending, true);
  assert.equal(h.states.at(-1), true);
  h.layer.destroy();
});

test('a tap reports its spot whether the zones are never switched on, on, failed or off', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const h = setup();
  const manager = managed(h);
  h.tap();
  assert.equal(h.spots.length, 1, 'never switched on');
  await manager.setEnabled('drone-airspace', true, { origin: 'user' });
  h.tap();
  assert.equal(h.spots.length, 2, 'failed');
  h.feed.fail = false;
  await wait(t, 2_000);
  h.tap();
  assert.equal(h.spots.length, 3, 'on');
  await manager.setEnabled('drone-airspace', false, { origin: 'user' });
  h.tap();
  assert.equal(h.spots.length, 4, 'off');
  const mark = h.items(':click-mark');
  assert.equal(mark.show, true, 'the reticle shows while the zones are off');
  assert.equal(mark.items.size, 1);
  await manager.destroyAll();
  h.tap();
  assert.equal(h.spots.length, 4, 'removed');
});

/** A phone camera straight down over the region, on a canvas of this size. */
function turned(width, height) {
  const flights = [];
  const listeners = [];
  const pose = {
    height: 330_000,
    lat: 31.8,
    lon: 34.9,
    fovy: Math.PI / 3,
    heading: 0,
    pitch: -Math.PI / 2,
    roll: 0,
    frameIsIdentity: true,
  };
  const camera = {
    flyTo: (...args) => flights.push(args),
    pose: () => pose,
    on: (event, listener) => {
      listeners.push(listener);
      return () => {};
    },
    followed: null,
  };
  const h = setup({
    camera,
    canvas: { clientWidth: width, clientHeight: height },
  });
  h.layer.attachDataManager({ viewer: h.viewer });
  const onScreen = (spot, at) => {
    const { y, across } = spotOnScreen(spot, {
      ...at,
      fovy: pose.fovy,
      canvasHeight: height,
    });
    return { x: width / 2 + across, y };
  };
  return { ...h, camera, pose, flights, onScreen, listeners };
}

test('a spot under the sheet or off any edge is brought back into the open map', () => {
  for (const [name, spot, top, left] of [
    ['under the bottom sheet', { lat: 30.9, lon: 34.9 }, 310, null],
    ['past the side edge', { lat: 31.8, lon: 37.2 }, null, null],
    ['past the top', { lat: 34.6, lon: 34.9 }, 310, null],
    ['under the side sheet', { lat: 31.8, lon: 35.6 }, 90, { from: 0, to: 220 }],
    ['under a side sheet at the left', { lat: 31.8, lon: 34.0 }, 90, { from: 170, to: 330 }],
  ]) {
    const h = turned(390, 844);
    assert.equal(h.layer.spotInView(spot, top, left), false, name);
    assert.equal(h.layer.keepSpotVisible(spot, top, left), true, name);
    const [to, options] = h.flights[0];
    assert.equal(to.height, 330_000, 'same zoom');
    assert.equal(options.maxHeight, 330_000);
    const at = h.onScreen(spot, to);
    assert.ok(at.x > (left?.from ?? 0) + 28 && at.x < (left?.to ?? 390) - 28, `${name}: x ${at.x}`);
    const bottom = left == null ? (top ?? 844) : 844;
    assert.ok(at.y > 28 && at.y < bottom - 28, `${name}: y ${at.y}`);
  }
});

test('a spot that already shows does not move the map, nor does a followed aircraft', () => {
  const h = turned(390, 844);
  const spot = { lat: 32.6, lon: 34.9 };
  assert.equal(h.layer.spotInView(spot, 310), true);
  assert.equal(h.layer.keepSpotVisible(spot, 310), false);
  h.camera.followed = {};
  assert.equal(h.layer.keepSpotVisible({ lat: 30, lon: 34.9 }, 310), false);
  assert.equal(h.flights.length, 0);
});

test('the layer tells its listener each time the camera comes to rest', () => {
  const h = turned(390, 844);
  let settled = 0;
  h.layer.onViewSettled(() => (settled += 1));
  for (const listener of h.listeners) listener();
  assert.equal(settled, 1);
});

test('retries go through the manager, so the layer row hears of the recovery', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const h = setup();
  const manager = managed(h);
  const seen = [];
  manager.subscribe((change) => seen.push(change.type));
  await manager.setEnabled('drone-airspace', true, { origin: 'user' });
  h.feed.fail = false;
  await wait(t, 2_000);
  assert.ok(seen.includes('refresh'));
  await manager.destroyAll();
});

test('a retry the manager refuses is tried again later', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const h = setup();
  let asked = 0;
  h.layer.attachDataManager({
    viewer: h.viewer,
    refreshLayer: async () => {
      asked += 1;
      return false;
    },
  });
  h.layer.init(h.viewer);
  h.layer.enable();
  await h.layer.update();
  await wait(t, 2_000);
  await wait(t, 4_000);
  assert.equal(asked, 2);
  h.layer.destroy();
});

test('a click on a zone shape of a switched-off layer only briefs the spot', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const h = setup();
  h.layer.init(h.viewer);
  h.layer.enable();
  h.feed.fail = false;
  await h.layer.update();
  const fills = h.items(':fills');
  const hit = {
    set: fills.spec.id,
    id: 'drone-airspace:aip:1:0',
    surface: false,
  };
  h.layer.disable();
  const published = h.cards.length;
  h.click({
    topHit: hit,
    drawHit: hit,
    ground: () => fromDegrees(34.8, 31.2, 0),
  });
  assert.equal(h.spots.length, 1);
  assert.equal(h.cards.length, published, 'no zone card');
  h.layer.destroy();
});
