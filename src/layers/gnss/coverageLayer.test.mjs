import assert from 'node:assert/strict';
import test from 'node:test';
import { REGION_BBOX } from '../../config/region.js';
import { hexColor } from '../../render/color.js';
import { bindFakeDraw } from '../../testSupport/fakeDrawPort.mjs';
import { createGnssIntegrityLayer, gnssCellKey } from './index.js';
import {
  COVERAGE_ALPHA,
  COVERAGE_COLORS,
  regionCells,
} from './coverage.js';

const anchor = { latitude: 32, longitude: 35 };

/** n aircraft in one place; `bad` of them with low navigation accuracy. */
function aircraftAt(lat, lon, n, bad = 0) {
  return Array.from({ length: n }, (_, i) => ({
    hex: `${lat}-${lon}-${i}`,
    lat,
    lon,
    nic: i < bad ? 0 : 8,
    nacp: i < bad ? 0 : 9,
    gpsLost: false,
    degraded: i < bad,
  }));
}

async function drawn({ rows, coverageBbox }) {
  const viewer = {};
  const { draw, unbind } = bindFakeDraw(viewer);
  const layer = createGnssIntegrityLayer({
    source: { getSnapshot: async () => ({ rows, ageMs: 0, stale: false }) },
    viewAnchor: () => anchor,
    ...(coverageBbox ? { coverageBbox } : {}),
  });
  layer.init(viewer);
  layer.enable();
  await layer.update(viewer);
  const set = [...draw.sets.values()][0];
  const items = new Map(set.items);
  layer.disable();
  unbind();
  return { items, layer };
}

test('a server window draws its cells even when the latest rows are empty', async () => {
  const viewer = {};
  const { draw, unbind } = bindFakeDraw(viewer);
  const id = gnssCellKey(32, 35);
  const layer = createGnssIntegrityLayer({
    source: {
      getSnapshot: async () => ({
        rows: [],
        ageMs: 0,
        stale: false,
        window: {
          windowMs: 2 * 60 * 60_000,
          filledMs: 0,
          filling: true,
          cells: [{ id, aircraft: 8, degraded: 5 }],
        },
      }),
    },
    viewAnchor: () => anchor,
  });
  layer.init(viewer);
  layer.enable();
  await layer.update(viewer);
  const items = new Map([...draw.sets.values()][0].items);
  layer.disable();
  unbind();
  assert.equal(items.size, 1, 'the 2 hour tallies are drawn');
  assert.ok(items.has(`${layer.id}:${id}`));
});

test('a window that is not full says so; a full one does not', async () => {
  const infoFor = async (filling, filledMs) => {
    const viewer = {};
    const { unbind } = bindFakeDraw(viewer);
    const layer = createGnssIntegrityLayer({
      windowMs: 2 * 60 * 60_000,
      source: {
        getSnapshot: async () => ({
          rows: [],
          ageMs: 0,
          stale: false,
          window: {
            windowMs: 2 * 60 * 60_000,
            filledMs,
            filling,
            cells: [{ id: gnssCellKey(32, 35), aircraft: 8, degraded: 0 }],
          },
        }),
      },
      viewAnchor: () => anchor,
    });
    layer.init(viewer);
    layer.enable();
    await layer.update(viewer);
    const info = layer.getRowControls().info;
    layer.disable();
    unbind();
    return info;
  };
  assert.match(
    await infoFor(true, 45 * 60_000),
    /Window still filling: 0\.8 of 2 h/,
  );
  assert.doesNotMatch(
    await infoFor(false, 120 * 60_000),
    /Window still filling/,
  );
});

test('without a coverage bbox only observed cells are drawn, as upstream does', async () => {
  const { items } = await drawn({ rows: aircraftAt(32, 35, 6) });
  assert.equal(items.size, 1);
});

test('with a coverage bbox only cells with enough data are drawn, not every region cell (owner decision 2026-11-29)', async () => {
  const { items } = await drawn({
    rows: [...aircraftAt(32, 35, 6), ...aircraftAt(30, 35, 6, 6)],
    coverageBbox: REGION_BBOX,
  });
  assert.equal(items.size, 2);
  assert.ok(items.size < regionCells().length);
});

