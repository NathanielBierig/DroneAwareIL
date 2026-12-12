import assert from 'node:assert/strict';
import test from 'node:test';
import { ZONE_COVERAGE } from '../../data/zones/zoneCoverage.js';
import { REGION_BBOX } from '../../config/region.js';
import { readFileSync } from 'node:fs';
import {
  noDataRings,
  NO_DATA_COLOR,
  NO_DATA_FILL_ALPHA,
  NO_DATA_EXTENT,
  noDataKeyLabel,
  outsideZoneCountries,
} from './noData.js';

const outlineMeta = JSON.parse(
  readFileSync(
    new URL('../../data/basemap/outlineBasemap.json', import.meta.url),
    'utf8',
  ),
).meta;

test('the grey wash reaches the edge of the base map, not just the region box', () => {
  assert.deepEqual(NO_DATA_EXTENT, outlineMeta.extent);
  const [outer] = noDataRings(NO_DATA_EXTENT, ZONE_COVERAGE.polygons);
  assert.equal(Math.min(...outer.map(([lon]) => lon)), outlineMeta.extent.west);
  assert.equal(Math.max(...outer.map(([, lat]) => lat)), outlineMeta.extent.north);
});

test('the grey wash is light so it does not fight the map', () => {
  assert.ok(NO_DATA_FILL_ALPHA <= 0.15, `alpha ${NO_DATA_FILL_ALPHA}`);
});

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

test('the grey key names only the outside countries we hold airport buffers for', () => {
  const rows = [
    { state: 'IL' },
    { state: 'JO' },
    { state: 'EG' },
    { state: 'JO' },
    { state: 'SY' },
    { state: null },
  ];
  assert.deepEqual(outsideZoneCountries(rows), ['Egypt', 'Jordan', 'Syria']);
  const label = noDataKeyLabel(rows);
  assert.match(label, /only indicative airport buffers \(Egypt, Jordan, Syria\)/);
  assert.match(label, /An area with nothing drawn has no zone data, which is not clear\./);
  assert.doesNotMatch(label, /\d/, 'no counts that go stale');
});

test('with no outside zones the grey key says there is no zone data there', () => {
  const label = noDataKeyLabel([{ state: 'IL' }]);
  assert.match(label, /we hold no zone data/);
  assert.match(label, /which is not clear/);
  assert.doesNotMatch(label, /airport buffers/);
});

test('the real regional file holds airport buffers only for Egypt, Jordan and Syria outside Israel', () => {
  const regional = JSON.parse(
    readFileSync(
      new URL('../../data/zones/regional-zones.geojson', import.meta.url),
      'utf8',
    ),
  );
  const outside = regional.features
    .map((f) => f.properties)
    .filter((p) => p.STATE !== 'IL');
  assert.ok(outside.length > 0);
  for (const p of outside) {
    assert.equal(p.CATEGORY, 'airport', p.NAME);
    assert.equal(p.TYPE_CODE, 'U', p.NAME);
  }
  assert.deepEqual(
    outsideZoneCountries(outside.map((p) => ({ state: p.STATE }))),
    ['Egypt', 'Jordan', 'Syria'],
  );
});
