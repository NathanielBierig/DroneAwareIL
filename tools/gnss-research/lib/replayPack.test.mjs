import assert from 'node:assert/strict';
import test from 'node:test';
import { GNSS_CLASSIFIER, GNSS_H3_RESOLUTION } from '../../../src/layers/gnss/records.js';
import {
  MIN_PUBLISHED_AIRCRAFT,
  REPLAY_PACK_FORMAT,
  buildReplayPack,
} from './replayPack.mjs';

const CELL_A = '842db05ffffffff';
const CELL_B = '843e631ffffffff';
const meta = { day: '2025-06-13', region: 'israel' };
const row = (icao, hour, cell, degraded = 0) => ({ icao, hour, cell, degraded });
// n distinct aircraft in a cell-hour, the first `bad` of them degraded
const crowd = (n, bad, hour = 7, cell = CELL_A, prefix = 'ac') =>
  Array.from({ length: n }, (_, i) => row(`${prefix}${i}`, hour, cell, i < bad ? 1 : 0));

test('the pack names its format, day, region, grid, rule, licence and the 5-aircraft floor', () => {
  const pack = buildReplayPack(crowd(6, 0), meta);
  assert.equal(pack.format, REPLAY_PACK_FORMAT);
  assert.equal(pack.day, '2025-06-13');
  assert.equal(pack.region, 'israel');
  assert.equal(pack.h3Resolution, GNSS_H3_RESOLUTION);
  assert.equal(pack.classifier, GNSS_CLASSIFIER.id);
  assert.equal(pack.minAircraft, MIN_PUBLISHED_AIRCRAFT);
  assert.equal(MIN_PUBLISHED_AIRCRAFT, 5);
  assert.match(pack.licence, /ODbL/);
  assert.match(pack.source, /adsb\.lol/);
  assert.match(pack.limits, /history, not live/i);
});

test('aircraft are counted once per hour and cell, however many reports they sent', () => {
  const rows = [...crowd(6, 0), row('ac0', 7, CELL_A), row('ac0', 7, CELL_A), row('ac1', 7, CELL_A)];
  const [entry] = buildReplayPack(rows, meta).hours['7'];
  assert.equal(entry[0], CELL_A);
  assert.equal(entry[1], 6, 'six distinct aircraft');
});

test('a degraded aircraft is one aircraft, even with several degraded reports or mixed reports', () => {
  const rows = [
    ...crowd(6, 0),
    row('ac0', 7, CELL_A, 1), row('ac0', 7, CELL_A, 1), row('ac0', 7, CELL_A, 1), // 3 degraded reports, 1 aircraft
    row('ac1', 7, CELL_A, 1), row('ac1', 7, CELL_A, 0), // mixed: still degraded once
  ];
  const [entry] = buildReplayPack(rows, meta).hours['7'];
  assert.equal(entry[1], 6);
  assert.equal(entry[2], 2, 'ac0 and ac1');
});

test('a cell-hour under the floor is published with no degraded count at all', () => {
  const pack = buildReplayPack([...crowd(4, 3, 7, CELL_A), ...crowd(5, 2, 7, CELL_B, 'zz')], meta);
  const byCell = Object.fromEntries(pack.hours['7'].map((e) => [e[0], e]));
  assert.deepEqual(byCell[CELL_A], [CELL_A, 4], 'sparse: aircraft count only');
  assert.equal(byCell[CELL_B].length, 3, 'at the floor: aircraft and degraded');
});

test('no aircraft identifier appears anywhere in the pack', () => {
  const rows = [row('abc123', 3, CELL_A), row('def456', 3, CELL_A, 1), ...crowd(6, 1, 4)];
  const text = JSON.stringify(buildReplayPack(rows, meta));
  assert.doesNotMatch(text, /abc123|def456|\bac0\b/);
});

test('the same rows in any order give byte-identical output; cells and hours are sorted', () => {
  const rows = [...crowd(6, 1, 9, CELL_B, 'q'), ...crowd(7, 2, 7, CELL_A), ...crowd(5, 0, 7, CELL_B, 'r')];
  const a = JSON.stringify(buildReplayPack(rows, meta));
  const b = JSON.stringify(buildReplayPack([...rows].reverse(), meta));
  assert.equal(a, b);
  const pack = JSON.parse(a);
  assert.deepEqual(Object.keys(pack.hours), ['7', '9']);
  assert.deepEqual(pack.hours['7'].map((e) => e[0]), [CELL_A, CELL_B].sort());
});

test('hours with no rows are left out, not written as empty', () => {
  const pack = buildReplayPack(crowd(6, 0, 12), meta);
  assert.deepEqual(Object.keys(pack.hours), ['12']);
});

test('bad input fails loudly: an hour outside 0 to 23, a missing cell or icao', () => {
  assert.throws(() => buildReplayPack([row('a', 24, CELL_A)], meta), /hour/);
  assert.throws(() => buildReplayPack([row('a', -1, CELL_A)], meta), /hour/);
  assert.throws(() => buildReplayPack([row('a', 3, '')], meta), /cell/);
  assert.throws(() => buildReplayPack([row('', 3, CELL_A)], meta), /icao/);
  assert.throws(() => buildReplayPack([], { region: 'israel' }), /day/);
});

test('an injected exclusion drops matching aircraft before counting', () => {
  const pack = buildReplayPack(crowd(7, 0), meta, { exclude: (icao) => icao === 'ac0' || icao === 'ac1' });
  assert.equal(pack.hours['7'][0][1], 5);
  assert.equal(pack.excluded, 2);
});
