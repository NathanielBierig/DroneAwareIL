import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { MAP_STACKS } from './catalog.js';
import { createDefaultMapSources } from './defaultSources.js';
import { globeMapEngine } from './globeEngine.js';
import { CABLE_GLOBE_STACK_IDS } from '../layers/submarineCables/policy.js';
import { normalizeStackId } from '../voice/gevActions.js';
import { HOME_HASH } from '../config/homeView.js';
import { worldPixel } from './outlineBasemap/geometry.js';

const stack = MAP_STACKS.find((s) => s.id === 'outline');

test('the outline stack is in the map catalog with a plain, non-keyed definition', () => {
  assert.ok(stack, 'catalog entry');
  assert.equal(stack.requiresIon, false);
  assert.equal(stack.kind, 'outline');
  assert.ok(stack.label && stack.shortLabel);
});

test('its source builds imagery through the engine, with the Natural Earth credit', () => {
  const calls = [];
  const engine = {
    imagery: new Proxy({}, { get: (_, name) => () => (calls.push(name), { made: name }) }),
    terrain: {},
  };
  const { sources } = createDefaultMapSources({ engine });
  const source = sources.find((s) => s.descriptor.id === 'outline');
  assert.ok(source, 'a source for the outline stack');
  assert.deepEqual(source.imagery(), { made: 'outline' });
  assert.deepEqual(calls, ['outline']);
  assert.match(source.credit, /Natural Earth/);
  assert.equal(source.tileFailureFallback.id, 'osm');
});

test('the globe port engine (the one the app really runs) gets a canvas spec, not OSM', () => {
  // The app's imagery goes through this engine and the renderer's `canvas`
  // imagery kind. An OSM stand-in here showed OSM under the outline label.
  const spec = globeMapEngine.imagery.outline();
  assert.equal(spec.kind, 'canvas');
  assert.equal(spec.tiling, 'webMercator');
  assert.equal(spec.tileSize, 512);
  assert.ok(spec.maxLevel >= 12);
  assert.match(spec.credit.text, /Natural Earth/);
  assert.equal(typeof spec.drawTile, 'function');
  assert.ok(!('url' in spec) || !/openstreetmap/.test(spec.url ?? ''));
});

test('its drawTile paints the requested tile on the canvas it is given', async () => {
  const log = [];
  const ctx = {};
  for (const m of [
    'save', 'restore', 'beginPath', 'rect', 'clip', 'moveTo', 'lineTo', 'closePath',
    'fill', 'stroke', 'setLineDash', 'fillRect', 'fillText', 'strokeText', 'arc',
  ])
    ctx[m] = (...a) => log.push({ m, a });
  const canvas = { getContext: (kind) => (kind === '2d' ? ctx : null) };
  // The level-8 tile that holds Tel Aviv (512 px tiles).
  const w = worldPixel(34.7818, 32.0853, 8, 512);
  const tile = { x: Math.floor(w.x / 512), y: Math.floor(w.y / 512), level: 8 };
  await globeMapEngine.imagery.outline().drawTile(tile, canvas);
  assert.ok(log.some((c) => c.m === 'fillRect'), 'the tile was painted');
  assert.ok(log.some((c) => c.m === 'fillText' && c.a[0] === 'Tel Aviv'), 'with a city name');
});

test('zoomed in, a street tile that fails to load falls back to the plain outline', async (t) => {
  const asked = [];
  t.mock.method(globalThis, 'fetch', async (url) => {
    asked.push(String(url));
    throw new Error('offline');
  });
  const log = [];
  const ctx = {};
  for (const m of [
    'save', 'restore', 'beginPath', 'rect', 'clip', 'moveTo', 'lineTo', 'closePath',
    'fill', 'stroke', 'setLineDash', 'fillRect', 'fillText', 'strokeText', 'arc',
  ])
    ctx[m] = (...a) => log.push({ m, a });
  const canvas = { getContext: (kind) => (kind === '2d' ? ctx : null) };
  const w = worldPixel(34.7818, 32.0853, 12, 512);
  const tile = { x: Math.floor(w.x / 512), y: Math.floor(w.y / 512), level: 12 };
  await globeMapEngine.imagery.outline().drawTile(tile, canvas);
  assert.ok(asked.length > 0 && asked.every((u) => u.startsWith('https://tile.openstreetmap.org/13/')));
  assert.ok(log.some((c) => c.m === 'fillRect'), 'the plain outline was painted instead');
});

test('the submarine cable layer treats it as a globe stack (the cable drawing works on it)', () => {
  assert.ok(CABLE_GLOBE_STACK_IDS.has('outline'));
});

test('voice: "outline", "simple map" and "white map" all pick it', () => {
  for (const word of ['outline', 'simple map', 'simple', 'white map', 'natural earth'])
    assert.equal(normalizeStackId(word), 'outline', word);
});

test('the voice action schema lists it as a choice', () => {
  const source = readFileSync(new URL('../voice/actionSchemas.js', import.meta.url), 'utf8');
  assert.match(source, /'outline'/);
});

test('the home view opens on the outline map, not the dark one', () => {
  assert.match(HOME_HASH, /[&#]map=outline(&|$)/);
  assert.ok(!HOME_HASH.includes('carto-dark'));
});
