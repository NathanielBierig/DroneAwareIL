import assert from 'node:assert/strict';
import test from 'node:test';
import { latLngToCell } from 'h3-js';
import { REGION_BBOX } from '../../config/region.js';
import { bindFakeDraw } from '../../testSupport/fakeDrawPort.mjs';
import { BASELINE_LABEL } from './baseline.js';
import {
  BASELINE_MESSAGE,
  LABEL_MESSAGES,
  MARKER_MESSAGE,
  createGnssIntegrityLayer,
} from './index.js';
import { replayPackGrid } from './replay.js';
import { clusterMarkerText } from './interference.js';
import { LABEL_TEXT } from './labels.js';

const cell = (lat, lon) => latLngToCell(lat, lon, 4);
const FLAGGED = cell(32.0, 34.9);
const CLEAN = cell(31.7, 36.0);
const DAY = '2023-10-16';

const aggregates = {
  days: {
    [DAY]: {
      day: DAY,
      cells: [
        { cell: FLAGGED, aircraft: 30, degraded: 21, percent: 66.7 },
        { cell: CLEAN, aircraft: 25, degraded: 1, percent: 0 },
      ],
      clusters: {
        maxAircraft: 12,
        hours: 3,
        fixedPoints: [
          { lat: 31.7, lon: 36.0, aircraft: 12, hours: 3, altSpreadFt: 20000 },
        ],
        attractors: [],
      },
    },
    '2025-06-13': {
      day: '2025-06-13',
      cells: [{ cell: FLAGGED, aircraft: 30, degraded: 21, percent: 66.7 }],
      clusters: { maxAircraft: 0, hours: 0, fixedPoints: [], attractors: [] },
    },
  },
};
const pack = (day) => ({
  ...replayPackGrid(),
  day,
  hours: {
    7: [
      [0, 30, 21, 0],
      [1, 25, 1],
    ],
  },
});
const baseline = new Map([
  [FLAGGED, [10, 12, 11]],
  [CLEAN, [0, 1, 0]],
]);

function setup({
  loadAggregates = async () => aggregates,
  loadBaseline = async () => baseline,
} = {}) {
  const viewer = {};
  const { draw, unbind } = bindFakeDraw(viewer);
  const layer = createGnssIntegrityLayer({
    source: { getSnapshot: async () => ({ rows: [], ageMs: 0 }) },
    viewAnchor: () => ({ latitude: 32, longitude: 35 }),
    coverageBbox: REGION_BBOX,
    replay: {
      days: [
        { day: DAY, label: '16 Oct 2023', kind: 'report', source: { name: 'x' } },
        { day: '2025-06-13', label: '13 Jun 2025', kind: 'comparison' },
      ],
      loadPack: async (day) => pack(day),
    },
    loadAggregates,
    loadBaseline,
  });
  layer.init(viewer);
  layer.enable();
  const set = (suffix) =>
    [...draw.sets.values()].find((r) => r.spec.id.endsWith(suffix));
  return {
    layer,
    clusters: () => set(':clusters'),
    unusual: () => set(':unusual'),
    chips: () =>
      Object.fromEntries(layer.getRowControls().chips.map((c) => [c.id, c])),
    end() {
      layer.disable();
      unbind();
    },
  };
}

test('the approved texts match the fixed wording of labels.js and the marker sentence', () => {
  assert.deepEqual({ ...LABEL_MESSAGES }, { ...LABEL_TEXT });
  assert.equal(MARKER_MESSAGE.replace('{n}', '12'), clusterMarkerText(12));
  assert.equal(BASELINE_MESSAGE, BASELINE_LABEL);
});

test('live shows neither switch: clusters and unusual work on recorded days only', async () => {
  const { layer, chips, end } = setup();
  await layer.update({});
  assert.deepEqual(chips(), {});
  end();
});

test('two key-card switches on a recorded day: clusters on by default, unusual off by default and labelled with the baseline', async () => {
  const { layer, chips, end } = setup();
  await layer.setReplay({ day: DAY, hour: 7 });
  const c = chips();
  assert.equal(c['gnss-clusters'].active, true);
  assert.equal(c['gnss-unusual'].active, false);
  assert.match(
    c['gnss-unusual'].title,
    /compared with September 2023 until a rolling baseline exists/,
  );
  end();
});

test('replay of a day with a cluster draws a ring marker, apart from the hex fills', async () => {
  const { layer, clusters, end } = setup();
  await layer.setReplay({ day: DAY, hour: 7 });
  const items = [...clusters().items.values()];
  assert.equal(items.length, 1);
  assert.ok(items[0].image.svg.includes('<circle'));
  assert.equal(items[0].pickable, false);
  const legend = layer.getRowControls().legend.map((l) => l.label);
  assert.ok(legend.includes(clusterMarkerText('12')));
  end();
});

