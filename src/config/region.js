/**
 * The one coverage constant for the whole app: Israel, Gaza and a margin
 * (south Lebanon, southern Syria, eastern Mediterranean). Degrees.
 * Every region filter, default camera and coverage view reads this.
 */
export const REGION_BBOX = Object.freeze({
  south: 29,
  north: 35.5,
  west: 32,
  east: 37.5,
});

/** Whether a point is inside the region. Edges are inside; bad input is outside. */
export function inRegion(lat, lon, bbox = REGION_BBOX) {
  if (typeof lat !== 'number' || typeof lon !== 'number') return false;
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) return false;
  return (
    lat >= bbox.south &&
    lat <= bbox.north &&
    lon >= bbox.west &&
    lon <= bbox.east
  );
}

/** Midpoint of the region. */
export function regionCenter(bbox = REGION_BBOX) {
  return {
    lat: (bbox.south + bbox.north) / 2,
    lon: (bbox.west + bbox.east) / 2,
  };
}
