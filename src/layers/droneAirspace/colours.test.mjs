import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { zoneAccent } from './index.js';
import { tierOf } from './merge.js';
import { droneAirspaceAccent } from './cards.js';
import { normalizeDroneAirspaceSnapshot } from './records.js';

const RED = droneAirspaceAccent('C');
const ORANGE = droneAirspaceAccent('U');

const rows = normalizeDroneAirspaceSnapshot(
  JSON.parse(
    readFileSync(new URL('../../data/zones/regional-zones.geojson', import.meta.url), 'utf8'),
  ),
);

test('an unofficial restricted area (OpenAIP) draws orange, never red', () => {
  assert.equal(zoneAccent({ typeCode: 'U', category: 'restricted' }), ORANGE);
  assert.equal(zoneAccent({ typeCode: 'C', category: 'restricted' }), RED);
});

test('in the shipped zone data, only official AIP areas draw red', () => {
  assert.ok(rows.length > 0, 'zone data loads');
  const red = rows.filter((row) => zoneAccent(row) === RED);
  assert.ok(red.length > 0, 'some official areas exist');
  for (const row of rows) {
    const official = row.typeCode === 'C' && /AIP Israel/.test(row.agency ?? '');
    assert.equal(zoneAccent(row) === RED, official, `${row.name}: fill colour`);
    assert.equal(tierOf(row) === 'red', official, `${row.name}: merged outline tier`);
  }
});

test('every red or orange zone in the shipped data names its source', () => {
  for (const row of rows) assert.match(row.agency ?? '', /^Source: /, `${row.name} has a source`);
});
