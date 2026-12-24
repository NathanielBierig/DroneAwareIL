import { createDroneAirspaceSource } from '../layers/droneAirspace/source.js';
import { createAdsbGnssSource } from '../layers/gnss/source.js';

/** Construct the existing reference feeds independently of application setup. */
export function createReferenceSources() {
  return {
    'drone-airspace': createDroneAirspaceSource(),
    'gnss-integrity': createAdsbGnssSource(),
  };
}
