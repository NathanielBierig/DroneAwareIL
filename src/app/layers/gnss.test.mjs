import assert from 'node:assert/strict';
import test from 'node:test';
import { createApplicationGnssIntegrity } from './gnss.js';

const source = { getSnapshot: async () => ({ rows: [], ageMs: 0 }) };

test('the application layer uses the 2 hour live window', () => {
  const layer = createApplicationGnssIntegrity({ source });
  assert.equal(layer.provenance.window.minutes, 120);
});

test('an undefined windowMs from the catalog does not bring back 30 minutes', () => {
  // constructCatalog passes `windowMs: sources['gnss-integrity'].windowMs`,
  // which is undefined for the proxy source.
  const layer = createApplicationGnssIntegrity({
    source,
    windowMs: undefined,
  });
  assert.equal(layer.provenance.window.minutes, 120);
});
