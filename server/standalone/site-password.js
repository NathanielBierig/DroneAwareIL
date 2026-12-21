/**
 * Site password: one shared password in front of every page, asset and /api
 * request, by HTTP Basic auth. Any user name is accepted; only the password is
 * checked.
 *
 * - GEV_SITE_PASSWORD set: the gate is on (dev, preview and the Docker launcher).
 * - GEV_HOSTED=1, or running on Railway: hosted mode. The server refuses to start unless a password of
 *   at least MIN_HOSTED_PASSWORD_LENGTH characters is set, so a hosted copy can
 *   never run open by accident.
 * - GEV_PUBLIC=1 (issue 60): the owner opens the site to everyone on purpose.
 *   The gate is off even if a password is still set (it is ignored, with one
 *   log line), so going public is one variable and going private again is
 *   deleting it.
 *
 * The password is never logged and never reaches the browser bundle.
 *
 * Guest link (issue 59): with GEV_GUEST_TOKEN set (24+ characters), opening
 * /guest/<token> sets a cookie that passes the gate, so a guest never sees the
 * prompt. The cookie holds an HMAC of the token, keyed from the password, so
 * changing or deleting GEV_GUEST_TOKEN revokes every guest cookie at once.
 * Neither the token nor the cookie is ever logged.
 *
 * Steps for the owner: docs/HOSTED-PASSWORD.md.
 */
import { createHash, createHmac, timingSafeEqual } from 'node:crypto';
import { isHostedMode, isPublicMode } from '../providers/hostedMode.js';
import { clientIp, trustedProxyHops } from './client-ip.js';

export const MIN_HOSTED_PASSWORD_LENGTH = 12;
export const MIN_GUEST_TOKEN_LENGTH = 24;
export const GUEST_COOKIE = 'gev_guest';
export const GUEST_COOKIE_MAX_AGE = 30 * 24 * 60 * 60; // seconds
export const GUEST_MAX_WRONG_PER_CLIENT = 10;
export const GUEST_MAX_WRONG_GLOBAL = 200;
export const GUEST_WINDOW_MS = 15 * 60 * 1000;
const GUEST_MAX_TRACKED_CLIENTS = 5000;
const GUEST_PATH = /^\/guest\/([^/]+)\/?$/;
const REALM = 'DroneAwareIL';

// Hosted-mode detection lives with the providers, which also need it (issue 27).
export {
  HOST_MARKERS,
  isHostedMode,
  isPublicMode,
} from '../providers/hostedMode.js';

/**
 * Decide the site password for this start.
 * @returns {string} The password, or '' when the gate is off.
 * @throws When hosted mode has no password or one that is too short.
 */
export function resolveSitePassword(env = process.env, log = console.log) {
  const password = String(env.GEV_SITE_PASSWORD ?? '');
  if (isPublicMode(env)) {
    // Never the value, only that one is set.
    log(
      password
        ? '[site-password] public mode (GEV_PUBLIC): the site is open; GEV_SITE_PASSWORD is set but ignored.'
        : '[site-password] public mode (GEV_PUBLIC): the site is open to everyone.',
    );
    return '';
  }
  if (!isHostedMode(env)) return password;
  if (!password) {
    throw new Error(
      'GEV_HOSTED is on but GEV_SITE_PASSWORD is not set. A hosted site never runs without a password.',
    );
  }
  if (password.length < MIN_HOSTED_PASSWORD_LENGTH) {
    throw new Error(
      `GEV_SITE_PASSWORD must be at least ${MIN_HOSTED_PASSWORD_LENGTH} characters in hosted mode.`,
    );
  }
  return password;
}

const digest = (text) => createHash('sha256').update(text, 'utf8').digest();

/**
 * Check an Authorization header against the password. Any user name passes;
 * the password is everything after the first colon, so it may contain colons.
 * Compared as SHA-256 digests so neither content nor length leaks by timing.
 */
