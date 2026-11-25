import { REGION_BBOX, regionCenter, regionFramingHeightM } from './region.js';

/**
 * The camera lock (practical map design, step 3): the camera stays over the
 * region plus this margin, in degrees. An estimate of "a little room", not a
 * boundary; the design doc's default.
 */
export const LOCK_MARGIN_DEG = 0.3;

/** The region box grown by the margin on every side. */
export function lockBox(bbox = REGION_BBOX, marginDeg = LOCK_MARGIN_DEG) {
  return Object.freeze({
    south: bbox.south - marginDeg,
    north: bbox.north + marginDeg,
    west: bbox.west - marginDeg,
    east: bbox.east + marginDeg,
  });
}

/**
 * Highest the camera may go: the height that frames the whole lock box
 * (looking straight down), rounded up to the next 1,000 m. Always above the
 * home view, never a globe.
 */
export function lockMaxHeightM(box = lockBox()) {
  return Math.ceil(regionFramingHeightM(box) / 1000) * 1000;
}

/**
 * Pull a camera position into the lock box. Bad input goes to the centre.
 * @returns {{lat: number, lon: number, moved: boolean}}
 */
export function clampToLockBox(lat, lon, box = lockBox()) {
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) {
    return { ...regionCenter(box), moved: true };
  }
  const clampedLat = Math.min(box.north, Math.max(box.south, lat));
  const clampedLon = Math.min(box.east, Math.max(box.west, lon));
  return {
    lat: clampedLat,
    lon: clampedLon,
    moved: clampedLat !== lat || clampedLon !== lon,
  };
}
