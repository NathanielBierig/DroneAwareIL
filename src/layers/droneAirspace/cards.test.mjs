import test from 'node:test';
import assert from 'node:assert/strict';
import {
  droneAirspaceAnchorDegrees,
  droneAirspaceAccent,
  buildDroneAirspaceCard,
} from './cards.js';

const square = [
  [-77.2, 38.8],
  [-77.0, 38.8],
  [-77.0, 39.0],
  [-77.2, 39.0],
  [-77.2, 38.8],
];
const tiny = [
  [-76.01, 38.0],
  [-76.0, 38.0],
  [-76.0, 38.01],
  [-76.01, 38.0],
];

test('the card anchors at the centroid of the largest polygon', () => {
  const anchor = droneAirspaceAnchorDegrees([[tiny], [square]]);
  assert.ok(Math.abs(anchor.lon - -77.1) < 1e-9);
  assert.ok(Math.abs(anchor.lat - 38.9) < 1e-9);
});

test('a prohibited zone card names the type, altitudes and the disclaimer', () => {
  const card = buildDroneAirspaceCard({
    stableId: '310',
    name: 'P-56',
    typeCode: 'P',
    type: 'Prohibited',
    lowerAltitude: 'SFC',
    upperAltitude: '18,000 ft MSL',
    timesOfUse: 'CONTINUOUS',
    agency: 'WASHINGTON CENTER',
    city: 'WASHINGTON',
    state: 'DC',
  });
  assert.equal(card.id, 'drone-airspace-card:310');
  assert.equal(card.title, 'Prohibited · P-56');
  assert.deepEqual(card.details, [
    'Prohibited · SFC to 18,000 ft MSL · CONTINUOUS',
    'WASHINGTON, DC',
    'WASHINGTON CENTER',
    'Informational only · not for flight planning',
  ]);
  assert.equal(card.accent, droneAirspaceAccent('P'));
  assert.equal(card.interactive, false);
  assert.equal(card.selected, true);
});

test('missing attributes degrade to available facts instead of placeholders', () => {
  const card = buildDroneAirspaceCard({
    stableId: 'x',
    name: null,
    typeCode: 'R',
    type: 'Restricted',
    lowerAltitude: null,
    upperAltitude: null,
    timesOfUse: null,
    agency: null,
    city: null,
    state: null,
  });
  assert.equal(card.title, 'Restricted · Unnamed zone');
  assert.deepEqual(card.details, [
    'Restricted',
    'Informational only · not for flight planning',
  ]);
  assert.equal(card.accent, droneAirspaceAccent('R'));
});

test('official zones are red and unconfirmed zones are orange', () => {
  assert.equal(droneAirspaceAccent('C'), '#ff3b30');
  assert.equal(droneAirspaceAccent('P'), '#ff3b30');
  assert.equal(droneAirspaceAccent('U'), '#ff7a00');
  assert.equal(droneAirspaceAccent('R'), '#ff7a00');
});

test('a clicked zone card never fades at the screen edge (issue 6: zones at sea gave a near-invisible card)', () => {
  const card = buildDroneAirspaceCard({
    stableId: 'aip:LLR01',
    name: 'Restricted area LLR01 (AIP Israel)',
    typeCode: 'C',
    type: 'Official restriction',
    agency: 'Source: AIP Israel ENR 5.1',
  });
  assert.equal(card.edgeFade, 'none');
  assert.ok(card.details.includes('Source: AIP Israel ENR 5.1'), 'the card names its source');
});
