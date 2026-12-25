// The military filter runs on the server, and every /api/flights answer states
// it. There is no second lookup to wait for: a snapshot with the statement is
// drawn at once, and one without it takes every aircraft off the map and
// counts as a failed feed. The real layer and region filter run here; only the
// source and the scene are stubs.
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

/** The page must say the feed is unavailable, never show an empty sky as fine. */
function assertUnavailable(h) {
  const stats = h.layer.getStats();
  assert.equal(stats.count, 0);
  assert.equal(stats.error, 'Live data unavailable');
  assert.equal(stats.stale, true);
}

test('a filtered snapshot is drawn at once, with one request', async (t) => {
  const h = setup(t);
  await h.poll();
  assert.deepEqual(h.shown(), [CIVIL]);
  assert.equal(h.layer.getStats().count, 1);
  assert.equal(h.layer.getStats().error, null);
  assert.equal(h.feed.calls, 1, 'the flight feed was asked once');
});

test('a slow feed: nothing shows while it is out', async (t) => {
  const h = setup(t);
  h.feed.hold = deferred();
  const poll = h.poll();
  await flush();
  assert.deepEqual(h.shown(), [], 'nothing shows before the feed answers');
  assert.equal(h.layer.getStats().count, 0);
  h.feed.hold.resolve();
  await poll;
  assert.deepEqual(h.shown(), [CIVIL]);
});

test('a snapshot without the statement shows nothing and says the feed is unavailable, and the next good one shows', async (t) => {
  for (const filtered of [false, undefined, null, 'true', 1]) {
    const h = setup(t);
    h.feed.filtered = filtered;
    await h.poll();
    assert.deepEqual(h.shown(), []);
    assertUnavailable(h);

    h.feed.filtered = true;
    h.pass(61_000);
    await h.poll();
    assert.deepEqual(h.shown(), [CIVIL]);
    assert.equal(h.layer.getStats().error, null);
    assert.equal(h.feed.calls, 2, 'one feed request per poll');
    h.destroy();
  }
});

test('an empty snapshot without the statement is unavailable too, not an empty sky', async (t) => {
  const h = setup(t);
  h.feed.records = [];
  h.feed.filtered = undefined;
  await h.poll();
  assertUnavailable(h);
});

test('losing the statement takes every drawn aircraft off at once, a followed one too', async (t) => {
  const h = setup(t);
  h.feed.records = [aircraft(CIVIL), aircraft(SECOND)];
  await h.poll();
  assert.equal(h.layer.trackById(SECOND), true);
  assert.deepEqual(h.shown(), [CIVIL, SECOND]);
  h.feed.filtered = undefined;
  h.pass(61_000);
  await h.poll();
  assert.deepEqual(h.shown(), []);
  assert.equal(h.layer.getTrackedSubject(), null);
  assertUnavailable(h);
});

test('the feed worked once and then keeps failing: nothing shows after 15 minutes', async (t) => {
  const h = setup(t);
  await h.poll();
  h.feed.down = true;
  h.pass(15 * 60_000);
  await h.poll();
  assert.deepEqual(h.shown(), [CIVIL], 'still recent at 15 minutes');
  h.pass(61_000);
  await h.poll();
  assert.deepEqual(h.shown(), []);
  assertUnavailable(h);
  h.feed.down = false;
  h.feed.records = [aircraft(CIVIL)];
  h.pass(61_000);
  await h.poll();
  assert.deepEqual(h.shown(), [CIVIL], 'back once it answers again');
});

test('a drawn aircraft the server newly takes out goes at once, not after missed polls', async (t) => {
  const h = setup(t);
  h.feed.records = [aircraft(CIVIL), aircraft(MILITARY)];
  await h.poll();
  assert.deepEqual(h.shown(), [CIVIL, MILITARY]);
  h.feed.records = [aircraft(CIVIL)];
  h.pass(61_000);
  await h.poll();
  assert.deepEqual(h.shown(), [CIVIL]);
  assert.equal(h.layer.getStats().count, 1);
});

test('a followed aircraft the server newly takes out is let go: no followed icon or selection stays behind', async (t) => {
  const h = setup(t);
  h.feed.records = [aircraft(CIVIL), aircraft(MILITARY)];
  await h.poll();
  assert.equal(h.layer.trackById(MILITARY), true);
  assert.ok(h.layer.getTrackedSubject());
  h.feed.records = [aircraft(CIVIL)];
  h.pass(61_000);
  await h.poll();
  assert.deepEqual(h.shown(), [CIVIL]);
  assert.equal(h.layer.getTrackedSubject(), null);
  assert.equal(h.layer.getParams().selectedFlightsTrackingId, null);
});

