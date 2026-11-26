import assert from 'node:assert/strict';
import { test } from 'node:test';
import { latLngToCell } from 'h3-js';
import { CLUSTER_MIN_AIRCRAFT } from './labels.js';
import {
  CLUSTER_MARKER_TEXT,
  TONE_COLORS,
  UNUSUAL_ACCENT,
  clusterMarkerText,
  dayView,
  liveView,
} from './interference.js';
import { droneAirspaceAccent } from '../droneAirspace/cards.js';

const ZONE_COLOR_HEX = [droneAirspaceAccent('C'), droneAirspaceAccent('U')];

const cellAt = (lat, lon) => latLngToCell(lat, lon, 4);
const A = cellAt(32.0, 34.9);
const B = cellAt(31.7, 36.0);
const C = cellAt(33.0, 35.5);
const D = cellAt(30.5, 34.5);

const cells = [
  { cell: A, aircraft: 30, degraded: 12, percent: 36.7 }, // flagged
  { cell: B, aircraft: 25, degraded: 1, percent: 0 }, // clean
  { cell: C, aircraft: 4, degraded: 0, percent: null }, // thin
];
const aggregate = (clusters) => ({
  day: '2023-10-16',
  cells,
  clusters: { maxAircraft: 0, hours: 0, fixedPoints: [], attractors: [], ...clusters },
});
const ref = (...v) => v;
const baseline = new Map([
  [A, ref(30, 32, 31)], // A is normal at about 31, so 36.7 is not unusual
  [B, ref(0, 0, 1)],
]);

test('the marker sentence is exactly the approved wording', () => {
  assert.equal(
    clusterMarkerText(12),
    'Reported-position cluster: 12 aircraft reported the same position. This shows where false positions point, not where a transmitter is.',
  );
  assert.equal(CLUSTER_MARKER_TEXT('N'), clusterMarkerText('N'));
});

test('no clusters: an accuracy-flagged cell is jamming-like, a clean one is none, a thin one is thin, never clear', () => {
  const view = dayView(aggregate({}), { baseline });
  const by = Object.fromEntries(view.cells.map((c) => [c.cell, c.label]));
  assert.equal(by[A].label, 'jamming-like');
  assert.equal(by[B].label, 'none-in-held-data');
  assert.equal(by[C].label, 'not-enough-data');
  assert.equal(view.markers.length, 0);
  assert.equal(view.region.lowAccuracy, 1);
  assert.equal(view.region.observed, 2);
  assert.equal(view.region.label, undefined);
});

test('a cluster of 5 or more makes a marker; 4 does not', () => {
  const small = dayView(
    aggregate({ fixedPoints: [{ lat: 32.0, lon: 34.9, aircraft: 4, hours: 2, altSpreadFt: 9000 }] }),
    { baseline },
  );
  assert.equal(small.markers.length, 0);
  const view = dayView(
    aggregate({
      maxAircraft: 12,
      hours: 3,
      fixedPoints: [{ lat: 31.7, lon: 36.0, aircraft: 12, hours: 3, altSpreadFt: 20000 }],
    }),
    { baseline },
  );
  assert.equal(view.markers.length, 1);
  const [m] = view.markers;
  assert.equal(m.aircraft, 12);
  assert.equal(m.cell, B);
  assert.equal(m.tone, 'spoofing');
  assert.equal(m.confidence, 'high');
  assert.equal(m.text, clusterMarkerText(12));
  assert.ok(m.aircraft >= CLUSTER_MIN_AIRCRAFT);
});

test('a cluster in a flagged cell is mixed; a cluster in a cell with no accuracy row is spoofing-like', () => {
  const view = dayView(
    aggregate({
      fixedPoints: [
        { lat: 32.0, lon: 34.9, aircraft: 7, hours: 1, altSpreadFt: 9000 },
        { lat: 30.5, lon: 34.5, aircraft: 6, hours: 1, altSpreadFt: 9000 },
      ],
    }),
    { baseline },
  );
  const tone = Object.fromEntries(view.markers.map((m) => [m.cell, m.tone]));
  assert.equal(tone[A], 'mixed');
  assert.equal(tone[D], 'spoofing');
});

test('the largest cluster in one cell wins and the aircraft carry no identifiers', () => {
  const view = dayView(
    aggregate({
      fixedPoints: [{ lat: 31.7, lon: 36.0, aircraft: 8, hours: 1, altSpreadFt: 9000 }],
      attractors: [{ lat: 31.7001, lon: 36.0001, aircraft: 10, hours: 2 }],
    }),
    { baseline },
  );
  assert.equal(view.markers.length, 1);
  assert.equal(view.markers[0].aircraft, 10);
  assert.equal(JSON.stringify(view).includes('icao'), false);
});

