import {
  METERS_PER_DEGREE,
  REGION_BBOX,
  regionCenter,
  regionFramingHeightM,
} from './region.js';

/**
 * The camera lock (practical map design, step 3): the camera stays over the
 * region plus this margin, in degrees. An estimate of "a little room", not a
 * boundary; the design doc's default.
 */
export const LOCK_MARGIN_DEG = 0.3;

/**
 * Lowest the camera may go, in metres above the ground (issue 98). OpenStreetMap's deepest
 * tiles (level 19) are about 0.25 m a pixel here, and lower than this only
 * stretches them into a blur. Measured 2026-12-27: they load at this height
 * and are drawn at 0.8 (laptop), 0.9 (phone) and 1.2 (1920x1080) screen
 * pixels for each tile pixel.
 */
export const LOCK_MIN_HEIGHT_M = 200;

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
 * Up to this height the camera may pan over the whole lock box, in metres: the
 * highest home view (a phone's, `homeView.js`).
 */
export const FULL_PAN_HEIGHT_M = 330_000;

/**
 * Where the camera may be for the view it has. Zoom holds the ground under
 * the pointer still, so zooming out off-centre slides the middle of the map
 * away; with the whole box open at every height, that ended with Israel at
 * the screen's edge. Above `FULL_PAN_HEIGHT_M` the room to pan narrows
 * steadily, and at the ceiling the view stays within the box (or centred on
 * it, where the view is the larger of the two).
 *
 * An estimate, like the ceiling: flat ground, camera looking straight down.
 *
 * @param {{height: number, fovy?: number, aspectRatio?: number,
 *   heading?: number}} view Angles in radians, `height` metres.
 * @returns {{south: number, north: number, west: number, east: number}}
 */
export function lockBoxForView(
  { height, fovy, aspectRatio, heading },
  box = lockBox(),
) {
  const ceiling = lockMaxHeightM(box);
  const climb = Math.min(
    1,
    (height - FULL_PAN_HEIGHT_M) / (ceiling - FULL_PAN_HEIGHT_M),
  );
  if (!(climb > 0)) return box;
  const up =
    height * Math.tan((Number.isFinite(fovy) ? fovy : Math.PI / 3) / 2);
  const across = up * (Number.isFinite(aspectRatio) ? aspectRatio : 1);
  const turn = Number.isFinite(heading) ? heading : 0;
  const cos = Math.abs(Math.cos(turn));
  const sin = Math.abs(Math.sin(turn));
  const { lat, lon } = regionCenter(box);
  const seenLat = (cos * up + sin * across) / METERS_PER_DEGREE;
  const seenLon =
    (cos * across + sin * up) /
    (METERS_PER_DEGREE * Math.cos((lat * Math.PI) / 180));
  const room = (half, seen) => half - climb * Math.min(half, seen);
  const roomLat = room((box.north - box.south) / 2, seenLat);
  const roomLon = room((box.east - box.west) / 2, seenLon);
  return {
    south: lat - roomLat,
    north: lat + roomLat,
    west: lon - roomLon,
    east: lon + roomLon,
  };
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
