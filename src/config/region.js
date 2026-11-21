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

const METERS_PER_DEGREE = 111_320;

/**
 * Camera height (metres) that frames the whole region, looking straight down.
 * The larger of the north-south and east-west extents governs. An estimate:
 * it assumes a flat Earth over a region this small, and a symmetric view.
 *
 * @param {object} [bbox] The region.
 * @param {number} [fovDegrees] The view angle that must hold the larger side.
 * @param {number} [margin] Multiplier for breathing room around the region.
 */
export function regionFramingHeightM(
  bbox = REGION_BBOX,
  fovDegrees = 60,
  margin = 1.3,
) {
  if (!(fovDegrees > 0 && fovDegrees < 180))
    throw new RangeError('fovDegrees must be between 0 and 180');
  const { lat } = regionCenter(bbox);
  const northSouth = (bbox.north - bbox.south) * METERS_PER_DEGREE;
  const eastWest =
    (bbox.east - bbox.west) *
    METERS_PER_DEGREE *
    Math.cos((lat * Math.PI) / 180);
  const halfExtent = Math.max(northSouth, eastWest) / 2;
  return (
    (halfExtent / Math.tan((fovDegrees * Math.PI) / 360)) * margin
  );
}
