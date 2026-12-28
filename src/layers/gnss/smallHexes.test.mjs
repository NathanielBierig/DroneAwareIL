import assert from 'node:assert/strict';
import test from 'node:test';
import { getResolution, latLngToCell } from 'h3-js';
import { REGION_BBOX } from '../../config/region.js';
import { bindFakeDraw } from '../../testSupport/fakeDrawPort.mjs';
import {
  SMALL_EMPTY,
  createGnssIntegrityLayer,
} from './index.js';
import { gnssAround } from '../../briefing/inputs.js';
import { replayPackGrid } from './replay.js';
import { createAdsbGnssSource } from './source.js';

const HOUR = 3_600_000;
const tally = (lat, aircraft, degraded, flagged) => ({
  id: latLngToCell(lat, 34.9, 5),
  aircraft,
  degraded,
  flaggedAgoMs: flagged ? HOUR : null,
  observedAgoMs: 0,
});

function setup(window = {}) {
  const asked = [];
  const cells = [
    tally(32, 20, 8, true),
    tally(31.5, 20, 0, false),
    // Bad plane-hours but never two aircraft at once: not shaded.
    tally(31, 20, 8, false),
    { ...tally(30.5, 20, 8, true), flaggedAgoMs: 9 * HOUR },
    // Flagged but too few aircraft: not drawn.
    tally(33, 3, 3, true),
  ];
  const viewer = {};
  const { draw, unbind } = bindFakeDraw(viewer);
  const layer = createGnssIntegrityLayer({
    createCanvas: () => ({
      getContext: () =>
        new Proxy({}, { get: () => () => {}, set: () => true }),
    }),
    source: {
      async getSnapshot(anchor, { small } = {}) {
        asked.push(small);
        return {
          rows: [],
          ageMs: 0,
          window: { filledMs: 0, filling: false, resolution: 5, cells, ...window },
        };
      },
    },
    viewAnchor: () => ({ latitude: 32, longitude: 35 }),
    coverageBbox: REGION_BBOX,
    replay: {
      days: [{ day: '2023-10-16', label: '16 Oct 2023', kind: 'comparison' }],
      loadPack: async (day) => ({
        ...replayPackGrid(),
        day,
        hours: { 7: [[0, 30, 21, 0]] },
      }),
    },
  });
  layer.init(viewer);
  layer.enable();
  const drawn = () =>
    [...[...draw.sets.values()]
      .find((r) => /gnss-integrity:\d+$/.test(r.spec.id))
      .items.values()].map((item) => ({ ...item, cell: item.id.split(':').at(-1) }));
  const end = () => {
    layer.disable();
    unbind();
  };
  return { layer, asked, cells, drawn, end };
}

test('small hexes are the default: shaded by share, no grey, empty explained', async () => {
  const s = setup();
  await s.layer.update();
  assert.deepEqual(s.asked, [true]);
  const drawn = new Map(s.drawn().map((item) => [item.cell, item]));
  assert.equal(drawn.size, 4, 'only hexes with 5+ aircraft are drawn');
  assert.ok(drawn.get(s.cells[3].id).fill.image, 'earlier in 24 h: striped');
  assert.ok(drawn.get(s.cells[0].id).fill);
  assert.equal(drawn.get(s.cells[1].id).fill, null);
  assert.equal(drawn.get(s.cells[2].id).fill, null);
  const controls = s.layer.getRowControls();
  assert.ok(controls.info.startsWith(SMALL_EMPTY));
  assert.deepEqual(controls.legend.map((row) => row.count), [1, 0, 0, 1, 2]);
  assert.ok(!controls.chips.some((c) => c.id === 'gnss-small'), 'no switch');
  s.end();
});

test('a recorded day is drawn on the same small hexes, then live comes back', async () => {
  const s = setup();
  await s.layer.update();
  await s.layer.setReplay({ day: '2023-10-16' });
  assert.equal(s.drawn().length, 1);
  assert.ok(s.drawn().every((item) => getResolution(item.cell) === 5));
  const controls = s.layer.getRowControls();
  assert.ok(!/larger hexes/.test(controls.info));
  assert.deepEqual(controls.legend.map((row) => row.count).slice(0, 5), [1, 0, 0, 0, 0]);
  assert.match(controls.legend[4].label, /so far that day/);
  await s.layer.clearReplay();
  assert.equal(s.drawn().length, 4);
  s.end();
});

test('the source asks for res 5 only when told to, and reports what it got', async () => {
  const urls = [];
  const source = createAdsbGnssSource({
    fetchImpl: async (url) => {
      urls.push(url);
      return new Response(
        JSON.stringify({ ageMs: 0, window: { resolution: 5, cells: [] } }),
      );
    },
  });
  const anchor = { latitude: 31, longitude: 35 };
  const out = await source.getSnapshot(anchor, { small: true });
  await source.getSnapshot(anchor);
  assert.equal(urls[0], '/api/gnss-integrity?lat=31&lon=35&res=5');
  assert.equal(urls[1], '/api/gnss-integrity?lat=31&lon=35');
  assert.equal(out.window.resolution, 5);
});

test('the brief reads the same small hex as the map', () => {
  const read = (cell) =>
    gnssAround([cell], 32, 34.9, { resolution: 5 });
  const flagged = read(tally(32, 20, 8, true));
  assert.equal(flagged.look, 'recent');
  assert.equal(flagged.percent, 35);
  assert.equal(read({ ...tally(32, 20, 8, true), flaggedAgoMs: 9 * HOUR }).look, 'earlier-cleared');
  assert.equal(read(tally(32, 3, 3, true)).look, 'sparse', 'not drawn on the map');
});

test('the map note names only the time the window holds (issue 118)', async () => {
  const real = globalThis.window;
  const hours = [];
  globalThis.window = new EventTarget();
  globalThis.window.addEventListener('gnss:live-summary', (e) =>
    hours.push(e.detail?.hours),
  );
  try {
    for (const window of [
      { filling: true, filledMs: HOUR / 2 },
      { filling: true, filledMs: 5 * HOUR },
    ]) {
      const s = setup(window);
      await s.layer.update();
      assert.equal(hours.at(-1), window.filledMs === HOUR / 2 ? 0.5 : 3);
      s.end();
    }
  } finally {
    globalThis.window = real;
  }
});

test('the row and its key name the hours held while the window fills (issue 129)', async () => {
  const words = async (window) => {
    const s = setup(window);
    await s.layer.update();
    const { info, legend } = s.layer.getRowControls();
    s.end();
    return [info, ...legend.map((row) => row.label)].join(' | ');
  };
  const filling = await words({ filling: true, filledMs: HOUR / 2 });
  assert.match(filling, /250 nm radius · last 0\.5 h/);
  assert.match(filling, /no indicators in 0\.5 h/);
  assert.match(filling, /Last 0\.5 h: high/);
  assert.doesNotMatch(filling, /\b24 h\b|Last 3 h/);
  const full = await words({ filling: false, filledMs: 24 * HOUR });
  assert.match(full, /Last 3 h: high/);
  assert.match(full, /no indicators in 24 h/);
});
