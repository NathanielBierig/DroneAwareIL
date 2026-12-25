// Hard rule: no military aircraft on the map. The server takes them out of
// /api/flights and states so in the answer; the browser is never told which
// they were. The real source, the real filter and the real server body run
// here: without that statement nothing may be drawn.
import assert from 'node:assert/strict';
import test from 'node:test';
import { civilSnapshot } from '../../../server/providers/aircraft/militaryFilter.js';
import { createFlightSource } from '../../sources/live/standalone.js';
import { createCivilRegionPolicy } from './regionFilter.js';

const row = (hex, extra = {}) => ({
  hex,
  lat: 32,
  lon: 34.9,
  alt_baro: 3000,
  seen_pos: 1,
  ...extra,
});
const body = () =>
  civilSnapshot(
    { now: Date.now(), ac: [row('738abc'), row('AE0001', { dbFlags: 1 })] },
    Date.now(),
  );

/** The aircraft the map may draw from this answer. */
async function shown(payload) {
  const { acceptSnapshot, acceptObservation } = createCivilRegionPolicy();
  const snapshot = await createFlightSource({
    fetchImpl: async () => Response.json(payload),
  }).getSnapshot();
  const ids = snapshot.records
    .filter((record) => acceptObservation(record, snapshot))
    .map((record) => record.id);
  assert.equal(acceptSnapshot(snapshot), ids.length > 0);
  return ids;
}

test('filtered: the civil aircraft shows, the military one never reaches the browser', async () => {
  const payload = body();
  assert.equal(/ae0001/i.test(JSON.stringify(payload)), false);
  assert.deepEqual(await shown(payload), ['738abc']);
});

test('no statement, or one that does not hold for this snapshot: nothing shows', async () => {
  const good = body();
  const { time } = good;
  for (const civilOnly of [
    undefined,
    null,
    true,
    {},
    { applied: true },
    { readTime: time },
    { applied: false, readTime: time },
    { applied: 'true', readTime: time },
    { applied: true, readTime: String(time) },
    { applied: true, readTime: null },
    // A statement about another read says nothing about this one.
    { applied: true, readTime: time - 60 },
  ])
    assert.deepEqual(
      await shown({ ...good, civilOnly }),
      [],
      JSON.stringify(civilOnly),
    );
  // Nor does one on a snapshot that does not say when it was read.
  assert.deepEqual(await shown({ ...good, time: undefined }), []);
  assert.deepEqual(
    await shown({
      ...good,
      time: null,
      civilOnly: { applied: true, readTime: null },
    }),
    [],
  );
});

test('the statement is the same whether or not military aircraft were taken out', () => {
  const now = 1_900_000_000_000;
  const keys = (ac) => civilSnapshot({ now, ac }, now);
  assert.deepEqual(
    keys([row('738abc'), row('ae0009', { dbFlags: 1 })]),
    keys([row('738abc')]),
  );
});