test('a cell with no aircraft is not drawn at all, even next to a coloured cell', async () => {
  const { items, layer } = await drawn({
    rows: [...aircraftAt(32, 35, 6), ...aircraftAt(30, 35, 6, 6)],
    coverageBbox: REGION_BBOX,
  });
  const observed = gnssCellKey(32, 35);
  const empty = regionCells().find((id) => id !== observed);
  assert.equal(items.get(`${layer.id}:${empty}`), undefined);
});

test('a cell with too few clean aircraft is not drawn, and the key still counts it as not clear', async () => {
  const { items, layer } = await drawn({
    rows: [...aircraftAt(32, 35, 2), ...aircraftAt(30, 35, 6, 6)],
    coverageBbox: REGION_BBOX,
  });
  assert.equal(items.get(`${layer.id}:${gnssCellKey(32, 35)}`), undefined);
  const thin = layer
    .getRowControls()
    .legend.find((entry) => /too thin to call clear/.test(entry.label));
  assert.ok(thin.count >= 1, 'the key says how many hexes are too thin');
});

test('a cell with a full sample keeps its level colour', async () => {
  const { items, layer } = await drawn({
    rows: aircraftAt(32, 35, 6),
    coverageBbox: REGION_BBOX,
  });
  const item = items.get(`${layer.id}:${gnssCellKey(32, 35)}`);
  assert.notDeepEqual(
    item.fill, hexColor(COVERAGE_COLORS.sparse, COVERAGE_ALPHA.sparse));
  assert.notDeepEqual(
    item.fill,
    hexColor(COVERAGE_COLORS['no-data'], COVERAGE_ALPHA['no-data']),
  );
});

test('a small sample that is clearly degraded keeps its anomaly colour', async () => {
  const { items, layer } = await drawn({
    rows: aircraftAt(32, 35, 3, 3),
    coverageBbox: REGION_BBOX,
  });
  const item = items.get(`${layer.id}:${gnssCellKey(32, 35)}`);
  assert.notDeepEqual(
    item.fill, hexColor(COVERAGE_COLORS.sparse, COVERAGE_ALPHA.sparse));
});

test('the legend adds sparse and no-data entries, with counts', async () => {
  const { layer } = await drawn({
    rows: [...aircraftAt(32, 35, 6), ...aircraftAt(31, 34.2, 2)],
    coverageBbox: REGION_BBOX,
  });
  const legend = layer.getRowControls().legend;
  const sparse = legend.find((entry) => entry.color === COVERAGE_COLORS.sparse);
  const noData = legend.find((entry) => entry.color === COVERAGE_COLORS['no-data']);
  assert.ok(sparse && noData, 'both coverage entries are present');
  assert.equal(sparse.count, 1);
  assert.equal(noData.count, regionCells().length - 2);
  assert.match(noData.label, /not the same as clear/i);
});

test('without a coverage bbox the legend is the upstream three bands', async () => {
  const { layer } = await drawn({ rows: aircraftAt(32, 35, 6) });
  assert.equal(layer.getRowControls().legend.length, 3);
});

test('the application catalog draws the GNSS layer with the region as its coverage', async () => {
  const { readFileSync } = await import('node:fs');
  const src = readFileSync(
    new URL('../../app/constructCatalog.js', import.meta.url),
    'utf8',
  );
  assert.match(src, /coverageBbox:\s*REGION_BBOX/);
});

test('the row always carries a coverage line: X of Y hexes have enough aircraft', async () => {
  const { layer } = await drawn({
    rows: aircraftAt(32, 35, 6),
    coverageBbox: REGION_BBOX,
  });
  const info = layer.getRowControls().info;
  assert.ok(
    info.startsWith(
      `GNSS coverage in the map region: 1 of ${regionCells().length} hexes have enough aircraft`,
    ),
    info,
  );
  assert.match(info, /Regional sample/, 'the provenance text stays');
});

test('an empty feed still says 0 of Y, so empty is not read as clear', async () => {
  const { layer } = await drawn({ rows: [], coverageBbox: REGION_BBOX });
  assert.ok(
    layer
      .getRowControls()
      .info.startsWith(
        `GNSS coverage in the map region: 0 of ${regionCells().length} hexes have enough aircraft`,
      ),
  );
});

test('without a coverage bbox there is no coverage line', async () => {
  const { layer } = await drawn({ rows: aircraftAt(32, 35, 6) });
  assert.doesNotMatch(layer.getRowControls().info, /GNSS coverage/);
});
