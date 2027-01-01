import { ZONE_COVERAGE } from './zoneCoverage.js';

/** Ray casting. `ring` is [[lon, lat], ...]; works with a closed or open ring. */
export function pointInRing(lat, lon, ring) {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i];
    const [xj, yj] = ring[j];
    if (
      yi > lat !== yj > lat &&
      lon < ((xj - xi) * (lat - yi)) / (yj - yi) + xi
    )
      inside = !inside;
  }
  return inside;
}

/** Whether zone data covers this spot: the core area (Israel, Gaza and the West Bank), as Natural Earth draws it. */
export function inZoneDataCoverage(lat, lon) {
  return ZONE_COVERAGE.polygons.some(
    ([outer, ...holes]) =>
      pointInRing(lat, lon, outer) &&
      !holes.some((hole) => pointInRing(lat, lon, hole)),
  );
}
