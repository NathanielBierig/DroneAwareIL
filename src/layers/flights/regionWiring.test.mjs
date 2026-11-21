import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const read = (rel) => readFileSync(new URL(rel, import.meta.url), 'utf8');

test('the application flights layer applies the region filter with the military registry', () => {
  const app = read('../../app/layers/flights.js');
  assert.match(app, /acceptObservation:\s*\(observation\)\s*=>/);
  assert.match(app, /acceptRegionAircraft\(observation,/);
  assert.match(app, /isMilitary:\s*militaryRegistry\.isMilitaryIcao/);
});

test('the layer hands the filter to the snapshot renderer', () => {
  assert.match(read('./index.js'), /acceptObservation:\s*services\.acceptObservation\s*\?\?\s*null/);
});

test('the renderer drops a rejected observation before recording it', () => {
  const src = read('./snapshotRenderer.js');
  const reject = src.indexOf('acceptObservation(observation)');
  const record = src.indexOf('records.receive(');
  assert.ok(reject > 0 && record > 0, 'both calls present');
  assert.ok(reject < record, 'the filter runs before the record is received');
});
