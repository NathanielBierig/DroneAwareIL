import assert from 'node:assert/strict';
import test from 'node:test';
import {
  israelClockHours,
  israelDayKey,
  israelDayStartMs,
  israelHour,
  recentDayPicks,
  recordedRanges,
} from './recentDays.js';

const at = (iso) => Date.parse(iso);
const days = (now) =>
  recentDayPicks(at(now), null, [1, 2, 3]).map((pick) => pick.day);

test('three past days are offered, and each day starts at Israel midnight', () => {
  assert.equal(recentDayPicks(at('2026-12-14T06:00:00Z')).length, 3);
  assert.equal(israelDayStartMs('2026-12-13'), at('2026-12-12T22:00:00Z'));
  assert.equal(israelDayStartMs('2026-03-28'), at('2026-03-27T21:00:00Z'));
});

test('yesterday, 2 and 3 days ago are Israel days, not UTC or browser days', () => {
  // 8 a.m. in Israel.
  assert.deepEqual(days('2026-12-14T06:00:00Z'), ['2026-12-13', '2026-12-12', '2026-12-11']);
  // 00:30 in Israel is still the evening before in UTC.
  assert.deepEqual(days('2026-12-13T22:30:00Z'), ['2026-12-13', '2026-12-12', '2026-12-11']);
  // 23:59 in Israel: the day has not turned yet.
  assert.deepEqual(days('2026-12-13T21:59:00Z'), ['2026-12-12', '2026-12-11', '2026-12-10']);
  // Across a month and a year.
  assert.deepEqual(days('2026-01-01T06:00:00Z'), ['2025-12-31', '2025-12-30', '2025-12-29']);
});

test('picks stay whole days across both clock changes', () => {
  // Spring forward 27 Mar 2026, fall back 25 Oct 2026.
  assert.deepEqual(days('2026-03-28T21:30:00Z'), ['2026-03-28', '2026-03-27', '2026-03-26']);
  assert.deepEqual(days('2026-10-25T22:30:00Z'), ['2026-10-25', '2026-10-24', '2026-10-23']);
  assert.equal(israelDayKey(at('2026-10-24T20:59:00Z')), '2026-10-24');
  assert.equal(israelDayKey(at('2026-10-24T21:00:00Z')), '2026-10-25');
  assert.equal(israelHour(at('2026-12-13T22:00:00Z')), 0);
});

test('a day has the clock hours that exist in Israel', () => {
  assert.equal(israelClockHours('2026-12-13').length, 24);
  const spring = israelClockHours('2026-03-27');
  assert.equal(spring.length, 23);
  assert.ok(!spring.includes(2));
  // The repeated 01:00 of the autumn change is one clock hour here.
  assert.equal(israelClockHours('2026-10-25').length, 24);
});

test('a pick says how much of its day is recorded, or nothing at all', () => {
  const recent = {
    days: { '2026-12-13': { hours: { 9: [['x', 1, 0]], 10: [['x', 1, 0]], 14: [] } } },
  };
  const [yesterday, two] = recentDayPicks(
    at('2026-12-14T06:00:00Z'),
    recent,
    [1, 2],
  );
  assert.deepEqual(yesterday.hours, [9, 10]);
  assert.equal(yesterday.total, 24);
  assert.deepEqual(two.hours, []);
});

test('recorded hours read as ranges', () => {
  assert.equal(recordedRanges([9, 10, 11, 14, 23]), '09:00–12:00, 14:00–15:00, 23:00–24:00');
  assert.equal(recordedRanges([]), '');
});
