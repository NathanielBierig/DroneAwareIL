import assert from 'node:assert/strict';
import test from 'node:test';
import { ZONE_COVERAGE } from '../../data/zones/zoneCoverage.js';
import { REGION_BBOX } from '../../config/region.js';
import { noDataRings, NO_DATA_COLOR } from './noData.js';

test('the no-data area is the region box with the covered area cut out', () => {
  const rings = noDataRings(REGION_BBOX, ZONE_COVERAGE.polygons);
  assert.equal(rings.length, 1 + ZONE_COVERAGE.polygons.length, 'one outer ring and one hole per covered part');
  assert.equal(ZONE_COVERAGE.polygons.length, 3, 'Israel plus Gaza and the West Bank');
  assert.equal(ZONE_COVERAGE.partialPolygons.length, 2, 'Gaza and the West Bank are the partial tier');
  const [outer, hole] = rings;
  const lons = outer.map(([lon]) => lon);
  const lats = outer.map(([, lat]) => lat);
  assert.equal(Math.min(...lons), REGION_BBOX.west);
  assert.equal(Math.max(...lons), REGION_BBOX.east);
  assert.equal(Math.min(...lats), REGION_BBOX.south);
  assert.equal(Math.max(...lats), REGION_BBOX.north);
  assert.deepEqual(hole, ZONE_COVERAGE.polygons[0][0]);
});

test('it is grey and never an orange or red zone colour', () => {
  const [r, g, b] = NO_DATA_COLOR;
  assert.ok(Math.abs(r - g) < 30 && Math.abs(g - b) < 30, 'neutral grey');
});

test('the coverage data names its source and date', () => {
  assert.match(ZONE_COVERAGE.source, /Natural Earth/);
  assert.match(ZONE_COVERAGE.asOf, /^\d{4}-\d{2}-\d{2}$/);
});
