// Issue 83: while a recorded day is on the map, no live plane may show. The
// real layer and region filter run; only the source and the scene are stubs.
import assert from 'node:assert/strict';
import test from 'node:test';
import { createCivilFlightLayer } from './index.js';
import { createCivilRegionPolicy } from './regionFilter.js';
import { bindRenderer } from '../../render/rendererOf.js';
import { createStubRenderer } from '../../render/stub/index.js';
import { worldClock } from '../../time/worldClock.js';

// What the layer touches of a page, and no network (its 3D models then stay
// unloaded, so aircraft stay icons).
const events = { addEventListener() {}, removeEventListener() {} };
globalThis.document ??= {
  ...events,
  body: { classList: { contains: () => false } },
};
globalThis.window ??= { ...events, dispatchEvent() {} };
globalThis.fetch = async () => {
  throw new Error('no network in this test');
};

const CIVIL = '738abc';
const SECOND = '738def';
const MILITARY = 'ae0001';

/** Any property is a no-op function unless given. */
function stub(overrides = {}) {
  return new Proxy(overrides, {
    get: (target, key) => (key in target ? target[key] : () => undefined),
  });
}

/** Let every settled promise run its handlers. */
const flush = () => new Promise((resolve) => setImmediate(resolve));

function deferred() {
  const result = {};
  result.promise = new Promise((resolve, reject) =>
    Object.assign(result, { resolve, reject }),
  );
  return result;
}

const aircraft = (id, fields = {}) => ({
  id,
  reference: id,
  callsign: id.toUpperCase(),
  latitude: 32,
  longitude: 34.9,
  baroAltitudeM: 900,
  onGround: false,
  speedMps: 60,
  courseDeg: 90,
  positionTimeMs: Date.now() - 5_000,
  ...fields,
});

function setup(t, { timeline } = {}) {
  let time = Date.now();
  t.mock.method(Date, 'now', () => time);
  t.mock.method(console, 'warn', () => {});
  const feed = { calls: 0, filtered: true, records: [aircraft(CIVIL)] };
  // Every fix the layer takes, by aircraft.
  const fixes = [];
  const layer = createCivilFlightLayer({
    source: {
      label: 'Fixture aircraft',
      timeline,
      getSnapshot: async (query) => {
        feed.calls += 1;
        await feed.hold?.promise;
        if (feed.down) throw new Error('down');
        return {
          records: feed.records,
          militaryFiltered: feed.filtered,
          complete: true,
          observedAtMs: query.atMs ?? Date.now(),
          source: 'Fixture',
        };
      },
    },
    services: stub({
      picking: stub(),
      sprites: stub(),
      labels: stub(),
      meshFloor: stub(),
      context: stub(),
      render: stub(),
      recession: stub(),
      readout: stub(),
      camera: stub(),
      focus: stub(),
      trails: stub({ createTrail: () => stub() }),
      aircraftPresentation: stub({ tr3bConvertedIds: new Set() }),
      groundSnap: { createGroundSnap: () => stub() },
      geoid: { ensureGeoidReady: async () => {}, geoidHeight: () => 0 },
      groundFloor: stub({
        cachedGroundFloor: () => null,
        floorAltitudeM: (altitude) => altitude,
        coarseFloorCoord: (lat, lon) => ({ lat, lon }),
        corridorFloorCells: () => [],
        allocateCorridorCells: () => [],
      }),
      placement: stub({ observe: (id) => fixes.push(id) }),
      ...createCivilRegionPolicy(),
    }),
  });
  const viewer = {};
  bindRenderer(viewer, createStubRenderer());
  layer.init(viewer);
  layer.enable(viewer);
  let destroyed = false;
  const destroy = () => {
    if (!destroyed) layer.destroy(viewer);
    destroyed = true;
  };
  t.after(destroy);
  return {
    layer,
    viewer,
    feed,
    fixes,
    destroy,
    poll: () => layer.update(viewer),
    pass: (ms) => (time += ms),
    shown: () =>
      [CIVIL, SECOND, MILITARY].filter((id) => layer.hasContact(id)),
  };
}

test('during a replay no plane shows, can be picked or listed (issue 83)', async (t) => {
  const h = setup(t);
  await h.poll();
  assert.deepEqual(h.shown(), [CIVIL]);
  assert.equal(h.layer.trackById(CIVIL), true);
  assert.ok(h.layer.getTrackedInfo());

  h.layer.setReplayHidden(true);
  assert.equal(h.layer.getTrackedInfo(), null, 'no info box stays');
  assert.equal(h.layer.trackById(CIVIL), false, 'no plane can be picked');
  assert.deepEqual(h.layer.getDetectableObjects(), []);
  assert.deepEqual(h.layer.getAllPositions(), []);
  assert.deepEqual(h.layer.getAnalystRecords(), []);
  assert.deepEqual(h.shown(), []);
  assert.equal(h.layer.getStats().count, 0);
  assert.equal(h.layer.getStats().replayHidden, true);

  // The feed keeps polling underneath, and still draws nothing.
  h.feed.records = [aircraft(CIVIL), aircraft(SECOND)];
  h.pass(61_000);
  await h.poll();
  assert.deepEqual(h.shown(), []);

  h.layer.setReplayHidden(false);
  assert.deepEqual(h.shown(), [CIVIL, SECOND], 'back to live: planes return');
  assert.equal(h.layer.getStats().replayHidden, undefined);
});

test('turning Flights off or on during a replay is respected afterwards (issue 83)', async (t) => {
  const h = setup(t);
  await h.poll();

  h.layer.setReplayHidden(true);
  h.layer.disable(h.viewer);
  h.layer.setReplayHidden(false);
  assert.deepEqual(h.shown(), [], 'off stays off');

  h.layer.setReplayHidden(true);
  h.layer.enable(h.viewer);
  await h.poll();
  assert.deepEqual(h.shown(), [], 'turning it on shows no live plane');
  h.layer.setReplayHidden(false);
  assert.deepEqual(h.shown(), [CIVIL]);
});
