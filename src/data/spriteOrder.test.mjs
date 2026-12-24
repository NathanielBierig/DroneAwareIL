import test from 'node:test';
import assert from 'node:assert/strict';
import * as sprites from './spriteOrder.js';
import { SPRITE_LAYER_ORDER, spriteDrawOrder } from './spriteOrder.js';
import { createAircraftIcons } from './aircraftIconLayer.js';
import { bindFakeDraw } from '../testSupport/fakeDrawPort.mjs';

test('each sprite layer draws at its place in the order, flights on top', () => {
  assert.deepEqual(
    SPRITE_LAYER_ORDER.map(spriteDrawOrder),
    SPRITE_LAYER_ORDER.map((_, i) => i - SPRITE_LAYER_ORDER.length),
  );
  assert.equal(
    Math.max(...SPRITE_LAYER_ORDER.map(spriteDrawOrder)),
    spriteDrawOrder('flights'),
  );
  // Any other layer stays at the default, over every sprite layer.
  assert.equal(spriteDrawOrder('flights'), -1);
  assert.equal(spriteDrawOrder('gnss-integrity'), 0);
  assert.equal(spriteDrawOrder(undefined), 0);
});

/** A viewer double with a fake draw port, unbound after the test. */
function drawnViewer(t) {
  const viewer = {};
  const { draw, unbind } = bindFakeDraw(viewer);
  t.after(unbind);
  return { viewer, draw };
}

test('flights make their icon set at their draw order', (t) => {
  const { viewer, draw } = drawnViewer(t);
  for (const layerId of ['flights']) {
    const icons = createAircraftIcons({
      state: {},
      services: { focus: { focusPassIsNeeded: () => false }, sprites },
      parts: {},
      layerId,
      renderDelaySec: 0,
      courseMaxDps: 1,
      cockpitContactSizePx: 4,
    });
    const id = icons._createIcons(viewer);
    assert.equal(draw.set(id).spec.drawOrder, spriteDrawOrder(layerId));
    icons._disposeIcons();
  }
});

