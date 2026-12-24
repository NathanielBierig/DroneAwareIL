import assert from 'node:assert/strict';
import test from 'node:test';
import { hudTelemetryProvenance } from './data/layerSnapshot.js';

const NOW = 1_000_000;
const flights = (stats, enabled = true) => ({
  id: 'flights',
  name: 'Live Flights',
  enabled,
  stats: { count: 4, lastUpdate: NOW, ...stats },
});

test('the telemetry tag names a stale feed', () => {
  const layers = [flights({ stale: true, lastUpdate: NOW - 240_000 })];
  assert.deepEqual(hudTelemetryProvenance(layers, { now: NOW }), {
    state: 'stale',
    names: ['Live Flights'],
  });
});

test('a partial view keeps its warning tag', () => {
  const layers = [
    flights({ partial: true }),
    { ...flights({}), id: 'wind', name: 'Wind' },
  ];
  assert.deepEqual(hudTelemetryProvenance(layers, { now: NOW }), {
    state: 'partial',
    names: ['Live Flights'],
  });
});

test('nominal and hidden feeds carry no tag', () => {
  assert.equal(hudTelemetryProvenance([flights({})], { now: NOW }), null);
  assert.equal(
    hudTelemetryProvenance([flights({ stale: true }, false)], { now: NOW }),
    null,
  );
});
