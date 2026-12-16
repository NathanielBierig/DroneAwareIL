import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import { gridDisk, latLngToCell } from 'h3-js';
import { findEvents } from './events.js';
import { createEventsList } from './eventsList.js';
import { replayPackGrid, smallReplayCellIds } from './replay.js';

const ids = smallReplayCellIds();
const places = [{ name: 'Tel Aviv', nameHe: 'תל אביב', lat: 32.08, lon: 34.78 }];
/** `n` touching hexes around a spot, as region indices. */
const blob = (n, lat = 32.1, lon = 34.9) =>
  gridDisk(latLngToCell(lat, lon, 5), 5)
    .map((id) => ids.indexOf(id))
    .filter((i) => i >= 0)
    .slice(0, n);
/**
 * A pack where `flagged[hour]` hexes are flagged in that hour and `quiet` more
 * report without a flag. Counts run from the start of the day, as packs do.
 */
function packOf(flagged, { quiet = 20, spots = {} } = {}) {
  const sums = new Map();
  const last = new Map();
  const hours = {};
  for (let hour = 0; hour < 24; hour += 1) {
    if (!(hour in flagged)) continue;
    const hot = blob(flagged[hour], ...(spots[hour] ?? []));
    const calm = blob(91, 30, 35).slice(0, quiet);
    const add = (i, aircraft, degraded) => {
      const [a, d] = sums.get(i) ?? [0, 0];
      sums.set(i, [a + aircraft, d + degraded]);
    };
    for (const i of calm) add(i, 6, 0);
    for (const i of hot) {
      add(i, 6, 4);
      last.set(i, hour);
    }
    hours[hour] = [...sums].map(([i, [a, d]]) => [
      i,
      a,
      d,
      ...(last.has(i) ? [hour - last.get(i)] : []),
    ]);
  }
  return { ...replayPackGrid(), hours };
}

test('neighbouring busy hours make one event with its place and peak hour', () => {
  const events = findEvents(packOf({ 20: 18, 21: 40, 22: 16 }), { places });
  assert.equal(events.length, 1);
  const [event] = events;
  assert.deepEqual(
    [event.startHour, event.endHour, event.peakHour, event.hours, event.hexes],
    [20, 22, 21, 3, 40],
  );
  assert.equal(event.place.name, 'Tel Aviv');
  assert.ok(event.placeKm < 40);
  assert.ok(event.peakShare > 0 && event.peakShare <= 1);
});

test('one quiet hour stays inside an event, two split it', () => {
  assert.equal(findEvents(packOf({ 1: 30, 2: 0, 3: 30 })).length, 1);
  assert.equal(findEvents(packOf({ 1: 30, 2: 0, 3: 0, 4: 30 })).length, 2);
});

test('hours far apart in space are separate events', () => {
  const pack = packOf({ 1: 30, 2: 30 }, { spots: { 2: [29.8, 34.9] } });
  assert.equal(findEvents(pack).length, 2);
});

test('small patches, a low share and empty or foreign packs give no event', () => {
  assert.deepEqual(findEvents(packOf({ 5: 5 })), []);
  assert.deepEqual(findEvents(packOf({ 5: 25 }, { quiet: 90, spots: {} })).length, 0);
  assert.deepEqual(findEvents({ ...replayPackGrid(), hours: {} }), []);
  assert.deepEqual(findEvents({ ...packOf({ 5: 30 }), format: 'other' }), []);
  assert.deepEqual(findEvents(null), []);
});

// The counts on the recorded days, locked so a threshold change shows up.
// These are interference indicators, not ground truth.
test('the recorded days give these events', () => {
  const summary = (day) =>
    findEvents(
      JSON.parse(
        fs.readFileSync(new URL(`../../data/gnss-replay/${day}.json`, import.meta.url)),
      ),
    ).map((e) => `${e.startHour}-${e.endHour} ${e.hexes}`);
  assert.deepEqual(summary('2023-10-16'), ['21-21 60', '4-4 26', '18-18 25']);
  assert.deepEqual(summary('2026-11-20'), []);
  assert.deepEqual(summary('2025-06-13'), ['5-11 78', '17-23 54', '13-14 51']);
  assert.deepEqual(summary('2023-09-18'), ['17-17 55', '5-5 34', '2-2 28']);
});

test('the list words each event and clicking carries its id', () => {
  const list = createEventsList({ places }).list({
    pack: packOf({ 21: 30 }),
    local: false,
  });
  assert.equal(list.placement, 'top');
  assert.match(list.heading, /^Events on this day/);
  assert.equal(list.items.length, 1);
  assert.equal(list.items[0].lead, 'Around 21:00 UTC');
  assert.equal(list.items[0].text, '30 hexes · near Tel Aviv · about 1 h');
  assert.deepEqual(list.items[0].params, { gnssEvent: '21-21' });
});

test('no events says it is not the same as clear', () => {
  const list = createEventsList({}).list({ pack: packOf({ 3: 0 }), local: true });
  assert.equal(list.items.at(-1).text, 'No events found. This is not the same as clear.');
});

test("today's pack is asked for at most every five minutes; a failure shows no list", async () => {
  let t = 0;
  let calls = 0;
  let fail = false;
  const events = createEventsList({
    now: () => t,
    loadToday: async () => {
      calls += 1;
      if (fail) throw new Error('down');
      return packOf({ 1: 30 });
    },
  });
  assert.equal(events.list(null), null);
  await events.refresh();
  await events.refresh();
  assert.equal(calls, 1);
  assert.equal(events.list(null).items[0].lead, 'Around 01:00');
  fail = true;
  t += 5 * 60_000;
  await events.refresh();
  assert.equal(events.list(null), null);
});
