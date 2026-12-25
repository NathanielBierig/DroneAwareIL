import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  FLEET_MODEL_BASE,
  aircraftModelSpec,
  emitterCategory,
  fleetModelSet,
  loadFleetModelSet,
  namedFleetModels,
  placeScale,
  resetFleetModelSet,
  resolveAircraft,
} from './fleetModels.js';
import { FLEET_TRAIL_ANCHORS } from './fleetTrailAnchors.js';
import {
  centrelineSegments,
  distanceToSurface,
  fleetMesh,
  measuredTrailAnchor,
  readGlb,
  vertexBounds,
} from '../testSupport/fleetGlb.mjs';

const ROOT = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '../..',
);
const DIR = path.join(ROOT, 'public', 'models', 'fleet');
const json = (name) =>
  JSON.parse(fs.readFileSync(path.join(DIR, name), 'utf8'));
const catalog = json('catalog.json');
const types = json('types.json');
const set = { catalog, types };

// A slice of the set's types.json and catalog.json, as the resolver's own
// reference tests use, so these read independently of later model changes.
const sliceTypes = {
  aircraft: {
    A320: ['a320', 37.57],
    A21N: ['a320', 44.51],
    A319: ['a320', 33.84],
    B38M: ['b738', 39.52],
    ZVEH: ['car', 4.61],
    GRND: ['radio_mast', 1.9],
  },
  helicopters: { EC35: ['ec35', 10.2] },
  aircraft_callsign: {
    ZVEH: [
      { prefixes: ['FIRE'], model: 'fire_truck', length: 11.01 },
      { prefixes: ['PUSH', 'TUG'], model: 'pushback', length: 6 },
      { prefixes: ['DEICER', 'SQUID', 'SQB'], model: 'van', length: 5.51 },
    ],
  },
  categories: { A1: ['c172', 8.3] },
  default_aircraft: ['generic_plane', 36],
};
const model = (category, file, length, beam, clearance) => ({
  category,
  file,
  min: [0, 0, 0],
  max: [0, 0, 0],
  length,
  beam,
  clearance,
  tris: 1,
  icon: 'jet',
});
const sliceCatalog = {
  a320: model('aircraft', 'aircraft/a320.glb', 37.57, 35.6, 3.063),
};

test('aircraft resolve by type, then emitter category, then the generic plane', () => {
  assert.deepEqual(resolveAircraft(sliceTypes, 'A320'), {
    model: 'a320',
    length: 37.57,
  });
  assert.deepEqual(resolveAircraft(sliceTypes, ' b38m '), {
    model: 'b738',
    length: 39.52,
  });
  assert.equal(resolveAircraft(sliceTypes, 'EC35').model, 'ec35');
  assert.deepEqual(resolveAircraft(sliceTypes, 'ZZZZ', 'A1'), {
    model: 'c172',
    length: 8.3,
  });
  assert.deepEqual(resolveAircraft(sliceTypes, undefined, 'Q9'), {
    model: 'generic_plane',
    length: 36,
  });
});

test('airport vehicles (ZVEH) by callsign, first rule wins, else the type: spaces and case ignored', () => {
  const zveh = (callsign) =>
    resolveAircraft(sliceTypes, 'ZVEH', undefined, callsign);
  assert.deepEqual(zveh('FIRE 2'), { model: 'fire_truck', length: 11.01 });
  assert.deepEqual(resolveAircraft(sliceTypes, 'zveh', undefined, ' fire2 '), {
    model: 'fire_truck',
    length: 11.01,
  });
  assert.equal(zveh('PUSH 14').model, 'pushback');
  assert.equal(zveh('TUG3').model, 'pushback');
  assert.deepEqual(zveh('DEICER 4'), { model: 'van', length: 5.51 });
  assert.equal(zveh('SQUID20').model, 'van');
  assert.equal(zveh('SQB9').model, 'van');
  assert.equal(zveh('S Q B 9').model, 'van');
  assert.deepEqual(zveh('LEADER 7'), { model: 'car', length: 4.61 });
  assert.deepEqual(zveh(undefined), { model: 'car', length: 4.61 });
  // Callsign rules belong to their type: a fire-named airliner is still an airliner.
  assert.equal(
    resolveAircraft(sliceTypes, 'A320', undefined, 'FIRE1').model,
    'a320',
  );
  assert.deepEqual(resolveAircraft(sliceTypes, 'GRND', undefined, 'RX5'), {
    model: 'radio_mast',
    length: 1.9,
  });
});

