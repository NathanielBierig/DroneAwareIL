import assert from 'node:assert/strict';
import test from 'node:test';
import { createApplicationGnssIntegrity } from './gnss.js';

const source = { getSnapshot: async () => ({ rows: [], ageMs: 0 }) };

test('the application layer uses the 24 hour live window', () => {
  const layer = createApplicationGnssIntegrity({ source });
  assert.equal(layer.provenance.window.minutes, 24 * 60);
});

test('an undefined windowMs from the catalog falls back to the 24 hour window', () => {
  // constructCatalog passes `windowMs: sources['gnss-integrity'].windowMs`,
  // which is undefined for the proxy source.
  const layer = createApplicationGnssIntegrity({
    source,
    windowMs: undefined,
  });
  assert.equal(layer.provenance.window.minutes, 24 * 60);
});

test('every replay choice is counted, finished or not', async () => {
  const layer = createApplicationGnssIntegrity({ source });
  assert.equal(layer.replayChoice(), 0);
  const loading = layer.setReplay({ day: '2023-10-16' });
  assert.equal(layer.replayChoice(), 1);
  await layer.clearReplay();
  assert.equal(await loading, false);
  assert.equal(layer.replayChoice(), 2);
});
