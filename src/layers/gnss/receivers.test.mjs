import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createReceiverMarkers,
  receiverState,
  receiverWords,
  weakHoursText,
} from './receivers.js';

const day = (weak = {}) =>
  Array.from({ length: 24 }, (_, hour) => (hour in weak ? weak[hour] : 0));

test('no data is its own state, never "usual"', () => {
  assert.equal(receiverState(null), 'no-data');
  assert.equal(receiverState(Array(24).fill(null)), 'no-data');
  assert.equal(receiverState(day()), 'normal');
  assert.equal(receiverState(day({ 3: 12 })), 'weak');
  assert.equal(receiverState(day({ 3: 12 }), 4), 'normal');
  assert.equal(receiverState(day({ 3: null }), 3), 'no-data');
});

test('weak hours read as runs', () => {
  assert.equal(
    weakHoursText(day({ 5: 9, 6: 60, 7: 5, 23: 30 })),
    '05:00–08:00, 23:00–00:00',
  );
});

test('the card gives the date, and never calls anything clear or a cause', () => {
  const cards = [
    { id: 'RAMO', day: '2026-12-28', hours: day({ 1: 14, 17: 9 }) },
    { id: 'DRAG', day: '2026-12-28', hours: day() },
    { id: 'BSHM', day: null, hours: null },
  ].map((reading) => receiverWords(reading));
  assert.match(
    cards[0].details[0],
    /(28 Dec|Dec 28): weaker than usual in 2 of 24 hours \(01:00–02:00, 17:00–18:00 UTC\)/,
  );
  assert.match(cards[1].details[0], /Not a clearance/);
  assert.match(cards[2].details[0], /Not the same as clear/);
  for (const { title, details } of cards) {
    assert.match(details.at(-1), /Awareness only/);
    assert.doesNotMatch([title, ...details].join(' '), /jamm|spoof/i);
  }
});

test('a replay never shows live readings, nor the other way round', async () => {
  const live = { id: 'RAMO', day: '2026-12-28', hours: day({ 1: 14 }) };
  const markers = createReceiverMarkers({
    loadLive: async () => ({ receivers: [live] }),
    loadRecorded: async () => ({ '2023-10-16': { BSHM: day({ 2: 60 }) } }),
  });
  assert.deepEqual(markers.readings(), []);
  markers.setOn(true);
  await new Promise(setImmediate);
  assert.equal(markers.readings().find((r) => r.id === 'RAMO').day, live.day);
  await markers.setReplay({ day: '2023-10-16', hour: 2 });
  assert.equal(markers.readings()[0].day, '2023-10-16');
  assert.equal(markers.readings()[0].hour, 2);
  // A day no receiver file was judged for: no markers at all.
  await markers.setReplay({ day: '2026-12-27', hour: 2, local: true });
  assert.deepEqual(markers.readings(), []);
  await markers.setReplay(null);
  assert.equal(markers.readings().length, 3);
});
