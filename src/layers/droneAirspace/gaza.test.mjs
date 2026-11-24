import assert from 'node:assert/strict';
import test from 'node:test';
import { ZONE_COVERAGE } from '../../data/zones/zoneCoverage.js';
import { GAZA_EAST_LON, gazaPolygons } from './gaza.js';

const lonsOf = (polygon) => polygon[0].map(([lon]) => lon);

test('the Gaza Strip is the partial-coverage part lying entirely west of 34.75 E', () => {
  const gaza = gazaPolygons(ZONE_COVERAGE.partialPolygons);
  assert.equal(gaza.length, 1, 'exactly one polygon: the Strip');
  for (const lon of lonsOf(gaza[0])) assert.ok(lon < GAZA_EAST_LON, `lon ${lon}`);
  const lats = gaza[0][0].map(([, lat]) => lat);
  assert.ok(Math.min(...lats) > 31.1 && Math.max(...lats) < 31.7, 'around 31.2 to 31.6 N');
});

test('the West Bank is not part of it', () => {
  const [westBank] = ZONE_COVERAGE.partialPolygons.filter(
    (p) => Math.max(...lonsOf(p)) > GAZA_EAST_LON,
  );
  assert.ok(westBank, 'the data has a West Bank part');
  assert.ok(!gazaPolygons(ZONE_COVERAGE.partialPolygons).includes(westBank));
});

test('a polygon that reaches 34.75 E or further is excluded, and no input gives none', () => {
  const touching = [[[34.2, 31.2], [34.75, 31.2], [34.5, 31.5], [34.2, 31.2]]];
  assert.deepEqual(gazaPolygons([touching]), []);
  assert.deepEqual(gazaPolygons([]), []);
});
