/**
 * Merge overlapping zones into one shape per tier, so 94 overlapping outlines
 * read as one red area and one orange area. Red wins: it is cut out of orange. Pure: no renderer types. The
 * unmerged zones stay the clickable ones; this only changes what is outlined.
 */
// A named import: the browser gets martinez's ESM build (no default export),
// Node its UMD build (which also has `union` by name).
import {
  diff as martinezDiff,
  union as martinezUnion,
} from 'martinez-polygon-clipping';
import { droneAirspaceAccent } from './cards.js';

/**
 * Red = an official area, orange = everything else: the same rule as each
 * zone's own colour (by TYPE_CODE), so the outline and the fill agree.
 */
export const tierOf = (row) =>
  droneAirspaceAccent(row.typeCode) === droneAirspaceAccent('C')
    ? 'red'
    : 'orange';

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

const bounds = ([exterior]) => {
  const lons = exterior.map(([lon]) => lon);
  const lats = exterior.map(([, lat]) => lat);
  return [
    Math.min(...lons),
    Math.min(...lats),
    Math.max(...lons),
    Math.max(...lats),
  ];
};

const boundsMeet = ([w1, s1, e1, n1], [w2, s2, e2, n2]) =>
  w1 < e2 && w2 < e1 && s1 < n2 && s2 < n1;

/**
 * One orange polygon with red cut out of it, so an overlap is drawn red only.
 * An empty result is correct (orange wholly inside red). If the cut throws or
 * returns nothing usable, keep the polygon unclipped.
 */
function cutRed(polygon, red, diff) {
  let rest = [polygon];
  try {
    for (const cut of red) {
      const next = diff(rest, [cut]);
      if (!next) return [polygon];
      if (!next.length) return [];
      rest = asMulti(next);
    }
    return rest;
  } catch {
    return [polygon];
  }
}

/**
 * Orange with red cut out. Only zones clear of every red area are merged: the
 * others are cut and drawn one by one, because martinez loses and leaves strips
 * (measured near Haifa) when it cuts a merged shape or merges cut pieces.
 */
function orangeWithoutRed(orange, red, union, diff) {
  const redBounds = red.map(bounds);
  const clear = [];
  const cut = [];
  for (const polygon of orange) {
    const own = bounds(polygon);
    const near = red.filter((_, i) => boundsMeet(own, redBounds[i]));
    if (near.length) cut.push(...cutRed(polygon, near, diff));
    else clear.push(polygon);
  }
  return [...unionAll(clear, union), ...cut];
}

/**
 * @param {Array<{category: string, polygons: Array}>} rows
 * @param {Function} [union] martinez union, injectable for tests
 * @param {Function} [diff] martinez diff, injectable for tests
 * @returns {{red: Array, orange: Array}} polygons, each `[exterior, ...holes]`
 */
export function mergeByTier(rows, union = martinezUnion, diff = martinezDiff) {
  const tiers = { red: [], orange: [] };
  for (const row of rows) tiers[tierOf(row)].push(...row.polygons);
  const red = unionAll(tiers.red, union);
  return { red, orange: orangeWithoutRed(tiers.orange, red, union, diff) };
}
