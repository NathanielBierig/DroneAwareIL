// Build src/data/basemap/outlineBasemap.json: the land, borders and city names
// the outline base map draws. Everything is Natural Earth (public domain,
// https://www.naturalearthdata.com/about/terms-of-use/), clipped to a window
// around the region and simplified so the file stays small.
//
//   land     <- ne_10m_land (a local copy; NOT in the repo, about 10 MB)
//   highways <- ne_10m_roads, Major Highway only (local copy, about 50 MB, NOT in the repo)
//   cities   <- ne_10m_populated_places, main civil cities (local copy, about 19 MB, NOT in the repo)
//   borders  <- the admin-0 countries already in src/data/local_data/natural_earth/
//   places   <- a short hand-made list of civil cities and country names
//
// Run: node tools/basemap/build-outline-basemap.mjs C:/dev/data/natural-earth/ne_10m_land.geojson [roads.geojson] [places.geojson]
// The roads and places paths default to the same folder as the land file.
// Fetch the files first, pinned to the same commit as the countries pack:
//   https://raw.githubusercontent.com/nvkelso/natural-earth-vector/ca96624a56bd078437bca8184e78163e5039ad19/geojson/ne_10m_land.geojson
//   (same folder: ne_10m_roads.geojson, ne_10m_populated_places.geojson)
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { decodeRing } from '../../src/data/adminBoundaries.js';
import { REGION_BBOX } from '../../src/config/region.js';
import { pickCities, pickHighways } from '../../src/maps/outlineBasemap/select.js';
import {
  clipRingToRect,
  simplifyLine,
  splitLineByRect,
} from '../../src/maps/outlineBasemap/geometry.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const landFile = process.argv[2];
const roadsFile = process.argv[3] ?? path.join(path.dirname(landFile ?? '.'), 'ne_10m_roads.geojson');
const placesFile =
  process.argv[4] ?? path.join(path.dirname(landFile ?? '.'), 'ne_10m_populated_places.geojson');
if (!landFile) {
  console.error('Usage: node tools/basemap/build-outline-basemap.mjs <ne_10m_land.geojson> [roads.geojson] [places.geojson]');
  process.exit(1);
}

const COMMIT = 'ca96624a56bd078437bca8184e78163e5039ad19';
const MARGIN = 3.5; // degrees around the region box that the map draws
const PAD = 1; // extra degrees of data past the extent, so the cut edge is never drawn
const extent = {
  south: round1(REGION_BBOX.south - MARGIN),
  north: round1(REGION_BBOX.north + MARGIN),
  west: round1(REGION_BBOX.west - MARGIN),
  east: round1(REGION_BBOX.east + MARGIN),
};
function round1(n) {
  return Math.round(n * 10) / 10;
}
const padded = {
  south: extent.south - PAD,
  north: extent.north + PAD,
  west: extent.west - PAD,
  east: extent.east + PAD,
};
const round3 = (p) => [Math.round(p[0] * 1000) / 1000, Math.round(p[1] * 1000) / 1000];
const overlaps = (ring) => {
  let w = 999, e = -999, s = 99, n = -99;
  for (const [lon, lat] of ring) {
    w = Math.min(w, lon); e = Math.max(e, lon);
    s = Math.min(s, lat); n = Math.max(n, lat);
  }
  return !(e < padded.west || w > padded.east || n < padded.south || s > padded.north);
};

// Land: clip every ring to the padded window, then simplify (about 200 m).
const land = [];
const landJson = JSON.parse(readFileSync(landFile, 'utf8'));
for (const feature of landJson.features) {
  const polys =
    feature.geometry.type === 'Polygon'
      ? [feature.geometry.coordinates]
      : feature.geometry.coordinates;
  for (const poly of polys)
    for (const ring of poly) {
      if (!overlaps(ring)) continue;
      const clipped = clipRingToRect(ring, padded);
      if (clipped.length < 3) continue;
      const simple = simplifyLine([...clipped, clipped[0]], 0.002).slice(0, -1);
      if (simple.length >= 3) land.push(simple.map(round3));
    }
}

