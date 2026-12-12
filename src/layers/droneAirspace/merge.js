/**
 * Merge overlapping zones into one shape per tier, so 94 overlapping outlines
 * read as one red area and one orange area. Pure: no renderer types. The
 * unmerged zones stay the clickable ones; this only changes what is outlined.
 */
// A named import: the browser gets martinez's ESM build (no default export),
// Node its UMD build (which also has `union` by name).
import { union as martinezUnion } from 'martinez-polygon-clipping';
import { droneAirspaceAccent } from './cards.js';

/**
 * Red = an official area, orange = everything else: the same rule as each
 * zone's own colour (by TYPE_CODE), so the outline and the fill agree.
 */
export const tierOf = (row) =>
  droneAirspaceAccent(row.typeCode) === droneAirspaceAccent('C') ? 'red' : 'orange';

/** A Polygon is [ring, ...]; a MultiPolygon is [[ring, ...], ...]. */
const asMulti = (geometry) =>
  typeof geometry[0]?.[0]?.[0] === 'number' ? [geometry] : geometry;

/**
 * One tier's polygons merged, or the unmerged polygons if the merge throws or
 * returns nothing (degenerate boundaries must never blank the zones).
 */
function unionAll(polygons, union) {
  if (polygons.length < 2) return polygons;
  try {
    let merged = [polygons[0]];
    for (let i = 1; i < polygons.length; i++) {
      const next = union(merged, [polygons[i]]);
      if (!next) return polygons;
      merged = asMulti(next);
    }
    return merged;
  } catch {
    return polygons;
  }
}

/**
 * @param {Array<{category: string, polygons: Array}>} rows
 * @param {Function} [union] martinez union, injectable for tests
 * @returns {{red: Array, orange: Array}} polygons, each `[exterior, ...holes]`
 */
export function mergeByTier(rows, union = martinezUnion) {
  const tiers = { red: [], orange: [] };
  for (const row of rows) tiers[tierOf(row)].push(...row.polygons);
  return {
    red: unionAll(tiers.red, union),
    orange: unionAll(tiers.orange, union),
  };
}
