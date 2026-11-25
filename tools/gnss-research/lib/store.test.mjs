import assert from 'node:assert/strict';
import test from 'node:test';
import { openStore } from './store.mjs';

const BASE = 1697414400; // 2023-10-16T00:00:00Z
const DAY = '2023-10-16';

let n = 0;
const obs = (over = {}) => ({
  icao: over.icao ?? `a${n++}`,
  t: BASE + 100,
  lat: 32,
  lon: 35,
  altFt: 3000,
  type: 'adsb_icao',
  version: 2,
  nic: 8,
  nacp: 9,
  ...over,
});
const bad = (over = {}) => obs({ nic: 0, nacp: 0, ...over });

const israelCell = (store) => store.cellDay(DAY, 'israel')[0];

test('an aircraft counts once per cell however many rows it has', () => {
  const store = openStore(':memory:');
  store.addDay(DAY, [obs({ icao: 'x' }), obs({ icao: 'x' }), obs({ icao: 'x' })]);
  assert.equal(israelCell(store).total, 1);
});

test('an aircraft is bad in a cell if any of its rows is bad', () => {
  const store = openStore(':memory:');
  store.addDay(DAY, [obs({ icao: 'x' }), bad({ icao: 'x' })]);
  assert.equal(israelCell(store).bad, 1);
});

test('percent is gpsjam: 100 * max(0, bad - 1) / total', () => {
  const store = openStore(':memory:');
  const rows = [
    ...Array.from({ length: 7 }, () => obs()),
    ...Array.from({ length: 3 }, () => bad()),
  ];
  store.addDay(DAY, rows);
  const cell = israelCell(store);
  assert.equal(cell.total, 10);
  assert.equal(cell.bad, 3);
  assert.equal(cell.percent, 20);
});

test('one bad aircraft is discounted to 0 percent', () => {
  const store = openStore(':memory:');
  store.addDay(DAY, [bad(), obs(), obs(), obs(), obs()]);
  assert.equal(israelCell(store).percent, 0);
});

test('cells under 10 aircraft are flagged lowSample, never dropped', () => {
  const store = openStore(':memory:');
  store.addDay(DAY, [obs(), obs()]);
  const cells = store.cellDay(DAY, 'israel');
  assert.equal(cells.length, 1);
  assert.equal(cells[0].lowSample, true);
  store.addDay(
    DAY,
    Array.from({ length: 10 }, () => obs()),
  );
  assert.equal(store.cellDay(DAY, 'israel')[0].lowSample, false);
});

test('MLAT and TIS-B rows are kept but not counted by the classifier', () => {
  const store = openStore(':memory:');
  store.addDay(DAY, [
    obs({ type: 'mlat', nic: 0, nacp: null }),
    obs({ type: 'tisb_icao' }),
    obs(),
  ]);
  assert.equal(store.count(DAY), 3);
  assert.equal(israelCell(store).total, 1);
});

test('DO-260 version 0 is excluded, an unknown version is not', () => {
  const store = openStore(':memory:');
  store.addDay(DAY, [obs({ version: 0 }), obs({ version: null }), obs({ version: 1 })]);
  assert.equal(israelCell(store).total, 2);
});

test('rows outside both regions are dropped', () => {
  const store = openStore(':memory:');
  store.addDay(DAY, [obs({ lat: 10, lon: 10 }), obs()]);
  assert.equal(store.count(DAY), 1);
});

test('regions are kept apart', () => {
  const store = openStore(':memory:');
  store.addDay(DAY, [obs(), obs({ lat: 48, lon: 11 })]);
  assert.equal(store.cellDay(DAY, 'israel').length, 1);
  assert.equal(store.cellDay(DAY, 'control').length, 1);
});

test('adding a day twice does not double count, and replaces the day', () => {
  const store = openStore(':memory:');
  const rows = [obs(), obs()];
  store.addDay(DAY, rows);
  store.addDay(DAY, rows);
  assert.equal(store.count(DAY), 2);
  store.addDay(DAY, [obs()]);
  assert.equal(store.count(DAY), 1);
});

test('other days are untouched by a replace', () => {
  const store = openStore(':memory:');
  store.addDay('2023-10-15', [obs()]);
  store.addDay(DAY, [obs(), obs()]);
  assert.equal(store.count('2023-10-15'), 1);
});

test('addDay returns the number of rows stored', () => {
  const store = openStore(':memory:');
  assert.equal(store.addDay(DAY, [obs(), obs({ lat: 10, lon: 10 })]), 1);
});

