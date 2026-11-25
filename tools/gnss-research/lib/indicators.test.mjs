import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  aircraftGroups,
  cellPercent,
  jumpAttractors,
  median,
  sharedPositions,
  unusualVsBaseline,
  wilson,
} from './indicators.mjs';

test('sharedPositions: three airborne aircraft at one exact point count, parked ones do not', () => {
  const rows = [
    { icao: 'a', lat: 32.00646, lon: 34.88002, altFt: 3000 },
    { icao: 'b', lat: 32.00646, lon: 34.88002, altFt: 8000 },
    { icao: 'c', lat: 32.00646, lon: 34.88002, altFt: 20000 },
    { icao: 'd', lat: 31.0, lon: 34.0, altFt: 0 },
    { icao: 'e', lat: 31.0, lon: 34.0, altFt: 0 },
    { icao: 'f', lat: 31.0, lon: 34.0, altFt: 0 },
    { icao: 'g', lat: 30.0, lon: 34.0, altFt: null },
  ];
  const out = sharedPositions(rows);
  assert.equal(out.points, 1);
  assert.equal(out.aircraft, 3);
  assert.equal(out.maxAircraft, 3);
});

test('sharedPositions: aircraft on one approach (similar altitude) are not a fixed point', () => {
  const rows = [
    { icao: 'a', lat: 47.4557, lon: 8.5828, altFt: 3000 },
    { icao: 'b', lat: 47.4557, lon: 8.5828, altFt: 3100 },
    { icao: 'c', lat: 47.4557, lon: 8.5828, altFt: 3200 },
  ];
  assert.equal(sharedPositions(rows).points, 0);
});

test('sharedPositions: the same aircraft twice is one aircraft', () => {
  const rows = [
    { icao: 'a', lat: 1, lon: 1, altFt: 5000 },
    { icao: 'a', lat: 1, lon: 1, altFt: 5000 },
    { icao: 'b', lat: 1, lon: 1, altFt: 5000 },
  ];
  assert.equal(sharedPositions(rows).points, 0);
});

test('jumpAttractors: finds a landing bin shared by 3 aircraft', () => {
  const jumps = [
    { icao: 'a', toLat: 32.0064, toLon: 34.88 },
    { icao: 'b', toLat: 32.0065, toLon: 34.8801 },
    { icao: 'c', toLat: 32.0063, toLon: 34.8799 },
    { icao: 'd', toLat: 33.5, toLon: 35.5 },
  ];
  const out = jumpAttractors(jumps);
  assert.equal(out.jumps, 4);
  assert.equal(out.aircraft, 4);
  assert.equal(out.attractorBins, 1);
  assert.equal(out.attractorAircraft, 3);
  assert.equal(out.maxAircraft, 3);
});

test('jumpAttractors: empty input is all zeros', () => {
  const out = jumpAttractors([]);
  assert.equal(out.maxAircraft, 0);
  assert.deepEqual(out.top, []);
});

test('aircraftGroups: splits into the four groups', () => {
  const all = new Set(['a', 'b', 'c', 'd']);
  const out = aircraftGroups(all, new Set(['a', 'b']), new Set(['b', 'c']), new Set(['c']));
  assert.deepEqual(out, {
    aircraft: 4,
    neither: 1,
    lowAccuracyOnly: 1,
    jumpOnly: 1,
    both: 1,
    jumpGoodAccuracy: 1,
  });
});

test('cellPercent: discounts one aircraft and is null when thin', () => {
  assert.equal(cellPercent(9, 9), null);
  assert.equal(cellPercent(10, 1), 0);
  assert.equal(cellPercent(10, 3), 20);
});

test('median: odd, even, empty', () => {
  assert.equal(median([3, 1, 2]), 2);
  assert.equal(median([1, 2, 3, 4]), 2.5);
  assert.equal(median([]), null);
});

test('unusualVsBaseline: thin and no-baseline are never usual', () => {
  assert.equal(unusualVsBaseline(null, [10, 10, 10]), 'thin');
  assert.equal(unusualVsBaseline(50, [10, 10]), 'no-baseline');
  assert.equal(unusualVsBaseline(30, [10, 12, 14]), 'unusual');
  assert.equal(unusualVsBaseline(20, [10, 12, 14]), 'usual');
});

test('wilson: bounds contain the estimate', () => {
  const w = wilson(54, 58);
  assert.ok(w.lo < w.p && w.p < w.hi);
  assert.equal(wilson(0, 0).p, null);
});
