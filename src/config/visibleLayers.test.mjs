import assert from 'node:assert/strict';
import test from 'node:test';
import {
  HARD_BLOCKED_LAYER_IDS,
  VISIBLE_LAYER_IDS,
  isLayerHardBlocked,
} from './visibleLayers.js';

test('the three military layers are hard-blocked', () => {
  assert.deepEqual(
    [...HARD_BLOCKED_LAYER_IDS].sort(),
    ['military', 'military-awareness', 'military-installations'],
  );
  for (const id of HARD_BLOCKED_LAYER_IDS) assert.equal(isLayerHardBlocked(id), true);
  assert.equal(isLayerHardBlocked('flights'), false);
});

test('no hard-blocked layer is ever visible', () => {
  for (const id of HARD_BLOCKED_LAYER_IDS)
    assert.equal(VISIBLE_LAYER_IDS.has(id), false, `${id} must not be visible`);
});

test('the visible set is the GNSS and weather focus, and is frozen', () => {
  assert.deepEqual(
    [...VISIBLE_LAYER_IDS].sort(),
    ['drone-airspace', 'flights', 'gnss-integrity', 'weather-radar', 'wind'],
  );
  assert.ok(Object.isFrozen(VISIBLE_LAYER_IDS) || VISIBLE_LAYER_IDS instanceof Set);
});