// Borders: every country ring near the window, as dashed polylines.
const pack = JSON.parse(
  readFileSync(path.join(root, 'src/data/local_data/natural_earth/countries.json'), 'utf8'),
);
const borders = [];
for (const feature of pack.features)
  for (const part of feature.polygons)
    for (const encoded of part) {
      const ring = decodeRing(encoded, pack.meta.decimals);
      if (!overlaps(ring)) continue;
      const closed = [...ring, ring[0]];
      for (const run of splitLineByRect(simplifyLine(closed, 0.003), padded))
        borders.push(run.map(round3));
    }

// Places: civil cities only, plain names, plus country names for orientation.
const places = [
  { name: 'Tel Aviv', kind: 'city', lat: 32.0853, lon: 34.7818, minZoom: 5 },
  { name: 'Jerusalem', kind: 'city', lat: 31.7683, lon: 35.2137, minZoom: 5 },
  { name: 'Haifa', kind: 'city', lat: 32.794, lon: 34.9896, minZoom: 5 },
  { name: 'Gaza', kind: 'city', lat: 31.5017, lon: 34.4668, minZoom: 5 },
  { name: 'Beer Sheva', kind: 'city', lat: 31.253, lon: 34.7915, minZoom: 5 },
  { name: 'Eilat', kind: 'city', lat: 29.5577, lon: 34.9519, minZoom: 5 },
  { name: 'Tiberias', kind: 'city', lat: 32.7959, lon: 35.5312, minZoom: 8 },
  { name: 'Nahariya', kind: 'city', lat: 33.0058, lon: 35.0941, minZoom: 8 },
  { name: 'LEBANON', kind: 'country', lat: 33.85, lon: 35.85, minZoom: 5 },
  { name: 'SYRIA', kind: 'country', lat: 33.4, lon: 37.3, minZoom: 5 },
  { name: 'JORDAN', kind: 'country', lat: 30.9, lon: 36.9, minZoom: 5 },
  { name: 'EGYPT', kind: 'country', lat: 29.9, lon: 32.6, minZoom: 5 },
  { name: 'CYPRUS', kind: 'country', lat: 35.0, lon: 33.1, minZoom: 5 },
];

// Highways: major highways only, cut to the padded window and simplified (about 400 m).
const highways = pickHighways(JSON.parse(readFileSync(roadsFile, 'utf8')).features, padded);

// More cities: main civil cities from Natural Earth, after the hand-made list above.
const NEAR = 2; // degrees around the region box where neighbouring countries get city labels
const near = {
  south: REGION_BBOX.south - NEAR,
  north: REGION_BBOX.north + NEAR,
  west: REGION_BBOX.west - NEAR,
  east: REGION_BBOX.east + NEAR,
};
const more = pickCities(
  JSON.parse(readFileSync(placesFile, 'utf8')).features,
  extent,
  places,
  near,
);
places.push(...more);

const out = {
  meta: {
    source: 'Natural Earth 10m land, admin-0 countries, roads (major highways) and populated places',
    license: 'public domain',
    credit: 'Made with Natural Earth',
    termsUrl: 'https://www.naturalearthdata.com/about/terms-of-use/',
    commit: COMMIT,
    asOf: '2026-11-25',
    extent,
    pad: PAD,
    simplifiedTo: 'about 200 m (land), 300 m (borders), 400 m (highways)',
    generatedBy: 'tools/basemap/build-outline-basemap.mjs',
  },
  land,
  borders,
  highways,
  places,
};
const target = path.join(root, 'src/data/basemap/outlineBasemap.json');
mkdirSync(path.dirname(target), { recursive: true });
writeFileSync(target, JSON.stringify(out));
const points = (rings) => rings.reduce((n, r) => n + r.length, 0);
console.log(
  `wrote ${path.relative(root, target)}: land ${land.length} rings / ${points(land)} points, borders ${borders.length} lines / ${points(borders)} points, highways ${highways.length} lines / ${points(highways)} points, ${places.length} places (${more.length} from Natural Earth)`,
);
