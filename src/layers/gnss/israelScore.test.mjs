import test from 'node:test';
import assert from 'node:assert/strict';
import { israelScores } from './israelScore.js';

const HOUR = 3_600_000;
const raw = (recent, day, filledMs = 24 * HOUR) => ({
  recent: { aircraft: recent[0], degraded: recent[1] },
  day: { aircraft: day[0], degraded: day[1] },
  filledMs,
});
const texts = (value) => israelScores(value).map(({ text }) => text);

test('two scores, graded on the hex scale', () => {
  assert.deepEqual(texts(raw([101, 39], [1001, 41])), [
    'All Israel, last 3 h: 37.6%, high',
    'All Israel, last 24 h: 4%, low',
  ]);
  // The edges: 10 is still low, 20 still medium.
  const level = (bad) => israelScores(raw([100, bad], [100, bad]))[0].level;
  assert.deepEqual([11, 12, 21, 22].map(level), [
    'low',
    'medium',
    'medium',
    'high',
  ]);
});

test('too few readings give no score, never 0%', () => {
  const [recent, day] = israelScores(raw([19, 0], [400, 4]));
  assert.equal(recent.level, null);
  assert.equal(
    recent.text,
    'All Israel, last 3 h: not enough aircraft, no score',
  );
  assert.equal(day.level, 'low');
});

test('a window still filling names the hours it holds', () => {
  assert.deepEqual(texts(raw([90, 1], [90, 1], 1.26 * HOUR)), [
    'All Israel, last 1.2 h: 0%, low',
  ]);
  assert.equal(
    texts(raw([90, 1], [200, 1], 7 * HOUR))[1],
    'All Israel, last 7 h: 0%, low',
  );
});

test('nothing usable from the server shows nothing', () => {
  assert.deepEqual(israelScores(null), []);
  assert.deepEqual(israelScores(raw([5, 9], [50, 1])), []);
});
