/**
 * @module maps/outlineBasemap/select
 * @description Which Natural Earth roads and populated places go into the outline
 * base map. Pure (no files, no DOM), used by `tools/basemap/build-outline-basemap.mjs`
 * and tested on small fixtures. Roads: major highways only. Places: main civil
 * cities, never anything with a military name.
 */
import { simplifyLine, splitLineByRect, worldPixel } from './geometry.js';

const round3 = (p) => [
  Math.round(p[0] * 1000) / 1000,
  Math.round(p[1] * 1000) / 1000,
];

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

export const MILITARY =
  /\b(base|kirya|brigade|unit|battalion|idf|air ?field|garrison|barracks|fort)\b/i;

const inside = (r, lon, lat) =>
  lon >= r.west && lon <= r.east && lat >= r.south && lat <= r.north;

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
      g.type === 'LineString'
        ? [g.coordinates]
        : g.type === 'MultiLineString'
          ? g.coordinates
          : [];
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
    if (
      lon < extent.west ||
      lon > extent.east ||
      lat < extent.south ||
      lat > extent.north
    )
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
    if (existing.some((e) => e.name === row.name || apart(e, row) < 0.15))
      continue;
    if (kept.some((k) => apart(k, row) < 0.5)) continue;
    kept.push(row);
  }
  return kept.map(({ name, kind, lat, lon, minZoom }) => ({
    name,
    kind,
    lat,
    lon,
    minZoom,
  }));
}

// ---------------------------------------------------------------------------
// OpenStreetMap detail (towns and main roads), built from the Geofabrik extract
// by tools/basemap/extract-osm-detail.py + build-osm-detail.mjs.
// ---------------------------------------------------------------------------

/** About 90 m for motorways and trunks, 130 m for primary roads: they only need to read as lines. */
const OSM_ROAD_TOLERANCE = Object.freeze({
  main: 0.0008,
  primary: 0.0012,
  secondary: 0.0016,
});

/** Latin letters, digits, spaces and common name punctuation. Hebrew, Arabic and the like are not drawn. */
const LATIN_NAME = /^[\p{Script=Latin}\p{N}\s\-'’.,()/]+$/u;

/**
 * The label for an OpenStreetMap place: name:en, else int_name, else the plain
 * name when it is already in Latin letters. Null when none qualifies or the
 * name sounds military, so such a place gets no label at all.
 */
export function osmLabelName(row) {
  for (const candidate of [row.name_en, row.int_name, row.name]) {
    const text = typeof candidate === 'string' ? candidate.trim() : '';
    if (!text || !LATIN_NAME.test(text)) continue;
    return MILITARY.test(text) ? null : text;
  }
  return null;
}

/**
 * Motorways, trunks and primary roads as clipped, simplified polylines, in two
 * tiers: `main` (motorway and trunk, drawn from zoom 6) and `primary` (zoom 9).
 * @param {{highway: string, points: number[][]}[]} rows Raw OSM ways, `[lon, lat]` points.
 * @param {{west: number, east: number, south: number, north: number}} rect Keep lines near this window.
 * @returns {{main: number[][][], primary: number[][][]}}
 */
export function pickOsmRoads(rows, rect) {
  const out = { main: [], primary: [], secondary: [] };
  for (const row of rows) {
    const tier =
      row.highway === 'primary'
        ? 'primary'
        : row.highway === 'secondary'
          ? 'secondary'
          : ['motorway', 'trunk'].includes(row.highway)
            ? 'main'
            : null;
    if (!tier || !Array.isArray(row.points)) continue;
    for (const run of splitLineByRect(row.points, rect)) {
      const line = [];
      for (const p of simplifyLine(run, OSM_ROAD_TOLERANCE[tier]).map(round3)) {
        const last = line[line.length - 1];
        if (!last || last[0] !== p[0] || last[1] !== p[1]) line.push(p);
      }
      if (line.length >= 2) out[tier].push(line);
    }
  }
  return out;
}

const OSM_BASE_ZOOM = Object.freeze({ city: 6, town: 8, village: 10 });
const OSM_MAX_ZOOM = 13;
const OSM_RANK = Object.freeze({ city: 0, town: 1, village: 2 });
const TILE_PX = 512;

/** The pixel box a label covers at a zoom level, as the tile drawer paints it (dot, then text 7 px right). */
function labelBox(label, level) {
  const p = worldPixel(label.lon, label.lat, level, TILE_PX);
  const width = 7 + 6.6 * label.name.length;
  return {
    left: p.x - 4,
    right: p.x + width + 2,
    top: p.y - 9,
    bottom: p.y + 7,
  };
}

const overlap = (a, b, gap) =>
  a.left < b.right + gap &&
  b.left < a.right + gap &&
  a.top < b.bottom + gap &&
  b.top < a.bottom + gap;

/**
 * Towns and villages to label, from raw OSM place nodes. A place gets the first
 * zoom level, from its tier's own start (city 6, town 8, village 10), at which
 * its label does not touch a label already placed; a place that never finds
 * room by zoom 13 is dropped. Existing labels (the hand-made and Natural Earth
 * ones) keep their levels and are never moved; an OSM place within 0.06 degrees
 * of one is the same place and is skipped.
 * @param {{place: string, name?: string, name_en?: string, int_name?: string, population?: string, lat: number, lon: number}[]} rows
 * @param {{name: string, kind: string, lat: number, lon: number, minZoom: number}[]} existing
 * @returns {{name: string, kind: string, lat: number, lon: number, minZoom: number}[]}
 */
export function pickOsmPlaces(rows, existing) {
  const placed = existing.filter((e) => e.kind !== 'country');
  const candidates = [];
  for (const row of rows) {
    const kind = row.place;
    if (!(kind in OSM_BASE_ZOOM)) continue;
    if (!Number.isFinite(row.lat) || !Number.isFinite(row.lon)) continue;
    const name = osmLabelName(row);
    if (!name) continue;
    if (placed.some((e) => e.name === name || apart(e, row) < 0.06)) continue;
    // For the Hebrew page: OSM's name:he, else the OSM name when it is Hebrew.
    const nameHe =
      [row.name_he, row.name].find((n) => /[\u0590-\u05FF]/.test(n ?? '')) ??
      null;
    candidates.push({
      name,
      nameHe,
      kind,
      lat: row.lat,
      lon: row.lon,
      pop: Number.parseInt(row.population, 10) || 0,
    });
  }
  candidates.sort(
    (a, b) =>
      OSM_RANK[a.kind] - OSM_RANK[b.kind] ||
      b.pop - a.pop ||
      a.name.localeCompare(b.name),
  );
  const kept = [];
  for (const c of candidates) {
    if (kept.some((k) => k.name === c.name && apart(k, c) < 0.1)) continue;
    for (let level = OSM_BASE_ZOOM[c.kind]; level <= OSM_MAX_ZOOM; level += 1) {
      const box = labelBox(c, level);
      const clash = [...placed, ...kept].some(
        (other) =>
          other.minZoom <= level && overlap(box, labelBox(other, level), 4),
      );
      if (clash) continue;
      kept.push({
        name: c.name,
        ...(c.nameHe ? { nameHe: c.nameHe } : {}),
        kind: c.kind,
        lat: c.lat,
        lon: c.lon,
        minZoom: level,
      });
      break;
    }
  }
  return kept;
}
