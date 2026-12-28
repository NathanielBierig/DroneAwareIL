import test from 'node:test';
import assert from 'node:assert/strict';
import { AIP_STATUS } from '../../data/zones/aipEdition.js';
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
  assert.equal(card.title, 'P-56 · Prohibited');
  assert.deepEqual(card.details, [
    'SFC to 18,000 ft MSL · CONTINUOUS',
    'WASHINGTON',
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
  assert.equal(card.title, 'Unnamed zone · Restricted');
  assert.deepEqual(card.details, [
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
  assert.ok(
    card.details.includes('Source: AIP Israel ENR 5.1'),
    'the card names its source',
  );
});

test('when the AIP check is stuck an official card adds the newer-edition line after the CAA wording (issues 52, 54)', () => {
  const afterCheck = (days) =>
    Date.parse(`${AIP_STATUS.lastCheck}T00:00:00Z`) + days * 86_400_000;
  const agency = `Source: AIP Israel ENR 5.1, Civil Aviation Authority of Israel, ${AIP_STATUS.edition.amendment}, effective ${AIP_STATUS.edition.effectiveDate}. This is a snapshot of that one edition. The most up-to-date information is in the official AIP at https://www.gov.il/en/pages/electronic-aip . Consult NOTAM.`;
  const zone = {
    stableId: 'aip:LLR01',
    name: 'Restricted area LLR01 (AIP Israel)',
    typeCode: 'C',
    type: 'Official restriction',
    agency,
  };
  const newer =
    'A newer AIP edition may be out. Check the official AIP. https://www.gov.il/en/pages/electronic-aip';
  const before = buildDroneAirspaceCard(zone, { now: afterCheck(30) });
  assert.ok(!before.details.includes(newer));
  const after = buildDroneAirspaceCard(zone, { now: afterCheck(46) });
  assert.equal(after.details[after.details.indexOf(agency) + 1], newer);
  const community = buildDroneAirspaceCard(
    { ...zone, typeCode: 'U', type: 'Unconfirmed' },
    { now: Date.parse('2027-06-01T00:00:00Z') },
  );
  assert.ok(!community.details.includes(newer), 'never on an unconfirmed zone');
});

// Issue 93: the type once, and no country code printed as a place.
test('an official popup names its type once and shows no bare country code', () => {
  const card = buildDroneAirspaceCard({
    stableId: 'aip:LLP19',
    name: 'Prohibited area LLP19 (AIP Israel)',
    typeCode: 'C',
    type: 'Official restriction (AIP Israel, CAA)',
    lowerAltitude: 'SFC',
    upperAltitude: 'Unlimited',
    city: null,
    state: 'IL',
  });
  const words = [card.title, ...card.details].join('\n');
  assert.equal(words.split('Official restriction (AIP Israel, CAA)').length, 2);
  assert.ok(card.title.includes('LLP19'));
  assert.doesNotMatch(words, /^IL$/m);
});

test('a zone with no altitude or times has no empty first line', () => {
  const card = buildDroneAirspaceCard({
    stableId: 'u',
    name: 'Somewhere',
    typeCode: 'U',
    type: 'Unofficial zone',
    state: 'JO',
  });
  assert.deepEqual(card.details, [
    'Informational only · not for flight planning',
  ]);
});
