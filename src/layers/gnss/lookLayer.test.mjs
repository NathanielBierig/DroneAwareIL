import assert from 'node:assert/strict';
import test from 'node:test';
import { REGION_BBOX } from '../../config/region.js';
import { hexColor } from '../../render/color.js';
import { bindFakeDraw } from '../../testSupport/fakeDrawPort.mjs';
import { createGnssIntegrityLayer, gnssCellKey } from './index.js';
import { regionCells } from './coverage.js';
import { GNSS_VIOLET } from './look.js';

const anchor = { latitude: 32, longitude: 35 };

const fakeCanvas = (width, height) => {
  const ctx = {};
  for (const m of ['clearRect', 'beginPath', 'moveTo', 'lineTo', 'stroke', 'arc', 'fill'])
    ctx[m] = () => {};
  return { width, height, getContext: () => ctx };
};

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

async function drawn({ rows, coverageBbox, createCanvas = fakeCanvas }) {
  const viewer = {};
  const { draw, unbind } = bindFakeDraw(viewer);
  const layer = createGnssIntegrityLayer({
    source: { getSnapshot: async () => ({ rows, ageMs: 0, stale: false }) },
    viewAnchor: () => anchor,
    createCanvas,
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

const cellItem = ({ items, layer }, lat, lon) =>
  items.get(`${layer.id}:${gnssCellKey(lat, lon)}`);

test('a cell with no aircraft is a faint hairline outline with no fill: drawn, never filled, not the same as clear (next to a coloured cell)', async () => {
  const result = await drawn({
    rows: [...aircraftAt(32, 35, 6), ...aircraftAt(30, 35, 6, 6)],
    coverageBbox: REGION_BBOX,
  });
  const observed = gnssCellKey(32, 35);
  const empty = regionCells().find((id) => id !== observed);
  const item = result.items.get(`${result.layer.id}:${empty}`);
  assert.equal(item.fill, null, 'no fill, so the map underneath stays readable');
  assert.ok(item.outline, 'it has a faint outline, so empty is still drawn');
});

test('a thin, clean sample is a hairline outline with no fill, never a green or clear-looking cell (next to a coloured cell)', async () => {
  const result = await drawn({
    rows: [...aircraftAt(32, 35, 2), ...aircraftAt(30, 35, 6, 6)],
    coverageBbox: REGION_BBOX,
  });
  const item = cellItem(result, 32, 35);
  assert.equal(item.fill, null);
  assert.ok(item.outline, 'thin evidence keeps an outline');
});

test('a full, normal sample has no fill: observed and nothing alarming', async () => {
  const result = await drawn({ rows: aircraftAt(32, 35, 6), coverageBbox: REGION_BBOX });
  const item = cellItem(result, 32, 35);
  assert.equal(item.fill, null);
  assert.ok(item.outline);
});

test('a medium reading is violet dots', async () => {
  // 100 * max(0, bad - 1) / total = 5 % of 20: the medium band (2 to 10 %).
  const result = await drawn({ rows: aircraftAt(32, 35, 20, 2), coverageBbox: REGION_BBOX });
  const item = cellItem(result, 32, 35);
  assert.match(item.fill.image.key, /medium-dots/);
});

test('a high reading is solid deep violet', async () => {
  const result = await drawn({ rows: aircraftAt(32, 35, 6, 5), coverageBbox: REGION_BBOX });
  const item = cellItem(result, 32, 35);
  assert.deepEqual(item.fill, hexColor(GNSS_VIOLET.high, 0.55));
});

test('a thin sample that is clearly degraded keeps its violet, not the thin-evidence outline', async () => {
  const result = await drawn({ rows: aircraftAt(32, 35, 3, 3), coverageBbox: REGION_BBOX });
  const item = cellItem(result, 32, 35);
  assert.ok(!item.fill?.image || !/sparse/.test(item.fill.image.key));
});

test('without a coverage bbox (upstream mode) the same looks apply to the observed cells', async () => {
  const result = await drawn({ rows: aircraftAt(32, 35, 6, 5) });
  assert.equal(result.items.size, 1);
  const [item] = result.items.values();
  assert.deepEqual(item.fill, hexColor(GNSS_VIOLET.high, 0.55));
});

test('every drawn hex stays ground-clamped and unpickable-friendly (no height added)', async () => {
  const result = await drawn({ rows: aircraftAt(32, 35, 6), coverageBbox: REGION_BBOX });
  for (const item of result.items.values()) assert.equal(item.height, 'clampGround');
});

test('the legend swatch colours are the violet family, not green, amber and red', async () => {
  const { layer } = await drawn({ rows: aircraftAt(32, 35, 6), coverageBbox: REGION_BBOX });
  const colors = layer.getRowControls().legend.map((entry) => entry.color);
  assert.ok(colors.includes(GNSS_VIOLET.high));
  assert.ok(colors.includes(GNSS_VIOLET.medium));
  for (const old of ['#3fb950', '#e3b341', '#f85149'])
    assert.ok(!colors.includes(old), `${old} is the old traffic-light colour`);
});

test('every legend entry names its pattern so the legend can show it', async () => {
  const { layer } = await drawn({ rows: aircraftAt(32, 35, 6), coverageBbox: REGION_BBOX });
  const patterns = layer.getRowControls().legend.map((entry) => entry.pattern ?? 'solid');
  assert.deepEqual(patterns, ['solid', 'dots', 'none', 'none', 'none']);
});

test('grey hairline cells are hidden when no cell on the map is coloured', async () => {
  // 6 clean aircraft: one observed normal cell, nothing violet anywhere.
  const result = await drawn({ rows: aircraftAt(32, 35, 6), coverageBbox: REGION_BBOX });
  const observed = gnssCellKey(32, 35);
  const empty = regionCells().find((id) => id !== observed);
  assert.equal(
    result.items.get(`${result.layer.id}:${empty}`),
    undefined,
    'a no-data hairline is not drawn while the whole map reads clean or empty',
  );
  assert.ok(cellItem(result, 32, 35), 'the observed clean cell itself is still drawn');
});

test('grey hairline cells come back once one cell is coloured', async () => {
  // 8 aircraft, 5 degraded: percent 100*(5-1)/8 = 50, high.
  const result = await drawn({ rows: aircraftAt(32, 35, 8, 5), coverageBbox: REGION_BBOX });
  const coloured = gnssCellKey(32, 35);
  const empty = regionCells().find((id) => id !== coloured);
  assert.ok(cellItem(result, 32, 35).fill, 'the high cell is filled violet');
  const hairline = result.items.get(`${result.layer.id}:${empty}`);
  assert.ok(hairline?.outline, 'with a coloured cell present, empty cells draw as hairlines');
});
