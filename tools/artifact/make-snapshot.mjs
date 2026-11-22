// Freeze the live feeds into one JSON file for the standalone preview page.
// Usage: node tools/artifact/make-snapshot.mjs <baseUrl> <outFile> <naturalEarthDir>
// Needs the dev server running (npm run dev) for the feeds, and the Natural Earth
// 50m land and lakes GeoJSON files (public domain) in <naturalEarthDir>.
import { readFileSync, statSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { REGION_BBOX } from '../../src/config/region.js';
import { PLACES } from '../../src/briefing/places.js';
import { clipGeoJsonToBox } from './clip.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const [baseUrl, outFile, neDir] = process.argv.slice(2);
if (!baseUrl || !outFile || !neDir) {
  console.error('Usage: node tools/artifact/make-snapshot.mjs <baseUrl> <outFile> <naturalEarthDir>');
  process.exit(2);
}

const getJson = async (url) => {
  const response = await fetch(`${baseUrl}${url}`, { headers: { Accept: 'application/json' } });
  if (!response.ok) throw new Error(`${url}: HTTP ${response.status}`);
  return response.json();
};

// The GNSS route returns aircraft within 250 nm of the point asked for, so cover
// the region with three anchors and merge by aircraft.
const ANCHORS = [[30, 35], [32, 35], [34, 36]];
const gnssById = new Map();
let gnssAgeMs = 0;
for (const [lat, lon] of ANCHORS) {
  const feed = await getJson(`/api/gnss-integrity?lat=${lat}&lon=${lon}`);
  gnssAgeMs = Math.max(gnssAgeMs, Number.isFinite(feed.ageMs) ? feed.ageMs : 0);
  for (const r of feed.rows ?? [])
    if (!gnssById.has(r.hex))
      gnssById.set(r.hex, { hex: r.hex, lat: r.lat, lon: r.lon, degraded: r.degraded === true });
}

const metar = await getJson('/api/aviation-weather/metar');
const taf = await getJson('/api/aviation-weather/taf');
const wind = await getJson('/api/open-meteo/wind');

const zoneFile = JSON.parse(readFileSync(path.join(root, 'src/data/zones/regional-zones.geojson'), 'utf8'));
const zones = zoneFile.features.map((f) => ({
  id: f.id,
  name: f.properties.NAME,
  source: f.properties.CONT_AGENT,
  typeCode: f.properties.TYPE_CODE,
  rings: f.geometry.coordinates.map((ring) => ring.map(([x, y]) => [Math.round(x * 1e4) / 1e4, Math.round(y * 1e4) / 1e4])),
}));

// Coastline: Natural Earth 50m land and lakes, clipped to the region plus a margin.
const margin = 0.5;
const box = {
  west: REGION_BBOX.west - margin,
  east: REGION_BBOX.east + margin,
  south: REGION_BBOX.south - margin,
  north: REGION_BBOX.north + margin,
};
const readNe = (name) => JSON.parse(readFileSync(path.join(neDir, name), 'utf8'));

const snapshot = {
  takenAt: Date.now(),
  gnssAgeMs,
  region: REGION_BBOX,
  presets: PLACES,
  gnssRows: [...gnssById.values()],
  metarRows: metar.rows,
  tafRows: taf.rows,
  windRows: wind.rows,
  zones,
  zonesAsOf: zoneFile.as_of,
  land: clipGeoJsonToBox(readNe('ne_50m_land.geojson'), box),
  lakes: clipGeoJsonToBox(readNe('ne_50m_lakes.geojson'), box),
  sources: {
    aircraft: 'adsb.lol (ODbL)',
    weather: 'AviationWeather.gov (METAR, TAF)',
    wind: 'Weather data by Open-Meteo.com (CC BY 4.0)',
    zones: zoneFile.source,
    outline: 'Made with Natural Earth (public domain)',
  },
};
writeFileSync(outFile, `${JSON.stringify(snapshot)}\n`);
console.log(
  `Wrote ${outFile} (${Math.round(statSync(outFile).size / 1024)} KB): ` +
    `${snapshot.gnssRows.length} aircraft, ${snapshot.metarRows.length} METAR, ${snapshot.tafRows.length} TAF, ` +
    `${snapshot.windRows.length} wind points, ${zones.length} zones, ${snapshot.land.length} land rings, ${snapshot.lakes.length} lakes`,
);
