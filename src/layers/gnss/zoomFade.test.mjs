/** Issue #49: zoomed in, the hex fill fades to a light tint and the outline carries the level. */
import assert from 'node:assert/strict';
import test from 'node:test';
import { latLngToCell } from 'h3-js';
import { REGION_BBOX } from '../../config/region.js';
import { bindFakeDraw } from '../../testSupport/fakeDrawPort.mjs';
import { fakeCameraPort } from '../../testSupport/fakeCameraPort.mjs';
import { createGnssIntegrityLayer } from './index.js';
import { replayPackGrid, smallReplayCellIds } from './replay.js';
import {
  GNSS_STRIPE_REF_M,
  createGnssLook,
  stripeScale,
  zoomFade,
} from './look.js';

const HOUR = 3_600_000;
const FAR = 600_000;
const NEAR = 30_000;

const fakeCanvas = () => {
  const alphas = [];
  const ctx = new Proxy(
    {},
    {
      get: () => () => {},
      set: (_t, key, value) => {
        if (key === 'strokeStyle' || key === 'fillStyle')
          alphas.push(Number(value.split(',')[3].replace(')', '')));
        return true;
      },
    },
  );
  return { alphas, getContext: () => ctx };
};

test('zoomFade: nothing when far, full when near, eased in steps between', () => {
  assert.equal(zoomFade(FAR), 0);
  assert.equal(zoomFade(200_000), 0);
  assert.equal(zoomFade(60_000), 1);
  assert.equal(zoomFade(NEAR), 1);
  for (const unknown of [null, undefined, NaN])
    assert.equal(zoomFade(unknown), 0);
  const steps = [];
  for (let height = 200_000; height >= 60_000; height -= 1000)
    steps.push(zoomFade(height));
  assert.deepEqual([...new Set(steps)], [0, 0.25, 0.5, 0.75, 1]);
});

const SOLID_KINDS = ['share-low', 'share-mid', 'share-high', 'recent', 'high'];

test('zoomed in: solid fills become a light tint under a stronger outline, one per level', () => {
  const look = createGnssLook({ createCanvas: fakeCanvas });
  for (const kind of SOLID_KINDS) {
    const far = look.style(kind);
    const near = look.style(kind, 1);
    assert.deepEqual(look.style(kind, 0), far);
    assert.ok(
      near.fill[3] <= 0.13,
      `${kind} fill stays light: ${near.fill[3]}`,
    );
    assert.ok(near.outline[3] >= 0.8, `${kind} outline is clear`);
    const half = look.style(kind, 0.5);
    assert.ok(half.fill[3] < far.fill[3] && half.fill[3] > near.fill[3]);
  }
  const levels = ['share-low', 'share-mid', 'share-high', 'share-earlier'].map(
    (kind) => {
      const { outline, outlineWidth } = look.style(kind, 1);
      return JSON.stringify([outline, outlineWidth]);
    },
  );
  assert.equal(new Set(levels).size, 4);
});

test('zoomed in: stripes and dots are drawn fainter, on a tile of their own', () => {
  const look = createGnssLook({ createCanvas: fakeCanvas });
  for (const kind of ['share-earlier', 'earlier-unseen', 'medium']) {
    const far = look.style(kind).fill.image;
    const near = look.style(kind, 1).fill.image;
    assert.notEqual(near.canvas, far.canvas);
    assert.notEqual(near.key, far.key);
    assert.ok(near.canvas.alphas.at(-1) <= 0.3);
    assert.equal(look.style(kind, 0).fill.image, far);
  }
});

// A null view anchor keeps the camera refresh timer out of these tests.
function setup() {
  const cellAt = (lat) => latLngToCell(lat, 34.9, 5);
  const tally = (lat, ago) => ({
    id: cellAt(lat),
    aircraft: 20,
    degraded: 8,
    flaggedAgoMs: ago,
    observedAgoMs: 0,
  });
  const cells = [tally(32, HOUR), tally(30.5, 9 * HOUR)];
  const ids = smallReplayCellIds();
  const viewer = {};
  const camera = fakeCameraPort({ pose: { height: FAR } });
  const { draw, unbind } = bindFakeDraw(viewer, { camera: camera.port });
  const layer = createGnssIntegrityLayer({
    createCanvas: fakeCanvas,
    source: {
      getSnapshot: async () => ({
        rows: [],
        ageMs: 0,
        window: { filledMs: 0, filling: false, resolution: 5, cells },
      }),
    },
    viewAnchor: () => null,
    coverageBbox: REGION_BBOX,
    replay: {
      days: [{ day: '2023-10-16', label: '16 Oct 2023', kind: 'comparison' }],
      loadPack: async (day) => ({
        ...replayPackGrid(),
        day,
        hours: { 7: [[ids.indexOf(cellAt(32)), 30, 21, 0]] },
      }),
    },
  });
  layer.init(viewer);
  layer.enable();
  const set = () =>
    [...draw.sets.values()].find((r) => /gnss-integrity:\d+$/.test(r.spec.id));
  const moveTo = (height) => {
    camera.setPose({ height });
    camera.emit('moveEnd');
  };
  const alphas = () => [...set().items.values()].map((item) => item.fill?.[3]);
  return {
    viewer,
    camera,
    layer,
    set,
    moveTo,
    alphas,
    end: () => (layer.disable(), unbind()),
  };
}

