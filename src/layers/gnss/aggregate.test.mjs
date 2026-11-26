import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  AGGREGATE_FORMAT,
  aggregateCellDay,
  baselineByCell,
  buildDayAggregate,
  clustersToCells,
  mergeDayAggregate,
  referenceDays,
  summarizeClusters,
} from './aggregate.js';

const obs = (icao, cell, degraded = 0, extra = {}) => ({ icao, cell, degraded, ...extra });
const many = (cell, total, bad) =>
  Array.from({ length: total }, (_, i) => obs(`${cell}-${i}`, cell, i < bad ? 1 : 0));

test('aggregateCellDay: counts distinct aircraft; one degraded report makes the aircraft degraded', () => {
  const rows = [obs('a', 'c1', 0), obs('a', 'c1', 1), obs('a', 'c1', 0), obs('b', 'c1', 0)];
  const [c] = aggregateCellDay(rows);
  assert.equal(c.cell, 'c1');
  assert.equal(c.aircraft, 2);
  assert.equal(c.degraded, 1);
});

test('aggregateCellDay: percent uses the one-aircraft discount and is null under 10 aircraft', () => {
  const out = aggregateCellDay([...many('big', 20, 5), ...many('small', 9, 9)]);
  const big = out.find((c) => c.cell === 'big');
  const small = out.find((c) => c.cell === 'small');
  assert.equal(big.percent, 20); // 100 * (5 - 1) / 20
  assert.equal(small.percent, null); // thin: never clear, never a number
  assert.equal(small.aircraft, 9);
});

test('aggregateCellDay: an aircraft in two cells counts in both; output is sorted by cell', () => {
  const out = aggregateCellDay([obs('a', 'z'), obs('a', 'b')]);
  assert.deepEqual(out.map((c) => c.cell), ['b', 'z']);
});

test('aggregateCellDay: derives the cell from lat/lon when the row has none', () => {
  const [c] = aggregateCellDay([{ icao: 'a', lat: 32.0, lon: 34.8, degraded: 0 }]);
  assert.match(c.cell, /^[0-9a-f]{15}$/);
});

const fixedRows = (n, lat, lon, hours = [1]) =>
  Array.from({ length: n }, (_, i) => ({
    icao: `f${i}`, hour: hours[i % hours.length], lat, lon, altFt: 2000 + i * 3000,
  }));

test('summarizeClusters: needs 5 aircraft; reports position, aircraft and hours, no icao', () => {
  const none = summarizeClusters(fixedRows(4, 33.82, 35.49), []);
  assert.equal(none.maxAircraft, 0);
  assert.deepEqual(none.fixedPoints, []);
  const out = summarizeClusters(fixedRows(6, 33.82, 35.49, [1, 2]), []);
  assert.deepEqual(out.fixedPoints, [
    { lat: 33.82, lon: 35.49, aircraft: 6, hours: 2, altSpreadFt: 15000 },
  ]);
  assert.equal(out.maxAircraft, 6);
  assert.equal(out.hours, 2);
  assert.ok(!JSON.stringify(out).includes('f0'));
});

test('summarizeClusters: attractors from jumps, top cluster is the larger of the two kinds', () => {
  const jumps = Array.from({ length: 7 }, (_, i) => ({
    icao: `j${i}`, t: 3600 * (i < 4 ? 8 : 9), toLat: 33.82, toLon: 35.49,
  }));
  const out = summarizeClusters(fixedRows(5, 31.0, 34.0), jumps);
  assert.deepEqual(out.attractors, [{ lat: 33.82, lon: 35.49, aircraft: 7, hours: 2 }]);
  assert.equal(out.maxAircraft, 7);
  assert.equal(out.hours, 2);
});

test('buildDayAggregate: format, day, cells and clusters; carries no aircraft ids', () => {
  const agg = buildDayAggregate('2023-10-16', { rows: [...many('c1', 12, 6)], jumps: [] });
  assert.equal(agg.format, AGGREGATE_FORMAT);
  assert.equal(agg.day, '2023-10-16');
  assert.equal(agg.cells[0].aircraft, 12);
  assert.equal(agg.clusters.maxAircraft, 0);
  assert.ok(!JSON.stringify(agg).includes('c1-0'));
});

test('buildDayAggregate: refuses a day that is not YYYY-MM-DD', () => {
  assert.throws(() => buildDayAggregate('16/10/2023', { rows: [], jumps: [] }), /day/);
});

const day = (d, percent) => ({
  format: AGGREGATE_FORMAT,
  day: d,
  cells: [{ cell: 'c1', aircraft: 30, degraded: 1, percent }],
  clusters: { maxAircraft: 0, hours: 0, fixedPoints: [], attractors: [] },
});

test('mergeDayAggregate: replaces the same day, keeps order, prunes to keepDays', () => {
  let h = [];
  h = mergeDayAggregate(h, day('2024-01-02', 5));
  h = mergeDayAggregate(h, day('2024-01-01', 6));
  h = mergeDayAggregate(h, day('2024-01-02', 7));
  assert.deepEqual(h.map((d) => d.day), ['2024-01-01', '2024-01-02']);
  assert.equal(h[1].cells[0].percent, 7);
  const pruned = mergeDayAggregate(h, day('2024-01-03', 1), { keepDays: 2 });
  assert.deepEqual(pruned.map((d) => d.day), ['2024-01-02', '2024-01-03']);
});

test('mergeDayAggregate: does not mutate its input', () => {
  const h = [day('2024-01-01', 1)];
  mergeDayAggregate(h, day('2024-01-02', 2));
  assert.equal(h.length, 1);
});

test('referenceDays: only days strictly before, inside the window, minus excluded', () => {
  const h = ['2024-01-01', '2024-01-10', '2024-01-20', '2024-01-25'].map((d) => day(d, 1));
  const out = referenceDays(h, { before: '2024-01-25', windowDays: 10 });
  assert.deepEqual(out.map((d) => d.day), ['2024-01-20']);
  const all = referenceDays(h, { before: '2024-01-25', windowDays: 60, exclude: ['2024-01-10'] });
  assert.deepEqual(all.map((d) => d.day), ['2024-01-01', '2024-01-20']);
});

test('referenceDays: no window means every earlier day (fixed reference set)', () => {
  const h = ['2024-01-01', '2024-01-02'].map((d) => day(d, 1));
  assert.equal(referenceDays(h, { before: '2024-02-01' }).length, 2);
});

test('baselineByCell: per cell percents, thin cell-days left out (null is not zero)', () => {
  const days = [day('2024-01-01', 4), day('2024-01-02', null), day('2024-01-03', 8)];
  const m = baselineByCell(days);
  assert.deepEqual(m.get('c1'), [4, 8]);
});

test('clustersToCells: puts each cluster in its H3 cell and keeps the largest per cell', () => {
  const out = clustersToCells({
    fixedPoints: [{ lat: 33.82, lon: 35.49, aircraft: 6, hours: 1, altSpreadFt: 9000 }],
    attractors: [{ lat: 33.82, lon: 35.49, aircraft: 9, hours: 2 }, { lat: 29.5, lon: 34.9, aircraft: 5, hours: 1 }],
  });
  assert.equal(out.length, 2);
  const beirut = out.find((c) => c.aircraft === 9);
  assert.equal(beirut.kind, 'attractor');
  assert.equal(beirut.hours, 2);
  assert.match(beirut.cell, /^[0-9a-f]{15}$/);
});
