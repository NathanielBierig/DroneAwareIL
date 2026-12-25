import { createRegionFeed } from './aircraft/regionFeed.js';
import {
  adsbLolKeyFromEnv,
  gnssPollerFromEnv,
  GNSS_POLL_ANCHOR,
  GNSS_POLL_INTERVAL_MS,
} from './gnssIntegrity.js';

/**
 * OpenSky needs a written agreement for use in a live product (their terms,
 * section 3 vi), so it stays off until `GEV_OPENSKY` is switched on.
 *
 * Close this before ever switching it on: OpenSky records carry no military
 * mark, so the server cannot drop them as it does adsb.lol's, and a newly seen
 * military aircraft could show until the browser's lookup refreshes. See
 * docs/KNOWN-ISSUES.md.
 */
export const OPENSKY_ENV = 'GEV_OPENSKY';

/** OpenSky on or off, and the shared feed that replaces it when off. */
export function aircraftFeedFromEnv(env = process.env) {
  const openSky = ['1', 'true', 'yes', 'on'].includes(
    String(env?.[OPENSKY_ENV] ?? '')
      .trim()
      .toLowerCase(),
  );
  if (openSky) return { openSky, regionFeed: null };
  const pollMs =
    gnssPollerFromEnv({ ...env, GEV_GNSS_POLLER: 'on' })?.intervalMs ??
    GNSS_POLL_INTERVAL_MS;
  return {
    openSky,
    regionFeed: createRegionFeed({
      anchor: GNSS_POLL_ANCHOR,
      // A little under the poll interval, so every poll is a fresh read.
      ttlMs: pollMs - 5000,
      apiKey: adsbLolKeyFromEnv(env),
    }),
  };
}
