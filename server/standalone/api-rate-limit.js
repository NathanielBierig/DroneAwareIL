/**
 * Per-visitor limit on /api requests (issue 60), on in hosted mode only.
 *
 * Each visitor address (client-ip.js, the proxy-added X-Forwarded-For entry)
 * gets API_LIMIT_PER_WINDOW requests per API_WINDOW_MS. Past that it gets 429
 * with Retry-After, in seconds, until its window ends.
 *
 * Why 300 a minute: measured 2026-12-21 on the built site, a first page load
 * makes 16 /api requests, an idle open tab about 2 a minute, and each pan or
 * zoom to a new area about 6 (flights, GNSS, METAR, TAF, wind, zones). A fast
 * user moving the map 20 times a minute makes about 120, so 300 leaves room
 * for that plus reloads, and for a few people sharing one office or school
 * address. A script hammering the data routes still meets it within seconds,
 * and Railway's hard spending limit is the cost backstop.
 * GEV_API_LIMIT_PER_MIN overrides it (a whole number from 10 to 10000).
 *
 * The first hosted /api request logs the SHAPE of the proxy headers once (how
 * many X-Forwarded-For entries, whether X-Real-IP is there; never a value),
 * so the Railway log shows whether client-ip.js reads the right entry.
 *
 * Fixed windows keyed by address, in a map capped at MAX_TRACKED_CLIENTS so a
 * flood of fresh addresses cannot grow memory without bound.
 */
import { isApiPath } from '../../build/vite.js';
import { clientIp, trustedProxyHops } from './client-ip.js';
import {
  SHAPE_LOG_COUNT,
  SHAPE_PATH,
  clientKeyShape,
  clientKeyShapeLine,
} from './client-ip-shape.js';

export const API_LIMIT_PER_WINDOW = 300;
export const API_WINDOW_MS = 60 * 1000;
export const MAX_TRACKED_CLIENTS = 10000;

/** The per-minute limit for this start. */
export function resolveApiLimit(env = process.env) {
  const value = Number.parseInt(String(env.GEV_API_LIMIT_PER_MIN ?? ''), 10);
  return Number.isInteger(value) && value >= 10 && value <= 10000
    ? value
    : API_LIMIT_PER_WINDOW;
}

/** One log line about the proxy headers, with no address in it. */
export function proxyHeaderShape(req) {
  const forwarded = String(req?.headers?.['x-forwarded-for'] ?? '')
    .split(',')
    .map((part) => part.trim())
    .filter(Boolean);
  const realIp = String(req?.headers?.['x-real-ip'] ?? '').trim();
  const verdict = forwarded.length
    ? 'the limit keys on the last X-Forwarded-For entry'
    : 'NO X-Forwarded-For: every visitor shares the proxy address, so the limit needs a code change (docs/HOSTED-PASSWORD.md)';
  return `[api-rate-limit] proxy headers: ${forwarded.length} X-Forwarded-For entr${forwarded.length === 1 ? 'y' : 'ies'}, X-Real-IP ${realIp ? 'present' : 'absent'}; ${verdict}.`;
}

/**
 * Connect middleware. Requests outside /api pass untouched.
 * @param {{limit?: number, windowMs?: number, hosted?: boolean, hops?: number, now?: () => number, log?: (line: string) => void}} [options]
 */
export function apiRateLimitMiddleware({
  limit = API_LIMIT_PER_WINDOW,
  windowMs = API_WINDOW_MS,
  hosted = true,
  hops = 1,
  now = Date.now,
  log = console.log,
} = {}) {
  const clients = new Map();
  let shapeLogged = !hosted;
  let shapesLogged = 0;
  return (req, res, next) => {
    if (!isApiPath(req.url)) return next();
    if (!shapeLogged) {
      shapeLogged = true;
      log(proxyHeaderShape(req));
    }
    const key = clientIp(req, { hosted, hops });
    if (hosted && shapesLogged < SHAPE_LOG_COUNT) {
      shapesLogged += 1;
      log(clientKeyShapeLine(clientKeyShape(req, { key })));
    }
    const time = now();
    let entry = clients.get(key);
    if (!entry || time - entry.start >= windowMs) {
      if (!entry && clients.size >= MAX_TRACKED_CLIENTS) {
        for (const [k, e] of clients)
          if (time - e.start >= windowMs) clients.delete(k);
        if (clients.size >= MAX_TRACKED_CLIENTS) clients.clear();
      }
      entry = { start: time, count: 0 };
      clients.set(key, entry);
    }
    entry.count += 1;
    if (entry.count <= limit) {
      if (hosted && String(req.url || '').split('?')[0] === SHAPE_PATH) {
        res.statusCode = 200;
        res.setHeader('Cache-Control', 'no-store');
        res.setHeader('Content-Type', 'application/json; charset=utf-8');
        res.end(JSON.stringify(clientKeyShape(req, { key })));
        return;
      }
      return next();
    }
    const retryAfter = Math.max(
      1,
      Math.ceil((entry.start + windowMs - time) / 1000),
    );
    res.statusCode = 429;
    res.setHeader('Retry-After', String(retryAfter));
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.end(
      JSON.stringify({
        error: 'Too many requests. Please wait a moment.',
        retryAfter,
      }),
    );
  };
}

/**
 * Vite plugin. Installed directly in the server hooks (not a returned post
 * hook), so it runs before every provider route. Off unless hosted.
 * @param {{hosted?: boolean, env?: NodeJS.ProcessEnv}} options
 */
export function apiRateLimitPlugin({ hosted = false, env = process.env } = {}) {
  const install = (server) => {
    if (!hosted) return;
    server.middlewares.use(
      apiRateLimitMiddleware({
        limit: resolveApiLimit(env),
        hosted: true,
        hops: trustedProxyHops(env),
      }),
    );
  };
  return {
    name: 'api-rate-limit',
    enforce: 'pre',
    configureServer: install,
    configurePreviewServer: install,
  };
}