export function isAuthorized(header, password) {
  if (!password) return true;
  const match = /^Basic\s+([A-Za-z0-9+/=]+)\s*$/i.exec(String(header ?? ''));
  if (!match) return false;
  const decoded = Buffer.from(match[1], 'base64').toString('utf8');
  const colon = decoded.indexOf(':');
  if (colon < 0) return false;
  return timingSafeEqual(digest(decoded.slice(colon + 1)), digest(password));
}

/**
 * Decide the guest token for this start.
 * @returns {string} The token, or '' when the guest link is off (unset, or too
 *   short, which logs a warning that never includes the value).
 */
export function resolveGuestToken(env = process.env, warn = console.warn) {
  const token = String(env.GEV_GUEST_TOKEN ?? '').trim();
  if (!token) return '';
  if (token.length < MIN_GUEST_TOKEN_LENGTH) {
    warn(
      `[site-password] GEV_GUEST_TOKEN is shorter than ${MIN_GUEST_TOKEN_LENGTH} characters, so the guest link stays off.`,
    );
    return '';
  }
  return token;
}

/**
 * The guest cookie value: an HMAC of the token, keyed from the password. Not
 * the raw token, so the token never travels in a cookie, and a new token (or a
 * new password) makes every old cookie worthless.
 */
export function guestCookieValue(token, password) {
  const key = createHmac('sha256', password).update('gev-guest-v1').digest();
  return createHmac('sha256', key).update(token, 'utf8').digest('hex');
}

/** Constant-time string compare: digests first, so length does not leak. */
const sameSecret = (a, b) => timingSafeEqual(digest(a), digest(b));

function readCookie(header, name) {
  for (const part of String(header ?? '').split(';')) {
    const eq = part.indexOf('=');
    if (eq < 0) continue;
    if (part.slice(0, eq).trim() === name) return part.slice(eq + 1).trim();
  }
  return '';
}

/** Whether a request carries the password or, with a guest token set, a valid guest cookie. */
export function isAllowed(req, password, guestToken = '') {
  if (isAuthorized(req?.headers?.authorization, password)) return true;
  if (!guestToken) return false;
  const cookie = readCookie(req?.headers?.cookie, GUEST_COOKIE);
  return (
    cookie !== '' && sameSecret(cookie, guestCookieValue(guestToken, password))
  );
}

/**
 * Fixed-window counter of wrong /guest/ attempts, per client and in total. The
 * total ceiling also holds if a client can mint fresh keys; the map is capped.
 */
function makeGuestLimiter(now) {
  const clients = new Map();
  let globalStart = now();
  let globalCount = 0;
  const fresh = (start) => now() - start >= GUEST_WINDOW_MS;
  return {
    blocked(key) {
      if (fresh(globalStart)) {
        globalStart = now();
        globalCount = 0;
      }
      if (globalCount >= GUEST_MAX_WRONG_GLOBAL) return true;
      const entry = clients.get(key);
      return Boolean(
        entry &&
        !fresh(entry.start) &&
        entry.count >= GUEST_MAX_WRONG_PER_CLIENT,
      );
    },
    wrong(key) {
      globalCount += 1;
      let entry = clients.get(key);
      if (!entry || fresh(entry.start)) {
        if (clients.size >= GUEST_MAX_TRACKED_CLIENTS) {
          for (const [k, e] of clients) if (fresh(e.start)) clients.delete(k);
          if (clients.size >= GUEST_MAX_TRACKED_CLIENTS) clients.clear();
        }
        entry = { start: now(), count: 0 };
        clients.set(key, entry);
      }
      entry.count += 1;
    },
  };
}

