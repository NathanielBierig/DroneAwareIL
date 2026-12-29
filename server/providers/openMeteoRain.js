import {
  RAIN_REFRESH_MINUTES,
  normalizeRain,
  rainCell,
  rainQueryParams,
} from '../../src/sources/openMeteoRain.js';
import { coalesceProxyRequest, readResponseJsonCapped } from './common/http.js';
import { makeRateLimiter, clientKey } from './common/rate-limit.js';

// Open-Meteo forecast API (terms: docs/sources.md), for the rain at a briefed
// spot. A caller names a spot, but only its 0.1 degree cell inside the region is
// ever requested. Kept far from the free 10,000 calls a day: an answer is shared
// for an hour, and new calls stop at a daily cap (the wind uses about 3,800).
const UPSTREAM = 'https://api.open-meteo.com/v1/forecast';
const USER_AGENT = 'osint-drone-map-rain-proxy/1.0';
const CACHE_MS = RAIN_REFRESH_MINUTES * 60_000;
/** Older than this, rain is not served, even when upstream is down. */
const STALE_MAX_MS = 3 * 3_600_000;
const DAY_MS = 24 * 3_600_000;
export const RAIN_DAILY_CALLS = 4000;
/** Every cell of the region fits; this only bounds the memory. */
const MAX_CELLS = 2000;
const COOLDOWN_MS = 60_000;
const FAILURE_COOLDOWN_MS = 15_000;
const MAX_RESPONSE_BYTES = 64 * 1024;
const TIMEOUT_MS = 8_000;

/** Fixed-origin, cached rain route for dev, preview and the hosted site. */
export function openMeteoRainProxy({
  fetchImpl = (...args) => globalThis.fetch(...args),
  now = () => Date.now(),
  monotonicNow = () => performance.now(),
  warn = (...args) => console.warn(...args),
  dailyCalls = RAIN_DAILY_CALLS,
} = {}) {
  const cells = new Map(); // key -> { value, savedAt }
  const inFlight = new Map();
  const allow = makeRateLimiter({
    windowMs: 60_000,
    max: 30,
    globalMax: 300,
    now: monotonicNow,
  });
  let cooldownUntil = 0;
  let dayStart = monotonicNow();
  let calls = 0;

  const spend = () => {
    if (monotonicNow() - dayStart >= DAY_MS) {
      dayStart = monotonicNow();
      calls = 0;
    }
    if (calls >= dailyCalls) throw new Error('daily_cap');
    calls += 1;
  };

  async function load(cell) {
    spend();
    const url = `${UPSTREAM}?${new URLSearchParams(rainQueryParams(cell))}`;
    const response = await fetchImpl(url, {
      signal: AbortSignal.timeout(TIMEOUT_MS),
      redirect: 'error',
      headers: { Accept: 'application/json', 'User-Agent': USER_AGENT },
    });
    if (!response.ok) {
      await response.body?.cancel?.();
      if (response.status === 429) cooldownUntil = monotonicNow() + COOLDOWN_MS;
      throw new Error(`upstream_${response.status}`);
    }
    return {
      product: 'rain',
      fetchedAt: now(),
      source: 'open-meteo.com',
      attribution: 'Weather data by Open-Meteo.com (CC BY 4.0)',
      isForecast: true,
      cell,
      hours: normalizeRain(
        await readResponseJsonCapped(response, MAX_RESPONSE_BYTES),
      ),
    };
  }

  async function acquire(cell) {
    const key = `${cell.lat},${cell.lon}`;
    const kept = cells.get(key);
    const age = kept ? monotonicNow() - kept.savedAt : Infinity;
    if (age < CACHE_MS) return kept.value;
    try {
      if (monotonicNow() < cooldownUntil) throw new Error('cooling_down');
      const { promise } = coalesceProxyRequest(inFlight, key, async () => {
        const value = await load(cell);
        cells.delete(key);
        cells.set(key, { value, savedAt: monotonicNow() });
        if (cells.size > MAX_CELLS) cells.delete(cells.keys().next().value);
        return value;
      });
      return await promise;
    } catch (error) {
      if (error.message !== 'cooling_down') {
        cooldownUntil = Math.max(
          cooldownUntil,
          monotonicNow() + FAILURE_COOLDOWN_MS,
        );
        warn('[open-meteo-rain] upstream error:', error.message);
      }
      if (age <= STALE_MAX_MS) return { ...kept.value, stale: true };
      throw error;
    }
  }

  async function handler(req, res) {
    const json = (status, value, headers = {}) => {
      if (res.destroyed) return;
      res.writeHead(status, {
        'Content-Type': 'application/json',
        'Cache-Control': 'no-store',
        ...headers,
      });
      res.end(JSON.stringify(value));
    };
    if (req.method !== 'GET')
      return json(405, { error: 'method_not_allowed' }, { Allow: 'GET' });
    const { pathname, searchParams } = new URL(req.url || '/', 'http://local');
    if (pathname !== '/') return json(404, { error: 'unknown_route' });
    const number = (name) => {
      const raw = searchParams.get(name);
      return raw?.trim() ? Number(raw) : NaN;
    };
    const cell = rainCell(number('lat'), number('lon'));
    if (!cell) return json(400, { error: 'outside_region' });
    if (!allow(clientKey(req)))
      return json(429, { error: 'rate_limited' }, { 'Retry-After': '60' });
    try {
      json(200, await acquire(cell));
    } catch {
      json(502, { error: 'open_meteo_unavailable' }, { 'Retry-After': '60' });
    }
  }

  return {
    name: 'open-meteo-rain',
    configureServer({ middlewares }) {
      middlewares.use('/api/open-meteo-rain', handler);
    },
    configurePreviewServer({ middlewares }) {
      middlewares.use('/api/open-meteo-rain', handler);
    },
  };
}
