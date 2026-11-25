import assert from 'node:assert/strict';
import test from 'node:test';
import { REGION_BBOX, regionCenter } from '../../config/region.js';
import { COVERAGE_MIN_AIRCRAFT, regionCells } from './coverage.js';
import { gnssCellKey } from './records.js';
import {
  REPLAY_HOURS,
  REPLAY_STRIP_MIN_OBSERVED,
  dayShare,
  hourShares,
  replayCells,
  replayLabel,
  startHour,
  stripTrack,
} from './replay.js';

const inside = gnssCellKey(regionCenter().lat, regionCenter().lon);
const [other] = regionCells().filter((id) => id !== inside);
// 40.0 N 100.0 E: nowhere near the region.
const outside = gnssCellKey(40, 100);

const pack = (hours) => ({
  format: 'gnss-replay-pack/1',
  day: '2025-06-13',
  minAircraft: 5,
  hours,
});

test('an hour with 50% degraded in a cell of 12 aircraft is high', () => {
  const [cell] = replayCells(pack({ 7: [[inside, 12, 6]] }), 7);
  assert.equal(cell.id, inside);
  assert.equal(cell.aircraft, 12);
  assert.equal(cell.degraded, 6);
  // One degraded aircraft is discounted: 100 * (6 - 1) / 12 = 41.7
  assert.equal(cell.level, 'high');
  assert.equal(cell.state, 'navigation-integrity-anomaly');
});

test('one degraded aircraft in twelve reads low, the live layer rule', () => {
  const [cell] = replayCells(pack({ 7: [[inside, 12, 1]] }), 7);
  assert.equal(cell.level, 'low');
});

test('a thin cell carries no degraded count and never reads as an anomaly', () => {
  const [cell] = replayCells(pack({ 7: [[inside, 3]] }), 7);
  assert.equal(cell.aircraft, 3);
  assert.equal(cell.degraded, 0);
  assert.equal(cell.level, 'low');
  assert.ok(cell.aircraft < COVERAGE_MIN_AIRCRAFT);
});

test('cells have the shape the layer draws (centre and boundary)', () => {
  const [cell] = replayCells(pack({ 7: [[inside, 12, 6]] }), 7);
  assert.ok(Number.isFinite(cell.lat) && Number.isFinite(cell.lon));
  assert.ok(cell.boundary.length === 5 || cell.boundary.length === 6);
  assert.ok(cell.boundary.every((p) => Number.isFinite(p.lat)));
});

test('an hour with no rows has no cells, so every region cell is no-data', () => {
  assert.deepEqual(replayCells(pack({ 7: [[inside, 12, 6]] }), 8), []);
  assert.deepEqual(replayCells(pack({}), 0), []);
});

test('a bad pack or hour gives no cells instead of throwing', () => {
  assert.deepEqual(replayCells(null, 7), []);
  assert.deepEqual(replayCells({}, 7), []);
  assert.deepEqual(replayCells(pack({ 7: [[inside, 12, 6]] }), -1), []);
  assert.deepEqual(replayCells(pack({ 7: [[inside, 12, 6]] }), 24), []);
  assert.deepEqual(replayCells(pack({ 7: [[inside, 12, 6]] }), 7.5), []);
});

test('malformed rows are skipped, rows are not mutated', () => {
  const rows = [
    ['not-a-cell', 9, 9],
    [inside, -2, 1],
    [inside, 'x'],
    [inside, 8, 4],
  ];
  const copy = JSON.stringify(rows);
  const cells = replayCells(pack({ 7: rows }), 7);
  assert.equal(cells.length, 1);
  assert.equal(cells[0].aircraft, 8);
  assert.equal(JSON.stringify(rows), copy);
});

test('hourShares counts region cells only, with the layer minimum of 5', () => {
  const shares = hourShares(
    pack({
      7: [
        [inside, 12, 6], // observed, high
        [other, 10, 2], // observed, 100*(2-1)/10 = 10% is medium (not above 10)
        [inside === other ? outside : outside, 30, 30], // outside the region: ignored
      ],
      8: [[inside, 4]], // sparse only
    }),
  );
  assert.equal(shares.length, REPLAY_HOURS);
  assert.deepEqual(shares[7], {
    hour: 7,
    observed: 2,
    high: 1,
    medium: 1,
    normal: 0,
    shareHigh: 0.5,
  });
  assert.equal(shares[8].observed, 0);
  assert.equal(shares[8].shareHigh, null); // nothing observed is not 0% high
  assert.equal(shares[0].observed, 0);
  assert.equal(shares[0].shareHigh, null);
});

test('dayShare pools observed cell-hours; null when nothing was observed', () => {
  const summary = dayShare(
    pack({
      7: [
        [inside, 12, 6],
        [other, 12, 0],
      ],
      9: [[inside, 20, 10]],
    }),
  );
  assert.deepEqual(summary, {
    observed: 3,
    high: 2,
    medium: 0,
    normal: 1,
    shareHigh: 2 / 3,
  });
  assert.equal(dayShare(pack({ 7: [[inside, 4]] })).shareHigh, null);
  assert.equal(dayShare(null).shareHigh, null);
});

test('replayLabel names the UTC date and hour', () => {
  const text = replayLabel('2025-06-13', 7);
  assert.match(text, /13 Jun 2025/);
  assert.match(text, /07:00 UTC/);
  assert.equal(replayLabel('nonsense', 7), null);
  assert.equal(replayLabel('2025-06-13', 30), null);
});

test('startHour is the hour with the most observed hexes, earliest on a tie, 12 when none', () => {
  const rows = (n) =>
    regionCells()
      .slice(0, n)
      .map((id) => [id, 8, 0]);
  assert.equal(startHour(pack({ 3: rows(2), 9: rows(5), 14: rows(5) })), 9);
  assert.equal(startHour(pack({ 3: [[inside, 2]] })), 12);
  assert.equal(startHour(null), 12);
});

test('the strip greys hours with fewer than 10 observed hexes and shades the rest by share', () => {
  assert.equal(REPLAY_STRIP_MIN_OBSERVED, 10);
  const ids = regionCells().slice(0, 12);
  const shares = hourShares(
    pack({
      5: ids.map((id) => [id, 20, 0]), // 12 observed, none high
      6: ids.map((id) => [id, 20, 10]), // 12 observed, all high
      7: ids.slice(0, 3).map((id) => [id, 20, 10]), // 3 observed: too few
    }),
  );
  const track = stripTrack(shares);
  assert.match(track, /^linear-gradient\(to right,/);
  // One colour stop per hour, plus the gradient direction.
  assert.equal((track.match(/rgba\(/g) || []).length, REPLAY_HOURS);
  const stops = track.match(/rgba\([^)]*\)/g);
  assert.notEqual(stops[5], stops[6], 'a quiet hour and a high hour differ');
  assert.equal(stops[7], stops[0], 'a thin hour looks like an empty hour (grey)');
  assert.equal(stops[7], stops[8]);
});

test('the region box in the test is the real one', () => {
  assert.ok(REGION_BBOX.south < REGION_BBOX.north);
});
