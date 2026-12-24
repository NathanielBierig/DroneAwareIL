import assert from 'node:assert/strict';
import test from 'node:test';
import { plainPin } from './geojsonPins.js';

test('the plain pin is the marker colour outlined brighter', () => {
  const pin = plainPin([1, 0, 0, 1], 48);
  assert.match(pin.svg, /width="48" height="48"/);
  assert.match(pin.svg, /fill="rgba\(255,0,0,1\)"/);
  assert.match(pin.svg, /stroke="rgba\(255,153,153,1\)"/);
});
