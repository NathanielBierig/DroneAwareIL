/**
 * The Gaza Strip, for the red dashed "unverified" outline (owner decision
 * 2026-11-24, see docs/DECISIONS.md): it is the part of Natural Earth's
 * "Palestine" (the partial-coverage tier) that lies entirely west of 34.75 E.
 * The West Bank, the other part, lies east of it. Pure: no renderer types.
 */

/** Every vertex of the Strip is west of this longitude; the West Bank's are east. */
export const GAZA_EAST_LON = 34.75;

/**
 * @param {Array<Array<Array<[number, number]>>>} partialPolygons each
 *   `[exterior, ...holes]` of `[lon, lat]`
 * @returns {Array} the Strip's polygons (one, with today's data)
 */
export const gazaPolygons = (partialPolygons) =>
  partialPolygons.filter((polygon) =>
    polygon[0].every(([lon]) => lon < GAZA_EAST_LON),
  );
