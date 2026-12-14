import assert from 'node:assert/strict';
import test from 'node:test';
import { replayDayList } from './gnssReplayDays.js';
import replayIndex from '../../data/gnss-replay/index.json' with { type: 'json' };

test('recorded days are listed newest first, each with a short reason', () => {
  // UX review 2026-12-13: the days were in no order and said nothing about why.
  const days = replayDayList(replayIndex);
  const order = days.map((d) => d.day);
  assert.deepEqual(order, [...order].sort().reverse());
  for (const d of days) {
    assert.ok(d.reason && d.reason.length <= 28, `${d.day}: ${d.reason}`);
    assert.ok(d.label);
  }
  assert.match(days.find((d) => d.day === '2023-10-16').reason, /spoofing/i);
});
