import assert from 'node:assert/strict';
import test from 'node:test';
import { clipGeoJsonToBox, clipRingToBox } from './clip.mjs';

const BOX = { west: 0, south: 0, east: 10, north: 10 };
const square = (x0, y0, x1, y1) => [[x0, y0], [x1, y0], [x1, y1], [x0, y1], [x0, y0]];

test('a ring fully inside the box is kept whole', () => {
  const ring = square(2, 2, 4, 4);
  assert.equal(clipRingToBox(ring, BOX).length, ring.length);
});

test('a ring fully outside the box is dropped', () => {
  assert.deepEqual(clipRingToBox(square(20, 20, 30, 30), BOX), []);
});

test('a ring overlapping one corner is cut to the box', () => {
  const out = clipRingToBox(square(5, 5, 15, 15), BOX);
  const xs = out.map((p) => p[0]);
  const ys = out.map((p) => p[1]);
  assert.equal(Math.min(...xs), 5);
  assert.equal(Math.max(...xs), 10);
  assert.equal(Math.min(...ys), 5);
  assert.equal(Math.max(...ys), 10);
  assert.deepEqual(out[0], out[out.length - 1], 'the result is closed');
});

test('a ring that contains the box becomes the box', () => {
  const out = clipRingToBox(square(-5, -5, 20, 20), BOX);
  assert.deepEqual([Math.min(...out.map((p) => p[0])), Math.max(...out.map((p) => p[0]))], [0, 10]);
  assert.deepEqual([Math.min(...out.map((p) => p[1])), Math.max(...out.map((p) => p[1]))], [0, 10]);
});

test('GeoJSON polygons and multipolygons give clipped outer rings, rounded, holes ignored', () => {
  const geojson = {
    type: 'FeatureCollection',
    features: [
      { type: 'Feature', geometry: { type: 'Polygon', coordinates: [square(1, 1, 3, 3), square(1.5, 1.5, 2, 2)] } },
      { type: 'Feature', geometry: { type: 'MultiPolygon', coordinates: [[square(5.123456, 5, 6, 6)], [square(50, 50, 60, 60)]] } },
    ],
  };
  const rings = clipGeoJsonToBox(geojson, BOX);
  assert.equal(rings.length, 2, 'the outside polygon is dropped and holes are not rings');
  assert.ok(rings.flat().every(([x, y]) => Number.isInteger(x * 1000) && Number.isInteger(y * 1000)), 'rounded to 3 decimals');
});

test('degenerate results are dropped', () => {
  const sliver = [[10, 5], [10, 6], [10, 5]];
  assert.deepEqual(clipGeoJsonToBox({ type: 'FeatureCollection', features: [{ geometry: { type: 'Polygon', coordinates: [sliver] } }] }, BOX), []);
});
