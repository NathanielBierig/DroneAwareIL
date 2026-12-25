import {
  coalesceProxyRequest,
  readResponseJsonCapped,
} from '../common/http.js';
import { isMilitaryRecord } from './regionFeed.js';
import { adsbLolKeyFromEnv } from './adsbLolKey.js';

const HEX_PATTERN = /^~?[0-9a-f]{6}$/;

/**
 * The only body this route may send: the ICAO ids the browser needs to hide
 * these aircraft. Hard rule (CLAUDE.md): never a position, nor anything else
 * the feed says about them. Built field by field, so a new upstream field
 * cannot leak. A row without a usable id stays as an empty row and a payload
 * without a list throws: neither may read as "no military aircraft".
 */
function militaryIdsBody(aircraft) {
  if (!Array.isArray(aircraft)) throw new Error('invalid_snapshot');
  return JSON.stringify({
    ac: aircraft.map((row) => {
      const hex = String(row?.hex ?? '')
        .trim()
        .toLowerCase();
      return HEX_PATTERN.test(hex) ? { hex } : {};
    }),
  });
}

/**
 * Vite plugin: adsb.lol military aircraft proxy with 12 s response cache.
 *
 * Serves GET /api/military from https://api.adsb.lol/v2/mil, reduced to
 * aircraft ids before it is cached or sent (militaryIdsBody). When upstream
 * fails — a thrown fetch OR a non-OK status such as 429 — the proxy serves its
 * cached body as STALE instead of relaying the failure, and it backs off from
 * upstream for the Retry-After period (bounded) so a rate limit is never
 * hammered mid-cooldown. A failure with nothing cached relays the status with
 * a body of our own.
 *
 * Why the non-OK case matters: the browser layer treats a relayed 429 as a
 * 45 s cooldown during which EVERY refresh (the 15 s poll and any tracking
 * resolve) reports "adsb.lol rate limited", which the global status chip
 * renders as LOAD FAILED while the map is still fully populated.
 *
 * @returns {import('vite').Plugin}
 */
