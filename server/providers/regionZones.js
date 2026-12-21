import { readFileSync } from 'node:fs';
import { normalizeDroneAirspaceSnapshot } from '../../src/layers/droneAirspace/records.js';
import { admitSameSiteKeyless } from './common/same-site.js';

// Serves this fork's zone file at /api/drone-airspace in the shape the
// drone-airspace layer reads. The data is a small committed GeoJSON file
// (src/data/zones/regional-zones.geojson) with its source, licence and as_of
// date on top, built by tools/zones/build-region-zones.mjs. Nothing here
// calls an upstream service. A missing, broken or undated file is a 502 and
// never an empty map: an empty answer would read as "no zones", which is not
// the same as clear.
const ZONE_FILE = new URL(
  '../../src/data/zones/regional-zones.geojson',
  import.meta.url,
);

/** Fixed-route zone file server for dev and preview. */
export function regionZonesProxy({
  readText = () => readFileSync(ZONE_FILE, 'utf8'),
} = {}) {
  function load() {
    const collection = JSON.parse(readText());
    const asOf =
      typeof collection?.as_of === 'string' ? collection.as_of : null;
    const fetchedAt = asOf ? Date.parse(`${asOf}T00:00:00Z`) : NaN;
    if (!Number.isFinite(fetchedAt)) throw new Error('undated_zone_file');
    const rows = normalizeDroneAirspaceSnapshot(collection);
    if (!rows) throw new Error('invalid_zone_file');
    return {
      rows,
      stale: false,
      fetchedAt,
      asOf,
      source: String(collection.source ?? ''),
      licence: String(collection.licence ?? ''),
      note: String(collection.note ?? ''),
    };
  }

  function handler(req, res) {
    const json = (status, value) => {
      if (res.destroyed) return;
      res.writeHead(status, {
        'Content-Type': 'application/json',
        'Cache-Control': 'no-store',
        ...(status === 405 ? { Allow: 'GET' } : {}),
      });
      res.end(JSON.stringify(value));
    };
    if (admitSameSiteKeyless(req, res)) return;
    if (req.method !== 'GET') return json(405, { error: 'method_not_allowed' });
    const path = (req.url || '/').split('?')[0];
    if (path !== '/' && path !== '')
      return json(404, { error: 'unknown_route' });
    try {
      json(200, load());
    } catch {
      json(502, { error: 'zone_file_unavailable' });
    }
  }

  return {
    name: 'drone-airspace',
    configureServer({ middlewares }) {
      middlewares.use('/api/drone-airspace', handler);
    },
    configurePreviewServer({ middlewares }) {
      middlewares.use('/api/drone-airspace', handler);
    },
  };
}
