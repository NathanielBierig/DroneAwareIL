import assert from 'node:assert/strict';
import test from 'node:test';
import { gnssCellKey } from '../../src/layers/gnss/records.js';
import { createGnssWindowStore } from './gnssWindowStore.js';

const MIN = 60_000;
const HOUR = 60 * MIN;
// Near Tel Aviv; all rows below land in one H3 cell.
const at = (hex, degraded = false) => ({
  hex,
  lat: 32.0,
  lon: 34.8,
  degraded,
});

// Starts exactly on an hour, so advancing never crosses a bucket by surprise.
function clocked() {
  let t = 1_000_000_800_000;
  return {
    now: () => t,
    advance: (ms) => (t += ms),
  };
}

const fresh = (clock) => createGnssWindowStore({ now: clock.now, salt: 's' });

test('aircraft seen in several snapshots of one hour count once per cell', () => {
  const clock = clocked();
  const store = fresh(clock);
  store.add([at('aaaaaa'), at('bbbbbb')], clock.now());
  clock.advance(10 * MIN);
  store.add([at('aaaaaa'), at('cccccc')], clock.now());
  const { cells } = store.view();
  assert.equal(cells.length, 1);
  assert.equal(cells[0].aircraft, 3);
});

test('an aircraft that stays across two hours counts once in each', () => {
  const clock = clocked();
  const store = fresh(clock);
  store.add([at('aaaaaa')], clock.now());
  clock.advance(HOUR);
  store.add([at('aaaaaa')], clock.now());
  assert.equal(store.view().cells[0].aircraft, 2);
});

test('history lasts 24 hours, then the old hour is pruned', () => {
  const clock = clocked();
  const store = fresh(clock);
  store.add([at('aaaaaa')], clock.now());
  clock.advance(23 * HOUR + 59 * MIN);
  assert.equal(store.view().cells[0].aircraft, 1);
  clock.advance(MIN + 1);
  assert.equal(store.view().cells.length, 0);
  assert.equal(store.size(), 0);
});

test('one degraded aircraft is not a flag; a medium or high hour is', () => {
  const clock = clocked();
  const store = fresh(clock);
  const clean = (n, tag) =>
    Array.from({ length: n }, (_, i) => at(`${tag}${i}`));
  // 1 of 10 degraded: gpsjam discounts one aircraft, so this hour is low.
  store.add([at('bad0', true), ...clean(9, 'ok')], clock.now());
  let [cell] = store.view().cells;
  assert.equal(cell.degraded, 1);
  assert.equal(cell.flaggedAgoMs, null);
  // Next hour, 3 of 10 degraded: 20 %, high.
  clock.advance(HOUR);
  store.add(
    [at('bad1', true), at('bad2', true), at('bad3', true), ...clean(7, 'ok')],
    clock.now(),
  );
  [cell] = store.view().cells;
  assert.equal(cell.flaggedAgoMs, 0);
  assert.equal(cell.observedAgoMs, 0);
});

test('tells "no planes since" apart from "newer reports looked fine"', () => {
  const clock = clocked();
  const store = fresh(clock);
  store.add([at('bad1', true), at('bad2', true), at('ok1')], clock.now());
  clock.advance(2 * HOUR);
  // No planes since: last flagged and last observed are the same moment.
  let [cell] = store.view().cells;
  assert.equal(cell.flaggedAgoMs, 2 * HOUR);
  assert.equal(cell.observedAgoMs, 2 * HOUR);
  // A clean report arrives: observed is newer than flagged.
  store.add([at('ok2')], clock.now());
  clock.advance(5 * MIN);
  [cell] = store.view().cells;
  assert.equal(cell.flaggedAgoMs, 2 * HOUR + 5 * MIN);
  assert.equal(cell.observedAgoMs, 5 * MIN);
});

test('a snapshot older than the window, or too late for its hour, adds nothing', () => {
  const clock = clocked();
  const store = fresh(clock);
  store.add([at('aaaaaa')], clock.now() - 25 * HOUR);
  assert.equal(store.view().cells.length, 0);
  // Two hours late: that hour's dedupe keys are gone, so it cannot be counted.
  store.add([at('aaaaaa')], clock.now() - 2 * HOUR);
  assert.equal(store.view().cells.length, 0);
});

test('reports collecting until 24 hours have passed, then not', () => {
  const clock = clocked();
  const store = fresh(clock);
  assert.deepEqual(
    { filling: store.view().filling, filledMs: store.view().filledMs },
    { filling: true, filledMs: 0 },
  );
  store.add([at('aaaaaa')], clock.now());
  clock.advance(45 * MIN);
  assert.equal(store.view().filling, true);
  assert.equal(store.view().filledMs, 45 * MIN);
  clock.advance(24 * HOUR);
  assert.equal(store.view().filling, false);
  assert.equal(store.view().filledMs, 24 * HOUR);
  assert.equal(store.view().windowMs, 24 * HOUR);
});

test('no aircraft identifier or exact report time is returned', () => {
  const clock = clocked();
  const store = fresh(clock);
  store.add([at('abc123', true)], clock.now());
  const out = JSON.stringify(store.view());
  assert.ok(!out.includes('abc123'));
  assert.ok(!out.includes(String(clock.now())));
  assert.deepEqual(Object.keys(store.view().cells[0]).sort(), [
    'aircraft',
    'degraded',
    'flaggedAgoMs',
    'id',
    'observedAgoMs',
  ]);
});

test('a busy full day is kept whole, with no size limit cutting it short', () => {
  const clock = clocked();
  const store = fresh(clock);
  // Hour 0 only: a cell no later traffic touches.
  const first = { lat: 29.3, lon: 32.3 };
  const firstCell = gnssCellKey(first.lat, first.lon);
  // A snapshot every 30 minutes, 800 aircraft each, spread over the region.
  const grid = [];
  for (let lat = 29.8; lat < 35.5; lat += 0.25)
    for (let lon = 32.8; lon < 37.5; lon += 0.25) grid.push({ lat, lon });
  let rows = 0;
  for (let step = 0; step < 24 * 2; step += 1) {
    const hour = Math.floor(step / 2);
    const snapshot = Array.from({ length: 800 }, (_, i) => ({
      hex: `h${hour}-${(i + step * 37) % 1600}`,
      ...(hour === 0 && i < 5 ? first : grid[i % grid.length]),
      degraded: i % 40 === 0,
    }));
    rows += snapshot.length;
    store.add(snapshot, clock.now());
    clock.advance(30 * MIN);
  }
  clock.advance(-30 * MIN); // 23.5 hours after the first snapshot
  const view = store.view();
  const cells = view.cells.length;
  console.log(
    `full day: ${rows} rows in, ${cells} cells, ${store.size()} hourly tallies held`,
  );
  assert.ok(view.cells.some((cell) => cell.id === firstCell));
  assert.ok(store.size() <= cells * 24);
});