export function adsbLolProxy({ regionFeed = null } = {}) {
  /** @type {string|null} Cached JSON body, ids only. */
  let _cache = null;
  const inFlight = new Map();
  /** @type {number} Epoch-ms when the cache was populated. */
  let _cacheAt = 0;
  /** @type {number} Epoch-ms until which upstream is not contacted. */
  let _cooldownUntil = 0;
  /** @type {number} Upstream status that started the current cooldown. */
  let _cooldownStatus = 0;
  /** Response cache TTL (ms). */
  const CACHE_MS = 12000;
  /** Upstream deadline (ms); the fetch previously had none and could hang a poll. */
  const UPSTREAM_TIMEOUT_MS = 12000;
  /** /v2/mil measures ~67 KB. */
  const ADSBLOL_MIL_MAX_RESPONSE_BYTES = 8 * 1024 * 1024;
  /** Cooldown after a 429 when upstream sends no usable Retry-After (ms). */
  const RATE_LIMIT_COOLDOWN_MS = 30000;
  /** Cooldown after a 5xx (ms). */
  const SERVER_ERROR_COOLDOWN_MS = 15000;
  /** Bounds for an upstream-supplied Retry-After (ms). */
  const COOLDOWN_MIN_MS = 5000;
  const COOLDOWN_MAX_MS = 120000;

  const clampCooldown = (ms) =>
    Math.min(COOLDOWN_MAX_MS, Math.max(COOLDOWN_MIN_MS, ms));

  /** Cooldown (ms) an upstream failure earns, honouring Retry-After when sane. */
  function cooldownFor(upstream, now) {
    const raw = upstream.headers?.get?.('retry-after');
    if (raw) {
      const seconds = Number(raw);
      if (Number.isFinite(seconds) && seconds > 0)
        return clampCooldown(seconds * 1000);
      const at = Date.parse(raw);
      if (Number.isFinite(at) && at > now) return clampCooldown(at - now);
    }
    return upstream.status === 429
      ? RATE_LIMIT_COOLDOWN_MS
      : SERVER_ERROR_COOLDOWN_MS;
  }

  function serve(res, status, body, cacheStatus, extra = {}) {
    res.writeHead(status, {
      'Content-Type': 'application/json',
      'Cache-Control': 'no-store',
      'X-Feed-Source': 'adsb.lol',
      'X-Feed-Cache': cacheStatus,
      ...(['HIT', 'STALE'].includes(cacheStatus)
        ? {
            'X-Feed-Age-Ms': String(Math.max(0, Date.now() - _cacheAt)),
          }
        : {}),
      ...extra,
    });
    res.end(body);
  }

  const installMiddleware = (server) => {
    server.middlewares.use('/api/military', async (req, res, next) => {
      try {
        // This mount also matches its /track route, served by its own handler.
        if (new URL(req.url || '/', 'http://localhost').pathname !== '/')
          return next();
        // After the /track hand-off, so /track keeps its own method handling.
        if (req.method !== 'GET') {
          res.writeHead(405, {
            'Content-Type': 'application/json',
            Allow: 'GET',
          });
          res.end(JSON.stringify({ error: 'Method Not Allowed' }));
          return;
        }
        // OpenSky off: the military list comes from the same snapshot as the
        // civil aircraft, so it costs no extra read and matches what is drawn.
        if (regionFeed) {
          try {
            const { payload, at } = await regionFeed.read();
            const age = Math.max(0, Date.now() - at);
            const body = militaryIdsBody(payload.ac.filter(isMilitaryRecord));
            serve(
              res,
              200,
              body,
              age > regionFeed.ttlMs + 60000 ? 'STALE' : 'HIT',
              { 'X-Feed-Age-Ms': String(age) },
            );
          } catch (error) {
            serve(
              res,
              error.status === 429 ? 429 : 502,
              JSON.stringify({ error: 'adsb.lol unavailable' }),
              'NONE',
            );
          }
          return;
        }
        const now = Date.now();
        if (_cache && now - _cacheAt < CACHE_MS) {
          serve(res, 200, _cache, 'HIT');
          return;
        }
        if (now < _cooldownUntil) {
          const retryAfter = String(
            Math.ceil((_cooldownUntil - Date.now()) / 1000),
          );
          if (_cache) {
            serve(res, 200, _cache, 'STALE', {
              'X-ADS-B-Upstream-Status': String(_cooldownStatus),
              'X-ADS-B-Retry-After-Seconds': retryAfter,
            });
            return;
          }
          serve(
            res,
            _cooldownStatus || 503,
            JSON.stringify({ error: 'adsb.lol upstream cooling down' }),
            'NONE',
            { 'Retry-After': retryAfter },
          );
          return;
        }
        const refresh = coalesceProxyRequest(inFlight, 'global', async () => {
          const result = (status, body, cacheStatus, extra = {}) => ({
            status,
            body,
            cacheStatus,
            extra,
          });
          const signal = AbortSignal.timeout(UPSTREAM_TIMEOUT_MS);
          const apiKey = adsbLolKeyFromEnv();
          const upstream = await fetch('https://api.adsb.lol/v2/mil', {
            headers: {
              'User-Agent': 'gods-eye-view-adsblol-proxy/1.0',
              ...(apiKey ? { 'x-api-key': apiKey } : {}),
            },
            signal,
          });
          if (upstream.ok) {
            const payload = await readResponseJsonCapped(
              upstream,
              ADSBLOL_MIL_MAX_RESPONSE_BYTES,
              signal,
            );
            const body = militaryIdsBody(payload?.ac);
            _cache = body;
            _cacheAt = Date.now();
            _cooldownUntil = 0;
            _cooldownStatus = 0;
            return result(200, body, 'MISS');
          }
          // An error body is never read or relayed: only its status matters.
          upstream.body?.cancel().catch(() => {});
          if (upstream.status === 429 || upstream.status >= 500) {
            const failedAt = Date.now();
            _cooldownUntil = failedAt + cooldownFor(upstream, failedAt);
            _cooldownStatus = upstream.status;
            console.warn(
              `[adsb.lol Proxy] upstream ${upstream.status}; cooling down ${Math.round((_cooldownUntil - Date.now()) / 1000)} s${_cache ? ', serving stale' : ''}`,
            );
            if (_cache) {
              return result(200, _cache, 'STALE', {
                'X-ADS-B-Upstream-Status': String(upstream.status),
                'X-ADS-B-Retry-After-Seconds': String(
                  Math.ceil((_cooldownUntil - Date.now()) / 1000),
                ),
              });
            }
          }
          return result(
            upstream.status,
            JSON.stringify({ error: `adsb.lol HTTP ${upstream.status}` }),
            'MISS',
            _cooldownUntil > Date.now()
              ? {
                  'Retry-After': String(
                    Math.ceil((_cooldownUntil - Date.now()) / 1000),
                  ),
                }
              : {},
          );
        });
        const response = await refresh.promise;
        serve(
          res,
          response.status,
          response.body,
          response.cacheStatus,
          response.extra,
        );
      } catch (e) {
        console.error('[adsb.lol Proxy]', e.message);
        if (_cache) {
          serve(res, 200, _cache, 'STALE');
          return;
        }
        res.writeHead(502, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: 'ADS-B proxy error' }));
      }
    });
  };
  return {
    name: 'adsblol-proxy',
    configureServer: installMiddleware,
    configurePreviewServer: installMiddleware,
  };
}
