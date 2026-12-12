/**
 * Site password: one shared password in front of every page, asset and /api
 * request, by HTTP Basic auth. Any user name is accepted; only the password is
 * checked.
 *
 * - GEV_SITE_PASSWORD set: the gate is on (dev, preview and the Docker launcher).
 * - GEV_HOSTED=1, or running on Railway: hosted mode. The server refuses to start unless a password of
 *   at least MIN_HOSTED_PASSWORD_LENGTH characters is set, so a hosted copy can
 *   never run open.
 *
 * The password is never logged and never reaches the browser bundle.
 * Steps for the owner: docs/HOSTED-PASSWORD.md.
 */
import { createHash, timingSafeEqual } from 'node:crypto';

export const MIN_HOSTED_PASSWORD_LENGTH = 12;
const REALM = 'DroneAwareIL';

/** Whether an env value turns a switch on. */
function isOn(value) {
  return ['1', 'true', 'yes', 'on'].includes(
    String(value ?? '')
      .trim()
      .toLowerCase(),
  );
}

/**
 * Variables a host sets on every deployment, so forgetting GEV_HOSTED there
 * still fails closed. Railway lists these as provided to all deployments
 * (docs.railway.com/reference/variables, checked 2026-12-12).
 */
export const HOST_MARKERS = Object.freeze([
  'RAILWAY_PROJECT_ID',
  'RAILWAY_ENVIRONMENT_ID',
  'RAILWAY_SERVICE_ID',
]);

/** Whether the server runs in hosted mode (GEV_HOSTED, or a known host). */
export function isHostedMode(env = process.env) {
  if (isOn(env.GEV_HOSTED)) return true;
  return HOST_MARKERS.some((name) => String(env[name] ?? '').trim() !== '');
}

/**
 * Decide the site password for this start.
 * @returns {string} The password, or '' when the gate is off.
 * @throws When hosted mode has no password or one that is too short.
 */
export function resolveSitePassword(env = process.env) {
  const password = String(env.GEV_SITE_PASSWORD ?? '');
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

/** Connect middleware that answers 401 unless the request carries the password. */
export function sitePasswordMiddleware(password) {
  return (req, res, next) => {
    if (isAuthorized(req.headers?.authorization, password)) return next();
    res.statusCode = 401;
    res.setHeader(
      'WWW-Authenticate',
      `Basic realm="${REALM}", charset="UTF-8"`,
    );
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    // The gate runs before the API header middleware, so set this one here.
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.end('Password required.');
  };
}

/**
 * WebSocket upgrades (Vite's HMR socket) never pass through middleware, so
 * refuse unauthorised ones before any other upgrade listener sees them.
 */
export function guardUpgrades(httpServer, password) {
  if (!httpServer || !password) return;
  const emit = httpServer.emit;
  httpServer.emit = function guardedEmit(event, req, socket, ...rest) {
    if (
      event === 'upgrade' &&
      !isAuthorized(req?.headers?.authorization, password)
    ) {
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
 * @param {{password: string, hosted?: boolean}} options
 */
export function sitePasswordPlugin({ password, hosted = false }) {
  const install = (server) => {
    if (!password) return;
    const handle = sitePasswordMiddleware(password);
    server.middlewares.stack.unshift({ route: '', handle });
    guardUpgrades(server.httpServer, password);
  };
  return {
    name: 'site-password',
    enforce: 'pre',
    config: () => (hosted ? { server: { hmr: false } } : undefined),
    configureServer: install,
    configurePreviewServer: install,
  };
}
