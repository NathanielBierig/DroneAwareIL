import assert from 'node:assert/strict';
import test from 'node:test';
import { gnssAround, nearestMetar, outlookAround } from './inputs.js';
import {
  binGnssCells,
  gnssCellKey,
  replaceWithCellTallies,
} from '../layers/gnss/records.js';

// The /api/gnss-integrity answer: cell tallies only, no aircraft ids.
const cell = (lat, lon, aircraft, degraded = 0) => ({
  id: gnssCellKey(lat, lon),
  aircraft,
  degraded,
});

test('no cell at the spot is no-data with zero counts', () => {
  const r = gnssAround([cell(38, 35, 10)], 32, 35, { ageMs: 1000 });
  assert.equal(r.coverage, 'no-data');
  assert.equal(r.aircraft, 0);
  assert.equal(r.level, null);
});

test('a missing or empty cell list is unavailable (null), never no-data', () => {
  for (const cells of [undefined, null, 'x', {}, []])
    assert.equal(gnssAround(cells, 32, 35, { ageMs: 1000 }), null);
});

test('five or more aircraft is observed', () => {
  const r = gnssAround([cell(32, 35, 6)], 32, 35, { ageMs: 1000 });
  assert.equal(r.coverage, 'observed');
  assert.equal(r.aircraft, 6);
  assert.equal(r.level, 'low');
});

test('one to four aircraft is sparse', () => {
  const r = gnssAround([cell(32, 35, 3)], 32, 35, { ageMs: 1000 });
  assert.equal(r.coverage, 'sparse');
});

test('the score is the gpsjam formula with one degraded aircraft discounted', () => {
  const r = gnssAround([cell(32, 35, 10, 4)], 32, 35, { ageMs: 1000 });
  assert.equal(r.degraded, 4);
  assert.equal(r.percent, 30);
  assert.equal(r.level, 'high');
});

test('one degraded aircraft among many is low, not medium', () => {
  const r = gnssAround([cell(32, 35, 20, 1)], 32, 35, { ageMs: 1000 });
  assert.equal(r.percent, 0);
  assert.equal(r.level, 'low');
});

test('only the hex at the spot counts, as on the map: a high neighbour does not', () => {
  // About 0.3 degrees north is the next cell at resolution 4.
  const cells = [cell(32, 35, 20, 1), cell(32.25, 35, 10, 8)];
  assert.notEqual(cells[0].id, cells[1].id);
  const r = gnssAround(cells, 32, 35, { ageMs: 0 });
  assert.equal(r.aircraft, 20);
  assert.equal(r.level, 'low');
  // And the level is the one the map draws for that hex.
  const drawn = binGnssCells(replaceWithCellTallies(new Map(), cells, 0));
  assert.equal(drawn.find((c) => c.id === cells[0].id).level, r.level);
});

test('the feed age is passed through', () => {
  assert.equal(gnssAround([cell(32, 35, 5)], 32, 35, { ageMs: 42_000 }).ageMs, 42_000);
});

test('a missing ageMs is treated as unknown, not zero', () => {
  assert.ok(Number.isNaN(gnssAround([cell(32, 35, 5)], 32, 35, {}).ageMs));
});

const station = (icao, lat, lon, over = {}) => ({
  icao,
  lat,
  lon,
  observedAt: 1,
  windKt: 5,
  gustKt: null,
  visibilityM: 9000,
  visibilityAtLeast: false,
  ceilingFt: null,
  flightCategory: 'VFR',
  ...over,
});

test('nearestMetar picks the closest station and reports its distance', () => {
  const rows = [station('FAR', 34.87, 33.62), station('LLBG', 32.011, 34.887)];
  const r = nearestMetar(rows, 32.0, 34.8);
  assert.equal(r.icao, 'LLBG');
  assert.ok(r.distanceKm > 5 && r.distanceKm < 12, `km ${r.distanceKm}`);
});

test('nearestMetar of nothing is null', () => {
  assert.equal(nearestMetar([], 32, 35), null);
  assert.equal(nearestMetar(undefined, 32, 35), null);
});

test('nearestMetar keeps the fields the engine needs', () => {
  const r = nearestMetar([station('LLBG', 32.011, 34.887, { windKt: 9, gustKt: 15 })], 32, 34.9);
  assert.equal(r.windKt, 9);
  assert.equal(r.gustKt, 15);
  assert.equal(r.flightCategory, 'VFR');
});

test('the outlook picks the nearest wind point and the nearest TAF, each with a distance', () => {
  const wind = [
    { icao: 'LLHA', lat: 32.809, lon: 35.043, hours: [] },
    { icao: 'LLBG', lat: 32.011, lon: 34.887, hours: [] },
  ];
  const taf = [{ icao: 'LLBG', lat: 32.011, lon: 34.887, validTo: 1, periods: [] }];
  const o = outlookAround(wind, taf, 32.0853, 34.7818);
  assert.equal(o.wind.icao, 'LLBG');
  assert.ok(o.wind.distanceKm > 5 && o.wind.distanceKm < 20);
  assert.equal(o.taf.icao, 'LLBG');
});

test('feeds that answered but are empty give an outlook with nothing in it', () => {
  assert.deepEqual(outlookAround([], [], 32, 34), { wind: null, taf: null });
});

