/**
 * @module fleetModels
 * @description The project's procedural fleet models (`public/models/fleet/`):
 * which model draws an aircraft or an airport vehicle, and at what size, from the set's `catalog.json` (each model's file, bounds,
 * length, beam, clearance and icon class) and `types.json` (which model
 * draws which type, and the fallbacks).
 *
 * Every model is metres, glTF Y-up, nose toward local -X, origin at the body
 * centre (an aircraft's fuselage axis, a road vehicle's road), and is drawn life size: a type's published
 * length over the model's built length is its scale.
 *
 * The resolvers are plain functions over the parsed JSON; `loadFleetModelSet`
 * fetches the JSON and every GLB once, up front, so no model is fetched
 * mid-session.
 */

import { classifyAircraft } from './aircraftClass.js';
import { readPartTable } from '../render/modelParts.js';
import { FLEET_TRAIL_ANCHORS } from './fleetTrailAnchors.js';

/** Where the model set is served, relative to the application base. */
export const FLEET_MODEL_BASE = '/models/fleet/';

/** The model a known aircraft class draws when its type has no entry. */
const CLASS_MODELS = Object.freeze({
  light: 'c172',
  glider: 'glider',
  turboprop: 'at72',
  widebody: 'b789',
  quadjet: 'b744',
  helicopter: 'generic_heli',
  fastjet: 't38',
  bizjet: 'c56x',
  uav: 'mq9',
});

/** A state vector's integer aircraft category (index 17) → ADS-B emitter category. */
const STATE_VECTOR_EMITTER_CATEGORY = Object.freeze({
  2: 'A1',
  3: 'A2',
  4: 'A3',
  5: 'A4',
  6: 'A5',
  7: 'A6',
  8: 'A7',
  9: 'B1',
  10: 'B2',
  11: 'B3',
  12: 'B4',
  14: 'B6',
  15: 'B7',
  16: 'C1',
  17: 'C2',
  18: 'C3',
  19: 'C4',
  20: 'C5',
});

/**
 * The model for an aircraft of ICAO type `type` (A320, B738, R44), ADS-B
 * emitter category `category` and callsign `callsign`: the first of the
 * type's callsign rules (`aircraft_callsign`) the callsign matches, else the
 * type's, else the category's, else `default_aircraft`. An airport vehicle
 * (type ZVEH) is a fire truck, tug or van by its callsign, else a car.
 * @param {object} types Parsed `types.json`.
 * @param {string} [type]
 * @param {string} [category]
 * @param {string} [callsign]
 * @returns {{model: string, length: number|null}}
 */
export function resolveAircraft(types, type, category, callsign) {
  const t = type?.trim().toUpperCase();
  const index = aircraftCallsignRule(types, t, callsign);
  if (index >= 0) {
    const rule = types.aircraft_callsign[t][index];
    return { model: rule.model, length: rule.length };
  }
  const [model, length] =
    (t && (types.aircraft[t] ?? types.helicopters[t])) ||
    (category && types.categories[category]) ||
    types.default_aircraft;
  return { model, length };
}

/**
 * A callsign as the rules read it: upper case, spaces removed.
 * @param {string} callsign
 * @returns {string}
 */
function callsignKey(callsign) {
  return String(callsign).toUpperCase().replace(/\s+/g, '');
}

/**
 * Which of type `type`'s callsign rules (`types.json`'s
 * `aircraft_callsign[type]`, each `{prefixes, model, length}`, first match
 * wins) `callsign` matches: its index, -1 when none does or the type has
 * none. A callsign matches a rule when, upper-cased with spaces removed, it
 * starts with one of the rule's prefixes.
 * @param {object} types Parsed `types.json`.
 * @param {string|null} [type] ICAO type.
 * @param {string|null} [callsign]
 * @returns {number}
 */
export function aircraftCallsignRule(types, type, callsign) {
  const t = String(type ?? '')
    .trim()
    .toUpperCase();
  const rules = t ? types.aircraft_callsign?.[t] : undefined;
  if (!rules || !callsign) return -1;
  const c = callsignKey(callsign);
  return rules.findIndex((rule) =>
    rule.prefixes.some((prefix) => c.startsWith(callsignKey(prefix))),
  );
}

/**
 * Whether an aircraft of ICAO type `type` picks its model by callsign.
 * @param {object} types Parsed `types.json`.
 * @param {string|null} [type]
 * @returns {boolean}
 */
export function aircraftModelByCallsign(types, type) {
  const t = String(type ?? '')
    .trim()
    .toUpperCase();
  return Boolean(t && types.aircraft_callsign?.[t]);
}