test('unusual: judged against the baseline, beside the absolute label, never replacing it', () => {
  const view = dayView(aggregate({}), { baseline });
  const a = view.cells.find((c) => c.cell === A);
  assert.equal(a.state, 'usual');
  assert.deepEqual([...view.unusualCells], []);
  assert.equal(a.label.label, 'jamming-like'); // absolute label kept
  const worse = dayView(
    { ...aggregate({}), cells: [{ cell: A, aircraft: 30, degraded: 20, percent: 63.3 }] },
    { baseline },
  );
  assert.deepEqual([...worse.unusualCells], [A]);
  assert.equal(worse.cells[0].label.label, 'jamming-like');
});

test('unusual: no baseline loaded is reported, never read as usual', () => {
  const view = dayView(aggregate({}), { baseline: null });
  assert.equal(view.baseline, 'missing');
  assert.deepEqual([...view.unusualCells], []);
  assert.ok(view.cells.every((c) => c.state === 'no-baseline' || c.state === 'thin'));
  assert.equal(dayView(aggregate({}), { baseline }).baseline, 'loaded');
});

test('cells with fewer than 3 reference days have no baseline, never usual', () => {
  const view = dayView(aggregate({}), { baseline: new Map([[A, [30, 31]]]) });
  assert.equal(view.cells.find((c) => c.cell === A).state, 'no-baseline');
  assert.equal(view.unusualCells.size, 0);
});

test('an empty day is not enough data, never clear', () => {
  const view = dayView({ day: 'x', cells: [], clusters: { maxAircraft: 0, hours: 0, fixedPoints: [], attractors: [] } }, { baseline });
  assert.equal(view.region.observed, 0);
  assert.equal(view.region.label, undefined);
});

test('region summary: largest cluster and counts, never a one-word label', () => {
  const quiet = dayView(
    {
      ...aggregate({ maxAircraft: 12, hours: 3, fixedPoints: [{ lat: 31.7, lon: 36.0, aircraft: 12, hours: 3, altSpreadFt: 9000 }] }),
      cells: [cells[1]],
    },
    { baseline },
  );
  assert.deepEqual(quiet.region.cluster, { aircraft: 12, hours: 3 });
  assert.equal(quiet.region.lowAccuracy, 0);
  const both = dayView(
    aggregate({ maxAircraft: 12, hours: 3, fixedPoints: [{ lat: 31.7, lon: 36.0, aircraft: 12, hours: 3, altSpreadFt: 9000 }] }),
    { baseline },
  );
  assert.equal(both.region.lowAccuracy, 1);
  for (const v of [quiet, both]) assert.equal(v.region.label, undefined);
  const small = dayView(aggregate({ fixedPoints: [{ lat: 32.0, lon: 34.9, aircraft: 4, hours: 2, altSpreadFt: 9000 }] }), { baseline });
  assert.equal(small.region.cluster, null);
});

test('liveView: no position data in the live feed, so none is "none in held data" with the live caveat, never clear', () => {
  const live = liveView([
    { id: A, aircraft: 30, degraded: 12 },
    { id: B, aircraft: 25, degraded: 0 },
    { id: C, aircraft: 3, degraded: 0 },
  ]);
  const by = Object.fromEntries(live.cells.map((c) => [c.cell, c.label.label]));
  assert.equal(by[A], 'jamming-like');
  assert.equal(by[B], 'none-in-held-data');
  assert.equal(by[C], 'not-enough-data');
  assert.equal(live.markers.length, 0);
  assert.equal(live.clusterCheck, 'not-available-live');
  assert.equal(liveView([]).region.observed, 0);
  assert.equal(live.region.observed, 2);
  assert.equal(live.region.lowAccuracy, 1);
  assert.equal(live.region.label, undefined);
});

test('tone colours are all different, and none is a zone red or orange', () => {
  const tones = ['spoofing', 'jamming', 'mixed', 'none', 'thin'];
  assert.equal(new Set(tones.map((t) => TONE_COLORS[t])).size, 5);
  for (const hex of [...Object.values(TONE_COLORS), UNUSUAL_ACCENT])
    assert.ok(!ZONE_COLOR_HEX.includes(hex.toLowerCase()), hex);
  assert.ok(!Object.values(TONE_COLORS).includes(UNUSUAL_ACCENT));
});
