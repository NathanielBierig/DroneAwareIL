import assert from 'node:assert/strict';
import test from 'node:test';
import {
  clipRingToRect,
  simplifyLine,
  splitLineByRect,
  tilePixel,
  worldPixel,
} from './geometry.js';

const near = (a, b, eps = 1e-6) => Math.abs(a - b) < eps;

test('the world centre is the middle of a one-tile world', () => {
  const p = worldPixel(0, 0, 0, 256);
  assert.ok(near(p.x, 128) && near(p.y, 128), JSON.stringify(p));
});

test('the web-mercator corner (-180, 85.0511) is the top-left pixel', () => {
  const p = worldPixel(-180, 85.0511287798, 0, 256);
  assert.ok(near(p.x, 0) && near(p.y, 0, 1e-4), JSON.stringify(p));
});

test('each level doubles the world in pixels', () => {
  const a = worldPixel(34.78, 32.08, 3, 256);
  const b = worldPixel(34.78, 32.08, 4, 256);
  assert.ok(near(b.x, a.x * 2) && near(b.y, a.y * 2));
});

test('a bigger tile size scales pixels, not geography', () => {
  const a = worldPixel(34.78, 32.08, 6, 256);
  const b = worldPixel(34.78, 32.08, 6, 512);
  assert.ok(near(b.x, a.x * 2) && near(b.y, a.y * 2));
});

test('Tel Aviv lands inside the tile that contains it, and nowhere else', () => {
  const level = 8;
  const size = 256;
  const w = worldPixel(34.7818, 32.0853, level, size);
  const tx = Math.floor(w.x / size);
  const ty = Math.floor(w.y / size);
  const inside = tilePixel(34.7818, 32.0853, tx, ty, level, size);
  assert.ok(inside.x >= 0 && inside.x < size, `x ${inside.x}`);
  assert.ok(inside.y >= 0 && inside.y < size, `y ${inside.y}`);
  const next = tilePixel(34.7818, 32.0853, tx + 1, ty, level, size);
  assert.ok(next.x < 0, 'it is left of the next tile');
});

const RECT = { west: 0, east: 10, south: 0, north: 10 };

test('a ring fully inside the rectangle is kept as it is', () => {
  const ring = [[1, 1], [2, 1], [2, 2], [1, 2]];
  assert.deepEqual(clipRingToRect(ring, RECT), ring);
});

test('a ring fully outside the rectangle is dropped', () => {
  const ring = [[20, 20], [21, 20], [21, 21], [20, 21]];
  assert.deepEqual(clipRingToRect(ring, RECT), []);
});

test('a ring crossing the edge is cut to the rectangle', () => {
  const ring = [[5, 5], [15, 5], [15, 8], [5, 8]];
  const out = clipRingToRect(ring, RECT);
  assert.ok(out.length >= 4);
  for (const [lon, lat] of out) {
    assert.ok(lon >= 0 && lon <= 10 && lat >= 0 && lat <= 10, `${lon},${lat}`);
  }
  assert.ok(out.some(([lon]) => near(lon, 10)), 'the cut edge sits on the boundary');
});

test('simplifyLine keeps the ends and drops points on a straight line', () => {
  const line = [[0, 0], [1, 0], [2, 0], [3, 0], [4, 0]];
  assert.deepEqual(simplifyLine(line, 0.01), [[0, 0], [4, 0]]);
});

test('simplifyLine keeps a real corner', () => {
  const line = [[0, 0], [2, 0], [2, 2]];
  assert.deepEqual(simplifyLine(line, 0.01), line);
});

test('simplifyLine with a tolerance of zero changes nothing', () => {
  const line = [[0, 0], [1, 0.001], [2, 0], [3, 0.002]];
  assert.deepEqual(simplifyLine(line, 0), line);
});

test('splitLineByRect keeps the runs inside and drops the runs outside', () => {
  const line = [[1, 1], [2, 1], [20, 1], [30, 1], [3, 1], [4, 1]];
  const runs = splitLineByRect(line, RECT);
  assert.equal(runs.length, 2);
  assert.deepEqual(runs[0][0], [1, 1]);
  assert.deepEqual(runs[1].at(-1), [4, 1]);
});

test('splitLineByRect keeps nothing when the line never touches the rectangle', () => {
  assert.deepEqual(splitLineByRect([[20, 20], [30, 30]], RECT), []);
});
