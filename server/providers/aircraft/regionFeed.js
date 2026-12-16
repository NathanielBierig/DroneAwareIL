import { readResponseJsonCapped } from '../common/http.js';

// One adsb.lol read of the whole coverage region, shared by the flights layer,
// the military filter and the GNSS layer. Used while OpenSky is off, so the
// number of upstream reads depends on the clock and never on visitors.

const TIMEOUT_MS = 10_000;
const MAX_BYTES = 8 * 1024 * 1024;
const MIN_KEEP_MS = 15 * 60_000;
// After adsb.lol says "too many requests" (429), wait longer before asking
// again, doubling each time: asking every few minutes while blocked only uses
// up the daily allowance as it comes back. Reset by the first good read.
export const RATE_LIMIT_BACKOFF_MS = 15 * 60_000;
export const RATE_LIMIT_BACKOFF_MAX_MS = 2 * 60 * 60_000;

export function createRegionFeed({
  anchor,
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
  let rateLimitedInARow = 0;

  async function load() {
    const signal = AbortSignal.timeout(TIMEOUT_MS);
    const { lat, lon } = anchor;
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
      if (response.status === 429) {
        rateLimitedInARow += 1;
        const backoffMs = Math.min(
          RATE_LIMIT_BACKOFF_MAX_MS,
          RATE_LIMIT_BACKOFF_MS * 2 ** (rateLimitedInARow - 1),
        );
        nextReadAt = Math.max(nextReadAt, now() + backoffMs);
        console.warn(
          `[region-feed] adsb.lol says too many requests; next read in ${Math.round((nextReadAt - now()) / 60_000)} min`,
        );
      }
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
            rateLimitedInARow = 0;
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
