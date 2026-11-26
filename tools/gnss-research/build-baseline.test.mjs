import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { addDaysToHistory, assertHistoryPath, buildBaselineFile, compactAggregate, REFERENCE_DAYS } from './build-baseline.mjs';
import { openStore } from './lib/store.mjs';

const BASE = 1694563200; // 2023-09-13T00:00:00Z
const obs = (icao, over = {}) => ({
  icao, t: BASE + 100, lat: 32, lon: 35, altFt: 3000, type: 'adsb_icao', version: 2, nic: 8, nacp: 9, ...over,
});
function fixtureStore() {
  const store = openStore(':memory:');
  const rows = [];
  for (let i = 0; i < 12; i += 1) rows.push(obs(`SECRET${i}`, { nic: i < 4 ? 0 : 8, nacp: i < 4 ? 0 : 9 }));
  rows.push(obs('thin1', { lat: 30, lon: 34.5 })); // a thin cell: no percent
  store.addDay('2023-09-13', rows);
  return store;
}

test('the reference days are the seven quiet September 2023 days', () => {
  assert.equal(REFERENCE_DAYS.length, 7);
  assert.ok(!REFERENCE_DAYS.includes('2023-09-18'));
});

test('compactAggregate drops thin cells, rounds percents, keeps no identifiers', () => {
  const agg = compactAggregate({
    format: 'x', day: '2023-09-13', reports: 5,
    cells: [{ cell: 'a', aircraft: 12, degraded: 4, percent: 25.00000001 }, { cell: 'b', aircraft: 2, degraded: 0, percent: null }],
    clusters: { maxAircraft: 0, hours: 0, fixedPoints: [], attractors: [] },
  });
  assert.deepEqual(agg.cells, [{ cell: 'a', aircraft: 12, degraded: 4, percent: 25 }]);
});

test('buildBaselineFile: one entry per day, cells with a percent, no aircraft ids', () => {
  const file = buildBaselineFile(fixtureStore(), ['2023-09-13'], 'israel', { builtAt: '2026-11-26' });
  assert.equal(file.format, 'gnss-baseline/1');
  assert.equal(file.days.length, 1);
  assert.equal(file.days[0].cells.length, 1);
  assert.equal(file.days[0].cells[0].degraded, 4);
  assert.ok(!JSON.stringify(file).includes('SECRET'));
});

test('buildBaselineFile fails loudly on a day with no rows', () => {
  assert.throws(() => buildBaselineFile(fixtureStore(), ['2023-09-14'], 'israel'), /no rows/);
});

test('history files must live under C:/dev/data', () => {
  assert.throws(() => assertHistoryPath('C:/dev/osint-drone-map/x.json'), /C:\/dev\/data/);
  assert.doesNotThrow(() => assertHistoryPath('C:/dev/data/gnss-history.json'));
  assert.throws(() => assertHistoryPath('C:/dev/data/../osint-drone-map/x.json'), /C:\/dev\/data/);
});

test('addDaysToHistory merges into an existing history file and replaces a repeated day', () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'hist-'));
  const file = path.join(dir, 'h.json');
  writeFileSync(file, JSON.stringify({ format: 'gnss-baseline/1', days: [{ day: '2023-09-12', cells: [] }] }));
  const store = fixtureStore();
  addDaysToHistory(store, file, ['2023-09-13'], 'israel', { skipPathCheck: true });
  addDaysToHistory(store, file, ['2023-09-13'], 'israel', { skipPathCheck: true });
  const out = JSON.parse(readFileSync(file, 'utf8'));
  assert.deepEqual(out.days.map((d) => d.day), ['2023-09-12', '2023-09-13']);
});