test('feeds that both failed give no outlook at all, so the briefing says so', () => {
  assert.equal(outlookAround(null, null, 32, 34), null);
});

test('one feed failing still gives an outlook from the other', () => {
  const o = outlookAround(null, [{ icao: 'LLBG', lat: 32.011, lon: 34.887, validTo: 1, periods: [] }], 32, 34.8);
  assert.equal(o.wind, null);
  assert.equal(o.taf.icao, 'LLBG');
});

// Issue 17: the briefing reads each hex the way the live map draws it.
import { recencyKind, GNSS_RECENT_MS } from '../layers/gnss/look.js';
import { COVERAGE_MIN_AIRCRAFT } from '../layers/gnss/coverage.js';
import { BRIEFING_RULES } from './engine.js';

const aged = (lat, lon, aircraft, degraded, flaggedAgoMs, observedAgoMs) => ({
  ...cell(lat, lon, aircraft, degraded),
  flaggedAgoMs,
  observedAgoMs,
});
const H = 3_600_000;

test('thin data means the same aircraft count on the map and in the briefing', () => {
  assert.equal(BRIEFING_RULES.gnss.minAircraft, COVERAGE_MIN_AIRCRAFT);
});

test('a busy hex flagged an hour ago reads recent, though its 24 h level is low', () => {
  const r = gnssAround([aged(32, 35, 200, 3, H, 60_000)], 32, 35, { ageMs: 0 });
  assert.equal(r.level, 'low');
  assert.equal(r.look, 'recent');
  assert.equal(r.flaggedAgoMs, H);
});

test('never flagged reads normal even when the 24 h level is medium', () => {
  const r = gnssAround([aged(32, 35, 100, 4, null, 60_000)], 32, 35, { ageMs: 0 });
  assert.equal(r.level, 'medium');
  assert.equal(r.look, 'normal');
  assert.equal(r.flaggedAgoMs, null);
});

test('flagged earlier with no report since reads earlier-unseen', () => {
  const r = gnssAround([aged(32, 35, 50, 10, 5 * H, 5 * H)], 32, 35, { ageMs: 0 });
  assert.equal(r.look, 'earlier-unseen');
});

test('flagged earlier with newer reports reads earlier-cleared', () => {
  const r = gnssAround([aged(32, 35, 50, 10, 5 * H, 60_000)], 32, 35, { ageMs: 0 });
  assert.equal(r.look, 'earlier-cleared');
});

test('a thin hex never flagged reads sparse', () => {
  const r = gnssAround([aged(32, 35, 3, 0, null, 60_000)], 32, 35, { ageMs: 0 });
  assert.equal(r.look, 'sparse');
});

test('no cell at the spot reads no-data', () => {
  const r = gnssAround([aged(38, 35, 10, 0, null, 0)], 32, 35, { ageMs: 0 });
  assert.equal(r.look, 'no-data');
});

test('an answer without the flagged field has unknown recency, never "never flagged"', () => {
  const r = gnssAround([cell(32, 35, 20, 0)], 32, 35, { ageMs: 0 });
  assert.equal(r.look, null);
  assert.equal(r.flaggedAgoMs, undefined);
});

test('the look is exactly what the map function gives, at the 3 h edge too', () => {
  for (const flagged of [GNSS_RECENT_MS, GNSS_RECENT_MS + 1]) {
    const c = aged(32, 35, 40, 5, flagged, 60_000);
    const r = gnssAround([c], 32, 35, { ageMs: 0 });
    assert.equal(
      r.look,
      recencyKind({ state: 'observed' }, c, { flaggedAgoMs: flagged, observedAgoMs: 60_000 }),
    );
  }
});

test("the server's ages pass through, so the briefing can say when indicators were last seen", () => {
  const r = gnssAround(
    [{ id: gnssCellKey(32, 35), aircraft: 200, degraded: 3, flaggedAgoMs: 3_600_000, observedAgoMs: 0 }],
    32,
    35,
    { ageMs: 1000 },
  );
  assert.equal(r.flaggedAgoMs, 3_600_000);
  assert.equal(r.observedAgoMs, 0);
  const none = gnssAround([cell(32, 35, 6)], 32, 35, { ageMs: 1000 });
  // No field in the answer: unknown (issue 17), not a time and not "never flagged".
  assert.ok(!Number.isFinite(none.flaggedAgoMs));
  assert.equal(none.look, null);
});

test("the server's recent level passes through; a missing field is unknown (issue 23)", () => {
  const withLevel = (recentLevel) =>
    gnssAround([{ ...aged(32, 35, 200, 30, H, 0), recentLevel }], 32, 35, { ageMs: 0 });
  assert.equal(withLevel('high').recentLevel, 'high');
  assert.equal(withLevel('medium').recentLevel, 'medium');
  assert.equal(withLevel(null).recentLevel, null);
  assert.equal(withLevel('bogus').recentLevel, null);
  const missing = gnssAround([aged(32, 35, 200, 30, H, 0)], 32, 35, { ageMs: 0 });
  assert.equal(missing.recentLevel, undefined);
  assert.equal(missing.look, 'recent');
});
