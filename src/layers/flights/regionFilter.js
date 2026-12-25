import { inRegion } from '../../config/region.js';

/** Aircraft above this are not part of the low-altitude picture: 10,000 ft in metres. */
export const LOW_ALTITUDE_CEILING_M = 3048;

/**
 * Whether the region fork shows this aircraft observation.
 *
 * Accepts only aircraft inside the coverage region that are on the ground or
 * at a known altitude at or below the ceiling. An unknown altitude is
 * rejected, never treated as ground level.
 *
 * Fails closed (hard rule: no military positions): every aircraft is rejected
 * unless its snapshot states that the server took military aircraft out.
 *
 * @param {{id: string, latitude?: number, longitude?: number,
 *   baroAltitudeM?: number|null, ellipsoidAltitudeM?: number|null,
 *   onGround?: boolean}} observation A flights record observation.
 * @param {{militaryFiltered?: boolean, maxAltitudeM?: number}} [options]
 */
export function acceptRegionAircraft(
  observation,
  { militaryFiltered, maxAltitudeM = LOW_ALTITUDE_CEILING_M } = {},
) {
  if (militaryFiltered !== true) return false;
  if (!inRegion(observation.latitude, observation.longitude)) return false;
  if (observation.onGround === true) return true;
  const altitudeM = Number.isFinite(observation.baroAltitudeM)
    ? observation.baroAltitudeM
    : observation.ellipsoidAltitudeM;
  return Number.isFinite(altitudeM) && altitudeM <= maxAltitudeM;
}

/**
 * The filter the application gives the flights layer. A snapshot without the
 * server's filter statement is refused whole, so the layer reports the feed as
 * unavailable; each observation is then judged by {@link acceptRegionAircraft},
 * which refuses it again.
 */
export function createCivilRegionPolicy() {
  return {
    acceptSnapshot: (snapshot) => snapshot?.militaryFiltered === true,
    acceptObservation: (observation, snapshot) =>
      acceptRegionAircraft(observation, {
        militaryFiltered: snapshot?.militaryFiltered,
      }),
  };
}