test('each poll takes one fix of a drawn aircraft', async (t) => {
  const h = setup(t);
  await h.poll();
  assert.deepEqual(h.fixes, [CIVIL]);
  h.pass(61_000);
  await h.poll();
  assert.deepEqual(h.fixes, [CIVIL, CIVIL]);
});

for (const [name, again] of [
  ['off', false],
  ['off and on again', true],
])
  test(`the layer is ${name} when the feed answers: the old snapshot is not drawn`, async (t) => {
    const h = setup(t);
    h.feed.hold = deferred();
    const poll = h.poll().catch((error) => error);
    h.layer.disable(h.viewer);
    if (again) h.layer.enable(h.viewer);
    h.feed.hold.resolve();
    assert.equal((await poll).name, 'AbortError');
    assert.deepEqual(h.shown(), []);
    if (!again) h.layer.enable(h.viewer);
    await h.poll();
    assert.deepEqual(h.shown(), [CIVIL]);
  });

test('the layer is destroyed when the feed answers: nothing is drawn, nor in its next lifetime', async (t) => {
  const h = setup(t);
  h.feed.hold = deferred();
  const poll = h.poll().catch((error) => error);
  h.layer.destroy(h.viewer);
  h.feed.hold.resolve();
  assert.equal((await poll).name, 'AbortError');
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

test('the clock is in History when the live feed answers: the live snapshot is not drawn', async (t) => {
  t.after(() => worldClock.goLive());
  const h = setup(t, { timeline: timeline() });
  const live = deferred();
  h.feed.hold = live;
  const poll = h.poll().catch(() => {});
  h.feed.hold = null;
  h.feed.records = [];
  worldClock.seek(Date.now() - 3_600_000);
  await flush();
  assert.equal(h.feed.calls, 2, 'the snapshot at that time loaded');
  h.feed.records = [aircraft(CIVIL)];
  live.resolve();
  await poll;
  assert.deepEqual(h.shown(), []);
  assert.equal(h.layer.getStats().count, 0);
});

test('a History snapshot without the statement draws nothing either', async (t) => {
  t.after(() => worldClock.goLive());
  const h = setup(t, { timeline: timeline() });
  await h.poll();
  h.feed.filtered = undefined;
  worldClock.seek(Date.now() - 3_600_000);
  await flush();
  assert.equal(h.feed.calls, 2);
  assert.deepEqual(h.shown(), []);
  assertUnavailable(h);
});

test('to History and back while the feed does not answer: the snapshot from before is not drawn', async (t) => {
  t.after(() => worldClock.goLive());
  const h = setup(t, { timeline: timeline() });
  h.feed.hold = deferred();
  const poll = h.poll().catch(() => {});
  worldClock.seek(Date.now() - 3_600_000);
  await flush();
  worldClock.goLive();
  await flush();
  assert.deepEqual(h.shown(), [], 'nothing until the live feed answers');
  h.feed.records = [aircraft(SECOND)];
  h.feed.hold.resolve();
  await poll;
  await flush();
  assert.deepEqual(h.shown(), [SECOND]);
});

test('to a time with no data and back: the snapshot from before is not drawn', async (t) => {
  t.after(() => worldClock.goLive());
  const h = setup(t, { timeline: timeline() });
  await h.poll();
  h.feed.hold = deferred();
  worldClock.seek(Date.now() - 3 * 86_400_000);
  await flush();
  assert.equal(h.feed.calls, 1, 'nothing loads outside the coverage');
  worldClock.goLive();
  await flush();
  assert.deepEqual(h.shown(), []);
  h.feed.hold.resolve();
});

test('in History with the coverage not known yet, the live feed draws nothing', async (t) => {
  t.after(() => worldClock.goLive());
  const h = setup(t, { timeline: { ...timeline(), coverage: () => null } });
  h.feed.hold = deferred();
  const poll = h.poll().catch(() => {});
  worldClock.seek(Date.now() - 3_600_000);
  await flush();
  h.feed.hold.resolve();
  await poll;
  assert.deepEqual(h.shown(), []);
});
