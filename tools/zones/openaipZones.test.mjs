import assert from 'node:assert/strict';
import test from 'node:test';
import { normalizeDroneAirspaceSnapshot } from '../../src/layers/droneAirspace/records.js';
import { convertOpenAipAirspaces } from './openaipZones.mjs';

const ring = [
  [34.8, 32.0],
  [34.9, 32.0],
  [34.9, 32.1],
  [34.8, 32.1],
  [34.8, 32.0],
];
const item = (over = {}) => ({
  _id: 'abc123',
  name: 'TEL AVIV CTR',
  type: 4,
  icaoClass: 3,
  country: 'IL',
  lowerLimit: { value: 0, unit: 1, referenceDatum: 0 },
  upperLimit: { value: 1500, unit: 1, referenceDatum: 1 },
  geometry: { type: 'Polygon', coordinates: [ring] },
  ...over,
});

test('every converted zone is orange (unconfirmed) with source, licence and as_of', () => {
  const c = convertOpenAipAirspaces([item()], { asOf: '2026-11-23' });
  assert.equal(c.as_of, '2026-11-23');
  assert.match(c.licence, /CC BY-NC 4\.0/);
  assert.match(c.source, /openaip\.net/);
  assert.equal(c.features[0].properties.TYPE_CODE, 'U');
  assert.match(c.features[0].properties.CONT_AGENT, /OpenAIP/);
  assert.match(c.features[0].properties.CONT_AGENT, /2026-11-23/);
});

test('a controlled-zone name is kept', () => {
  const c = convertOpenAipAirspaces([item()], { asOf: '2026-11-23' });
  assert.equal(c.features[0].properties.NAME, 'TEL AVIV CTR');
});

test('restricted, danger and prohibited areas lose their name: generic label only', () => {
  const c = convertOpenAipAirspaces(
    [
      item({ _id: 'r', type: 1, name: 'SOME BASE' }),
      item({ _id: 'd', type: 2, name: 'X' }),
      item({ _id: 'p', type: 3, name: 'Y' }),
    ],
    { asOf: '2026-11-23' },
  );
  for (const f of c.features) {
    assert.equal(f.properties.NAME, 'Restricted area (OpenAIP)');
    assert.doesNotMatch(JSON.stringify(f), /SOME BASE/);
  }
});

// Owner decision 2026-11-25: OpenAIP counts as official enough for red, so the
// restricted, danger and prohibited areas carry the official type code C and say
// so; every other OpenAIP zone stays an unconfirmed orange U.
test('restricted, danger and prohibited areas are official (type C) and say how they are counted', () => {
  const c = convertOpenAipAirspaces(
    [
      item({ _id: 'r', type: 1 }),
      item({ _id: 'd', type: 2 }),
      item({ _id: 'p', type: 3 }),
    ],
    { asOf: '2026-11-25' },
  );
  for (const f of c.features) {
    assert.equal(f.properties.TYPE_CODE, 'C');
    assert.equal(f.properties.CATEGORY, 'restricted');
    assert.match(f.properties.CONT_AGENT, /OpenAIP/);
    assert.match(f.properties.CONT_AGENT, /official restriction/i);
    assert.match(f.properties.CONT_AGENT, /community-maintained/i);
    assert.match(f.properties.CONT_AGENT, /2026-11-25/);
    assert.doesNotMatch(f.properties.CONT_AGENT, /not an official restriction/i);
  }
});

test('control zones and other airspace stay unconfirmed (type U)', () => {
  const c = convertOpenAipAirspaces(
    [item({ _id: 'c', type: 4 }), item({ _id: 'o', type: 9 })],
    { asOf: '2026-11-25' },
  );
  for (const f of c.features) {
    assert.equal(f.properties.TYPE_CODE, 'U');
    assert.match(f.properties.CONT_AGENT, /not an official restriction/i);
  }
});

test('altitudes map into the layer fields, metres to feet', () => {
  const c = convertOpenAipAirspaces(
    [item({ upperLimit: { value: 300, unit: 0, referenceDatum: 0 } })],
    { asOf: '2026-11-23' },
  );
  const [row] = normalizeDroneAirspaceSnapshot(c);
  assert.equal(row.lowerAltitude, 'SFC');
  assert.equal(row.upperAltitude, '984 ft AGL');
});

test('flight levels read as FL', () => {
  const c = convertOpenAipAirspaces(
    [item({ upperLimit: { value: 195, unit: 6, referenceDatum: 2 } })],
    { asOf: '2026-11-23' },
  );
  assert.equal(normalizeDroneAirspaceSnapshot(c)[0].upperAltitude, 'FL195');
});

test('an unknown altitude shape is no altitude, never a guess', () => {
  const c = convertOpenAipAirspaces(
    [item({ upperLimit: { value: 5, unit: 99, referenceDatum: 9 } })],
    { asOf: '2026-11-23' },
  );
  assert.equal(normalizeDroneAirspaceSnapshot(c)[0].upperAltitude, null);
});

test('Palestine (PS) items are kept: Gaza and the West Bank are in scope', () => {
  const c = convertOpenAipAirspaces([item({ _id: 'ps1', country: 'PS' })], { asOf: '2026-11-24' });
  assert.equal(c.features.length, 1);
  assert.equal(c.skipped, 0);
});

test('items from other countries, without geometry, or without an id are skipped and counted', () => {
  const c = convertOpenAipAirspaces(
    [
      item(),
      item({ _id: 'x', country: 'JO' }),
      item({ _id: 'y', geometry: null }),
      item({ _id: undefined }),
    ],
    { asOf: '2026-11-23' },
  );
  assert.equal(c.features.length, 1);
  assert.equal(c.skipped, 3);
});

test('the output feeds the layer normalizer', () => {
  const c = convertOpenAipAirspaces([item()], { asOf: '2026-11-23' });
  const rows = normalizeDroneAirspaceSnapshot(c);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].stableId, 'openaip:abc123');
});

test('an empty input is an empty collection, flagged', () => {
  const c = convertOpenAipAirspaces([], { asOf: '2026-11-23' });
  assert.equal(c.features.length, 0);
});

test('aerodrome and control-area names are kept too (types 13 and 26)', () => {
  const c = convertOpenAipAirspaces(
    [
      item({ _id: 'a', type: 13, name: 'HAIFA ATZ' }),
      item({ _id: 'b', type: 26, name: 'TEL AVIV CTA' }),
    ],
    { asOf: '2026-11-23' },
  );
  assert.deepEqual(
    c.features.map((f) => f.properties.NAME),
    ['HAIFA ATZ', 'TEL AVIV CTA'],
  );
});

test('each zone gets a legend category: control, restricted or other', () => {
  const cat = (type) =>
    convertOpenAipAirspaces([item({ type })], { asOf: '2026-11-23' })
      .features[0].properties.CATEGORY;
  assert.equal(cat(4), 'control');
  assert.equal(cat(26), 'control');
  assert.equal(cat(13), 'control');
  assert.equal(cat(1), 'restricted');
  assert.equal(cat(2), 'restricted');
  assert.equal(cat(3), 'restricted');
  assert.equal(cat(21), 'other');
});
