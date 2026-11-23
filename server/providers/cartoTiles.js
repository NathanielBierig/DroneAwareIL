import { admitSameSite } from './common/same-site.js';

// Sends the browser to CARTO "Dark Matter" tiles: /api/carto-dark/{z}/{x}/{y}.png
// answers 302 to CARTO's own CDN with the free key (CARTO_BASEMAPS_KEY in .env,
// never in the repo). The browser then loads tiles straight from CARTO.
// This is deliberate: the CARTO basemap terms (section 9.c, read 2026-11-24)
// forbid "proxying or caching the content on the server side", so this server
// never fetches, stores or relays a tile. The key is visible in the browser's
// network tab, which is how CARTO keys are meant to be used. Only valid tile
// numbers are redirected. Terms: docs/sources.md.
const UPSTREAM = 'https://basemaps.cartocdn.com/dark_all';
const MAX_ZOOM = 20;

/** `/z/x/y.png` to numbers, or null for anything that is not a valid tile. */
export function parseTilePath(path) {
  const m = /^\/(\d{1,2})\/(\d{1,7})\/(\d{1,7})\.png$/.exec(path);
  if (!m) return null;
  const [z, x, y] = [Number(m[1]), Number(m[2]), Number(m[3])];
  if (z > MAX_ZOOM || x >= 2 ** z || y >= 2 ** z) return null;
  return { z, x, y };
}

export function cartoTilesProxy({
  keyOf = () => process.env.CARTO_BASEMAPS_KEY,
} = {}) {
  function handler(req, res) {
    const json = (status, value, extra = {}) => {
      res.writeHead(status, {
        'Content-Type': 'application/json',
        'Cache-Control': 'no-store',
        ...extra,
      });
      res.end(JSON.stringify(value));
    };
    if (admitSameSite(req, res)) return;
    if (req.method !== 'GET')
      return json(405, { error: 'method_not_allowed' }, { Allow: 'GET' });
    const tile = parseTilePath(req.url || '');
    if (!tile) return json(400, { error: 'bad_tile' });
    const key = String(keyOf() ?? '').trim();
    if (!key) return json(503, { error: 'carto_key_missing' });
    res.writeHead(302, {
      Location: `${UPSTREAM}/${tile.z}/${tile.x}/${tile.y}.png?key=${encodeURIComponent(key)}`,
      'Cache-Control': 'private, max-age=3600',
    });
    res.end();
  }

  return {
    name: 'carto-dark-tiles',
    configureServer({ middlewares }) {
      middlewares.use('/api/carto-dark', handler);
    },
    configurePreviewServer({ middlewares }) {
      middlewares.use('/api/carto-dark', handler);
    },
  };
}