/**
 * An aircraft category as an ADS-B emitter category: an emitter string as
 * given ("A3"), or a state vector's integer category mapped to one.
 * @param {string|number|null|undefined} category
 * @returns {string|undefined}
 */
export function emitterCategory(category) {
  if (typeof category === 'number')
    return STATE_VECTOR_EMITTER_CATEGORY[category] || undefined;
  const text = String(category ?? '')
    .trim()
    .toUpperCase();
  if (/^\d+$/.test(text)) return STATE_VECTOR_EMITTER_CATEGORY[Number(text)];
  return /^[A-D][0-7]$/.test(text) ? text : undefined;
}

/**
 * The scale of model `model` drawn `length` metres long, along the model's
 * length, beam and height.
 * @param {object} model Catalog entry.
 * @param {number|null} length
 * @returns {[number, number, number]}
 */
export function placeScale(model, length) {
  if (length === null || length === undefined || !(model.length > 0))
    return [1, 1, 1];
  const sx = length / model.length;
  return [sx, sx, sx];
}

/** Half the diagonal of a model's bounds: the radius Cesium bounds it by. */
function boundingRadius(model) {
  const [x0, y0, z0] = model.min;
  const [x1, y1, z1] = model.max;
  return Math.hypot(x1 - x0, y1 - y0, z1 - z0) / 2;
}

/**
 * The drawing of model `name` at `length` metres: what the layers place.
 *
 * `scale` is the uniform scale (along the model's length) a Cesium Model
 * takes; `scaleXYZ` the model's length, beam and height scales. `clearanceM` is how far the model reaches
 * below its origin at that scale (wheels below an aircraft's axis): a grounded aircraft stands its origin that far up.
 * `nativeRadiusM` (unscaled), `visualCenterNative`
 * and `trailAnchorNative` (raw glTF axes, unscaled) serve the aircraft
 * layers' pixel-size, bracket and trail geometry.
 * @param {{catalog: object, types: object}} set
 * @param {string} name Catalog model name.
 * @param {number|null} length Metres along the body; null draws it as built.
 * @returns {object}
 */
export function fleetModelSpec(set, name, length) {
  const model = set.catalog[name];
  // Ground vehicles, balloons and obstacles are built at the size their type
  // names (a tower's 60 m is its height, not a length to scale to).
  const drawnLength = model.category === 'other' ? null : length;
  const scaleXYZ = placeScale(model, drawnLength);
  return Object.freeze({
    model: name,
    url: FLEET_MODEL_BASE + model.file,
    category: model.category,
    icon: model.icon,
    length: model.length * scaleXYZ[0],
    scale: scaleXYZ[0],
    scaleXYZ: Object.freeze(scaleXYZ),
    clearanceM: model.clearance * scaleXYZ[2],
    nativeRadiusM: boundingRadius(model),
    visualCenterNative: CENTRED,
    trailAnchorNative: FLEET_TRAIL_ANCHORS[name] || CENTRED,
    key: `${name}@${scaleXYZ.map((s) => s.toFixed(4)).join('x')}`,
  });
}

const CENTRED = Object.freeze([0, 0, 0]);

/** `resolved` drawn from `set`, its model replaced by `fallback` when the catalog lacks it. */
function specOf(set, resolved, fallback) {
  const known = set.catalog[resolved.model] ? resolved : fallback(resolved);
  return fleetModelSpec(set, known.model, known.length);
}

/**
 * The model an aircraft is drawn with. The type's callsign rules (an airport
 * vehicle by its callsign), then the type's entry; then, for a
 * type the map lacks, the model of its class (a fast jet, a helicopter, a
 * glider) when the type names one; then the emitter category's; then
 * `default_aircraft`.
 * @param {{catalog: object, types: object}} set
 * @param {{typeCode?: string|null, type?: string|null,
 *   category?: string|number|null, callsign?: string|null}} aircraft
 * @returns {object} {@link fleetModelSpec}
 */
export function aircraftModelSpec(
  set,
  { typeCode, type, category, callsign } = {},
) {
  const { types, catalog } = set;
  const code = String(typeCode ?? type ?? '')
    .trim()
    .toUpperCase();
  const emitter = emitterCategory(category);
  const sign = callsign ? String(callsign) : undefined;
  let resolved = resolveAircraft(types, code, emitter, sign);
  // A callsign rule names the model outright; a type's class only stands in
  // for a type the map lacks.
  const ruled = aircraftCallsignRule(types, code, sign) >= 0;
  const typed = code && (types.aircraft[code] || types.helicopters[code]);
  if (!ruled && !typed && code) {
    const model = CLASS_MODELS[classifyAircraft({ typeCode: code })];
    if (model && catalog[model])
      resolved = { model, length: catalog[model].length };
  }
  return specOf(set, resolved, () => ({
    model: types.default_aircraft[0],
    length: types.default_aircraft[1],
  }));
}

