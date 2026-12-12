/**
 * The "no zone data" area: the coverage region with the area our zone data
 * covers cut out, drawn grey so empty ground is never read as clear. Fill only,
 * no outline, no label on the map itself (the legend carries it).
 */

import outlineData from '../../data/basemap/outlineBasemap.json' with { type: 'json' };
import { msg, t } from '../../i18n/index.js';

/** Neutral grey, an RGB triple. Never an orange or red zone colour. */
export const NO_DATA_COLOR = Object.freeze([140, 146, 156]);
export const NO_DATA_FILL_ALPHA = 0.15;
/**
 * The wash covers everything the base map draws, so it never ends in a visible
 * rectangle inside the picture (it used to stop at the region box).
 */
export const NO_DATA_EXTENT = Object.freeze({ ...outlineData.meta.extent });

/**
 * Rings [outer, ...holes] of [lon, lat] for one polygon: the bbox, with the
 * outer ring of each covered part as a hole.
 * @param {{south: number, north: number, west: number, east: number}} bbox
 * @param {Array<Array<Array<[number, number]>>>} coveredPolygons
 */
export function noDataRings(bbox, coveredPolygons) {
  const outer = [
    [bbox.west, bbox.south],
    [bbox.east, bbox.south],
    [bbox.east, bbox.north],
    [bbox.west, bbox.north],
    [bbox.west, bbox.south],
  ];
  return [outer, ...coveredPolygons.map(([ring]) => ring)];
}

/**
 * Countries outside the covered area whose zones we draw, by the STATE code a
 * row carries. Outside Israel, Gaza and the West Bank we hold only indicative
 * airport buffers (OurAirports, src/data/zones/regional-zones.geojson).
 */
const OUTSIDE_COUNTRY_NAMES = Object.freeze({
  EG: msg('Egypt'),
  JO: msg('Jordan'),
  SY: msg('Syria'),
  LB: msg('Lebanon'),
});

/** Names of the outside countries that have at least one zone row, in a fixed order. */
export function outsideZoneCountries(rows) {
  const states = new Set((rows ?? []).map((row) => row?.state).filter(Boolean));
  return Object.keys(OUTSIDE_COUNTRY_NAMES)
    .filter((code) => states.has(code))
    .map((code) => t(OUTSIDE_COUNTRY_NAMES[code]));
}

/**
 * The key line for the grey area: what we hold there, said plainly, and that
 * nothing drawn is no zone data, not clear.
 */
export function noDataKeyLabel(rows) {
  const countries = outsideZoneCountries(rows);
  return countries.length
    ? t(
        'Outside Israel, Gaza and the West Bank we hold only indicative airport buffers ({countries}). An area with nothing drawn has no zone data, which is not clear.',
        { countries: countries.join(', ') },
      )
    : t(
        'Outside Israel, Gaza and the West Bank we hold no zone data. An area with nothing drawn has no zone data, which is not clear.',
      );
}
