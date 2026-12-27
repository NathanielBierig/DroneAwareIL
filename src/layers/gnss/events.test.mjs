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

test('a recorded day reads as a UTC range, area first', () => {
  const list = createEventsList({ places }).list({
    pack: packOf({ 20: 18, 21: 30 }),
    local: false,
  });
  assert.equal(list.placement, 'top');
  assert.match(list.heading, /^Events on this day/);
  assert.equal(list.items.length, 1);
  assert.equal(list.items[0].lead, '20:00 to 22:00 UTC');
  assert.match(list.items[0].text, /^near Tel Aviv · 30 areas · peak \d+% of areas flagged$/);
  assert.deepEqual(list.items[0].params, { gnssEvent: '20-21' });
});

test('an empty recorded day is not called clear', () => {
  const list = createEventsList({}).list({ pack: packOf({ 3: 0 }), local: true });
  assert.match(list.items.at(-1).text, /^No widespread event found in the hours checked \(1 of 24\).*not the same as clear\.$/);
});

/** A live pack: hours 0 to 23 back from now, with Israel clock hours. */
const live = (flagged, nowMs) => {
  const start = nowMs - 23.5 * 3_600_000;
  return {
    ...packOf(flagged),
    hourStarts: Array.from({ length: 24 }, (_, i) => start + i * 3_600_000),
    clockHours: Array.from({ length: 24 }, (_, i) => (i + 10) % 24),
  };
};

test('the live list covers the last 24 h in Israel time and says when an event is striped', async () => {
  let t = 1_000_000_000_000;
  let calls = 0;
  let fail = false;
  const events = createEventsList({
    places,
    now: () => t,
    loadLast24: async () => {
      calls += 1;
      if (fail) throw new Error('down');
      return live({ 7: 18, 8: 30 }, t);
    },
  });
  assert.equal(events.list(null), null);
  await events.refresh();
  await events.refresh();
  assert.equal(calls, 1, 'asked at most every five minutes');
  const list = events.list(null);
  assert.match(list.heading, /^Last 24 h/);
  // Hours 7 and 8 are 17:00 and 18:00 Israel time.
  assert.equal(list.items[0].lead, '17:00 to 19:00');
  assert.equal(list.items.length, 1);
  events.select(list.events[0].id);
  const picked = events.list(null).items;
  assert.equal(picked[0].active, true);
  assert.match(picked[1].text, /striped \("Indicators earlier in 24 h"\)/);
  fail = true;
  t += 5 * 60_000;
  await events.refresh();
  assert.equal(events.list(null), null, 'no answer is not "no events"');
});

test('a recent live event gets no striped note, and an empty 24 h is not a clearance', async () => {
  const t = 1_000_000_000_000;
  const events = createEventsList({ now: () => t, loadLast24: async () => live({ 22: 18, 23: 30 }, t) });
  await events.refresh();
  events.select(events.list(null).events[0].id);
  assert.equal(events.list(null).items.length, 1);
  const empty = createEventsList({ now: () => t, loadLast24: async () => live({ 3: 0 }, t) });
  await empty.refresh();
  assert.match(empty.list(null).items.at(-1).text, /hours checked \(1 of 24\).*Not a clearance\.$/);
});

/** Every hour recorded: quiet unless `flagged` says otherwise. */
const fullDay = (flagged = {}) => ({
  ...Object.fromEntries(Array.from({ length: 24 }, (_, hour) => [hour, 0])),
  ...flagged,
});

const emptyLine = async (pack) => {
  const events = createEventsList({ now: () => 1e12, loadLast24: async () => pack });
  await events.refresh();
  return events.list(null).items.at(-1).text;
};

test('a large flagged patch under the 25% share does not contradict the empty line (issue 97)', async () => {
  const pack = packOf(fullDay({ 23: 26 }), { quiet: 91 });
  // 26 touching hexes pass the size rule; 26 of 114 observed fails the share.
  assert.equal(findEvents(pack).length, 0);
  assert.equal(
    await emptyLine(pack),
    'No widespread event in the last 24 h. The map may still show flagged hexes. Not a clearance.',
  );
});

test('the empty line claims only the hours that had data: none, some, all (issue 107)', async () => {
  assert.equal(
    await emptyLine(packOf({})),
    'Not enough aircraft to say anything here. Not the same as clear.',
  );
  assert.equal(
    await emptyLine(packOf({ 22: 0, 23: 0 })),
    'No widespread event found in the hours checked (2 of 24). The map may still show flagged hexes. Not a clearance.',
  );
  assert.match(await emptyLine(packOf(fullDay())), /in the last 24 h\./);
  assert.match(
    createEventsList({}).list({ pack: packOf(fullDay()), local: true }).items.at(-1).text,
    /^No widespread event found on this day\./,
  );
});

test('an hour that itself saw very little is not counted as checked (issue 107)', async () => {
  // Fifty hexes in the first hour, then one more aircraft in one hex each hour.
  const busy = blob(50);
  const hours = {};
  for (let hour = 0; hour < 24; hour += 1)
    hours[hour] = busy.map((i, n) => [i, n ? 6 : 6 + hour, 0]);
  assert.equal(
    await emptyLine({ ...replayPackGrid(), hours }),
    'No widespread event found in the hours checked (1 of 24). The map may still show flagged hexes. Not a clearance.',
  );
});
