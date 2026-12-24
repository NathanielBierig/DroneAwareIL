// The first flight snapshot can arrive before the military lookup has loaded.
// The filter hides every aircraft until it has, so once it has, the layer
// judges the snapshot it holds again instead of waiting for the next poll.
// The real layer, registry and region filter run here; only the two sources
// and the scene are stubs.
import assert from 'node:assert/strict';
import test from 'node:test';
import { createMilitaryRegistry } from '../aircraft/classification.js';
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
  const lookups = [];
  const registry = createMilitaryRegistry({
    now: () => time,
    source: {
      getSnapshot: async () => ({ records: [] }),
      getIdentities: () => {
        const lookup = deferred();
        lookups.push(lookup);
        return lookup.promise;
      },
    },
  });
  const feed = { calls: 0, records: [aircraft(CIVIL), aircraft(MILITARY)] };
  // Every fix the layer takes, by aircraft.
  const fixes = [];
  const layer = createCivilFlightLayer({
    source: {
      label: 'Fixture aircraft',
      timeline,
      getSnapshot: async (query) => {
        feed.calls += 1;
        await feed.hold?.promise;
        return {
          records: feed.records,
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
      militaryRegistry: registry,
      acceptObservation: createCivilRegionPolicy(registry),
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
    lookups,
    destroy,
    poll: () => layer.update(viewer),
    pass: (ms) => (time += ms),
    /** The lookup out now answers with these military aircraft. */
    async answer(ids = [MILITARY]) {
      lookups.at(-1).resolve(ids);
      await flush();
    },
    shown: () =>
      [CIVIL, SECOND, MILITARY].filter((id) => layer.hasContact(id)),
  };
}

test('a slow lookup: nothing shows while it is out, the civil aircraft as soon as it answers, with no second feed request', async (t) => {
  const h = setup(t);
  await h.poll();
  await flush();
  assert.equal(h.lookups.length, 1);
  assert.deepEqual(h.shown(), [], 'nothing shows before the lookup answers');
  assert.equal(h.layer.getStats().count, 0);

  await h.answer();
  assert.deepEqual(h.shown(), [CIVIL]);
  assert.equal(h.layer.getStats().count, 1);
  assert.equal(h.feed.calls, 1, 'the flight feed was asked once');
  assert.equal(h.lookups.length, 1, 'the lookup was asked once');
});

test('a lookup that spans two polls shows the newest snapshot, not the one it was asked with', async (t) => {
  const h = setup(t);
  await h.poll();
  h.feed.records = [aircraft(SECOND), aircraft(MILITARY)];
  await h.poll();
  await flush();
  assert.deepEqual(h.shown(), []);
  await h.answer();
  assert.deepEqual(h.shown(), [SECOND]);
});

test('a failed lookup shows nothing, and the next one that answers does', async (t) => {
  const h = setup(t);
  await h.poll();
  h.lookups[0].reject(new Error('down'));
  await flush();
  assert.deepEqual(h.shown(), []);
  assert.equal(h.layer.getStats().count, 0);

  await h.poll();
  await flush();
  assert.equal(h.lookups.length, 2);
  assert.deepEqual(h.shown(), []);
  await h.answer();
  assert.deepEqual(h.shown(), [CIVIL]);
  assert.equal(h.feed.calls, 2, 'one feed request per poll');
});

test('a malformed lookup answer shows nothing', async (t) => {
  const h = setup(t);
  await h.poll();
  await h.answer(null);
  assert.deepEqual(h.shown(), []);
});

test('a lookup that newly names a drawn aircraft takes it off at once', async (t) => {
  const h = setup(t);
  await h.poll();
  await h.answer([]);
  assert.deepEqual(h.shown(), [CIVIL, MILITARY]);
  h.pass(61_000);
  await h.poll();
  await h.answer([MILITARY]);
  assert.deepEqual(h.shown(), [CIVIL]);
  assert.equal(h.layer.getStats().count, 1);
});

test('judging the snapshot again takes no fix of a drawn aircraft twice', async (t) => {
  const h = setup(t);
  await h.poll();
  await h.answer();
  assert.deepEqual(h.fixes, [CIVIL]);
  h.pass(61_000);
  await h.poll();
  await flush();
  assert.deepEqual(h.fixes, [CIVIL, CIVIL], 'one fix from the second poll');
  await h.answer();
  assert.deepEqual(h.fixes, [CIVIL, CIVIL], 'none from judging it again');
});

test('the layer is off when the lookup answers: nothing is drawn, nor when it is on again before a poll', async (t) => {
  const h = setup(t);
  await h.poll();
  h.layer.disable(h.viewer);
  await h.answer();
  assert.deepEqual(h.shown(), []);
  h.layer.enable(h.viewer);
  await flush();
  assert.deepEqual(h.shown(), []);
  await h.poll();
  assert.deepEqual(h.shown(), [CIVIL]);
});

test('off and on again while the lookup is out: the old snapshot is not drawn', async (t) => {
  const h = setup(t);
  await h.poll();
  h.layer.disable(h.viewer);
  h.layer.enable(h.viewer);
  await h.answer();
  assert.deepEqual(h.shown(), []);
});

test('the layer is destroyed when the lookup answers: nothing is drawn, nor in its next lifetime', async (t) => {
  const h = setup(t);
  await h.poll();
  h.layer.destroy(h.viewer);
  await h.answer();
  assert.deepEqual(h.shown(), []);
  assert.equal(h.layer.getStats().count, 0);
  h.layer.init(h.viewer);
  h.layer.enable(h.viewer);
  await flush();
  assert.deepEqual(h.shown(), []);
});

/** A source that also answers for the last day. */
const timeline = () => ({
  stepMs: 60_000,
  coverage: () => ({ start: Date.now() - 86_400_000, end: Date.now() }),
});

test('the clock is in History when the lookup answers: the live snapshot is not drawn', async (t) => {
  t.after(() => worldClock.goLive());
  const h = setup(t, { timeline: timeline() });
  await h.poll();
  h.feed.records = [];
  worldClock.seek(Date.now() - 3_600_000);
  await flush();
  assert.equal(h.feed.calls, 2, 'the snapshot at that time loaded');
  await h.answer();
  assert.deepEqual(h.shown(), []);
  assert.equal(h.layer.getStats().count, 0);
});

test('to History and back while the lookup is out: the snapshot from before is not drawn', async (t) => {
  t.after(() => worldClock.goLive());
  const h = setup(t, { timeline: timeline() });
  await h.poll();
  // From here the feed does not answer.
  h.feed.hold = deferred();
  worldClock.seek(Date.now() - 3_600_000);
  await flush();
  worldClock.goLive();
  await flush();
  await h.answer();
  assert.deepEqual(h.shown(), [], 'nothing until the live feed answers');
  h.feed.records = [aircraft(SECOND)];
  h.feed.hold.resolve();
  await flush();
  assert.deepEqual(h.shown(), [SECOND]);
});

test('to a time with no data and back while the lookup is out: the snapshot from before is not drawn', async (t) => {
  t.after(() => worldClock.goLive());
  const h = setup(t, { timeline: timeline() });
  await h.poll();
  h.feed.hold = deferred();
  worldClock.seek(Date.now() - 3 * 86_400_000);
  await flush();
  assert.equal(h.feed.calls, 1, 'nothing loads outside the coverage');
  worldClock.goLive();
  await flush();
  await h.answer();
  assert.deepEqual(h.shown(), []);
  h.feed.hold.resolve();
});

test('a followed aircraft the lookup newly names is let go: no followed icon or selection stays behind', async (t) => {
  const h = setup(t);
  await h.poll();
  await h.answer([]);
  assert.equal(h.layer.trackById(MILITARY), true);
  assert.ok(h.layer.getTrackedSubject());
  h.pass(61_000);
  await h.poll();
  await h.answer([MILITARY]);
  assert.deepEqual(h.shown(), [CIVIL]);
  assert.equal(h.layer.getTrackedSubject(), null);
  assert.equal(h.layer.getParams().selectedFlightsTrackingId, null);
});

test('in History with the coverage not known yet, the lookup draws nothing', async (t) => {
  t.after(() => worldClock.goLive());
  const h = setup(t, { timeline: { ...timeline(), coverage: () => null } });
  await h.poll();
  worldClock.seek(Date.now() - 3_600_000);
  await flush();
  await h.answer();
  assert.deepEqual(h.shown(), []);
});
