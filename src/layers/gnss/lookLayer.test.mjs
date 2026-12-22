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
  for (const m of ['clearRect', 'beginPath', 'moveTo', 'lineTo', 'stroke', 'arc', 'fill', 'fillRect'])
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

test('a cell with no aircraft is not drawn: the key says "not the same as clear", the map shows no grey hex', async () => {
  const result = await drawn({
    rows: [...aircraftAt(32, 35, 6), ...aircraftAt(30, 35, 6, 6)],
    coverageBbox: REGION_BBOX,
  });
  const observed = gnssCellKey(32, 35);
  const empty = regionCells().find((id) => id !== observed);
  assert.equal(result.items.get(`${result.layer.id}:${empty}`), undefined);
  assert.match(
    result.layer.getRowControls().info,
    /Not the same as clear|have enough aircraft/,
  );
});

test('a thin, clean sample is not drawn, never a green or clear-looking cell, even next to a coloured cell', async () => {
  const result = await drawn({
    rows: [...aircraftAt(32, 35, 2), ...aircraftAt(30, 35, 6, 6)],
    coverageBbox: REGION_BBOX,
  });
  assert.equal(cellItem(result, 32, 35), undefined);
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
  assert.deepEqual(item.fill, hexColor(GNSS_VIOLET.high, 0.38));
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
  assert.deepEqual(item.fill, hexColor(GNSS_VIOLET.high, 0.38));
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

test('grey hexes stay hidden even when one cell is coloured (owner decision 2026-11-29)', async () => {
  // 8 aircraft, 5 degraded: percent 100*(5-1)/8 = 50, high.
  const result = await drawn({ rows: aircraftAt(32, 35, 8, 5), coverageBbox: REGION_BBOX });
  const coloured = gnssCellKey(32, 35);
  const empty = regionCells().find((id) => id !== coloured);
  assert.ok(cellItem(result, 32, 35).fill, 'the high cell is filled violet');
  assert.equal(result.items.get(`${result.layer.id}:${empty}`), undefined);
  assert.equal(result.items.size, 1, 'only the cell with data is drawn');
});

// ---- Live recency looks (ticket 10): the server window carries ages ----

const HOUR = 60 * 60 * 1000;

/** One hex of each recency look, at well-separated places in the region. */
const recencyCells = () => [
  { id: gnssCellKey(32, 35), aircraft: 12, degraded: 6, flaggedAgoMs: 1 * HOUR, observedAgoMs: 0 },
  { id: gnssCellKey(31, 35), aircraft: 12, degraded: 6, flaggedAgoMs: 6 * HOUR, observedAgoMs: 6 * HOUR },
  { id: gnssCellKey(30, 35), aircraft: 12, degraded: 6, flaggedAgoMs: 6 * HOUR, observedAgoMs: 60_000 },
  { id: gnssCellKey(33, 35.5), aircraft: 12, degraded: 0, flaggedAgoMs: null, observedAgoMs: 0 },
  { id: gnssCellKey(29.5, 34.9), aircraft: 2, degraded: 0, flaggedAgoMs: null, observedAgoMs: 0 },
];

async function liveLayer({ cells = recencyCells(), clock, recentMs } = {}) {
  const viewer = {};
  const { draw, unbind } = bindFakeDraw(viewer);
  const layer = createGnssIntegrityLayer({
    source: {
      getSnapshot: async () => ({
        rows: [],
        ageMs: 0,
        stale: false,
        window: { windowMs: 24 * HOUR, filledMs: 24 * HOUR, filling: false, cells },
      }),
    },
    viewAnchor: () => anchor,
    createCanvas: fakeCanvas,
    coverageBbox: REGION_BBOX,
    ...(clock ? { now: clock } : {}),
    ...(recentMs ? { recentMs } : {}),
  });
  layer.init(viewer);
  layer.enable();
  await layer.update(viewer);
  const items = () => new Map([...draw.sets.values()][0].items);
  return { layer, items, done: () => (layer.disable(), unbind()) };
}

const at = (items, layer, lat, lon) => items.get(`${layer.id}:${gnssCellKey(lat, lon)}`);

test('live: the five recency looks are all distinct, and too few aircraft is not drawn', async () => {
  const { layer, items, done } = await liveLayer();
  const map = items();
  const recent = at(map, layer, 32, 35);
  const unseen = at(map, layer, 31, 35);
  const cleared = at(map, layer, 30, 35);
  const normal = at(map, layer, 33, 35.5);
  done();
  assert.deepEqual(recent.fill, hexColor(GNSS_VIOLET.high, 0.38));
  assert.match(unseen.fill.image.key, /stripes/);
  assert.equal(cleared.fill, null);
  assert.equal(normal.fill, null);
  assert.notDeepEqual(cleared.outline, normal.outline);
  assert.equal(at(map, layer, 29.5, 34.9), undefined, 'two aircraft: nothing, not clear');
  assert.equal(map.size, 4);
});

test('live: the key explains each look with a count, and never calls missing data clear', async () => {
  const { layer, done } = await liveLayer();
  const legend = layer.getRowControls().legend;
  done();
  const rows = legend.map((entry) => [entry.label.replace(/ \d+$/, ''), entry.pattern, entry.count]);
  assert.deepEqual(rows.slice(0, 4), [
    ['Interference indicators in the last 3 h', 'solid', 1],
    ['Indicators earlier in 24 h, no aircraft since', 'hatch', 1],
    ['Indicators earlier in 24 h, newer reports looked normal', 'none', 1],
    ['Aircraft seen, no indicators in 24 h', 'none', 1],
  ]);
  assert.ok(!legend.some((entry) => /Low-accuracy score [<>]/.test(entry.label)), 'no level rows live');
  const thin = legend.find((entry) => /too thin to call clear/.test(entry.label));
  assert.ok(thin && thin.count >= 1, 'the thin hex is counted as too thin, not clear');
  for (const entry of legend)
    if (/clear/i.test(entry.label)) assert.match(entry.label, /(not the same as|too thin to call) clear/);
});

test('live: a hex ages from solid to striped when a later answer is past 3 hours, and redraws', async () => {
  const cell = { id: gnssCellKey(32, 35), aircraft: 12, degraded: 6, flaggedAgoMs: 2 * HOUR, observedAgoMs: 2 * HOUR };
  const cells = [cell];
  const { layer, items, done } = await liveLayer({ cells });
  assert.deepEqual(at(items(), layer, 32, 35).fill, hexColor(GNSS_VIOLET.high, 0.38), 'solid at 2 h');
  // Same counts, two hours on: only the look changes, and that alone redraws.
  cell.flaggedAgoMs = 4 * HOUR;
  cell.observedAgoMs = 4 * HOUR;
  await layer.update({});
  const later = at(items(), layer, 32, 35);
  done();
  assert.match(later.fill.image.key, /stripes/);
});

test('live: the recent window is tunable on the layer', async () => {
  const { layer, items, done } = await liveLayer({ recentMs: 12 * HOUR });
  const map = items();
  const legend = layer.getRowControls().legend;
  done();
  assert.deepEqual(at(map, layer, 31, 35).fill, hexColor(GNSS_VIOLET.high, 0.38));
  assert.match(legend[0].label, /last 12 h/);
});

test('live: a short episode on a busy hex is solid and counted, though its 24-hour level is low', async () => {
  const cells = [{ id: gnssCellKey(32, 35), aircraft: 200, degraded: 3, flaggedAgoMs: 1 * HOUR, observedAgoMs: 0 }];
  const { layer, items, done } = await liveLayer({ cells });
  const item = at(items(), layer, 32, 35);
  const info = layer.getRowControls().info;
  done();
  assert.deepEqual(item.fill, hexColor(GNSS_VIOLET.high, 0.38));
  assert.match(info, /^GNSS coverage in the map region: 1 of \d+ hexes have enough aircraft · 1 of 1 observed hexes/);
});

test('live: a hex never flagged in any hour shows no purple and is not counted, even at a 24-hour medium', async () => {
  const cells = [{ id: gnssCellKey(32, 35), aircraft: 20, degraded: 2, flaggedAgoMs: null, observedAgoMs: 0 }];
  const { layer, items, done } = await liveLayer({ cells });
  const item = at(items(), layer, 32, 35);
  const info = layer.getRowControls().info;
  done();
  assert.equal(item.fill, null);
  assert.match(info, / · 0 of 1 observed hexes/);
});

test('the replay key folds its label rows behind More detail', async () => {
  // UX review 2026-12-13: the replay key ran to 12 rows.
  const src = (await import('node:fs')).readFileSync(new URL('./index.js', import.meta.url), 'utf8');
  assert.match(src, /\.\.\.indicatorLegend\(\)\.map\(\(row\) => \(\{ \.\.\.row, more: true \}\)\)/);
});
