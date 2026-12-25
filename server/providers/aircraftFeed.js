import { createRegionFeed } from './aircraft/regionFeed.js';
import {
  adsbLolKeyFromEnv,
  gnssPollerFromEnv,
  GNSS_POLL_ANCHOR,
  GNSS_POLL_INTERVAL_MS,
} from './gnssIntegrity.js';

/** The one adsb.lol read that flights, the military filter and GNSS share. */
export function regionFeedFromEnv(env = process.env) {
  const pollMs =
    gnssPollerFromEnv({ ...env, GEV_GNSS_POLLER: 'on' })?.intervalMs ??
    GNSS_POLL_INTERVAL_MS;
  return createRegionFeed({
    anchor: GNSS_POLL_ANCHOR,
    // A little under the poll interval, so every poll is a fresh read.
    ttlMs: pollMs - 5000,
    apiKey: adsbLolKeyFromEnv(env),
  });
}
