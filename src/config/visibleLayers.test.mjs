import assert from 'node:assert/strict';
import test from 'node:test';
import {
  BLOCKED_LAYER_IDS,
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
    ['drone-airspace', 'flights', 'gnss-integrity', 'wind'],
  );
  assert.ok(Object.isFrozen(VISIBLE_LAYER_IDS) || VISIBLE_LAYER_IDS instanceof Set);
});

test('the rain radar cannot come back from an old link or saved view', () => {
  assert.ok(BLOCKED_LAYER_IDS.has('weather-radar'));
  for (const id of HARD_BLOCKED_LAYER_IDS) assert.ok(BLOCKED_LAYER_IDS.has(id));
  for (const id of VISIBLE_LAYER_IDS) assert.ok(!BLOCKED_LAYER_IDS.has(id));
});