test('hours bucket in UTC and do not slip across midnight', () => {
  const store = openStore(':memory:');
  store.addDay(DAY, [
    obs({ t: BASE + 86399 }),
    obs({ t: BASE + 3600 }),
    obs({ t: BASE + 86400 + 3600 }),
  ]);
  const byHour = Object.fromEntries(
    store.cellHour(DAY, 'israel').map((r) => [r.hour, r.total]),
  );
  // 23:59:59 is hour 23; 01:00 on this day and 01:00 the next day are both hour 1.
  assert.deepEqual(byHour, { 1: 2, 23: 1 });
});

test('a cell reports its centre', () => {
  const store = openStore(':memory:');
  store.addDay(DAY, [obs()]);
  const { lat, lon } = israelCell(store);
  assert.ok(Math.abs(lat - 32) < 0.5 && Math.abs(lon - 35) < 0.5);
});

test('cells come back sorted by percent, highest first', () => {
  const store = openStore(':memory:');
  const hot = Array.from({ length: 10 }, (_, i) => (i < 6 ? bad({ lat: 33, lon: 35 }) : obs({ lat: 33, lon: 35 })));
  const calm = Array.from({ length: 10 }, () => obs({ lat: 31, lon: 34.5 }));
  store.addDay(DAY, [...calm, ...hot]);
  const cells = store.cellDay(DAY, 'israel');
  assert.ok(cells[0].percent > cells[1].percent);
});

