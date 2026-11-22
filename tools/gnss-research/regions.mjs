// Research regions. Israel is the app's coverage constant; the control is a
// same-day region with no known interference, to estimate the false-positive floor.
import { REGION_BBOX, inRegion } from '../../src/config/region.js';

/** Alps, southern Germany, Austria. */
export const CONTROL_BBOX = Object.freeze({
  south: 46,
  north: 50,
  west: 7,
  east: 15,
});

/**
 * Andøya, northern Norway: the site of Jammertest (18 to 22 September 2023),
 * plus the Tromsø and Bodø air corridors. Used with before and after days.
 */
export const ANDOYA_BBOX = Object.freeze({
  south: 67,
  north: 71.5,
  west: 10,
  east: 24,
});

/** Which research region a position falls in, or null. */
export function regionOf(lat, lon) {
  if (inRegion(lat, lon, REGION_BBOX)) return 'israel';
  if (inRegion(lat, lon, CONTROL_BBOX)) return 'control';
  if (inRegion(lat, lon, ANDOYA_BBOX)) return 'andoya';
  return null;
}