test('scale: aircraft by the type length', () => {
  const a320 = sliceCatalog.a320;
  const [sx, sy, sz] = placeScale(a320, 44.51);
  assert.ok(Math.abs(sx - 44.51 / 37.57) < 1e-12);
  assert.equal(sy, sx);
  assert.equal(sz, sx);
  assert.deepEqual(placeScale(a320, null), [1, 1, 1]);
});

test('every model the type map names is in the catalog, and its file is a GLB on disk', () => {
  for (const name of namedFleetModels(types))
    assert.ok(
      catalog[name],
      `${name}: named by types.json but not in the catalog`,
    );
  assert.equal(catalog.generic_plane?.category, 'aircraft');
  let total = 0;
  for (const [name, entry] of Object.entries(catalog)) {
    const file = path.join(DIR, entry.file);
    assert.ok(fs.existsSync(file), `${name}: ${entry.file} is missing`);
    const bytes = fs.readFileSync(file);
    assert.equal(bytes.subarray(0, 4).toString('latin1'), 'glTF', name);
    assert.ok(entry.length > 0, name);
    assert.ok(entry.tris <= 50_000, name);
    total += bytes.length;
  }
  // The set ships with the repository and loads up front: keep it small.
  assert.ok(total < 3 * 1024 * 1024, `fleet GLBs total ${total} bytes`);
});

test('no model marks a colour to take from a route', () => {
  for (const [name, entry] of Object.entries(catalog)) {
    const { json: gltf } = readGlb(path.join(DIR, entry.file));
    for (const mesh of gltf.meshes)
      for (const primitive of mesh.primitives)
        assert.equal('_TINT' in primitive.attributes, false, name);
  }
});

test('aircraft specs: airport vehicles by callsign, ground stations as a mast, as the set says', () => {
  const zveh = (callsign) =>
    aircraftModelSpec(set, { typeCode: 'ZVEH', category: 'UNKNOWN', callsign })
      .model;
  assert.equal(zveh('FIRE 2'), 'fire_truck');
  assert.equal(zveh('PUSHBACK1'), 'pushback');
  assert.equal(zveh('TUG 4'), 'pushback');
  assert.equal(zveh('DEICER 4'), 'van');
  assert.equal(zveh('SQUID20'), 'van');
  assert.equal(zveh('SQB9'), 'van');
  assert.equal(zveh('LEADER 7'), 'car');
  assert.equal(zveh('AOPS'), 'car');
  assert.equal(zveh(null), 'car');
  const mast = aircraftModelSpec(set, { typeCode: 'GRND', callsign: 'RX5' });
  assert.equal(mast.model, 'radio_mast');
  assert.equal(mast.scale, 1);
});

test('a callsign rule outranks the class model of a type the map lacks', () => {
  const ruled = {
    ...set,
    types: {
      ...set.types,
      aircraft_callsign: {
        ...set.types.aircraft_callsign,
        PUMA: [{ prefixes: ['FIRE'], model: 'fire_truck', length: 11.01 }],
      },
    },
  };
  assert.equal(
    aircraftModelSpec(ruled, { typeCode: 'PUMA', callsign: 'FIRE 1' }).model,
    'fire_truck',
  );
  // No rule matched: the class model, as before.
  assert.equal(
    aircraftModelSpec(ruled, { typeCode: 'PUMA', callsign: 'RESCUE1' }).model,
    'generic_heli',
  );
});

