import {
  CIVIL_STATION_IDS,
  normalizeMetars,
} from '../../src/sources/aviationWeather.js';
import { coalesceProxyRequest, readResponseJsonCapped } from './common/http.js';
import { makeRateLimiter, clientKey } from './common/rate-limit.js';

// AviationWeather.gov Data API (US government, no key). Verified 2026-11-22:
// at most 100 requests per minute for all clients, a custom User-Agent is
// requested, and CORS is not allowed, so browsers must come through this
// proxy. METARs update about hourly, so one upstream call serves everyone for
// ten minutes. Only a fixed list of civil stations is ever requested: a
// caller cannot choose stations, and military airfields are never asked for.
const UPSTREAM = 'https://aviationweather.gov/api/data/metar';
const USER_AGENT = 'osint-drone-map-metar-proxy/1.0';
const CACHE_MS = 10 * 60_000;
/** Older than this, weather is not served as if current, even when upstream is down. */
const STALE_MAX_MS = 3 * 3_600_000;
const FAILURE_COOLDOWN_MS = 15_000;
const COOLDOWN_MIN_MS = 5_000;
const COOLDOWN_MAX_MS = 3_600_000;
const DEFAULT_COOLDOWN_MS = 60_000;
const MAX_RESPONSE_BYTES = 2 * 1024 * 1024;
const TIMEOUT_MS = 10_000;
const HOURS = 3;
const NOTICE =
  'A station with no report is not clear weather: treat it as no data. Reports are observations, not forecasts.';

/** Cooldown (ms) an upstream 429 earns, honouring a sane Retry-After. */
export function metarCooldownMs(raw) {
  const seconds = Number(raw);
  if (raw && Number.isFinite(seconds) && seconds > 0)
    return Math.min(COOLDOWN_MAX_MS, Math.max(COOLDOWN_MIN_MS, seconds * 1000));
  return DEFAULT_COOLDOWN_MS;
}

/** Fixed-origin, cached METAR route for dev and preview. */
export function aviationWeatherProxy({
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
    url.searchParams.set('ids', CIVIL_STATION_IDS.join(','));
    url.searchParams.set('format', 'json');
    url.searchParams.set('hours', String(HOURS));
    const response = await fetchImpl(url.toString(), {
      signal: AbortSignal.timeout(TIMEOUT_MS),
      redirect: 'error',
      headers: { Accept: 'application/json', 'User-Agent': USER_AGENT },
    });
    if (response.status === 429) {
      await response.body?.cancel?.();
      const ms = metarCooldownMs(response.headers.get('retry-after'));
      cooldownUntil = monotonicNow() + ms;
      cooldownStatus = 429;
      cooldownRetryS = Math.ceil(ms / 1000);
      throw Object.assign(new Error('upstream_rate_limited'), { status: 429 });
    }
    if (!response.ok) {
      await response.body?.cancel?.();
      throw new Error('upstream_unavailable');
    }
    // 204 means a valid request with no data: nobody reported.
    const payload =
      response.status === 204
        ? []
        : await readResponseJsonCapped(response, MAX_RESPONSE_BYTES);
    const rows = normalizeMetars(payload);
    const reported = new Set(rows.map((r) => r.icao));
    return {
      fetchedAt: now(),
      source: 'aviationweather.gov',
      stations: CIVIL_STATION_IDS,
      rows,
      missing: CIVIL_STATION_IDS.filter((id) => !reported.has(id)),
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
      const { promise } = coalesceProxyRequest(inFlight, 'metar', async () => {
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
        warn('[aviation-weather] upstream error:', error.message);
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
    if (path !== '/metar') return json(404, { error: 'unknown_route' });
    if (!allow(clientKey(req)))
      return json(429, { error: 'rate_limited' }, { retryAfterS: 60 });
    try {
      const { value, ageMs, stale } = await acquire();
      json(
        200,
        { ...value, ageMs, ...(stale ? { stale: true } : {}) },
        { stale },
      );
    } catch (error) {
      const retryAfterS = Math.max(1, cooldownRetryS);
      if (error.status === 429)
        return json(
          429,
          { error: 'aviation_weather_rate_limited' },
          { retryAfterS },
        );
      json(502, { error: 'aviation_weather_unavailable' }, { retryAfterS });
    }
  }

  return {
    name: 'aviation-weather',
    configureServer({ middlewares }) {
      middlewares.use('/api/aviation-weather', handler);
    },
    configurePreviewServer({ middlewares }) {
      middlewares.use('/api/aviation-weather', handler);
    },
  };
}
