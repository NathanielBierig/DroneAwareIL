/**
 * The "no zone data" area: the coverage region with the area our zone data
 * covers cut out, drawn grey so empty ground is never read as clear. Fill only,
 * no outline, no label on the map itself (the legend carries it).
 */

import outlineData from '../../data/basemap/outlineBasemap.json' with { type: 'json' };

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
