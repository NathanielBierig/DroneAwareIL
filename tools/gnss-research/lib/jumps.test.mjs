import assert from 'node:assert/strict';
import test from 'node:test';
import {
  JUMP_MAX_DT_S,
  JUMP_MIN_KM,
  JUMP_MIN_SPEED_MS,
  detectJumps,
  haversineMeters,
} from './jumps.mjs';

const BASE = 1697414400;
const regionOf = (lat, lon) => (lat >= 29 && lat <= 36 && lon >= 32 && lon <= 38 ? 'israel' : null);

/** A trace point: [offset, lat, lon, alt, gs, track, flags, vrate, detail, type]. */
const pt = (offset, lat, lon, type = 'adsb_icao', gs = 400) => [
  offset, lat, lon, 3000, gs, 90, 0, 0, null, type,
];
const trace = (points, icao = 'abc123') => ({ icao, baseTs: BASE, points });

test('the thresholds are 700 m/s, 10 km and 300 s', () => {
  assert.equal(JUMP_MIN_SPEED_MS, 700);
  assert.equal(JUMP_MIN_KM, 10);
  assert.equal(JUMP_MAX_DT_S, 300);
});

test('haversine of one degree of latitude is about 111 km', () => {
  const d = haversineMeters(32, 35, 33, 35);
  assert.ok(Math.abs(d - 111195) < 300, `got ${d}`);
});

test('normal flight is pairs but no jumps', () => {
  const r = detectJumps(trace([pt(0, 32, 35), pt(60, 32.1, 35), pt(120, 32.2, 35)]), regionOf);
  assert.equal(r.jumps.length, 0);
  assert.equal(r.pairs.get('israel').pairs, 2);
});

test('an impossible jump is detected with its details', () => {
  // 1 degree of latitude (111 km) in 60 s is 1850 m/s.
  const r = detectJumps(trace([pt(0, 32, 35), pt(60, 33, 35)]), regionOf);
  assert.equal(r.jumps.length, 1);
  const j = r.jumps[0];
  assert.equal(j.icao, 'abc123');
  assert.equal(j.region, 'israel');
  assert.equal(j.t, BASE + 60);
  assert.equal(j.dt, 60);
  assert.ok(Math.abs(j.km - 111.2) < 0.5);
  assert.ok(Math.abs(j.speed - 1853) < 10);
  assert.deepEqual([j.fromLat, j.fromLon, j.toLat, j.toLon], [32, 35, 33, 35]);
});

test('a fast but short hop under 10 km is not a jump', () => {
  // 0.05 degrees (5.5 km) in 2 s is 2800 m/s but only 5.5 km.
  const r = detectJumps(trace([pt(0, 32, 35), pt(2, 32.05, 35)]), regionOf);
  assert.equal(r.jumps.length, 0);
});

test('a long gap is not a jump even for a long distance', () => {
  const r = detectJumps(trace([pt(0, 32, 35), pt(400, 35, 35)]), regionOf);
  assert.equal(r.jumps.length, 0);
  assert.equal(r.pairs.size, 0, 'a pair over the gap limit is not a pair');
});

test('MLAT and TIS-B endpoints are ignored: only ADS-B pairs count', () => {
  const r = detectJumps(
    trace([pt(0, 32, 35), pt(60, 33, 35, 'mlat'), pt(120, 32, 35, 'tisb_icao')]),
    regionOf,
  );
  assert.equal(r.jumps.length, 0);
  assert.equal(r.pairs.size, 0);
});

test('a pair is skipped when time does not advance', () => {
  const r = detectJumps(trace([pt(10, 32, 35), pt(10, 33, 35), pt(5, 34, 35)]), regionOf);
  assert.equal(r.jumps.length, 0);
});

test('pairs outside every region are not counted', () => {
  const r = detectJumps(trace([pt(0, 10, 10), pt(60, 10.1, 10)]), regionOf);
  assert.equal(r.pairs.size, 0);
});

test('a pair is counted in a region when either end is inside', () => {
  const r = detectJumps(trace([pt(0, 28.9, 35), pt(60, 29.1, 35)]), regionOf);
  assert.equal(r.pairs.get('israel').pairs, 1);
});

test('pairs record how many distinct aircraft contributed', () => {
  const r = detectJumps(trace([pt(0, 32, 35), pt(60, 32.1, 35)]), regionOf);
  assert.equal(r.pairs.get('israel').pairs, 1);
  assert.equal(r.icao, 'abc123');
});

test('a flip-flop between two places gives one jump each way', () => {
  const r = detectJumps(
    trace([pt(0, 32, 35), pt(50, 33, 34.2), pt(100, 32, 35), pt(150, 33, 34.2)]),
    regionOf,
  );
  assert.equal(r.jumps.length, 3);
});

test('a jump keeps the reported ground speed for later comparison', () => {
  const r = detectJumps(trace([pt(0, 32, 35, 'adsb_icao', 390), pt(60, 33, 35, 'adsb_icao', 380)]), regionOf);
  assert.equal(r.jumps[0].gs, 380);
});

test('missing coordinates are skipped, not a crash', () => {
  const r = detectJumps(trace([pt(0, 32, 35), [60, null, null, 0, 0, 0, 0, 0, null, 'adsb_icao'], pt(120, 32.1, 35)]), regionOf);
  assert.equal(r.jumps.length, 0);
});
