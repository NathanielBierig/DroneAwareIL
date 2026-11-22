// The per-observation rule, kept identical to the app's classifier
// (`gev-nic-nacp-v2` in src/layers/gnss/records.js) so research and map agree.
import {
  GNSS_NACP_THRESHOLD,
  GNSS_NIC_THRESHOLD,
} from '../../../src/layers/gnss/records.js';

/**
 * Whether one observation reports low navigation accuracy: an interference
 * indicator, not a cause. Unknown values are not evidence either way.
 * Callers keep only position source `adsb_icao` and DO-260 versions 1 and 2.
 *
 * @param {{nic: number|null, nacp: number|null}} observation
 */
export function isDegraded({ nic, nacp }) {
  if (nacp !== null && nacp < GNSS_NACP_THRESHOLD) return true;
  if (nic !== null && nic < GNSS_NIC_THRESHOLD) {
    // The upstream exception: an unknown NIC of 0 with a good NACp.
    return !(nic === 0 && nacp !== null && nacp >= 10);
  }
  return false;
}
