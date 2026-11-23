import { admitSameSite } from './common/same-site.js';

// Serves CARTO "Dark Matter" map tiles at /api/carto-dark/{z}/{x}/{y}.png.
// The free CARTO key (CARTO_BASEMAPS_KEY in .env, never in the repo) is added
// here on the server, so the browser never sees it. Only valid tile numbers are
// forwarded, so this is not an open relay. Tiles are cached in memory and the
// browser is told to keep them a day. Terms: docs/sources.md (CARTO basemaps,
// free for non-commercial use, attribution OpenStreetMap and CARTO).
const UPSTREAM = 'https://basemaps.cartocdn.com/dark_all';
const MAX_ZOOM = 20;
const MAX_CACHED_TILES = 3000;

/** `/z/x/y.png` to numbers, or null for anything that is not a valid tile. */
export function parseTilePath(path) {
  const m = /^\/(\d{1,2})\/(\d{1,7})\/(\d{1,7})\.png$/.exec(path);
  if (!m) return null;
  const [z, x, y] = [Number(m[1]), Number(m[2]), Number(m[3])];
  if (z > MAX_ZOOM || x >= 2 ** z || y >= 2 ** z) return null;
  return { z, x, y };
}

export function cartoTilesProxy({
  fetchImpl = fetch,
  keyOf = () => process.env.CARTO_BASEMAPS_KEY,
} = {}) {
  /** @type {Map<string, Buffer>} */
  const cache = new Map();

  async function handler(req, res) {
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
    const id = `${tile.z}/${tile.x}/${tile.y}`;
    let body = cache.get(id);
    if (!body) {
      try {
        const upstream = await fetchImpl(
          `${UPSTREAM}/${id}.png?key=${encodeURIComponent(key)}`,
        );
        if (!upstream.ok) return json(502, { error: 'tile_unavailable' });
        body = Buffer.from(await upstream.arrayBuffer());
      } catch {
        return json(502, { error: 'tile_unavailable' });
      }
      if (cache.size >= MAX_CACHED_TILES)
        cache.delete(cache.keys().next().value);
      cache.set(id, body);
    }
    res.writeHead(200, {
      'Content-Type': 'image/png',
      'Cache-Control': 'public, max-age=86400',
    });
    res.end(body);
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