test('aircraft specs: by type, then class for an unlisted type, then emitter category', () => {
  assert.equal(aircraftModelSpec(set, { typeCode: 'A320' }).model, 'a320');
  assert.equal(aircraftModelSpec(set, { type: 'b744' }).model, 'b744');
  // An unlisted fast jet is still a fast jet, not the generic airliner.
  assert.equal(
    aircraftModelSpec(set, { typeCode: 'FA18', category: 'A3' }).model,
    't38',
  );
  assert.equal(aircraftModelSpec(set, { typeCode: 'MQ9' }).model, 'mq9');
  assert.equal(
    aircraftModelSpec(set, { typeCode: 'PUMA' }).model,
    'generic_heli',
  );
  // An unlisted type of no special class falls to its category.
  assert.equal(
    aircraftModelSpec(set, { typeCode: 'ZZZZ', category: 'A5' }).model,
    'b77w',
  );
  // A state vector's integer category: 8 is rotorcraft (A7), 2 light (A1).
  assert.equal(emitterCategory(8), 'A7');
  assert.equal(emitterCategory('a3'), 'A3');
  assert.equal(emitterCategory(1), undefined);
  assert.equal(aircraftModelSpec(set, { category: 8 }).model, 'generic_heli');
  assert.equal(aircraftModelSpec(set, { category: 2 }).model, 'c172');
  assert.equal(aircraftModelSpec(set, {}).model, types.default_aircraft[0]);
});

test('aircraft specs are life size, standing on their scaled clearance', () => {
  const spec = aircraftModelSpec(set, { typeCode: 'A21N' });
  const [, length] = types.aircraft.A21N;
  assert.equal(spec.model, types.aircraft.A21N[0]);
  assert.ok(Math.abs(spec.length - length) < 1e-9);
  assert.ok(Math.abs(spec.scale - length / catalog[spec.model].length) < 1e-12);
  assert.ok(
    Math.abs(spec.clearanceM - catalog[spec.model].clearance * spec.scale) <
      1e-12,
  );
  assert.equal(spec.url, `${FLEET_MODEL_BASE}${catalog[spec.model].file}`);
  assert.ok(
    spec.nativeRadiusM * spec.scale > 25 &&
      spec.nativeRadiusM * spec.scale < 60,
  );
  assert.deepEqual(spec.trailAnchorNative, FLEET_TRAIL_ANCHORS[spec.model]);
  // A grounded service vehicle and an obstacle are drawn as built: the
  // tower's 60 m is its height, not a length to stretch it to.
  const tower = aircraftModelSpec(set, { category: 'C3' });
  assert.equal(tower.model, 'tower');
  assert.equal(tower.scale, 1);
  assert.equal(aircraftModelSpec(set, { category: 'C1' }).scale, 1);
});

test('a model missing from the catalog falls back to the default of its kind', () => {
  const thin = {
    catalog: { ...catalog },
    types: {
      ...types,
      aircraft: { ...types.aircraft, XXXX: ['no_such_model', 20] },
    },
  };
  assert.equal(
    aircraftModelSpec(thin, { typeCode: 'XXXX' }).model,
    types.default_aircraft[0],
  );
});

const ANCHORED = Object.entries(catalog).filter(([, entry]) =>
  ['aircraft', 'helicopters', 'other'].includes(entry.category),
);

