// Hard rule (CLAUDE.md, ticket 26): no code path may look up or show military
// installation names, from any source (Overpass, OpenFreeMap tiles, Google
// Places, anything), whether a layer is hidden or not. This guard fails if any
// such lookup comes back.
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { OSM_PRESETS } from './data/osmPresets.js';
import { sanitizeOverpassBody } from '../server/providers/overpass/query.js';
import { decodeOpenFreeMapTile } from './sources/openFreeMap.js';
import { createStandaloneLayerSources } from './standalone/layerSources.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SELF = fileURLToPath(import.meta.url);

/** Runtime source files under src/ and server/ (no tests, fixtures or data). */
function runtimeFiles() {
  const out = [];
  const walk = (dir) => {
    for (const name of readdirSync(dir)) {
      const full = path.join(dir, name);
      if (statSync(full).isDirectory()) {
        if (
          ['node_modules', 'local_data', 'fixtures', 'testSupport'].includes(
            name,
          )
        )
          continue;
        walk(full);
      } else if (
        /\.(js|mjs|vue)$/.test(name) &&
        !/\.test\.mjs$/.test(name) &&
        full !== SELF
      ) {
        out.push(full);
      }
    }
  };
  walk(path.join(ROOT, 'src'));
  walk(path.join(ROOT, 'server'));
  return out;
}

// Each pattern is a way a military-name lookup used to happen.
const FORBIDDEN = [
  [/\/api\/military-installations/, 'the military installations proxy route'],
  [/military installation/i, 'a "military installation" search'],
  [
    /["'`]landuse["'`]\s*,\s*["'`]military["'`]/,
    'an OSM landuse=military filter',
  ],
  [/landuse\s*=\s*["']?military/i, 'an Overpass landuse=military query'],
  [/\[\s*"?military"?\s*!?[=~]/, 'an Overpass [military=...] filter'],
  [/\[military\]/, 'an Overpass [military] key filter'],
  [
    /class\s*!==?\s*['"]military['"]/,
    'decoding military polygons from map tiles',
  ],
  [/classifyGoogleMilitaryPlace/, 'the Google Places military classifier'],
  [/layers\/installations\//, 'an import of the removed installations layer'],
  [/militaryTileGeometry/, 'the military tile geometry module'],
  [/createInstallationSource/, 'an installation source'],
];

test('no runtime file contains a military-name lookup', () => {
  const hits = [];
  for (const file of runtimeFiles()) {
    const text = readFileSync(file, 'utf8');
    for (const [pattern, what] of FORBIDDEN)
      if (pattern.test(text))
        hits.push(`${path.relative(ROOT, file)}: ${what}`);
  }
  assert.deepEqual(hits, []);
});

test('the installations layer and its lookup modules are gone', () => {
  for (const removed of [
    'src/layers/installations',
    'src/data/militaryInstallations.js',
    'src/data/militaryInstallationData.js',
    'src/data/installationNames.js',
    'src/sources/militaryTileGeometry.js',
    'server/providers/military-installations.js',
    'server/providers/military-installations',
  ])
    assert.equal(existsSync(path.join(ROOT, removed)), false, removed);
  const pkg = JSON.parse(readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
  assert.deepEqual(
    Object.keys(pkg.exports).filter((key) => /installation/i.test(key)),
    [],
  );
});

test('the place search has no military preset', () => {
  for (const [id, preset] of Object.entries(OSM_PRESETS)) {
    assert.doesNotMatch(id, /militar/i);
    for (const [key, value] of preset.tags)
      assert.doesNotMatch(`${key}=${value}`, /militar/i, id);
  }
});

test('the shared Overpass proxy refuses any military query', () => {
  for (const query of [
    '[out:json];nwr["landuse"="military"](31,34,31.1,34.1);out center;',
    '[out:json];nwr[military=base](around:1000,31.5,34.8);out;',
    '[out:json];nwr["name"~"Military"](around:1000,31.5,34.8);out;',
  ]) {
    const result = sanitizeOverpassBody(`data=${encodeURIComponent(query)}`);
    assert.equal(result.ok, false, query);
    assert.match(result.error, /military/i);
  }
  const roads = sanitizeOverpassBody(
    `data=${encodeURIComponent('[out:json];way["highway"="primary"](31,34,31.1,34.1);out geom;')}`,
  );
  assert.equal(roads.ok, true);
});

test('OpenFreeMap tiles decode roads only, never military land use', () => {
  const bytes = readFileSync(
    new URL('./data/fixtures/ofm-camp-mabry-12-935-1685.pbf', import.meta.url),
  );
  assert.deepEqual(Object.keys(decodeOpenFreeMapTile(bytes, 12, 935, 1685)), [
    'roads',
  ]);
});

test('no standalone source or catalog layer serves installations', () => {
  const sources = createStandaloneLayerSources(
    {},
    {
      createMapTiles: () => ({
        clear() {},
        getMetadata: async () => ({}),
        fetchBounds: async () => ({ tiles: [] }),
      }),
    },
  );
  assert.equal(Object.hasOwn(sources, 'installations'), false);
  for (const file of ['src/app/catalog.js', 'src/app/constructCatalog.js'])
    assert.doesNotMatch(
      readFileSync(path.join(ROOT, file), 'utf8'),
      /military-installations|Installations/,
      file,
    );
});
