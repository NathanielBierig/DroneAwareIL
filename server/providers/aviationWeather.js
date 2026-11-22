import {
  CIVIL_STATION_IDS,
  normalizeMetars,
  normalizeTafs,
} from '../../src/sources/aviationWeather.js';
import { coalesceProxyRequest, readResponseJsonCapped } from './common/http.js';
import { makeRateLimiter, clientKey } from './common/rate-limit.js';

// AviationWeather.gov Data API (US government, no key). Verified 2026-11-22:
// at most 100 requests per minute for all clients, a custom User-Agent is
// requested, and CORS is not allowed, so browsers must come through this
// proxy. METARs update about hourly, so one upstream call serves everyone for
// ten minutes. Only a fixed list of civil stations is ever requested: a
// caller cannot choose stations, and military airfields are never asked for.
const UPSTREAM_BASE = 'https://aviationweather.gov/api/data';
const USER_AGENT = 'osint-drone-map-weather-proxy/1.0';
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

/**
 * The products this proxy serves. Each has its own cache; the rate limit and
 * the upstream cooldown are shared, because upstream limits all clients as one.
 * A TAF is a FORECAST: it is labelled one, and an expired TAF is no data.
 */
const PRODUCTS = {
  metar: {
    path: 'metar',
    params: { hours: String(HOURS) },
    normalize: normalizeMetars,
    keep: () => true,
    notice:
      'A station with no report is not clear weather: treat it as no data. Reports are observations, not forecasts.',
  },
  taf: {
    path: 'taf',
    params: {},
    normalize: normalizeTafs,
    keep: (row, nowMs) => row.validTo > nowMs,
    notice:
      'Forecast, not an observation: a TAF is a prediction by a forecaster and can be wrong. A station with no current TAF is no data, not clear weather. Awareness only, not for flight decisions.',
  },
};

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
  const entries = new Map(); // product -> { value, savedAt }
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

  const ageOf = (product) => {
    const entry = entries.get(product);
    if (!entry) return Infinity;
    const elapsed = monotonicNow() - entry.savedAt;
    return elapsed < 0 ? Infinity : elapsed;
  };

  async function load(product) {
    const spec = PRODUCTS[product];
    const url = new URL(`${UPSTREAM_BASE}/${spec.path}`);
    url.searchParams.set('ids', CIVIL_STATION_IDS.join(','));
    url.searchParams.set('format', 'json');
    for (const [key, value] of Object.entries(spec.params))
      url.searchParams.set(key, value);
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
    const rows = spec.normalize(payload).filter((r) => spec.keep(r, now()));
    const reported = new Set(rows.map((r) => r.icao));
    return {
      product,
      fetchedAt: now(),
      source: 'aviationweather.gov',
      stations: CIVIL_STATION_IDS,
      rows,
      missing: CIVIL_STATION_IDS.filter((id) => !reported.has(id)),
      notice: spec.notice,
    };
  }

  async function acquire(product) {
    const current = () => entries.get(product);
    if (ageOf(product) < CACHE_MS)
      return { value: current().value, ageMs: ageOf(product) };
    try {
      if (monotonicNow() < cooldownUntil)
        throw Object.assign(new Error('cooling_down'), {
          status: cooldownStatus,
        });
      const { promise } = coalesceProxyRequest(inFlight, product, async () => {
        const value = await load(product);
        const saved = { value, savedAt: monotonicNow() };
        entries.set(product, saved);
        return saved;
      });
      await promise;
      return { value: current().value, ageMs: ageOf(product) };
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
      if (ageOf(product) <= STALE_MAX_MS)
        return { value: current().value, ageMs: ageOf(product), stale: true };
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
    const product = path.slice(1);
    if (!Object.hasOwn(PRODUCTS, product))
      return json(404, { error: 'unknown_route' });
    if (!allow(clientKey(req)))
      return json(429, { error: 'rate_limited' }, { retryAfterS: 60 });
    try {
      const { value, ageMs, stale } = await acquire(product);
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
