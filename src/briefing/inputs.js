// Turn live feed responses into the inputs the briefing engine takes.
// Portable: no browser or Node globals.
import { latLngToCell } from 'h3-js';
import {
  GNSS_H3_RESOLUTION,
  GNSS_SMALL_H3_RESOLUTION,
  gnssIntegrityLevel,
} from '../layers/gnss/records.js';
import { recencyKind } from '../layers/gnss/look.js';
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
 * Navigation accuracy at a location, read from the same server cell tallies
 * the map draws: the one H3 cell holding the spot, at the resolution of the
 * answer (the map's small hexes already count the aircraft within 20 km). A cell list that is missing or empty
 * is `null` (the source is unavailable); a spot with no cell is `no-data`.
 * Neither is ever "clear".
 *
 * `look` is the live map's recency look for the same hex (issue 17), from the
 * map's own function, so the two never disagree. An answer without the
 * `flaggedAgoMs` field has unknown recency: `look` is null, never "normal".
 *
 * `recentLevel` is the worst level of the hours flagged in the last 3 hours,
 * as the server scored them (issue 23): 'medium', 'high' or null for none.
 * An answer without the field leaves it undefined (unknown), never medium.
 *
 * @param {{id: string, aircraft: number, degraded: number}[]} cells
 *   `window.cells` of the /api/gnss-integrity response.
 * @param {{ageMs?: number}} meta `ageMs` of that response.
 */
/**
 * Where the brief asks the GNSS proxy. The 24-hour cell window is shared by
 * every anchor, so the brief asks where the poller (and the home view) reads
 * and hits the cache. A read at the clicked spot needed a fresh upstream call,
 * which the per-visitor limit refused, and the brief said "feed unavailable"
 * (UX review 2026-12-13). Same value as the server's GNSS_POLL_ANCHOR.
 */
export const GNSS_BRIEF_ANCHOR = Object.freeze({ lat: 31, lon: 35 });

export function gnssAround(
  cells,
  lat,
  lon,
  { ageMs, resolution = GNSS_H3_RESOLUTION } = {},
) {
  if (!Array.isArray(cells) || cells.length === 0) return null;
  const id = latLngToCell(lat, lon, resolution);
  const cell = cells.find((c) => c?.id === id);
  const aircraft =
    Number.isFinite(cell?.aircraft) && cell.aircraft > 0 ? cell.aircraft : 0;
  const degraded = Number.isFinite(cell?.degraded)
    ? Math.min(aircraft, Math.max(0, cell.degraded))
    : 0;
  const age = Number.isFinite(ageMs) ? ageMs : NaN;
  // When interference indicators were last seen here (server ticket 9), so
  // the briefing gives the same last-seen time as the map's hex card.
  const ages = {
    flaggedAgoMs: Number.isFinite(cell?.flaggedAgoMs)
      ? cell.flaggedAgoMs
      : null,
    observedAgoMs: Number.isFinite(cell?.observedAgoMs)
      ? cell.observedAgoMs
      : null,
  };
  if (aircraft === 0)
    return {
      coverage: 'no-data',
      aircraft: 0,
      degraded: 0,
      percent: 0,
      level: null,
      ageMs: age,
      ...ages,
      look: 'no-data',
    };
  const { percent, level } = gnssIntegrityLevel(aircraft, degraded);
  const coverage =
    aircraft < BRIEFING_RULES.gnss.minAircraft ? 'sparse' : 'observed';
  const known = cell && 'flaggedAgoMs' in cell;
  const flaggedAgoMs = known
    ? Number.isFinite(cell.flaggedAgoMs)
      ? cell.flaggedAgoMs
      : null
    : undefined;
  // Ages as the server sent them, which is how the map dates them on arrival.
  // The map draws no small hex with too few aircraft, flagged or not.
  const thinSmall =
    resolution === GNSS_SMALL_H3_RESOLUTION && coverage === 'sparse';
  const look = thinSmall
    ? 'sparse'
    : known
      ? recencyKind({ state: coverage }, cell, {
          flaggedAgoMs,
          observedAgoMs: Number.isFinite(cell.observedAgoMs)
            ? cell.observedAgoMs
            : 0,
        })
      : null;
  const recentLevel =
    cell && 'recentLevel' in cell
      ? cell.recentLevel === 'high' || cell.recentLevel === 'medium'
        ? cell.recentLevel
        : null
      : undefined;
  return {
    coverage,
    aircraft,
    degraded,
    percent,
    level,
    ageMs: age,
    // Unknown recency (no field) stays undefined, never "never flagged".
    flaggedAgoMs,
    observedAgoMs: ages.observedAgoMs,
    look,
    recentLevel,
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
