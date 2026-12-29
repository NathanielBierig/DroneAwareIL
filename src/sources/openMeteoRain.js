// Rain forecast for a spot from Open-Meteo (https://open-meteo.com), normalized
// for the briefing. Portable: no browser or Node globals.
//
// MODEL OUTPUT: a forecast, never an observation. CC BY 4.0. A missing value
// stays null: it is never read as dry.
import { inRegion } from '../config/region.js';

/** Hours asked for: the briefing's window, plus the time a copy may be kept. */
export const RAIN_FORECAST_HOURS = 12;
/** How often one cell is fetched, minutes. */
export const RAIN_REFRESH_MINUTES = 60;

const HOUR_MS = 3_600_000;

/**
 * The 0.1 degree cell a spot is asked for, about 7 km from the spot at most.
 * The models are no finer, so nothing is lost, neighbours share one answer, and
 * the exact spot is never sent anywhere. Null outside the region.
 */
export function rainCell(lat, lon) {
  if (!inRegion(lat, lon)) return null;
  const snap = (v) => Math.round(v * 10) / 10;
  return { lat: snap(lat), lon: snap(lon) };
}

/** Query parameters for one cell. */
export function rainQueryParams({ lat, lon }) {
  return {
    latitude: lat.toFixed(1),
    longitude: lon.toFixed(1),
    hourly: 'precipitation,precipitation_probability,weather_code',
    timeformat: 'unixtime',
    timezone: 'GMT',
    forecast_hours: String(RAIN_FORECAST_HOURS),
  };
}

const finite = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : null);

/**
 * Hours as spans. Open-Meteo gives rain for the hour BEFORE its time stamp, so
 * a row stamped 15:00 covers 14:00 to 15:00.
 * @param {unknown} payload The JSON body for one location.
 * @returns {{from: number, to: number, mm: number|null, chance: number|null,
 *   code: number|null}[]}
 */
export function normalizeRain(payload) {
  const h = payload?.hourly;
  if (!Array.isArray(h?.time) || h.time.length === 0)
    throw new TypeError('Rain hourly time missing');
  const series = (name) => {
    if (!Array.isArray(h[name]) || h[name].length !== h.time.length)
      throw new Error(`Rain series ${name} has the wrong length`);
    return h[name];
  };
  const mm = series('precipitation');
  const chance = series('precipitation_probability');
  const code = series('weather_code');
  return h.time.map((time, i) => {
    if (finite(time) === null) throw new TypeError('Rain time is not a number');
    return {
      from: time * 1000 - HOUR_MS,
      to: time * 1000,
      mm: finite(mm[i]),
      chance: finite(chance[i]),
      code: finite(code[i]),
    };
  });
}
