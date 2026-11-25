/**
 * @module maps/outlineBasemap/select
 * @description Which Natural Earth roads and populated places go into the outline
 * base map. Pure (no files, no DOM), used by `tools/basemap/build-outline-basemap.mjs`
 * and tested on small fixtures. Roads: major highways only. Places: main civil
 * cities, never anything with a military name.
 */
import { simplifyLine, splitLineByRect } from './geometry.js';

const round3 = (p) => [Math.round(p[0] * 1000) / 1000, Math.round(p[1] * 1000) / 1000];

/** About 400 m: highways only need to read as lines. */
const HIGHWAY_TOLERANCE = 0.004;

/** Countries that are the core of the map: smaller towns are labelled there. */
const CORE = new Set(['Israel', 'Palestine']);

/** Plain English names where Natural Earth uses a local spelling. */
const RENAME = Object.freeze({
  'Bur Said': 'Port Said',
  Tarabulus: 'Tripoli',
  Dumyat: 'Damietta',
  'Al Khalil': 'Hebron',
  'Az Zarqa': 'Zarqa',
  'El Mansura': 'Mansoura',
  'Al Aqabah': 'Aqaba',
  Dimashq: 'Damascus',
  Halab: 'Aleppo',
  'El Tur': 'El Tor',
  Hims: 'Homs',
  'Al Ladhiqiyah': 'Latakia',
  Icel: 'Mersin',
});

const MILITARY = /\b(base|kirya|brigade|unit|battalion|idf|air ?field|garrison|barracks|fort)\b/i;

const inside = (r, lon, lat) => lon >= r.west && lon <= r.east && lat >= r.south && lat <= r.north;

/** Distance between two points in degrees (flat; the window is small). */
const apart = (a, b) => Math.hypot(a.lon - b.lon, a.lat - b.lat);

/**
 * Major highways as clipped, simplified polylines.
 * @param {object[]} features Natural Earth roads (GeoJSON features).
 * @param {{west: number, east: number, south: number, north: number}} rect Keep lines near this window.
 * @returns {number[][][]}
 */
export function pickHighways(features, rect) {
  const out = [];
  for (const feature of features) {
    if (feature.properties?.type !== 'Major Highway') continue;
    const g = feature.geometry;
    const lines =
      g.type === 'LineString' ? [g.coordinates] : g.type === 'MultiLineString' ? g.coordinates : [];
    for (const line of lines)
      // Cut to the window first: simplifying first could drop the only vertices inside it.
      for (const run of splitLineByRect(line, rect))
        out.push(simplifyLine(run, HIGHWAY_TOLERANCE).map(round3));
  }
  return out;
}

/**
 * Main civil cities to label, from Natural Earth populated places.
 * Rules: inside the window; a capital shows from zoom 6, a city of 600000 or more from 7 (outside Israel and Palestine only within the `near` band);
 * in Israel and Palestine any town of 100000 or more from 7; no military-sounding names;
 * nothing within 0.5 degrees of a bigger kept city or 0.15 degrees of an existing label.
 * @param {object[]} features Natural Earth populated places (GeoJSON point features).
 * @param {{west: number, east: number, south: number, north: number}} extent
 * @param {{name: string, lat: number, lon: number}[]} existing Labels already on the map.
 * @param {{west: number, east: number, south: number, north: number}} [near] Band around the region where other countries get labels.
 */
export function pickCities(features, extent, existing, near = extent) {
  const rows = [];
  for (const f of features) {
    const [lon, lat] = f.geometry.coordinates;
    if (lon < extent.west || lon > extent.east || lat < extent.south || lat > extent.north)
      continue;
    const p = f.properties;
    const ascii = p.NAMEASCII || p.NAME;
    const name = RENAME[ascii] ?? ascii;
    if (MILITARY.test(name) || MILITARY.test(p.NAME ?? '')) continue;
    const pop = Number(p.POP_MAX) || 0;
    let minZoom = 0;
    if (CORE.has(p.ADM0NAME)) {
      if (pop >= 100000) minZoom = 7;
    } else if (!inside(near, lon, lat)) continue;
    else if (Number(p.ADM0CAP) === 1) minZoom = 6;
    else if (pop >= 600000) minZoom = 7;
    if (!minZoom) continue;
    rows.push({ name, kind: 'city', lat, lon, minZoom, pop });
  }
  rows.sort((a, b) => b.pop - a.pop);
  const kept = [];
  for (const row of rows) {
    if (existing.some((e) => e.name === row.name || apart(e, row) < 0.15)) continue;
    if (kept.some((k) => apart(k, row) < 0.5)) continue;
    kept.push(row);
  }
  return kept.map(({ name, kind, lat, lon, minZoom }) => ({ name, kind, lat, lon, minZoom }));
}
