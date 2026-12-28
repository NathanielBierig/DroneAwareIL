import assert from 'node:assert/strict';
import test from 'node:test';
import { dayNumber, readLinkView } from './linkView.js';
import { decodeShareView, encodeShareView } from './viewCodec.js';

const camera = { lat: 32.2205, lon: 35.2568, alt: 40000 };
const read = (extra) =>
  readLinkView(decodeShareView(encodeShareView({ ...camera, ...extra })).state);
const NABLUS = { spotLat: 32.2205, spotLon: 35.2568 };
const DAY = { replayDay: dayNumber('2023-10-16'), replayHour: 11 };

test('a link carries the spot and the recorded day with its hour', () => {
  assert.deepEqual(read({ ...NABLUS, ...DAY }), {
    spot: { lat: 32.2205, lon: 35.2568 },
    replay: { day: '2023-10-16', hour: 11 },
  });
  assert.deepEqual(read(NABLUS).replay, null);
  assert.deepEqual(read({ ...DAY, replayHour: 0 }), {
    spot: null,
    replay: { day: '2023-10-16', hour: 0 },
  });
});

test('a link with neither, as every old one, asks for nothing', () => {
  assert.equal(read({}), null);
});

test('one unusable value drops the spot and the day together', () => {
  for (const extra of [
    { ...DAY, spotLat: 99, spotLon: 35 },
    { ...DAY, spotLat: 48.85, spotLon: 2.29 },
    // Not wrapped round into the region.
    { ...DAY, spotLat: 32.2, spotLon: 395.2 },
    { ...DAY, spotLat: 32.2 },
    { ...NABLUS, replayDay: DAY.replayDay, replayHour: 24 },
    { ...NABLUS, replayDay: DAY.replayDay },
    { ...NABLUS, replayHour: 3 },
    { ...NABLUS, replayDay: 1e12, replayHour: 3 },
  ])
    assert.deepEqual(read(extra), { bad: true }, JSON.stringify(extra));
});

test('only a real calendar day has a number', () => {
  assert.equal(dayNumber('2023-02-30'), null);
  assert.equal(dayNumber('live'), null);
  assert.equal(dayNumber(undefined), null);
});
