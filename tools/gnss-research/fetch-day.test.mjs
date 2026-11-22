import assert from 'node:assert/strict';
import test from 'node:test';
import { releaseFor } from './fetch-day.mjs';

test('releaseFor names the repo and tag from a day', () => {
  assert.deepEqual(releaseFor('2023-09-19'), {
    repo: 'adsblol/globe_history_2023',
    tag: 'v2023.09.19-planes-readsb-prod-0',
    asset: 'v2023.09.19-planes-readsb-prod-0.tar',
  });
});

test('releaseFor uses the day year for the repo', () => {
  assert.equal(releaseFor('2025-01-02').repo, 'adsblol/globe_history_2025');
});

test('releaseFor rejects a malformed day', () => {
  assert.throws(() => releaseFor('2023-9-19'), RangeError);
  assert.throws(() => releaseFor('2023-02-30'), RangeError);
});
