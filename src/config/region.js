/**
 * The one coverage constant for the whole app: Israel, Gaza and the West Bank
 * plus a small margin of about 0.5 to 1 degree (the sea, a strip of Lebanon,
 * Syria, Jordan and Sinai). Degrees. Narrowed on 2026-11-24 (owner: "just
 * around Israel and a small periphery"); it was 29 to 35.5 N, 32 to 37.5 E.
 * The numbers are an estimate of "small margin", not a legal boundary.
 * Every region filter, default camera and coverage view reads this.
 */
export const REGION_BBOX = Object.freeze({
  south: 29.3,
  north: 33.5,
  west: 33.0,
  east: 36.8,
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

/** Metres in one degree of latitude, roughly. */
export const METERS_PER_DEGREE = 111_320;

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
  return (halfExtent / Math.tan((fovDegrees * Math.PI) / 360)) * margin;
}
