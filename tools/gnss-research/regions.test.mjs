import assert from 'node:assert/strict';
import test from 'node:test';
import { ANDOYA_BBOX, CONTROL_BBOX, regionOf } from './regions.mjs';

test('Israel, the control and Andøya are told apart', () => {
  assert.equal(regionOf(32, 35), 'israel');
  assert.equal(regionOf(48, 11), 'control');
  assert.equal(regionOf(69.3, 16.1), 'andoya');
});

test('somewhere else is no region', () => {
  assert.equal(regionOf(0, 0), null);
  assert.equal(regionOf(NaN, 11), null);
});

test('the regions do not overlap', () => {
  const corners = (b) => [
    [b.south, b.west],
    [b.north, b.east],
  ];
  for (const [lat, lon] of [...corners(ANDOYA_BBOX), ...corners(CONTROL_BBOX)]) {
    const hits = ['israel', 'control', 'andoya'].filter((r) => regionOf(lat, lon) === r);
    assert.equal(hits.length, 1);
  }
});

test('the Andøya box contains the test site and Tromsø and Bodø corridors', () => {
  assert.equal(regionOf(69.29, 16.03), 'andoya'); // Andøya
  assert.equal(regionOf(69.68, 18.92), 'andoya'); // Tromsø
  assert.equal(regionOf(67.27, 14.36), 'andoya'); // Bodø
});
