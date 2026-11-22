import { inRegion } from '../../config/region.js';

/** Aircraft above this are not part of the low-altitude picture: 10,000 ft in metres. */
export const LOW_ALTITUDE_CEILING_M = 3048;

/**
 * Whether the region fork shows this aircraft observation.
 *
 * Accepts only civil aircraft inside the coverage region that are on the
 * ground or at a known altitude at or below the ceiling. Military aircraft are
 * always rejected (hard rule: no military positions). An unknown altitude is
 * rejected, never treated as ground level.
 *
 * Fails closed: until `isMilitaryReady()` says the military classification has
 * loaded and is recent, every aircraft is rejected. An empty classifier means
 * "not known yet", not "no military aircraft".
 *
 * @param {{id: string, latitude?: number, longitude?: number,
 *   baroAltitudeM?: number|null, ellipsoidAltitudeM?: number|null,
 *   onGround?: boolean}} observation A flights record observation.
 * @param {{isMilitary: (icao24: string) => boolean,
 *   isMilitaryReady: () => boolean, maxAltitudeM?: number}} options
 */
export function acceptRegionAircraft(
  observation,
  { isMilitary, isMilitaryReady, maxAltitudeM = LOW_ALTITUDE_CEILING_M } = {},
) {
  if (typeof isMilitary !== 'function')
    throw new TypeError('A military classifier is required');
  if (typeof isMilitaryReady !== 'function')
    throw new TypeError('A military classifier readiness check is required');
  if (!isMilitaryReady()) return false;
  if (isMilitary(observation.id)) return false;
  if (!inRegion(observation.latitude, observation.longitude)) return false;
  if (observation.onGround === true) return true;
  const altitudeM = Number.isFinite(observation.baroAltitudeM)
    ? observation.baroAltitudeM
    : observation.ellipsoidAltitudeM;
  return Number.isFinite(altitudeM) && altitudeM <= maxAltitudeM;
}
