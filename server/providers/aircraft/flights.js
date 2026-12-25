import { normalizeAdsbLolPointResponse } from '../../../src/data/adsbLolFallback.js';
import { isMilitaryRecord } from './regionFeed.js';
import { adsbLolKeyFromEnv } from './adsbLolKey.js';
import { encodedBody, gzipBody } from '../common/compress.js';
import {
  coalesceProxyRequest,
  readResponseJsonCapped,
} from '../common/http.js';
import { requiredFiniteQueryNumber } from '../common/query.js';

// GET /api/flights: civil aircraft from adsb.lol, as state vectors (the row
// format of src/data/adsbLolFallback.js). adsb.lol marks military aircraft, and
// both reads below drop them before anything is sent. Never add a source here
// that carries no such mark (docs/DECISIONS.md, 2026-12-25).

/** Per-view reads, keyed by a coarse 0.25° view anchor. */
const _adsbLolPointCache = new Map();
/** Per-anchor single-flight map for concurrent per-view reads. */
const _adsbLolPointInFlight = new Map();
const ADSBLOL_POINT_CACHE_MS = 12000;
const ADSBLOL_POINT_CACHE_MAX = 80;
const ADSBLOL_POINT_RADIUS_NM = 250;
const ADSBLOL_POINT_MAX_RESPONSE_BYTES = 8 * 1024 * 1024;

/** The view centre a request names (`lat`, `lon`), or null. */
export function adsbLolFallbackAnchor(req) {
  const incoming = new URL(req?.url || '', 'http://localhost');
  const latitude = requiredFiniteQueryNumber(incoming.searchParams, 'lat');
  const longitude = requiredFiniteQueryNumber(incoming.searchParams, 'lon');
  if (!Number.isFinite(latitude) || latitude < -90 || latitude > 90)
    return null;
  if (!Number.isFinite(longitude) || longitude < -180 || longitude > 180)
    return null;
  return { latitude, longitude };
}

/** The adsb.lol payload without the records it marks military. */
const withoutMilitary = (payload) => ({
  ...payload,
  ac: Array.isArray(payload?.ac)
    ? payload.ac.filter((aircraft) => !isMilitaryRecord(aircraft))
    : [],
});

async function fetchAdsbLolPointFallback(req) {
  const anchor = adsbLolFallbackAnchor(req);
  if (!anchor) return null;
  const roundedLat = Math.round(anchor.latitude * 4) / 4;
  const roundedLon = Math.round(anchor.longitude * 4) / 4;
  const cacheKey = `${roundedLat.toFixed(2)},${roundedLon.toFixed(2)}`;
  const cached = _adsbLolPointCache.get(cacheKey);
  const now = Date.now();
  if (cached && now - cached.cachedAt < ADSBLOL_POINT_CACHE_MS) {
    return { ...cached, cacheStatus: 'HIT' };
  }

  const request = coalesceProxyRequest(
    _adsbLolPointInFlight,
    cacheKey,
    async () => {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 10000);
      const apiKey = adsbLolKeyFromEnv();
      try {
        const upstream = await fetch(
          `https://api.adsb.lol/v2/lat/${roundedLat}/lon/${roundedLon}/dist/${ADSBLOL_POINT_RADIUS_NM}`,
          {
            headers: {
              Accept: 'application/json',
              'User-Agent': 'gods-eye-view-adsblol-regional-fallback/1.0',
              ...(apiKey ? { 'x-api-key': apiKey } : {}),
            },
            signal: controller.signal,
          },
        );
        if (!upstream.ok) throw new Error(`upstream HTTP ${upstream.status}`);
        const payload = await readResponseJsonCapped(
          upstream,
          ADSBLOL_POINT_MAX_RESPONSE_BYTES,
        );
        const normalized = normalizeAdsbLolPointResponse(
          withoutMilitary(payload),
        );
        const body = JSON.stringify(normalized);
        const record = {
          body,
          // Compressed once per entry; ADSBLOL_POINT_CACHE_MAX bounds the
          // extra memory.
          gzip: await gzipBody(body),
          cachedAt: Date.now(),
          count: normalized.states.length,
        };
        _adsbLolPointCache.delete(cacheKey);
        _adsbLolPointCache.set(cacheKey, record);
        while (_adsbLolPointCache.size > ADSBLOL_POINT_CACHE_MAX) {
          _adsbLolPointCache.delete(_adsbLolPointCache.keys().next().value);
        }
        return record;
      } finally {
        clearTimeout(timeoutId);
      }
    },
  );
  try {
    const record = await request.promise;
    return { ...record, cacheStatus: request.shared ? 'INFLIGHT' : 'MISS' };
  } catch (error) {
    if (!request.shared && error?.name !== 'AbortError') {
      console.warn('[adsb.lol Flights Fallback]', error?.message || error);
    }
    return cached ? { ...cached, cacheStatus: 'STALE' } : null;
  }
}

