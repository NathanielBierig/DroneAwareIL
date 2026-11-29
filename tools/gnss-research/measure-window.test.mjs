import assert from 'node:assert/strict';
import test from 'node:test';
import { measureWindow } from './measure-window.mjs';

const DAY = 1_700_000_000 - (1_700_000_000 % 86400);
const region = new Set(['cellA', 'cellB']);
const row = (icao, minute, cell, degraded = 0) => ({
  icao,
  t: DAY + minute * 60,
  cell,
  degraded,
});

// 6 aircraft in cellA, 5 of them degraded (100 * (5 - 1) / 6 = 67 percent: high).
// Spread across 2 hours: 3 aircraft in minute 230 to 240, 3 in minute 130 to 140.
const rows = [
  ...['a', 'b', 'c'].map((id, i) => row(id, 230 + i, 'cellA', 1)),
  ...['d', 'e', 'f'].map((id, i) => row(id, 130 + i, 'cellA', id === 'f' ? 0 : 1)),
  row('x', 235, 'outside', 1),
];

test('a short window sees only the 3 recent aircraft, so the cell is sparse, not coloured', () => {
  // The 04:00 snapshot (minute 240) with a 30 minute window.
  const r = measureWindow(rows, DAY, region, 30);
  assert.equal(r.snapshots, 22);
  assert.equal(r.snapshotsWithAnyObserved, 0, 'never 5 aircraft within 30 minutes');
  assert.equal(r.peakColoured, 0);
});

test('a 3 hour window pools all 6 aircraft: observed and high, and cells outside the region are ignored', () => {
  const r = measureWindow(rows, DAY, region, 180);
  assert.equal(r.peakColoured, 1, 'only cellA; "outside" is not a region cell');
  assert.ok(r.snapshotsWithAnyColour >= 1);
});
