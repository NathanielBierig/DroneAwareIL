import assert from 'node:assert/strict';
import test from 'node:test';
import { aggregateDayFromStore } from './dayAggregate.mjs';
import { openStore } from './store.mjs';

const BASE = 1697414400; // 2023-10-16T00:00:00Z
const DAY = '2023-10-16';
const obs = (icao, over = {}) => ({
  icao, t: BASE + 100, lat: 32, lon: 35, altFt: 3000, type: 'adsb_icao', version: 2, nic: 8, nacp: 9, ...over,
});

test('aggregateDayFromStore: cell-day aggregates and a fixed point from stored rows', () => {
  const store = openStore(':memory:');
  const rows = [];
  for (let i = 0; i < 12; i += 1) rows.push(obs(`a${i}`, { nic: i < 4 ? 0 : 8, nacp: i < 4 ? 0 : 9 }));
  // six aircraft, one exact position, spread over altitudes and two hours
  for (let i = 0; i < 6; i += 1)
    rows.push(obs(`f${i}`, { lat: 31.5, lon: 35.2, altFt: 2000 + i * 3000, t: BASE + 3600 * (i % 2) + 5, nic: 8, nacp: 9 }));
  store.addDay(DAY, rows);
  const agg = aggregateDayFromStore(store, DAY, 'israel');
  assert.equal(agg.day, DAY);
  assert.ok(agg.cells.length >= 1);
  const busy = agg.cells.find((c) => c.aircraft >= 12);
  assert.equal(busy.degraded, 4);
  assert.equal(agg.clusters.fixedPoints.length, 1);
  assert.equal(agg.clusters.fixedPoints[0].aircraft, 6);
  assert.equal(agg.clusters.fixedPoints[0].hours, 2);
  assert.ok(!JSON.stringify(agg).includes('f0'));
});

test('aggregateDayFromStore: jump attractors come from stored jumps; MLAT rows are not classified', () => {
  const store = openStore(':memory:');
  store.addDay(DAY, [obs('m', { type: 'mlat' })]);
  const jumps = Array.from({ length: 5 }, (_, i) => ({
    region: 'israel', icao: `j${i}`, t: BASE + 3600 * 7, dt: 10, km: 50, speed: 5000,
    fromLat: 32, fromLon: 35, toLat: 33.82, toLon: 35.49,
  }));
  store.addJumps(DAY, { jumps, pairsByRegion: { israel: { pairs: 10, aircraft: 5 } } });
  const agg = aggregateDayFromStore(store, DAY, 'israel');
  assert.equal(agg.cells.length, 0);
  assert.equal(agg.clusters.attractors[0].aircraft, 5);
  assert.equal(agg.clusters.attractors[0].hours, 1);
});
