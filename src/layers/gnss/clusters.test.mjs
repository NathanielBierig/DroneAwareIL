import assert from 'node:assert/strict';
import { test } from 'node:test';
import { jumpClusters, sharedPositionClusters } from './indicators.js';

const row = (icao, hour, altFt, lat = 33.82, lon = 35.49) => ({ icao, hour, lat, lon, altFt });

test('sharedPositionClusters: lists every qualifying point with hours and altitude spread', () => {
  const rows = [
    row('a', 1, 2000),
    row('b', 1, 12000),
    row('c', 2, 30000),
    row('a', 2, 2100), // same aircraft again: still 3 aircraft
    row('x', 5, 3000, 32.0, 34.8),
    row('y', 5, 3100, 32.0, 34.8),
  ];
  const out = sharedPositionClusters(rows);
  assert.equal(out.length, 1);
  const { set, key, ...rest } = out[0];
  assert.equal(set.size, 3);
  assert.equal(typeof key, 'string');
  assert.deepEqual(rest, { lat: 33.82, lon: 35.49, aircraft: 3, hours: 2, altLoFt: 2000, altHiFt: 30000 });
});

test('sharedPositionClusters: same altitude (approach path) is not a cluster', () => {
  const rows = [row('a', 1, 3000), row('b', 1, 3100), row('c', 1, 3200)];
  assert.deepEqual(sharedPositionClusters(rows), []);
});

test('sharedPositionClusters: derives the hour from t when hour is missing', () => {
  const rows = ['a', 'b', 'c'].map((icao, i) => ({
    icao, t: 3600 * (i < 2 ? 3 : 4) + 10, lat: 1, lon: 2, altFt: i * 10000 + 2000,
  }));
  assert.equal(sharedPositionClusters(rows)[0].hours, 2);
});

test('sharedPositions still reports the same summary (refactor guard)', () => {
  const rows = [row('a', 1, 2000), row('b', 1, 12000), row('c', 2, 30000)];
  const out = sharedPositionClusters(rows);
  assert.equal(out[0].aircraft, 3);
});

test('jumpClusters: bins of 0.01 degrees, aircraft and hours per bin', () => {
  const jumps = [
    { icao: 'a', t: 3600 * 7, toLat: 33.8201, toLon: 35.4901 },
    { icao: 'b', t: 3600 * 7 + 5, toLat: 33.8199, toLon: 35.4899 },
    { icao: 'c', t: 3600 * 9, toLat: 33.8202, toLon: 35.49 },
    { icao: 'd', t: 3600 * 9, toLat: 10, toLon: 10 },
  ];
  const out = jumpClusters(jumps);
  assert.equal(out.length, 1);
  assert.deepEqual(out[0], { lat: 33.82, lon: 35.49, aircraft: 3, hours: 2 });
});