const flightHeaders = (cacheStatus) => ({
  'Content-Type': 'application/json',
  'Cache-Control': 'no-store',
  'X-Feed-Cache': cacheStatus,
});

function serveSnapshot(req, res, { body, gzip, cacheStatus, count, coverage }) {
  const encoded = encodedBody(req, body, gzip);
  res.writeHead(200, {
    ...flightHeaders(cacheStatus),
    'X-Flight-Source': 'adsb.lol',
    'X-Flight-Coverage': coverage,
    'X-Flight-Count': String(count),
    ...encoded.headers,
  });
  res.end(encoded.body);
}

function serveUnavailable(res, status) {
  res.writeHead(status, flightHeaders('NONE'));
  res.end(JSON.stringify({ error: 'adsb.lol unavailable' }));
}

/** The shared region read, as the site runs. */
async function serveRegion(req, res, regionFeed) {
  let payload;
  try {
    ({ payload } = await regionFeed.read());
  } catch (error) {
    return serveUnavailable(res, error.status === 429 ? 429 : 502);
  }
  const normalized = normalizeAdsbLolPointResponse(withoutMilitary(payload));
  serveSnapshot(req, res, {
    body: JSON.stringify(normalized),
    gzip: null,
    cacheStatus: 'HIT',
    count: normalized.states.length,
    coverage: `${ADSBLOL_POINT_RADIUS_NM}nm region`,
  });
}

/** Without a shared region read: the area around the view centre. */
async function servePoint(req, res) {
  const point = await fetchAdsbLolPointFallback(req);
  if (!point) return serveUnavailable(res, 502);
  serveSnapshot(req, res, {
    ...point,
    coverage: `${ADSBLOL_POINT_RADIUS_NM}nm regional fallback`,
  });
}

/**
 * Vite plugin for GET /api/flights.
 *
 * `regionFeed` (aircraft/regionFeed.js) is the one read every visitor shares;
 * server/providers/local.js always passes it. A composition without it reads
 * adsb.lol around each view centre instead, cached per 0.25° cell.
 *
 * @returns {import('vite').Plugin}
 */
export function flightsProxy({ regionFeed = null } = {}) {
  const installMiddleware = (server) => {
    server.middlewares.use('/api/flights', async (req, res, next) => {
      try {
        // The mount also matches deeper paths, which are not this route.
        if (new URL(req.url || '/', 'http://localhost').pathname !== '/')
          return next();
        if (req.method !== 'GET') {
          res.writeHead(405, {
            'Content-Type': 'application/json',
            Allow: 'GET',
          });
          res.end(JSON.stringify({ error: 'Method Not Allowed' }));
          return;
        }
        res.setHeader('X-Feed-Source', 'adsb.lol');
        if (regionFeed) await serveRegion(req, res, regionFeed);
        else await servePoint(req, res);
      } catch (error) {
        console.error('[Flights Proxy]', error?.message || error);
        serveUnavailable(res, 502);
      }
    });
  };
  return {
    name: 'flights-proxy',
    configureServer: installMiddleware,
    configurePreviewServer: installMiddleware,
  };
}