test('replay info: counts and the largest cluster, no region-wide single-word label', async () => {
  const { layer, end } = setup();
  await layer.setReplay({ day: DAY, hour: 7 });
  const { info } = layer.getRowControls();
  // The day's labels are on the big grid: no count of them is claimed here.
  assert.equal(/observed hexes with low-accuracy indicators/.test(info), false);
  assert.match(info, /This hour: 1 of 2 hexes/);
  assert.match(info, /Largest reported-position cluster: 12 aircraft on 3 hours\./);
  assert.match(info, /Interference indicators, not a diagnosis\. Awareness only, not for flight decisions\./);
  assert.equal(/Jamming-like|Spoofing-like|Mixed indicators|No indicators in the data/.test(info), false);
  end();
});

test('live info: counts, no region label', async () => {
  const { layer, end } = setup();
  await layer.update({});
  const { info } = layer.getRowControls();
  assert.equal(/Jamming-like|Spoofing-like|Mixed indicators/.test(info), false);
  assert.match(info, /Not enough aircraft to say anything here\. Not the same as clear\.|observed hexes with low-accuracy indicators/);
  end();
});

test('the clusters switch hides the markers and back', async () => {
  const { layer, clusters, chips, end } = setup();
  await layer.setReplay({ day: DAY, hour: 7 });
  chips()['gnss-clusters'].onClick();
  assert.equal(clusters().items.size, 0);
  assert.equal(chips()['gnss-clusters'].active, false);
  chips()['gnss-clusters'].onClick();
  assert.equal(clusters().items.size, 1);
  end();
});

test('a day with no cluster says so without calling it clear; counts and the disclaimer, no region word', async () => {
  const { layer, clusters, end } = setup();
  await layer.setReplay({ day: '2025-06-13', hour: 7 });
  assert.equal(clusters().items.size, 0);
  const { info } = layer.getRowControls();
  assert.match(
    info,
    /No cluster of 5 or more aircraft in the data we hold\. Not a clearance\./,
  );
  assert.match(info, /Not a clearance: the feed barely sees low altitudes\./);
  assert.equal(/Jamming-like|Spoofing-like|Mixed indicators/.test(info), false);
  assert.match(info, /Awareness only, not for flight decisions\./);
  end();
});

test('unusual: off draws no outline; on loads the baseline and outlines only unusual hexes, fills untouched', async () => {
  const { layer, unusual, chips, end } = setup();
  await layer.setReplay({ day: DAY, hour: 7 });
  assert.equal(unusual().items.size, 0);
  chips()['gnss-unusual'].onClick();
  await new Promise((r) => setTimeout(r, 0));
  const outlined = [...unusual().items.values()];
  assert.equal(outlined.length, 1);
  assert.match(outlined[0].id, new RegExp(FLAGGED));
  assert.equal(outlined[0].fill, null);
  assert.equal(outlined[0].outlineOnly, true);
  assert.match(
    layer.getRowControls().info,
    /1 larger areas outlined, compared with September 2023/,
  );
  chips()['gnss-unusual'].onClick();
  assert.equal(unusual().items.size, 0);
  end();
});

test('unusual with a baseline that fails to load: nothing judged, said plainly', async () => {
  const { layer, unusual, chips, end } = setup({
    loadBaseline: async () => {
      throw new Error('nope');
    },
  });
  await layer.setReplay({ day: DAY, hour: 7 });
  chips()['gnss-unusual'].onClick();
  await new Promise((r) => setTimeout(r, 0));
  assert.equal(unusual().items.size, 0);
  assert.match(
    layer.getRowControls().info,
    /The baseline could not be loaded\. No hex is judged unusual or usual\./,
  );
  end();
});

test('back to live: switches gone, markers and outline cleared, fine print says why', async () => {
  const { layer, clusters, unusual, chips, end } = setup();
  await layer.setReplay({ day: DAY, hour: 7 });
  chips()['gnss-unusual'].onClick();
  await new Promise((r) => setTimeout(r, 0));
  assert.equal(clusters().items.size, 1);
  assert.equal(unusual().items.size, 1);
  await layer.clearReplay();
  assert.deepEqual(chips(), {});
  assert.equal(clusters().items.size, 0);
  assert.equal(unusual().items.size, 0);
  const { info } = layer.getRowControls();
  assert.match(info, /Position clusters cannot be checked on live data/);
  assert.match(info, /judged on recorded days only/);
  end();
});

test('a day without aggregates still replays, with no labels or markers, never clear', async () => {
  const { layer, clusters, end } = setup({
    loadAggregates: async () => ({ days: {} }),
  });
  await layer.setReplay({ day: DAY, hour: 7 });
  assert.equal(clusters().items.size, 0);
  assert.match(
    layer.getRowControls().info,
    /No labels or position clusters for this recorded day\. Not the same as clear\./,
  );
  end();
});
