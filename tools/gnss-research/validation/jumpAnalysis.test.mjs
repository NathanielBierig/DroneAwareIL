import assert from 'node:assert/strict';
import test from 'node:test';
import { openStore } from '../lib/store.mjs';
import { analyzeJumps } from './jumpAnalysis.mjs';

const T0 = 1697414400;
let n = 0;

function cell(lat, lon, total, bad) {
  return Array.from({ length: total }, (_, i) => ({
    icao: `ac${n++}`,
    t: T0 + 100,
    lat,
    lon,
    altFt: 3000,
    type: 'adsb_icao',
    version: 2,
    nic: i < bad ? 0 : 8,
    nacp: i < bad ? 0 : 9,
  }));
}

const jump = (over = {}) => ({
  icao: 'j',
  region: 'israel',
  t: T0 + 100,
  dt: 50,
  km: 100,
  speed: 2000,
  fromLat: 33,
  fromLon: 34.2,
  toLat: 32.01,
  toLon: 34.88,
  gs: 400,
  ...over,
});

const table = {
  events: [
    {
      id: 'e1',
      label: 'event one',
      kind: 'positive',
      region: 'israel',
      days: ['2023-10-16'],
      source: { name: 'a source name', url: 'https://x', accessed: '2026-11-22' },
      confidence: 'a stated confidence',
    },
    {
      id: 'e2',
      label: 'event two',
      kind: 'positive',
      region: 'israel',
      days: ['2023-10-25'],
      source: { name: 'a source name', url: 'https://x', accessed: '2026-11-22' },
      confidence: 'a stated confidence',
    },
  ],
};

function fixtureStore() {
  const store = openStore(':memory:');
  // 2023-10-16: Israel 1000 pairs, 3 jumps (2 aircraft) ending near 32.0,34.9; control 5000 pairs, 0 jumps.
  store.addDay('2023-10-16', [...cell(31, 34, 10, 5), ...cell(32.01, 34.88, 10, 0), ...cell(48, 8, 10, 0)]);
  store.addJumps('2023-10-16', {
    jumps: [
      jump({ icao: 'a', fromLat: 33, fromLon: 34.2, toLat: 32.01, toLon: 34.88 }),
      jump({ icao: 'b', fromLat: 33.5, fromLon: 35, toLat: 32.02, toLon: 34.87 }),
      jump({ icao: 'b', fromLat: 31, fromLon: 36, toLat: 32.01, toLon: 34.9 }),
    ],
    pairsByRegion: { israel: { pairs: 1000, aircraft: 40 }, control: { pairs: 5000, aircraft: 100 } },
  });
  // 2023-10-25: Israel 500 pairs, 2 jumps (2 aircraft) at the same place.
  store.addDay('2023-10-25', [...cell(31, 34, 10, 0)]);
  store.addJumps('2023-10-25', {
    jumps: [
      jump({ icao: 'c', fromLat: 30, fromLon: 33, toLat: 32.01, toLon: 34.88 }),
      jump({ icao: 'd', fromLat: 35, fromLon: 36, toLat: 32.0, toLon: 34.9 }),
    ],
    pairsByRegion: { israel: { pairs: 500, aircraft: 20 }, control: { pairs: 3000, aircraft: 60 } },
  });
  // A day outside the events: Israel with no jumps.
  store.addDay('2023-09-14', [...cell(31, 34, 10, 0)]);
  store.addJumps('2023-09-14', {
    jumps: [],
    pairsByRegion: { israel: { pairs: 800, aircraft: 30 }, control: { pairs: 4000, aircraft: 90 } },
  });
  return store;
}

test('positive events get a jump rate with an interval', () => {
  const r = analyzeJumps({ store: fixtureStore(), table });
  const e1 = r.positives.find((e) => e.id === 'e1');
  assert.equal(e1.pairs, 1000);
  assert.equal(e1.jumps, 3);
  assert.equal(e1.jumpAircraft, 2);
  assert.ok(Math.abs(e1.rate.p - 0.003) < 1e-9);
  assert.ok(e1.rate.low < e1.rate.p && e1.rate.p < e1.rate.high);
});

test('the control region is pooled over every day in the store', () => {
  const r = analyzeJumps({ store: fixtureStore(), table });
  assert.equal(r.control.pairs, 12000);
  assert.equal(r.control.jumps, 0);
  assert.ok(r.control.rate.high > 0, 'zero jumps still has an upper bound');
});

test('Israel on days outside the documented events is reported apart, not as a negative', () => {
  const r = analyzeJumps({ store: fixtureStore(), table });
  assert.equal(r.israelOtherDays.pairs, 800);
  assert.equal(r.israelOtherDays.jumps, 0);
  assert.deepEqual(r.israelOtherDays.days, ['2023-09-14']);
  assert.match(r.israelOtherDays.note, /not a negative control/i);
});

test('an attractor that appears on two event days is persistent', () => {
  const r = analyzeJumps({ store: fixtureStore(), table, attractorMinEvents: 2, attractorMinAircraft: 2 });
  const persistent = r.persistentAttractors;
  assert.equal(persistent.length, 1);
  assert.equal(persistent[0].lat, 32);
  assert.equal(persistent[0].lon, 34.9);
  assert.deepEqual(persistent[0].days, ['2023-10-16', '2023-10-25']);
});

test('an attractor seen on only one day is not persistent', () => {
  const store = fixtureStore();
  store.addJumps('2023-10-25', {
    jumps: [jump({ icao: 'c', toLat: 31, toLon: 36 }), jump({ icao: 'd', toLat: 31.01, toLon: 36.02, fromLat: 30, fromLon: 35 })],
    pairsByRegion: { israel: { pairs: 500, aircraft: 20 } },
  });
  const r = analyzeJumps({ store, table, attractorMinEvents: 2, attractorMinAircraft: 2 });
  assert.equal(r.persistentAttractors.filter((a) => a.lat === 32 && a.lon === 34.9).length, 0);
});

test('the cross-tab sorts tested cell-days by accuracy flag and jump presence', () => {
  const r = analyzeJumps({ store: fixtureStore(), table });
  const x = r.crossTab;
  // 2023-10-16 Israel tested cells: (31,34) flagged by accuracy, no jump end; (32.01,34.88) not flagged, has a jump end.
  assert.equal(x.degradedAndJump + x.degradedOnly + x.jumpOnly + x.neither, x.tested);
  assert.ok(x.degradedOnly >= 1);
  assert.ok(x.jumpOnly >= 1);
});

test('a jump endpoint marks the cell of both ends as jump-affected', () => {
  const store = openStore(':memory:');
  store.addDay('2023-10-16', [...cell(32.01, 34.88, 10, 0), ...cell(33, 34.2, 10, 0)]);
  store.addJumps('2023-10-16', {
    jumps: [jump()],
    pairsByRegion: { israel: { pairs: 10, aircraft: 2 } },
  });
  const r = analyzeJumps({ store, table: { events: [table.events[0]] } });
  assert.equal(r.crossTab.jumpOnly, 2);
});

test('with no data everything is zero and rates are undefined, not zero', () => {
  const r = analyzeJumps({ store: openStore(':memory:'), table });
  assert.equal(r.control.pairs, 0);
  assert.ok(Number.isNaN(r.control.rate.p));
  assert.equal(r.persistentAttractors.length, 0);
});