function pathOf(url) {
  const raw = String(url ?? '');
  const q = raw.search(/[?#]/);
  return q < 0 ? raw : raw.slice(0, q);
}

/**
 * Connect middleware that answers 401 unless the request carries the password
 * or a valid guest cookie. With a guest token set, /guest/<token> sets that
 * cookie and redirects to /. A wrong token gets the plain 401, the same bytes
 * as no password at all.
 * @param {string} password
 * @param {{guestToken?: string, hosted?: boolean, now?: () => number}} [options]
 */
export function sitePasswordMiddleware(
  password,
  { guestToken = '', hosted = false, now = Date.now } = {},
) {
  const limiter = guestToken ? makeGuestLimiter(now) : null;
  const hops = trustedProxyHops();
  return (req, res, next) => {
    if (isAllowed(req, password, guestToken)) return next();
    const guest = limiter ? GUEST_PATH.exec(pathOf(req.url)) : null;
    if (guest && /^(GET|HEAD)$/.test(req.method ?? 'GET')) {
      // Behind the host proxy: the proxy-added address (client-ip.js).
      const key = clientIp(req, { hosted, hops });
      if (!limiter.blocked(key)) {
        let given = '';
        try {
          given = decodeURIComponent(guest[1]);
        } catch {
          given = '';
        }
        if (given && sameSecret(given, guestToken)) {
          res.statusCode = 302;
          res.setHeader('Location', '/');
          res.setHeader(
            'Set-Cookie',
            `${GUEST_COOKIE}=${guestCookieValue(guestToken, password)}; Path=/; Max-Age=${GUEST_COOKIE_MAX_AGE}; HttpOnly; Secure; SameSite=Lax`,
          );
          res.setHeader('Cache-Control', 'no-store');
          res.setHeader('Referrer-Policy', 'no-referrer');
          res.setHeader('X-Content-Type-Options', 'nosniff');
          res.end();
          return;
        }
        limiter.wrong(key);
      }
    }
    deny(res);
  };
}

/** The plain password prompt. A wrong guest token gets exactly this. */
function deny(res) {
  res.statusCode = 401;
  res.setHeader('WWW-Authenticate', `Basic realm="${REALM}", charset="UTF-8"`);
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('Content-Type', 'text/plain; charset=utf-8');
  // The gate runs before the API header middleware, so set this one here.
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.end('Password required.');
}

/**
 * WebSocket upgrades (Vite's HMR socket) never pass through middleware, so
 * refuse unauthorised ones before any other upgrade listener sees them.
 */
export function guardUpgrades(httpServer, password, guestToken = '') {
  if (!httpServer || !password) return;
  const emit = httpServer.emit;
  httpServer.emit = function guardedEmit(event, req, socket, ...rest) {
    if (event === 'upgrade' && !isAllowed(req, password, guestToken)) {
      socket.end(
        'HTTP/1.1 401 Unauthorized\r\n' +
          `WWW-Authenticate: Basic realm="${REALM}", charset="UTF-8"\r\n` +
          'Content-Length: 0\r\nConnection: close\r\n\r\n',
      );
      return true;
    }
    return emit.call(this, event, req, socket, ...rest);
  };
}

/**
 * Vite plugin. Registered directly in the hooks (not a returned post hook) and
 * placed at the front of the stack, so it runs before Vite's own middleware,
 * every provider route and Cesium's static assets.
 * In hosted mode live reload is switched off, so no WebSocket is offered at
 * all; guardUpgrades still covers any other socket.
 * @param {{password: string, hosted?: boolean, guestToken?: string}} options
 */
export function sitePasswordPlugin({
  password,
  hosted = false,
  guestToken = '',
}) {
  let announced = false;
  const install = (server) => {
    if (!password) return;
    const handle = sitePasswordMiddleware(password, { guestToken, hosted });
    server.middlewares.stack.unshift({ route: '', handle });
    guardUpgrades(server.httpServer, password, guestToken);
    if (guestToken && !announced) {
      announced = true;
      console.log('[site-password] guest link on');
    }
  };
  return {
    name: 'site-password',
    enforce: 'pre',
    config: () => (hosted ? { server: { hmr: false } } : undefined),
    configureServer: install,
    configurePreviewServer: install,
  };
}
