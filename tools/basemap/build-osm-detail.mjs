// Build src/data/basemap/osmDetail.json: OpenStreetMap towns, villages and main
// roads for the outline base map, drawn on top of the Natural Earth base.
//
// Data: OpenStreetMap, ODbL 1.0, credit "OpenStreetMap contributors" (docs/sources.md).
// Input: the raw files written by tools/basemap/extract-osm-detail.py, kept OUTSIDE
// the repo in C:/dev/data/osm/. Only this compact result is committed.
//
// Run: node tools/basemap/build-osm-detail.mjs [rawDir]
import { readFileSync, writeFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { REGION_BBOX } from '../../src/config/region.js';
import { pickOsmPlaces, pickOsmRoads } from '../../src/maps/outlineBasemap/select.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const rawDir = process.argv[2] ?? 'C:/dev/data/osm';
const MARGIN = 0.4;
const rect = {
  south: REGION_BBOX.south - MARGIN,
  north: REGION_BBOX.north + MARGIN,
  west: REGION_BBOX.west - MARGIN,
  east: REGION_BBOX.east + MARGIN,
};
/** The size budget for the committed file: it is bundled with the map. Raised
 * from 600 KB to 900 KB for the secondary roads (owner, 2026-12-11; about
 * 190 KB gzipped), then to 950 KB for Hebrew place names (2026-12-14,
 * about 200 KB gzipped). */
const BUDGET_BYTES = 950 * 1024;

const base = JSON.parse(readFileSync(path.join(root, 'src/data/basemap/outlineBasemap.json'), 'utf8'));
const rawPlaces = JSON.parse(readFileSync(path.join(rawDir, 'places.json'), 'utf8'));
const rawRoads = JSON.parse(readFileSync(path.join(rawDir, 'roads.json'), 'utf8'));

const places = pickOsmPlaces(rawPlaces, base.places);
const roads = pickOsmRoads(rawRoads, rect);

const out = {
  meta: {
    source: 'OpenStreetMap place nodes and motorway, trunk, primary and secondary roads, Geofabrik extract of Israel and Palestine',
    license: 'ODbL 1.0',
    credit: '© OpenStreetMap contributors',
    termsUrl: 'https://www.openstreetmap.org/copyright',
    extract: 'israel-and-palestine-261128.osm.pbf (2026-11-28)',
    asOf: '2026-12-11',
    coverage: 'Israel, the West Bank and Gaza only; neighbouring countries stay Natural Earth',
    generatedBy: 'tools/basemap/extract-osm-detail.py + tools/basemap/build-osm-detail.mjs',
  },
  roads,
  places,
};
const target = path.join(root, 'src/data/basemap/osmDetail.json');
writeFileSync(target, JSON.stringify(out));
const bytes = statSync(target).size;
const points = (lines) => lines.reduce((n, l) => n + l.length, 0);
const byKind = places.reduce((n, p) => ((n[p.kind] = (n[p.kind] ?? 0) + 1), n), {});
console.log(
  `wrote ${path.relative(root, target)}: ${(bytes / 1024).toFixed(0)} KB (budget ${BUDGET_BYTES / 1024} KB); ` +
    `main roads ${roads.main.length} lines / ${points(roads.main)} points, primary ${roads.primary.length} lines / ${points(roads.primary)} points, ` +
    `secondary ${roads.secondary.length} lines / ${points(roads.secondary)} points; ` +
    `places ${JSON.stringify(byKind)} of ${rawPlaces.length} raw`,
);
if (bytes > BUDGET_BYTES) {
  console.error('Over the size budget: raise the road tolerances or drop villages.');
  process.exit(1);
}
