import { readResponseJsonCapped } from '../common/http.js';
import {
  adsbLolKeyFromEnv,
  gnssPollerFromEnv,
  GNSS_POLL_ANCHOR,
  GNSS_POLL_INTERVAL_MS,
} from '../gnssIntegrity.js';

// One adsb.lol read of the whole coverage region, shared by the flights layer,
// the military filter and the GNSS layer. Used while OpenSky is off, so the
// number of upstream reads depends on the clock and never on visitors.

const TIMEOUT_MS = 10_000;
const MAX_BYTES = 8 * 1024 * 1024;
const MIN_KEEP_MS = 15 * 60_000;

/**
 * OpenSky needs a written agreement for use in a live product (their terms,
 * section 3 vi), so it stays off until `GEV_OPENSKY` is switched on.
 */
export const OPENSKY_ENV = 'GEV_OPENSKY';

export function createRegionFeed({
  ttlMs,
  apiKey = null,
  fetchImpl = (...args) => globalThis.fetch(...args),
  now = () => Date.now(),
}) {
  const keepMs = Math.max(MIN_KEEP_MS, 2 * ttlMs);
  let good = null;
  let failure = null;
  let nextReadAt = 0;
  let pending = null;

  async function load() {
    const signal = AbortSignal.timeout(TIMEOUT_MS);
    // Built here, not at import: gnssIntegrity.js and this file import each
    // other by way of opensky.js.
    const { lat, lon } = GNSS_POLL_ANCHOR;
    const url = `https://api.adsb.lol/v2/lat/${lat}/lon/${lon}/dist/250`;
    const response = await fetchImpl(url, {
      signal,
      redirect: 'error',
      headers: {
        Accept: 'application/json',
        'User-Agent': 'gods-eye-view-region-feed/1.0',
        ...(apiKey ? { 'x-api-key': apiKey } : {}),
      },
    });
    if (!response.ok) {
      await response.body?.cancel();
      const retryMs = Number(response.headers.get('retry-after')) * 1000;
      if (retryMs > 0) nextReadAt = Math.max(nextReadAt, now() + retryMs);
      throw Object.assign(new Error(`adsb.lol HTTP ${response.status}`), {
        status: response.status === 429 ? 429 : 502,
      });
    }
    const payload = await readResponseJsonCapped(response, MAX_BYTES, signal);
    if (!Array.isArray(payload?.ac)) throw new Error('invalid_snapshot');
    return { payload, at: now() };
  }

  /** The latest region snapshot; upstream is asked at most once per `ttlMs`. */
  async function read() {
    if (!pending && now() >= nextReadAt) {
      nextReadAt = now() + ttlMs;
      pending = load()
        .then(
          (value) => {
            good = value;
            failure = null;
          },
          (error) => {
            failure = error;
            console.warn('[region-feed]', error?.message || error);
          },
        )
        .finally(() => (pending = null));
    }
    await pending;
    if (good && now() - good.at <= keepMs) return good;
    throw failure ?? new Error('adsb.lol data expired');
  }

  return { read, ttlMs };
}

/** adsb.lol marks military aircraft in bit 1 of `dbFlags`. */
export const isMilitaryRecord = (aircraft) => (aircraft?.dbFlags & 1) === 1;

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
      // A little under the poll interval, so every poll is a fresh read.
      ttlMs: pollMs - 5000,
      apiKey: adsbLolKeyFromEnv(env),
    }),
  };
}
