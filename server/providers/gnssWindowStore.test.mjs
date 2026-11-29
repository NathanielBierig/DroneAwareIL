import assert from 'node:assert/strict';
import test from 'node:test';
import { createGnssWindowStore } from './gnssWindowStore.js';

const MIN = 60_000;
// Near Tel Aviv; all rows below land in one H3 cell.
const at = (hex, degraded = false) => ({
  hex,
  lat: 32.0,
  lon: 34.8,
  degraded,
});

function clocked() {
  let t = 1_000_000_000_000;
  return {
    now: () => t,
    advance: (ms) => (t += ms),
  };
}

test('aircraft seen in several snapshots count once per cell', () => {
  const clock = clocked();
  const store = createGnssWindowStore({ now: clock.now, salt: 's' });
  store.add([at('aaaaaa'), at('bbbbbb')], clock.now());
  clock.advance(10 * MIN);
  store.add([at('aaaaaa'), at('cccccc')], clock.now());
  const { cells } = store.view();
  assert.equal(cells.length, 1);
  assert.equal(cells[0].aircraft, 3);
});

test('evidence stays for 2 hours, then leaves; the 30 minute window is gone', () => {
  const clock = clocked();
  const store = createGnssWindowStore({ now: clock.now, salt: 's' });
  store.add([at('aaaaaa')], clock.now());
  clock.advance(90 * MIN);
  assert.equal(store.view().cells[0].aircraft, 1);
  clock.advance(31 * MIN);
  assert.equal(store.view().cells.length, 0);
});

test('a degraded report keeps the aircraft degraded for a full window', () => {
  const clock = clocked();
  const store = createGnssWindowStore({ now: clock.now, salt: 's' });
  store.add([at('aaaaaa', true)], clock.now());
  clock.advance(60 * MIN);
  store.add([at('aaaaaa', false)], clock.now());
  assert.equal(store.view().cells[0].degraded, 1);
  clock.advance(61 * MIN);
  store.add([at('aaaaaa', false)], clock.now());
  assert.equal(store.view().cells[0].degraded, 0);
});

test('a snapshot observed before the window adds nothing', () => {
  const clock = clocked();
  const store = createGnssWindowStore({ now: clock.now, salt: 's' });
  store.add([at('aaaaaa')], clock.now() - 3 * 60 * MIN);
  assert.equal(store.view().cells.length, 0);
});

test('reports filling until one full window has passed, then not', () => {
  const clock = clocked();
  const store = createGnssWindowStore({ now: clock.now, salt: 's' });
  assert.deepEqual(
    { filling: store.view().filling, filledMs: store.view().filledMs },
    { filling: true, filledMs: 0 },
  );
  store.add([at('aaaaaa')], clock.now());
  clock.advance(45 * MIN);
  assert.equal(store.view().filling, true);
  assert.equal(store.view().filledMs, 45 * MIN);
  clock.advance(80 * MIN);
  assert.equal(store.view().filling, false);
  assert.equal(store.view().filledMs, 120 * MIN);
});

test('no aircraft identifier is stored or returned', () => {
  const clock = clocked();
  const store = createGnssWindowStore({ now: clock.now, salt: 's' });
  store.add([at('abc123')], clock.now());
  const out = JSON.stringify(store.view());
  assert.ok(!out.includes('abc123'));
  assert.deepEqual(Object.keys(store.view().cells[0]).sort(), [
    'aircraft',
    'degraded',
    'id',
  ]);
});

test('the store is bounded, oldest sightings dropped first', () => {
  const clock = clocked();
  const store = createGnssWindowStore({
    now: clock.now,
    salt: 's',
    maxEntries: 3,
  });
  for (const hex of ['aaaaaa', 'bbbbbb', 'cccccc', 'dddddd']) {
    store.add([at(hex)], clock.now());
    clock.advance(1000);
  }
  assert.equal(store.size(), 3);
});
