import {
  WIND_ALL_POINTS,
  WIND_REFRESH_MINUTES,
  normalizeWind,
  windQueryParams,
} from '../../src/sources/openMeteoWind.js';
import { coalesceProxyRequest, readResponseJsonCapped } from './common/http.js';
import { makeRateLimiter, clientKey } from './common/rate-limit.js';
import { encodedBody, gzipBody } from './common/compress.js';

// Open-Meteo forecast API. Terms read 2026-11-22 (docs/sources.md): free for
// non-commercial use, CC BY 4.0, under 10,000 calls per day. One call covers
// every fixed point, and one cached answer serves every browser, so this uses
// about 50 upstream calls a day. A caller cannot choose coordinates. The data
// is model output: a forecast, never an observation.
const UPSTREAM = 'https://api.open-meteo.com/v1/forecast';
const USER_AGENT = 'osint-drone-map-wind-proxy/1.0';
// Sized with the point list: see windCallWeight() in src/sources/openMeteoWind.js.
const CACHE_MS = WIND_REFRESH_MINUTES * 60_000;
/** Older than this, wind is not served as if current, even when upstream is down. */
const STALE_MAX_MS = 3 * 3_600_000;
const FAILURE_COOLDOWN_MS = 15_000;
const COOLDOWN_MIN_MS = 5_000;
const COOLDOWN_MAX_MS = 3_600_000;
const DEFAULT_COOLDOWN_MS = 60_000;
const MAX_RESPONSE_BYTES = 4 * 1024 * 1024;
const TIMEOUT_MS = 10_000;
const NOTICE =
  'Model forecast, not an observation: wind can differ from this at the site. Gusts are given at 10 m only. Awareness only, not for flight decisions.';
const ATTRIBUTION = 'Weather data by Open-Meteo.com (CC BY 4.0)';

/** Cooldown (ms) an upstream 429 earns, honouring a sane Retry-After. */
function cooldownMs(raw) {
  const seconds = Number(raw);
  if (raw && Number.isFinite(seconds) && seconds > 0)
    return Math.min(COOLDOWN_MAX_MS, Math.max(COOLDOWN_MIN_MS, seconds * 1000));
  return DEFAULT_COOLDOWN_MS;
}

/** Fixed-origin, cached wind route for dev and preview. */
export function openMeteoWindProxy({
  fetchImpl = (...args) => globalThis.fetch(...args),
  now = () => Date.now(),
  monotonicNow = () => performance.now(),
  warn = (...args) => console.warn(...args),
} = {}) {
  let entry = null; // { value, savedAt }
  const inFlight = new Map();
  const allow = makeRateLimiter({
    windowMs: 60_000,
    max: 60,
    globalMax: 600,
    now: monotonicNow,
  });
  let cooldownUntil = 0;
  let cooldownStatus = 502;
  let cooldownRetryS = 60;

  const ageOf = () => {
    if (!entry) return Infinity;
    const elapsed = monotonicNow() - entry.savedAt;
    return elapsed < 0 ? Infinity : elapsed;
  };

  async function load() {
    const url = new URL(UPSTREAM);
    for (const [key, value] of Object.entries(windQueryParams()))
      url.searchParams.set(key, value);
    const response = await fetchImpl(url.toString(), {
      signal: AbortSignal.timeout(TIMEOUT_MS),
      redirect: 'error',
      headers: { Accept: 'application/json', 'User-Agent': USER_AGENT },
    });
    if (response.status === 429) {
      await response.body?.cancel?.();
      const ms = cooldownMs(response.headers.get('retry-after'));
      cooldownUntil = monotonicNow() + ms;
      cooldownStatus = 429;
      cooldownRetryS = Math.ceil(ms / 1000);
      throw Object.assign(new Error('upstream_rate_limited'), { status: 429 });
    }
    if (!response.ok) {
      await response.body?.cancel?.();
      throw new Error('upstream_unavailable');
    }
    const rows = normalizeWind(
      await readResponseJsonCapped(response, MAX_RESPONSE_BYTES),
    );
    return {
      product: 'wind',
      fetchedAt: now(),
      source: 'open-meteo.com',
      attribution: ATTRIBUTION,
      points: WIND_ALL_POINTS.map((p) => p.icao),
      rows,
      notice: NOTICE,
    };
  }

  async function acquire() {
    if (ageOf() < CACHE_MS) return { value: entry.value, ageMs: ageOf() };
    try {
      if (monotonicNow() < cooldownUntil)
        throw Object.assign(new Error('cooling_down'), {
          status: cooldownStatus,
        });
      const { promise } = coalesceProxyRequest(inFlight, 'wind', async () => {
        const value = await load();
        entry = { value, savedAt: monotonicNow() };
        return entry;
      });
      await promise;
      return { value: entry.value, ageMs: ageOf() };
    } catch (error) {
      if (error.status !== 429 && error.message !== 'cooling_down') {
        cooldownUntil = Math.max(
          cooldownUntil,
          monotonicNow() + FAILURE_COOLDOWN_MS,
        );
        cooldownStatus = 502;
        cooldownRetryS = Math.ceil(FAILURE_COOLDOWN_MS / 1000);
        warn('[open-meteo-wind] upstream error:', error.message);
      }
      // Serve the last copy only while it is still recent enough to mean something.
      if (ageOf() <= STALE_MAX_MS)
        return { value: entry.value, ageMs: ageOf(), stale: true };
      throw error;
    }
  }

  async function handler(req, res) {
    const json = (status, value, { stale = false, retryAfterS = 60 } = {}) => {
      if (res.destroyed) return;
      res.writeHead(status, {
        'Content-Type': 'application/json',
        'Cache-Control': 'no-store',
        ...(status === 405 ? { Allow: 'GET' } : {}),
        ...([429, 502].includes(status)
          ? { 'Retry-After': String(retryAfterS) }
          : {}),
        ...(stale ? { 'X-Data-Stale': 'true' } : {}),
      });
      res.end(JSON.stringify(value));
    };
    if (req.method !== 'GET') return json(405, { error: 'method_not_allowed' });
    const path = (req.url || '/').split('?')[0];
    if (path !== '/wind') return json(404, { error: 'unknown_route' });
    if (!allow(clientKey(req)))
      return json(429, { error: 'rate_limited' }, { retryAfterS: 60 });
    try {
      const { value, ageMs, stale } = await acquire();
      // About 0.7 MB of JSON on every page load: gzip it (owner, 2026-12-21).
      // ageMs differs per request, so this compresses per request (async,
      // a few ms) rather than caching one compressed copy.
      const identity = JSON.stringify({
        ...value,
        ageMs,
        ...(stale ? { stale: true } : {}),
      });
      const encoded = encodedBody(
        req,
        identity,
        await gzipBody(identity).catch(() => null),
      );
      if (res.destroyed) return;
      res.writeHead(200, {
        'Content-Type': 'application/json',
        'Cache-Control': 'no-store',
        ...(stale ? { 'X-Data-Stale': 'true' } : {}),
        ...encoded.headers,
      });
      res.end(encoded.body);
    } catch (error) {
      const retryAfterS = Math.max(1, cooldownRetryS);
      if (error.status === 429)
        return json(429, { error: 'open_meteo_rate_limited' }, { retryAfterS });
      json(502, { error: 'open_meteo_unavailable' }, { retryAfterS });
    }
  }

  return {
    name: 'open-meteo-wind',
    configureServer({ middlewares }) {
      middlewares.use('/api/open-meteo', handler);
    },
    configurePreviewServer({ middlewares }) {
      middlewares.use('/api/open-meteo', handler);
    },
  };
}
