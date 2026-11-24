// Convert OpenAIP airspace records into this fork's zone GeoJSON.
// OpenAIP is community data (CC BY-NC 4.0, attribution required), so every
// zone is orange: "unconfirmed", never red. The altitude and type enums below
// follow the OpenAIP Core API docs and were checked against a live Israel
// response on 2026-11-23 (78 airspaces, polygons only, feet and flight levels).

const SOURCE = 'OpenAIP airspaces (https://www.openaip.net)';
const LICENCE =
  'OpenAIP data is CC BY-NC 4.0 (non-commercial, attribution required). Community data, not official.';
const GENERIC_NAME = 'Restricted area (community data, unconfirmed)';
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

// Israel and Palestine (Gaza, West Bank), both in scope (owner, 2026-11-24).
const COUNTRIES = new Set(['IL', 'PS']);

/**
 * @param {object[]} items OpenAIP /airspaces items (already fetched, country IL or PS).
 * @param {{asOf: string}} options as_of date, YYYY-MM-DD.
 */
export function convertOpenAipAirspaces(items, { asOf }) {
  const features = [];
  let skipped = 0;
  for (const it of Array.isArray(items) ? items : []) {
    const geometryOk =
      it?.geometry &&
      (it.geometry.type === 'Polygon' || it.geometry.type === 'MultiPolygon');
    if (!it || !it._id || !COUNTRIES.has(it.country) || !geometryOk) {
      skipped += 1;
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
        TYPE_CODE: 'U',
        CATEGORY: categoryOf(it.type),
        CONT_AGENT: `Source: OpenAIP (CC BY-NC 4.0), community data, not an official restriction. As of ${asOf}.`,
        STATE: 'IL',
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
    note: 'Community airspace data. Not official, not for navigation. Israel only; outside Israel is no data.',
    skipped,
    features,
  };
}
