// Builds src/data/places/osmPlaces.json, the place search's towns, villages and
// hamlets in Israel, the West Bank and Gaza, from an Overpass answer:
//
//   node tools/places/build-place-list.mjs <overpass.json>
//
// Query (one request, docs/sources.md):
//   [out:json][timeout:60][bbox:29.4,34.1,33.45,35.95];
//   node[place~"^(city|town|village|hamlet)$"][name];out;
import { readFileSync, writeFileSync } from 'node:fs';
import { inZoneDataCoverage } from '../../src/briefing/zoneInfo.js';
import { MILITARY } from '../../src/maps/outlineBasemap/select.js';
import {
  SEARCH_PLACES,
  normalizeSearch,
} from '../../src/briefing/searchPlaces.js';

const KINDS = ['city', 'town', 'village', 'hamlet'];
const HEBREW = /[\u05d0-\u05ea]/;
const LATIN = /^[\p{Script=Latin}\p{P}\p{N}\s]+$/u;
// Not "גדוד": Netiv HaGdud is a civil village.
const MILITARY_HE = /בסיס|חטיב|צה["״]?ל|חיל /;
const clean = (s) => s?.replace(/[\u200e\u200f]/g, '').trim() || undefined;
const km = (a, b) =>
  Math.hypot(
    (a.lat - b.lat) * 111.2,
    (a.lon - b.lon) * 111.2 * Math.cos((a.lat * Math.PI) / 180),
  );

const answer = JSON.parse(readFileSync(process.argv[2], 'utf8'));
const rows = [];
for (const { lat, lon, tags } of answer.elements) {
  if (!inZoneDataCoverage(lat, lon) || tags.military) continue;
  const own = clean(tags.name);
  const he = clean(tags['name:he']) ?? (HEBREW.test(own) ? own : undefined);
  const name =
    clean(tags['name:en']) ??
    clean(tags.int_name) ??
    (LATIN.test(own) ? own : he);
  if (!name) continue;
  const names = [name, he, own, clean(tags['name:ar'])];
  for (const key of [
    'alt_name',
    'alt_name:en',
    'alt_name:he',
    'old_name',
    'int_name',
  ])
    names.push(...(tags[key]?.split(';').map(clean) ?? []));
  if (names.some((n) => n && (MILITARY.test(n) || MILITARY_HE.test(n)))) {
    console.log('left out (military-sounding):', name);
    continue;
  }
  const seen = new Set([normalizeSearch(name), normalizeSearch(he)]);
  const aka = names.filter((n) => {
    const key = normalizeSearch(n);
    return key && !seen.has(key) && seen.add(key);
  });
  rows.push({
    name,
    he,
    lat: Number(lat.toFixed(4)),
    lon: Number(lon.toFixed(4)),
    kind: KINDS.indexOf(tags.place),
    aka,
  });
}
// The hand-checked towns keep their own entry; the same place twice in OSM is one.
const keys = (p) =>
  [p.name, p.he, ...(p.aka ?? []), ...(p.also ?? [])]
    .map(normalizeSearch)
    .filter(Boolean);
const same = (a, b) => {
  if (km(a, b) < 0.05) return true;
  const other = new Set(keys(b));
  return km(a, b) < 5 && keys(a).some((k) => other.has(k));
};
rows.sort(
  (a, b) => a.kind - b.kind || (a.name < b.name ? -1 : 1) || a.lat - b.lat,
);
const kept = [];
for (const row of rows)
  if (![...SEARCH_PLACES, ...kept].some((p) => same(row, p))) kept.push(row);

const file = new URL('../../src/data/places/osmPlaces.json', import.meta.url);
const head = {
  source: '© OpenStreetMap contributors, ODbL 1.0',
  as_of: answer.osm3s.timestamp_osm_base,
  columns: [
    'name',
    'name:he',
    'lat',
    'lon',
    'kind (0 city to 3 hamlet)',
    'other spellings',
  ],
};
writeFileSync(
  file,
  `${JSON.stringify(head).slice(0, -1)},"places":[\n${kept
    .map((p) =>
      JSON.stringify([p.name, p.he ?? null, p.lat, p.lon, p.kind, p.aka]),
    )
    .join(',\n')}\n]}\n`,
);
console.log(`${kept.length} places (${rows.length} in the area)`);
