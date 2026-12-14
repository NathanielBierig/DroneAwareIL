import assert from 'node:assert/strict';
import test from 'node:test';
import { getResolution, latLngToCell } from 'h3-js';
import { REGION_BBOX } from '../../config/region.js';
import { bindFakeDraw } from '../../testSupport/fakeDrawPort.mjs';
import { createGnssIntegrityLayer } from './index.js';
import { createAdsbGnssSource } from './source.js';

const NOTE = 'More detail, fewer aircraft per hex. Blank is not clear.';
const REPLAY_NOTE = 'Recorded days are shown with the larger hexes.';

function setup() {
  const asked = [];
  const source = {
    async getSnapshot(anchor, { small } = {}) {
      asked.push(Boolean(small));
      const resolution = small ? 5 : 4;
      return {
        rows: [],
        ageMs: 0,
        window: {
          windowMs: 86_400_000,
          filledMs: 86_400_000,
          filling: false,
          resolution,
          cells: [
            {
              id: latLngToCell(32, 34.9, resolution),
              aircraft: 8,
              degraded: 4,
              flaggedAgoMs: 1000,
              observedAgoMs: 1000,
              recentLevel: 'high',
            },
          ],
        },
      };
    },
  };
  const viewer = {};
  const { draw, unbind } = bindFakeDraw(viewer);
  const layer = createGnssIntegrityLayer({
    source,
    viewAnchor: () => ({ latitude: 32, longitude: 35 }),
    coverageBbox: REGION_BBOX,
    replay: {
      days: [{ day: '2023-10-16', label: '16 Oct 2023', kind: 'comparison' }],
      loadPack: async (day) => ({
        day,
        hours: { 7: [[latLngToCell(32, 34.9, 4), 30, 21]] },
      }),
    },
  });
  layer.init(viewer);
  layer.enable();
  const controls = () => layer.getRowControls();
  const chip = () => controls().chips.find((c) => c.id === 'gnss-small');
  const drawnIds = () =>
    [...[...draw.sets.values()]
      .find((r) => /gnss-integrity:\d+$/.test(r.spec.id))
      .items.keys()].map((id) => id.split(':').at(-1));
  const noData = () =>
    controls().legend.find((row) => row.label.startsWith('No aircraft seen')).count;
  const end = () => {
    layer.disable();
    unbind();
  };
  return { layer, asked, controls, chip, drawnIds, noData, end };
}

const settle = () => new Promise((resolve) => setImmediate(resolve));

test('the switch is off by default and draws res 4 hexes', async () => {
  const s = setup();
  await s.layer.update();
  assert.equal(s.chip().active, false);
  assert.deepEqual(s.asked, [false]);
  assert.deepEqual(s.drawnIds().map(getResolution), [4]);
  assert.ok(!s.controls().info.includes(NOTE));
  s.end();
});

test('switching it on draws res 5 hexes, says so, and the counts follow', async () => {
  const s = setup();
  await s.layer.update();
  const big = s.noData();
  s.chip().onClick();
  await settle();
  assert.equal(s.chip().active, true);
  assert.deepEqual(s.asked, [false, true]);
  assert.deepEqual(s.drawnIds().map(getResolution), [5]);
  assert.ok(s.controls().info.startsWith(NOTE));
  assert.ok(s.noData() > big * 5, 'about seven times more hexes to count');
  s.chip().onClick();
  await settle();
  assert.deepEqual(s.drawnIds().map(getResolution), [4]);
  assert.equal(s.noData(), big);
  s.end();
});

test('a recorded day keeps the larger hexes and says so while the switch is on', async () => {
  const s = setup();
  await s.layer.update();
  const big = s.noData();
  s.chip().onClick();
  await settle();
  await s.layer.setReplay({ day: '2023-10-16' });
  assert.deepEqual(s.drawnIds().map(getResolution), [4]);
  assert.ok(s.controls().info.startsWith(REPLAY_NOTE));
  assert.ok(!s.controls().info.includes(NOTE));
  assert.ok(s.noData() <= big);
  await s.layer.clearReplay();
  await settle();
  assert.deepEqual(s.drawnIds().map(getResolution), [5]);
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
