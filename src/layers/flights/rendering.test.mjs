// src/layers/flights/rendering.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';

import { createRendering as createFlightsRendering } from './rendering.js';

function rendering(create) {
  const data = new Map([
    ['light', { klass: 'light' }],
    ['quadjet', { klass: 'quadjet' }],
    ['vehicle', { klass: 'vehicle' }],
    ['parked', { klass: 'quadjet', onGround: true }],
  ]);
  return create({
    flightState: { records: { data } },
    services: {
      militaryRegistry: { isMilitaryIcao: () => false },
      aircraftPresentation: { tr3bIconKind: () => null },
      focus: { focusNowMs: () => 0, getFocusTarget: () => null },
    },
    parts: {},
    layer: {},
    resolveAsset: (url) => url,
  });
}

test('Flights draws every class at one size, smaller on the ground', () => {
  const r = rendering(createFlightsRendering);
  for (const id of ['light', 'quadjet', 'vehicle']) {
    assert.equal(r._fleetBillboardScale(id), 1, id);
  }
  assert.equal(r._fleetBillboardScale('parked'), 0.8);
});

