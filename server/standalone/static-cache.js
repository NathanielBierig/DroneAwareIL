/**
 * Browser caching for the built site under `vite preview` (issue 60), which
 * is what the hosted server runs. Preview's own file server (sirv in dev mode)
 * sends `Cache-Control: no-cache` on everything, so every reload re-asks for
 * all ~160 files. This plugin replaces that header by path:
 *
 * - /assets/*  Vite stamps a content hash into every file name here, so a new
 *              build always means a new URL: keep for a year, `immutable`.
 * - /cesium/*, /models/*, /icons/*  No hash in the names: Cesium's copied
 *              build changes only when the package is upgraded, and the aircraft
 *              models (about 120 small files a page load) and icons rarely
 *              change. Keep them a day, then revalidate by ETag, so a change is
 *              picked up within a day.
 * - all else   HTML pages, the web manifest, icons and data files: `no-cache`,
 *              so the browser always checks with the server first (a cheap
 *              304 by ETag) and a page is never stale after a deploy.
 *
 * Only successful answers (200, 206, 304) get the long headers; an error or a
 * missing file is never cached, and an HTML answer always revalidates (a
 * missing /assets file falls back to index.html with 200). /api, /mcp and /guest are left alone (their
 * routes set their own headers). Dev server: untouched.
 */
export const IMMUTABLE = 'public, max-age=31536000, immutable';
export const DAY = 'public, max-age=86400';
/** Unhashed folders that change only with a package upgrade or a new model. */
const DAY_FOLDERS = ['/cesium/', '/models/', '/icons/'];
export const REVALIDATE = 'no-cache';

function pathOf(url) {
  const raw = String(url ?? '/');
  const cut = raw.search(/[?#]/);
  return cut < 0 ? raw : raw.slice(0, cut);
}

/**
 * The Cache-Control a successful static answer for this URL gets, or null
 * when the route sets its own.
 */
export function cachePolicy(url) {
  const path = pathOf(url);
  if (/^\/(api|mcp|guest)(?:$|[/.])/i.test(path)) return null;
  if (path.startsWith('/assets/')) return IMMUTABLE;
  if (DAY_FOLDERS.some((folder) => path.startsWith(folder))) return DAY;
  return REVALIDATE;
}

/** Connect middleware that rewrites Cache-Control just before headers go out. */
export function staticCacheMiddleware() {
  return (req, res, next) => {
    const policy = cachePolicy(req.url);
    if (!policy) return next();
    const writeHead = res.writeHead;
    res.writeHead = function cachedWriteHead(statusCode, ...rest) {
      // sirv passes its headers as an object, which would win over
      // setHeader, so drop its Cache-Control from that object first.
      let type = String(this.getHeader?.('content-type') ?? '');
      for (const arg of rest)
        if (arg && typeof arg === 'object' && !Array.isArray(arg))
          for (const name of Object.keys(arg)) {
            const lower = name.toLowerCase();
            if (lower === 'cache-control') delete arg[name];
            else if (lower === 'content-type') type = String(arg[name]);
          }
      const ok = [200, 206, 304].includes(Number(statusCode));
      // A missing /assets file falls back to index.html with 200; HTML is
      // never long-cached, whatever the path.
      const html = /text\/html/i.test(type);
      this.setHeader(
        'Cache-Control',
        !ok ? 'no-store' : html ? REVALIDATE : policy,
      );
      return writeHead.call(this, statusCode, ...rest);
    };
    next();
  };
}

/** Vite plugin: preview server only (the hosted server). */
export function staticCachePlugin() {
  return {
    name: 'static-cache',
    // Installed directly (not a returned post hook), so it runs before the
    // preview file server and index.html fallback.
    configurePreviewServer(server) {
      server.middlewares.use(staticCacheMiddleware());
    },
  };
}
