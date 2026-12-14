import assert from 'node:assert/strict';
import test from 'node:test';
import { regionCenter } from '../../config/region.js';
import { shareKind } from './look.js';
import { gnssCellKey } from './records.js';
import {
  REPLAY_HOURS,
  REPLAY_STRIP_MIN_OBSERVED,
  dayShare,
  hourShares,
  replayCells,
  replayLabel,
  replayPackGrid,
  smallReplayCellIds,
  startHour,
  stripTrack,
} from './replay.js';

const ids = smallReplayCellIds();
const centre = regionCenter();
const inside = ids.indexOf(gnssCellKey(centre.lat, centre.lon, 5));

const pack = (hours) => ({ ...replayPackGrid(), day: '2025-06-13', hours });
/** `n` hexes, each with the same counts. */
const many = (n, ...counts) => Array.from({ length: n }, (_, i) => [i, ...counts]);

test('a row is drawn as the live layer draws the same counts', () => {
  const [cell] = replayCells(pack({ 7: [[inside, 12, 6, 0]] }), 7);
  assert.equal(cell.id, ids[inside]);
  assert.equal(cell.aircraft, 12);
  // One degraded aircraft is discounted: 100 * (6 - 1) / 12 = 41.7
  assert.equal(cell.percentDegraded, 41.7);
  assert.equal(shareKind(cell, cell.flaggedAgoMs), 'share-high');
  assert.ok(cell.boundary.length === 5 || cell.boundary.length === 6);
});

test('solid for the last 3 hours, striped for earlier, outline when never flagged', () => {
  const kind = (row) => {
    const [cell] = replayCells(pack({ 7: [row] }), 7);
    return shareKind(cell, cell.flaggedAgoMs);
  };
  assert.equal(kind([inside, 40, 3, 0]), 'share-low');
  assert.equal(kind([inside, 40, 3, 2]), 'share-low');
  assert.equal(kind([inside, 40, 3, 3]), 'share-earlier');
  assert.equal(kind([inside, 40, 3]), 'share-normal');
});

test('an hour with no rows, a bad hour or a pack of another grid gives no cells', () => {
  const good = pack({ 7: [[inside, 12, 6]] });
  assert.deepEqual(replayCells(good, 8), []);
  for (const bad of [-1, 24, 7.5]) assert.deepEqual(replayCells(good, bad), []);
  assert.deepEqual(replayCells(null, 7), []);
  assert.deepEqual(replayCells({}, 7), []);
  assert.deepEqual(replayCells({ ...good, format: 'gnss-replay-pack/1' }, 7), []);
  // Rows point into the region's hex list: another list would misplace them.
  assert.deepEqual(replayCells({ ...good, cells: ids.length - 1 }, 7), []);
});

test('malformed rows are skipped, rows are not mutated', () => {
  const rows = [
    [ids.length, 9, 9],
    [inside, -2, 1],
    [inside, 'x', 0],
    [inside, 6, 7],
    [inside, 8, 4],
  ];
  const copy = JSON.stringify(rows);
  const cells = replayCells(pack({ 7: rows }), 7);
  assert.equal(cells.length, 1);
  assert.equal(cells[0].aircraft, 8);
  assert.equal(JSON.stringify(rows), copy);
});

test('hourShares counts drawn hexes and those flagged in the last 3 hours', () => {
  const shares = hourShares(
    pack({
      7: [
        [0, 12, 6, 0],
        [1, 10, 2, 5],
      ],
    }),
  );
  assert.equal(shares.length, REPLAY_HOURS);
  assert.deepEqual(shares[7], {
    hour: 7,
    observed: 2,
    recent: 1,
    aircraft: 22,
    shareRecent: 0.5,
  });
  assert.equal(shares[8].observed, 0);
  assert.equal(shares[8].shareRecent, null); // nothing observed is not 0%
});

test('dayShare pools hex-hours; null when nothing was observed', () => {
  const summary = dayShare(
    pack({ 7: many(2, 12, 6, 0), 9: [[0, 20, 0]] }),
  );
  assert.deepEqual(summary, { observed: 3, recent: 2, shareRecent: 2 / 3 });
  assert.equal(dayShare(pack({ 7: [] })).shareRecent, null);
  assert.equal(dayShare(null).shareRecent, null);
});

test('replayLabel names the UTC date and hour', () => {
  const text = replayLabel('2025-06-13', 7);
  assert.match(text, /13 Jun 2025/);
  assert.match(text, /07:00 UTC/);
  assert.equal(replayLabel('nonsense', 7), null);
  assert.equal(replayLabel('2025-06-13', 30), null);
});

test('startHour is the hour that added the most data, earliest on a tie, 12 when none', () => {
  // Counts run from the start of the day, so they only grow.
  assert.equal(startHour(pack({ 3: many(2, 8, 0), 9: many(5, 8, 0), 14: many(5, 8, 0) })), 9);
  assert.equal(startHour(pack({ 3: many(2, 8, 0), 9: many(2, 9, 0) })), 3);
  assert.equal(startHour(pack({ 3: [] })), 12);
  assert.equal(startHour(null), 12);
});

test('the strip greys hours with fewer than 10 observed hexes and shades the rest by share', () => {
  assert.equal(REPLAY_STRIP_MIN_OBSERVED, 10);
  const track = stripTrack(
    hourShares(
      pack({
        5: many(12, 20, 0), // 12 observed, none flagged
        6: many(12, 20, 10, 0), // 12 observed, all flagged
        7: many(3, 20, 10, 0), // 3 observed: too few
      }),
    ),
  );
  assert.match(track, /^linear-gradient\(to right,/);
  // One colour stop per hour, plus the gradient direction.
  assert.equal((track.match(/rgba\(/g) || []).length, REPLAY_HOURS);
  const stops = track.match(/rgba\([^)]*\)/g);
  assert.notEqual(stops[5], stops[6], 'a quiet hour and a busy hour differ');
  assert.equal(stops[7], stops[0], 'a thin hour looks like an empty hour (grey)');
  assert.equal(stops[7], stops[8]);
});