test('openStore on a real path persists across opens', async () => {
  const { mkdtempSync, rmSync } = await import('node:fs');
  const { tmpdir } = await import('node:os');
  const { join } = await import('node:path');
  const dir = mkdtempSync(join(tmpdir(), 'gnss-store-'));
  try {
    const path = join(dir, 'a.sqlite');
    const a = openStore(path);
    a.addDay(DAY, [obs()]);
    a.close();
    const b = openStore(path);
    assert.equal(b.count(DAY), 1);
    b.close();
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('days lists the days that have rows, oldest first', () => {
  const store = openStore(':memory:');
  store.addDay('2023-10-16', [obs()]);
  store.addDay('2023-09-19', [obs()]);
  store.addDay('2023-09-20', [obs({ lat: 10, lon: 10 })]); // dropped: no rows stored
  assert.deepEqual(store.days(), ['2023-09-19', '2023-10-16']);
});

const jump = (over = {}) => ({
  icao: 'j1',
  region: 'israel',
  t: BASE + 100,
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

test('jump rate counts pairs, aircraft, jumps and jumping aircraft', () => {
  const store = openStore(':memory:');
  store.addJumps(DAY, {
    jumps: [jump({ icao: 'a' }), jump({ icao: 'a' }), jump({ icao: 'b' })],
    pairsByRegion: { israel: { pairs: 1000, aircraft: 50 } },
  });
  assert.deepEqual(store.jumpRate(DAY, 'israel'), {
    pairs: 1000,
    aircraft: 50,
    jumps: 3,
    jumpAircraft: 2,
  });
});

test('jump rate of a region with no pairs is zeros, not an error', () => {
  const store = openStore(':memory:');
  assert.deepEqual(store.jumpRate(DAY, 'control'), {
    pairs: 0,
    aircraft: 0,
    jumps: 0,
    jumpAircraft: 0,
  });
});

test('addJumps replaces the day, so repeating it does not double count', () => {
  const store = openStore(':memory:');
  const input = {
    jumps: [jump()],
    pairsByRegion: { israel: { pairs: 10, aircraft: 2 } },
  };
  store.addJumps(DAY, input);
  store.addJumps(DAY, input);
  assert.equal(store.jumpRate(DAY, 'israel').jumps, 1);
  assert.equal(store.jumpRate(DAY, 'israel').pairs, 10);
});

test('attractors group jump endpoints on a grid and count distinct aircraft', () => {
  const store = openStore(':memory:');
  store.addJumps(DAY, {
    jumps: [
      jump({ icao: 'a', toLat: 32.01, toLon: 34.88 }),
      jump({ icao: 'b', toLat: 32.02, toLon: 34.87 }),
      jump({ icao: 'b', toLat: 32.01, toLon: 34.9 }),
      jump({ icao: 'c', fromLat: 32.0, fromLon: 34.86, toLat: 31, toLon: 36 }),
    ],
    pairsByRegion: { israel: { pairs: 100, aircraft: 10 } },
  });
  const [top] = store.attractors(DAY, 'israel', { minEvents: 3, minAircraft: 2 });
  assert.equal(top.lat, 32);
  assert.equal(top.lon, 34.9);
  assert.equal(top.events, 4);
  assert.equal(top.aircraft, 3);
});

test('attractors below the event or aircraft minimum are left out', () => {
  const store = openStore(':memory:');
  store.addJumps(DAY, {
    jumps: [jump({ icao: 'a' }), jump({ icao: 'a' }), jump({ icao: 'a' })],
    pairsByRegion: { israel: { pairs: 100, aircraft: 10 } },
  });
  // Three events, but all from one aircraft.
  assert.equal(store.attractors(DAY, 'israel', { minEvents: 3, minAircraft: 2 }).length, 0);
});

test('an event with both ends in one grid cell counts once for that cell', () => {
  const store = openStore(':memory:');
  store.addJumps(DAY, {
    jumps: [
      jump({ icao: 'a', fromLat: 32.01, fromLon: 34.88, toLat: 32.02, toLon: 34.87 }),
      jump({ icao: 'b', fromLat: 32.01, fromLon: 34.88, toLat: 32.02, toLon: 34.87 }),
    ],
    pairsByRegion: { israel: { pairs: 100, aircraft: 10 } },
  });
  const [top] = store.attractors(DAY, 'israel', { minEvents: 1, minAircraft: 1 });
  assert.equal(top.events, 2);
});

test('jumps are kept per day and region', () => {
  const store = openStore(':memory:');
  store.addJumps(DAY, { jumps: [jump()], pairsByRegion: { israel: { pairs: 10, aircraft: 2 } } });
  store.addJumps('2023-10-25', { jumps: [], pairsByRegion: { israel: { pairs: 10, aircraft: 2 } } });
  assert.equal(store.jumpRate(DAY, 'israel').jumps, 1);
  assert.equal(store.jumpRate('2023-10-25', 'israel').jumps, 0);
  assert.equal(store.jumpRate(DAY, 'control').jumps, 0);
});

test('jumpEndpoints returns both ends of each jump for a day and region', () => {
  const store = openStore(':memory:');
  store.addJumps(DAY, {
    jumps: [jump({ icao: 'a' }), jump({ icao: 'b', region: 'control' })],
    pairsByRegion: { israel: { pairs: 10, aircraft: 2 } },
  });
  const rows = store.jumpEndpoints(DAY, 'israel');
  assert.equal(rows.length, 1);
  assert.deepEqual(
    [rows[0].fromLat, rows[0].fromLon, rows[0].toLat, rows[0].toLon],
    [33, 34.2, 32.01, 34.88],
  );
});

test('a file store uses WAL so a reader and a writer can coexist', async () => {
  const { mkdtempSync, rmSync } = await import('node:fs');
  const { tmpdir } = await import('node:os');
  const { join } = await import('node:path');
  const dir = mkdtempSync(join(tmpdir(), 'gnss-wal-'));
  try {
    const path = join(dir, 'w.sqlite');
    const writer = openStore(path);
    writer.addDay(DAY, [obs()]);
    // A second connection reads while the first is open.
    const reader = openStore(path);
    assert.equal(reader.count(DAY), 1);
    assert.equal(reader.journalMode(), 'wal');
    reader.close();
    writer.close();
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('a read-only store reads existing data and refuses to write', async () => {
  const { mkdtempSync, rmSync } = await import('node:fs');
  const { tmpdir } = await import('node:os');
  const { join } = await import('node:path');
  const dir = mkdtempSync(join(tmpdir(), 'gnss-ro-'));
  try {
    const path = join(dir, 'r.sqlite');
    const writer = openStore(path);
    writer.addDay(DAY, [obs()]);
    writer.close();
    const ro = openStore(path, { readOnly: true });
    assert.equal(ro.count(DAY), 1);
    assert.throws(() => ro.addDay(DAY, [obs()]));
    ro.close();
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('replayRows gives the classified rows of one day and region: icao, hour, cell, degraded', () => {
  const store = openStore(':memory:');
  store.addDay(DAY, [
    obs({ icao: 'a1', t: BASE + 3600 * 7 + 5 }),
    bad({ icao: 'a2', t: BASE + 3600 * 9 + 5 }),
    obs({ icao: 'v0', version: 0 }), // DO-260 v0: not classified
    obs({ icao: 'ml', type: 'mlat' }), // not an ADS-B position
    obs({ icao: 'eu', lat: 48, lon: 11 }), // another region
  ]);
  const rows = store.replayRows(DAY, 'israel').sort((a, b) => a.icao.localeCompare(b.icao));
  assert.deepEqual(rows.map((r) => r.icao), ['a1', 'a2']);
  assert.deepEqual(rows.map((r) => r.hour), [7, 9]);
  assert.deepEqual(rows.map((r) => r.degraded), [0, 1]);
  assert.ok(rows.every((r) => typeof r.cell === 'string' && r.cell.length > 5));
});
