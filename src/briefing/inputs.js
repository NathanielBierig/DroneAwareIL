// Turn live feed responses into the inputs the briefing engine takes.
// Portable: no browser or Node globals.
import { gridDisk, latLngToCell } from 'h3-js';
import {
  GNSS_H3_RESOLUTION,
  gnssIntegrityLevel,
} from '../layers/gnss/records.js';
import { BRIEFING_RULES } from './engine.js';

const EARTH_RADIUS_KM = 6371;
const RAD = Math.PI / 180;

function distanceKm(lat1, lon1, lat2, lon2) {
  const dLat = (lat2 - lat1) * RAD;
  const dLon = (lon2 - lon1) * RAD;
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(lat1 * RAD) * Math.cos(lat2 * RAD) * Math.sin(dLon / 2) ** 2;
  return 2 * EARTH_RADIUS_KM * Math.asin(Math.sqrt(a));
}

/**
 * Aircraft reporting navigation accuracy in and around a location: its H3 cell
 * (resolution 4, about 22 km edge) and the ring of neighbours. Each aircraft
 * counts once. Silence is `no-data`, never "clear".
 *
 * @param {{hex: string, lat: number, lon: number, degraded: boolean}[]} rows
 *   `rows` of the /api/gnss-integrity response.
 * @param {{ageMs?: number}} meta `ageMs` of that response.
 */
export function gnssAround(rows, lat, lon, { ageMs } = {}) {
  const cells = new Set(
    gridDisk(latLngToCell(lat, lon, GNSS_H3_RESOLUTION), 1),
  );
  const seen = new Map();
  for (const row of rows ?? []) {
    if (!cells.has(latLngToCell(row.lat, row.lon, GNSS_H3_RESOLUTION)))
      continue;
    seen.set(row.hex, (seen.get(row.hex) ?? false) || row.degraded === true);
  }
  const aircraft = seen.size;
  const degraded = [...seen.values()].filter(Boolean).length;
  const age = Number.isFinite(ageMs) ? ageMs : NaN;
  if (aircraft === 0)
    return {
      coverage: 'no-data',
      aircraft: 0,
      degraded: 0,
      percent: 0,
      level: null,
      ageMs: age,
    };
  const { percent, level } = gnssIntegrityLevel(aircraft, degraded);
  return {
    coverage:
      aircraft < BRIEFING_RULES.gnss.minAircraft ? 'sparse' : 'observed',
    aircraft,
    degraded,
    percent,
    level,
    ageMs: age,
  };
}

/**
 * The nearest METAR station to a location, with its distance. The engine
 * decides whether it is close enough to mean anything.
 *
 * @param {{icao: string, lat: number, lon: number}[]|undefined} rows
 */
export function nearestMetar(rows, lat, lon) {
  let best = null;
  for (const row of rows ?? []) {
    const km = distanceKm(lat, lon, row.lat, row.lon);
    if (!best || km < best.distanceKm) best = { ...row, distanceKm: km };
  }
  return best;
}

/**
 * Forecast inputs for a location: the nearest model wind point and the nearest
 * TAF, each with its distance. A feed that failed is `null`; if both failed
 * there is no outlook and the briefing says so. Feeds that answered with
 * nothing nearby give `{wind: null, taf: null}`: no forecast, never calm.
 *
 * @param {object[]|null|undefined} windRows `rows` of /api/open-meteo/wind.
 * @param {object[]|null|undefined} tafRows `rows` of /api/aviation-weather/taf.
 */
export function outlookAround(windRows, tafRows, lat, lon) {
  if (!Array.isArray(windRows) && !Array.isArray(tafRows)) return null;
  return {
    wind: nearestMetar(windRows, lat, lon),
    taf: nearestMetar(tafRows, lat, lon),
  };
}
