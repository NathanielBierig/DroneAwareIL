import assert from 'node:assert/strict';
import test from 'node:test';
import { createRetry, ZONE_RETRY_DELAYS_MS } from './retry.js';

test('each pause is longer than the one before, then the longest repeats', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const retry = createRetry([10, 20, 40]);
  let runs = 0;
  const run = () => (runs += 1);
  for (const [index, delay] of [10, 20, 40, 40].entries()) {
    retry.schedule(run);
    retry.schedule(run); // one pending at a time
    t.mock.timers.tick(delay - 1);
    assert.equal(runs, index);
    t.mock.timers.tick(1);
    assert.equal(runs, index + 1);
  }
});

test('reset cancels the pending retry and starts from the shortest pause', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const retry = createRetry([10, 20]);
  let runs = 0;
  const run = () => (runs += 1);
  retry.schedule(run);
  t.mock.timers.tick(10);
  retry.schedule(run);
  retry.reset();
  t.mock.timers.tick(1000);
  assert.equal(runs, 1);
  retry.schedule(run);
  t.mock.timers.tick(10);
  assert.equal(runs, 2);
});

test('the zone retries are gentle', () => {
  assert.deepEqual(
    ZONE_RETRY_DELAYS_MS,
    [...ZONE_RETRY_DELAYS_MS].sort((a, b) => a - b),
  );
  assert.ok(ZONE_RETRY_DELAYS_MS[0] >= 1000);
  assert.ok(ZONE_RETRY_DELAYS_MS.at(-1) >= 60_000);
});