/**
 * Every model the type map names, defaults and fallbacks included.
 * @param {object} types Parsed `types.json`.
 * @returns {Set<string>}
 */
export function namedFleetModels(types) {
  const pairs = (map) => Object.values(map).map(([model]) => model);
  return new Set([
    ...pairs(types.aircraft),
    ...pairs(types.helicopters),
    ...pairs(types.categories),
    ...Object.values(types.aircraft_callsign ?? {}).flatMap((rules) =>
      rules.map((rule) => rule.model),
    ),
    types.default_aircraft[0],
    ...Object.values(CLASS_MODELS),
  ]);
}

/** Each loaded set's part tables by model name (null for a model without one). */
const partTables = new WeakMap();

/**
 * The part table of model `name` in a loaded set, read once from its GLB:
 * which moving parts it has (`render/modelParts.js`); null for a model
 * without one, or whose GLB did not load.
 * @param {{bytes?: Map<string, Uint8Array>}|null|undefined} set
 * @param {string|null|undefined} name
 * @returns {import('../render/modelParts').PartTable|null}
 */
export function fleetPartTable(set, name) {
  const bytes = name ? set?.bytes?.get(name) : undefined;
  if (!bytes) return null;
  let tables = partTables.get(set);
  if (!tables) partTables.set(set, (tables = new Map()));
  if (!tables.has(name)) {
    let table = null;
    try {
      table = readPartTable(bytes);
    } catch {
      // A malformed table: the model draws whole.
    }
    tables.set(name, table);
  }
  return tables.get(name);
}

let loading = null;
let loaded = null;

/**
 * The model set once {@link loadFleetModelSet} has loaded it, else null.
 * @returns {object|null}
 */
export function fleetModelSet() {
  return loaded;
}

/**
 * The load a layer has started (resolving to the set), or null when none
 * has: for a view that needs the set but does not fetch it itself.
 * @returns {Promise<object>|null}
 */
export function fleetModelSetLoading() {
  return loading;
}

/**
 * Fetch the model set once for every layer: `catalog.json`, `types.json` and
 * every GLB the catalog names, all up front, so no model is fetched while a
 * session runs. Resolves to `{catalog, types, bytes, loadMs, totalBytes}`,
 * `bytes` holding each model's GLB by name; a GLB that fails to load is left
 * out (that model then draws nothing and its entities stay icons).
 * @param {{resolveAsset?: (url: string) => string,
 *   fetchImpl?: typeof fetch, now?: () => number}} [options]
 * @returns {Promise<object>}
 */
export function loadFleetModelSet({
  resolveAsset = (url) => url,
  fetchImpl = globalThis.fetch,
  now = () => globalThis.performance?.now?.() ?? Date.now(),
} = {}) {
  if (loading) return loading;
  const started = now();
  const json = async (name) => {
    const response = await fetchImpl(resolveAsset(FLEET_MODEL_BASE + name));
    if (!response.ok) throw new Error(`${name}: HTTP ${response.status}`);
    return response.json();
  };
  loading = (async () => {
    const [catalog, types] = await Promise.all([
      json('catalog.json'),
      json('types.json'),
    ]);
    const bytes = new Map();
    let totalBytes = 0;
    await Promise.all(
      Object.entries(catalog).map(async ([name, model]) => {
        try {
          const response = await fetchImpl(
            resolveAsset(FLEET_MODEL_BASE + model.file),
          );
          if (!response.ok) return;
          const glb = new Uint8Array(await response.arrayBuffer());
          bytes.set(name, glb);
          totalBytes += glb.byteLength;
        } catch {
          /* that model draws nothing; its entities stay icons */
        }
      }),
    );
    loaded = Object.freeze({
      catalog,
      types,
      bytes,
      loadMs: now() - started,
      totalBytes,
    });
    console.info(
      `[Fleet] ${bytes.size}/${Object.keys(catalog).length} models ` +
        `(${(totalBytes / 1048576).toFixed(2)} MB) loaded in ${Math.round(loaded.loadMs)} ms`,
    );
    return loaded;
  })();
  // A failed catalog load may be retried by the next layer that starts.
  loading.catch(() => {
    loading = null;
  });
  return loading;
}

/** Forget the loaded set (tests). */
export function resetFleetModelSet() {
  loading = null;
  loaded = null;
}
