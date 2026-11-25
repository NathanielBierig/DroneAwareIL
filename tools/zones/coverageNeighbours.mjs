// Which neighbour areas count as "zone data covered" (design:
// docs/superpowers/specs/2026-11-25-coverage-extension-design.md, addendum).
// A neighbour (Lebanon, Syria, Egypt for Sinai) leaves the grey "no zone data"
// wash only when OpenAIP returned at least MIN_NEIGHBOUR_ZONES airspaces that
// touch the region box for that country; thin data stays grey so a covered look
// is never claimed over an empty area ("empty is not clear"). Pure: no files.
import { intersection as martinezIntersection } from 'martinez-polygon-clipping';
import { convertOpenAipAirspaces } from './openaipZones.mjs';

/** OpenAIP country code to the Natural Earth iso id used in the countries pack. */
export const NEIGHBOURS = Object.freeze({ LB: 'LBN', SY: 'SYR', EG: 'EGY' });
/** My estimate of "more than one stray zone". Change here and in the design doc together. */
export const MIN_NEIGHBOUR_ZONES = 5;

/** @returns {Record<string, number>} zones touching the region, per neighbour code. */
export function neighbourCounts(items, bbox) {
  const converted = convertOpenAipAirspaces(items, { asOf: '1970-01-01', bbox });
  const counts = Object.fromEntries(Object.keys(NEIGHBOURS).map((code) => [code, 0]));
  for (const feature of converted.features) {
    const code = feature.properties.STATE;
    if (code in counts) counts[code] += 1;
  }
  return counts;
}

/** Neighbour codes whose count reaches the minimum, in NEIGHBOURS order. */
export function coveredNeighbours(counts, min = MIN_NEIGHBOUR_ZONES) {
  return Object.keys(NEIGHBOURS).filter((code) => (counts[code] ?? 0) >= min);
}

const asMulti = (geometry) =>
  typeof geometry?.[0]?.[0]?.[0] === 'number' ? [geometry] : geometry;

/**
 * Intersect polygons (each `[outer, ...holes]`, closed rings of [lon, lat]) with
 * the region box. A throwing clipper or an empty result gives `[]`: no coverage
 * is claimed when the geometry cannot be trusted.
 */
export function clipToRegion(polygons, bbox, intersection = martinezIntersection) {
  const box = [
    [
      [bbox.west, bbox.south],
      [bbox.east, bbox.south],
      [bbox.east, bbox.north],
      [bbox.west, bbox.north],
      [bbox.west, bbox.south],
    ],
  ];
  const out = [];
  try {
    for (const polygon of polygons) {
      const clipped = intersection([polygon], [box]);
      if (clipped?.length) out.push(...asMulti(clipped));
    }
  } catch {
    return [];
  }
  return out;
}