test('zooming in redraws the recorded day faded, and zooming out restores it', async () => {
  const s = setup();
  await s.layer.setReplay({ day: '2023-10-16' });
  const [far] = s.alphas();
  s.moveTo(NEAR);
  assert.ok(s.alphas()[0] < far / 2);
  const written = s.set().writes;
  s.moveTo(NEAR - 1000);
  assert.equal(s.set().writes, written, 'same step: no redraw');
  s.moveTo(FAR);
  assert.equal(s.alphas()[0], far);
  s.end();
});

test('a recorded day opened while zoomed in is drawn faded', async () => {
  const s = setup();
  s.camera.setPose({ height: NEAR });
  await s.layer.setReplay({ day: '2023-10-16' });
  assert.ok(s.alphas()[0] <= 0.13);
  s.end();
});

test('destroy drops the camera listeners', async () => {
  const s = setup();
  s.layer.destroy();
  assert.equal(s.camera.listenerCount('moveEnd'), 0);
  assert.equal(s.camera.listenerCount('changed'), 0);
});

test('stripes stay thin on screen: the pattern repeats twice as often each time the zoom doubles', () => {
  assert.equal(stripeScale(GNSS_STRIPE_REF_M), 1);
  assert.equal(
    stripeScale(GNSS_STRIPE_REF_M * 4),
    1,
    'never coarser than the far look',
  );
  assert.equal(stripeScale(GNSS_STRIPE_REF_M / 2), 2);
  assert.equal(stripeScale(GNSS_STRIPE_REF_M / 16), 16);
  assert.equal(stripeScale(500), 64, 'capped at about street level');
  assert.equal(stripeScale(Number.NaN), 1);
  assert.equal(stripeScale(0), 1);
  const look = createGnssLook({ createCanvas: fakeCanvas });
  for (const kind of ['share-earlier', 'earlier-unseen', 'medium']) {
    const far = look.style(kind, 1, 1).fill;
    const near = look.style(kind, 1, 8).fill;
    assert.deepEqual(
      near.repeat,
      far.repeat.map((r) => r * 8),
      kind,
    );
    assert.equal(near.image, far.image, 'the same tile, only repeated more');
  }
});

test("striped hexes: the owner's look (soft stripes over a light tint, a thin outline)", () => {
  const look = createGnssLook({ createCanvas: fakeCanvas });
  const far = look.style('share-earlier');
  assert.ok(far.fill.image.canvas.alphas.includes(0.25), 'stripes at 0.25');
  assert.ok(far.fill.image.canvas.alphas.includes(0.12), 'a 0.12 tint behind');
  assert.equal(far.outlineWidth, 1);
  assert.ok(Math.abs(far.outline[3] - 0.45) < 1e-9);
  const near = look.style('share-earlier', 1);
  assert.ok(
    near.fill.image.canvas.alphas.some((a) => Math.abs(a - 0.02) < 1e-6),
    'zoomed in the tint all but goes',
  );
  assert.ok(
    near.fill.image.canvas.alphas.includes(0.2),
    'the thin stripes stay',
  );
  assert.equal(near.outlineWidth, 1, 'the outline stays thin zoomed in');
  assert.ok(Math.abs(near.outline[3] - 0.45) < 1e-9);
});

test('live: zooming in redraws a striped hex with its pattern repeated more, and only when the zoom doubles', async () => {
  const viewer = {};
  const camera = fakeCameraPort({ pose: { height: GNSS_STRIPE_REF_M } });
  const { draw, unbind } = bindFakeDraw(viewer, { camera: camera.port });
  const earlier = {
    id: latLngToCell(32, 34.9, 5),
    aircraft: 20,
    degraded: 8,
    flaggedAgoMs: 9 * HOUR,
    observedAgoMs: 0,
  };
  const layer = createGnssIntegrityLayer({
    createCanvas: fakeCanvas,
    source: {
      getSnapshot: async () => ({
        rows: [],
        ageMs: 0,
        window: {
          filledMs: 0,
          filling: false,
          resolution: 5,
          cells: [earlier],
        },
      }),
    },
    viewAnchor: () => ({ latitude: 32, longitude: 35 }),
    coverageBbox: REGION_BBOX,
  });
  layer.init(viewer);
  layer.enable();
  await layer.update();
  const set = () =>
    [...draw.sets.values()].find((r) => /gnss-integrity:\d+$/.test(r.spec.id));
  const striped = () =>
    [...set().items.values()].find((item) => item.fill?.image)?.fill;
  const moveTo = (height) => {
    camera.setPose({ height });
    camera.emit('moveEnd');
  };
  assert.ok(striped(), 'a hex flagged 9 h ago is striped');
  const [far] = striped().repeat;
  moveTo(GNSS_STRIPE_REF_M / 8);
  assert.equal(striped().repeat[0], far * 8);
  const written = set().writes;
  moveTo(GNSS_STRIPE_REF_M / 8 - 500);
  assert.equal(set().writes, written, 'same doubling: no redraw');
  moveTo(GNSS_STRIPE_REF_M * 2);
  assert.equal(striped().repeat[0], far);
  layer.disable();
  unbind();
});
