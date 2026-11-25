// Convert OpenAIP airspace records into this fork's zone GeoJSON.
// OpenAIP is community-maintained data (CC BY-NC 4.0, attribution required).
// Owner decision 2026-11-25: it counts as official enough for red, so restricted,
// danger and prohibited areas carry the official type code C (red) and say how
// they are counted; every other OpenAIP zone stays an unconfirmed orange U. The altitude and type enums below
// follow the OpenAIP Core API docs and were checked against a live Israel
// response on 2026-11-23 (78 airspaces, polygons only, feet and flight levels).

const SOURCE = 'OpenAIP airspaces (https://www.openaip.net)';
const LICENCE =
  'OpenAIP data is CC BY-NC 4.0 (non-commercial, attribution required). Community data, not official.';
const GENERIC_NAME = 'Restricted area (OpenAIP)';
// OpenAIP airspace types: 1 restricted, 2 danger, 3 prohibited. Their names can
// point at defence sites, so the name is dropped and only the generic label
// stays (owner decision 2026-11-22, option B, repo private).
const RESTRICTED_TYPES = new Set([1, 2, 3]);
// Types whose names are kept: 4 control zone, 13 aerodrome traffic zone, 26 control
// area (OpenAIP type numbers, confirmed against the live Israel data 2026-11-23).
const NAMED_TYPES = new Set([4, 13, 26]);
/** Legend category for the layer's toggles: control, restricted or other. */
const categoryOf = (type) =>
  NAMED_TYPES.has(type)
    ? 'control'
    : RESTRICTED_TYPES.has(type)
      ? 'restricted'
      : 'other';
const FEET_PER_METRE = 3.28084;

/** One OpenAIP limit {value, unit, referenceDatum} as the layer's VAL/UOM/CODE. Null if not understood. */
function limitFields(limit, prefix) {
  const none = {
    [`${prefix}_VAL`]: null,
    [`${prefix}_UOM`]: null,
    [`${prefix}_CODE`]: null,
  };
  if (!limit || typeof limit !== 'object' || !Number.isFinite(limit.value))
    return none;
  const { value, unit, referenceDatum } = limit;
  if (unit === 6) {
    return {
      [`${prefix}_VAL`]: value,
      [`${prefix}_UOM`]: 'FL',
      [`${prefix}_CODE`]: 'STD',
    };
  }
  const feet = unit === 0 ? value * FEET_PER_METRE : unit === 1 ? value : null;
  const code =
    referenceDatum === 0 ? 'SFC' : referenceDatum === 1 ? 'MSL' : null;
  if (feet == null || code == null) return none;
  return {
    [`${prefix}_VAL`]: feet,
    [`${prefix}_UOM`]: 'FT',
    [`${prefix}_CODE`]: code,
  };
}

// Core area: Israel and Palestine (Gaza, West Bank), one coverage area (owner,
// 2026-11-25). Neighbour sides wanted too: Lebanon, Syria and Egypt (Sinai).
// Whole countries are fetched for the neighbours, so pass `bbox` to keep only
// zones that touch the region.
const COUNTRIES = new Set(['IL', 'PS', 'LB', 'SY', 'EG']);

/** Bounding box [west, south, east, north] of a Polygon or MultiPolygon, or null. */
function geometryBbox(geometry) {
  let west = Infinity;
  let south = Infinity;
  let east = -Infinity;
  let north = -Infinity;
  const polygons =
    geometry.type === 'Polygon' ? [geometry.coordinates] : geometry.coordinates;
  for (const rings of polygons ?? [])
    for (const [lon, lat] of rings?.[0] ?? []) {
      if (!Number.isFinite(lon) || !Number.isFinite(lat)) continue;
      west = Math.min(west, lon);
      east = Math.max(east, lon);
      south = Math.min(south, lat);
      north = Math.max(north, lat);
    }
  return Number.isFinite(west) ? [west, south, east, north] : null;
}

/** True when the geometry's box touches the region box (edges count). */
function touchesRegion(geometry, region) {
  const box = geometryBbox(geometry);
  if (!box) return false;
  const [west, south, east, north] = box;
  return (
    east >= region.west &&
    west <= region.east &&
    north >= region.south &&
    south <= region.north
  );
}

/**
 * @param {object[]} items OpenAIP /airspaces items (already fetched, country IL, PS, LB, SY or EG).
 * @param {{asOf: string, bbox?: {south: number, north: number, west: number, east: number}}} options
 *   as_of date, YYYY-MM-DD; `bbox` drops items that lie entirely outside the region.
 */
export function convertOpenAipAirspaces(items, { asOf, bbox }) {
  const features = [];
  let skipped = 0;
  let outside = 0;
  for (const it of Array.isArray(items) ? items : []) {
    const geometryOk =
      it?.geometry &&
      (it.geometry.type === 'Polygon' || it.geometry.type === 'MultiPolygon');
    if (!it || !it._id || !COUNTRIES.has(it.country) || !geometryOk) {
      skipped += 1;
      continue;
    }
    if (bbox && !touchesRegion(it.geometry, bbox)) {
      outside += 1;
      continue;
    }
    const name =
      NAMED_TYPES.has(it.type) && typeof it.name === 'string' && it.name.trim()
        ? it.name.trim()
        : RESTRICTED_TYPES.has(it.type)
          ? GENERIC_NAME
          : 'Airspace (community data, unconfirmed)';
    features.push({
      type: 'Feature',
      id: `openaip:${it._id}`,
      properties: {
        NAME: name,
        TYPE_CODE: RESTRICTED_TYPES.has(it.type) ? 'C' : 'U',
        CATEGORY: categoryOf(it.type),
        CONT_AGENT: RESTRICTED_TYPES.has(it.type)
          ? `Source: OpenAIP (CC BY-NC 4.0), counted as an official restriction by the project owner; OpenAIP itself is community-maintained. As of ${asOf}.`
          : `Source: OpenAIP (CC BY-NC 4.0), community data, not an official restriction. As of ${asOf}.`,
        STATE: it.country,
        ...limitFields(it.lowerLimit, 'LOWER'),
        ...limitFields(it.upperLimit, 'UPPER'),
      },
      geometry: it.geometry,
    });
  }
  return {
    type: 'FeatureCollection',
    as_of: asOf,
    source: SOURCE,
    licence: LICENCE,
    note: 'Community airspace data. Not official, not for navigation. Covers the core area and the neighbour sides that were fetched; elsewhere is no data.',
    skipped,
    outside,
    features,
  };
}
