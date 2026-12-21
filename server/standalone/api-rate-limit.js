/**
 * Per-visitor limit on /api requests (issue 60), on in hosted mode only.
 *
 * Each visitor address (client-ip.js, the proxy-added X-Forwarded-For entry)
 * gets API_LIMIT_PER_WINDOW requests per API_WINDOW_MS. Past that it gets 429
 * with Retry-After, in seconds, until its window ends.
 *
 * Why 120 a minute: measured 2026-12-21 on the built site, a first page load
 * makes 16 /api requests and an idle open tab about 2 a minute. 120 a minute is
 * seven full reloads in one minute from one address, so normal use, refreshes
 * and a few people behind one office network never meet it, while a script
 * hammering the data routes does within seconds. GEV_API_LIMIT_PER_MIN
 * overrides it (a whole number from 10 to 10000).
 *
 * Fixed windows keyed by address, in a map capped at MAX_TRACKED_CLIENTS so a
 * flood of fresh addresses cannot grow memory without bound.
 */
import { isApiPath } from '../../build/vite.js';
import { clientIp, trustedProxyHops } from './client-ip.js';

export const API_LIMIT_PER_WINDOW = 120;
export const API_WINDOW_MS = 60 * 1000;
export const MAX_TRACKED_CLIENTS = 10000;

/** The per-minute limit for this start. */
export function resolveApiLimit(env = process.env) {
  const value = Number.parseInt(String(env.GEV_API_LIMIT_PER_MIN ?? ''), 10);
  return Number.isInteger(value) && value >= 10 && value <= 10000
    ? value
    : API_LIMIT_PER_WINDOW;
}

/**
 * Connect middleware. Requests outside /api pass untouched.
 * @param {{limit?: number, windowMs?: number, hosted?: boolean, hops?: number, now?: () => number}} [options]
 */
export function apiRateLimitMiddleware({
  limit = API_LIMIT_PER_WINDOW,
  windowMs = API_WINDOW_MS,
  hosted = true,
  hops = 1,
  now = Date.now,
} = {}) {
  const clients = new Map();
  return (req, res, next) => {
    if (!isApiPath(req.url)) return next();
    const key = clientIp(req, { hosted, hops });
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
    if (entry.count <= limit) return next();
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