test('every aircraft-layer model has a trail anchor on its real aft-belly hull', async () => {
  assert.deepEqual(
    new Set(Object.keys(FLEET_TRAIL_ANCHORS)),
    new Set(ANCHORED.map(([name]) => name)),
    're-run scripts/measure-fleet-trail-anchors.mjs',
  );
  for (const [name, entry] of ANCHORED) {
    const mesh = await fleetMesh(path.join(DIR, entry.file));
    const { min, max } = vertexBounds(mesh.verts);
    const anchor = FLEET_TRAIL_ANCHORS[name];
    // On the hull, not in the air beside it.
    const offHull = distanceToSurface(anchor, mesh.verts, mesh.tris);
    assert.ok(
      offHull <= 1e-3,
      `${name}: trail anchor is ${offHull.toFixed(4)} m off the hull`,
    );
    // Aft of the middle, so the head segment does not run into the body.
    assert.ok(
      anchor[0] > (min[0] + max[0]) / 2,
      `${name}: trail anchor is not aft`,
    );
    // Nothing of the centreline hangs lower at or behind its station.
    const lowest = centrelineSegments(mesh.verts, mesh.tris)
      .flat()
      .filter((p) => p[0] >= anchor[0] - 1e-3)
      .reduce((low, p) => Math.min(low, p[1]), Infinity);
    assert.ok(
      anchor[1] <= lowest + 1e-3,
      `${name}: trail anchor is above the hull aft of it`,
    );
    assert.equal(anchor[2], 0, `${name}: trail anchor is off the centreline`);
    // And it is the construction, re-derived.
    const measured = measuredTrailAnchor(mesh);
    for (const axis of [0, 1])
      assert.ok(
        Math.abs(anchor[axis] - measured[axis]) <= 1e-3,
        `${name} axis ${axis}: table ${anchor[axis]} vs measured ${measured[axis].toFixed(4)}`,
      );
  }
});

test('catalog bounds match the GLBs they describe', async () => {
  for (const [name, entry] of Object.entries(catalog)) {
    const { min, max } = vertexBounds(
      (await fleetMesh(path.join(DIR, entry.file))).verts,
    );
    // The catalog is Z up (glTF Y), glTF Z across.
    const tolerance = 0.01 * Math.max(1, entry.length);
    assert.ok(Math.abs(min[0] - entry.min[0]) <= tolerance, `${name} min x`);
    assert.ok(Math.abs(max[0] - entry.max[0]) <= tolerance, `${name} max x`);
    assert.ok(Math.abs(min[1] - entry.min[2]) <= tolerance, `${name} min up`);
    assert.ok(
      Math.abs(-min[1] - entry.clearance) <= tolerance,
      `${name} clearance`,
    );
    assert.ok(
      Math.abs(max[2] - min[2] - (entry.max[1] - entry.min[1])) <= tolerance,
      `${name} beam`,
    );
  }
});

test('the model set loads once, every GLB up front, shared by every layer', async () => {
  resetFleetModelSet();
  const requested = [];
  const fetchImpl = async (url) => {
    requested.push(url);
    const file = path.join(ROOT, 'public', url.replace(/^\/app/, ''));
    if (!fs.existsSync(file)) return { ok: false, status: 404 };
    const bytes = fs.readFileSync(file);
    return {
      ok: true,
      json: async () => JSON.parse(bytes.toString('utf8')),
      arrayBuffer: async () =>
        bytes.buffer.slice(
          bytes.byteOffset,
          bytes.byteOffset + bytes.byteLength,
        ),
    };
  };
  const resolveAsset = (url) => `/app${url}`;
  const [first, second] = await Promise.all([
    loadFleetModelSet({ resolveAsset, fetchImpl }),
    loadFleetModelSet({ resolveAsset, fetchImpl }),
  ]);
  assert.equal(first, second);
  assert.equal(fleetModelSet(), first);
  assert.equal(first.bytes.size, Object.keys(catalog).length);
  assert.equal(requested.length, Object.keys(catalog).length + 2);
  assert.ok(requested.every((url) => url.startsWith('/app/models/fleet/')));
  assert.ok(first.totalBytes > 0 && Number.isFinite(first.loadMs));
  await loadFleetModelSet({ resolveAsset, fetchImpl });
  assert.equal(requested.length, Object.keys(catalog).length + 2);
  resetFleetModelSet();
});
