import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const read = (rel) => readFileSync(new URL(rel, import.meta.url), 'utf8');

test('the application catalog applies the region filter, which needs the server filter statement', () => {
  const app = read('../../app/constructCatalog.js');
  assert.match(app, /\.\.\.createCivilRegionPolicy\(\)/);
});

test('the flights factory takes the policy and defaults to no filter', () => {
  const factory = read('../../app/layers/flights.js');
  assert.match(factory, /acceptObservation\s*=\s*null/);
  assert.match(factory, /acceptSnapshot\s*=\s*null/);
  assert.doesNotMatch(factory, /acceptRegionAircraft/);
});

test('the layer hands the filter to the snapshot renderer', () => {
  assert.match(
    read('./index.js'),
    /acceptObservation:\s*services\.acceptObservation\s*\?\?\s*null/,
  );
});

test('the layer hands the snapshot check to the ingestion', () => {
  assert.match(
    read('./index.js'),
    /acceptSnapshot:\s*services\.acceptSnapshot\s*\?\?\s*null/,
  );
});

test('the renderer drops a rejected observation before recording it', () => {
  const src = read('./snapshotRenderer.js');
  const reject = src.indexOf('acceptObservation(observation, snapshot)');
  const record = src.indexOf('records.receive(');
  assert.ok(reject > 0 && record > 0, 'both calls present');
  assert.ok(reject < record, 'the filter runs before the record is received');
});
