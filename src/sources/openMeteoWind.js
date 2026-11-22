// Wind forecast from Open-Meteo (https://open-meteo.com), normalized for the
// briefing. Portable: no browser or Node globals.
//
// Open-Meteo returns MODEL OUTPUT, so every row is a forecast and says so.
// Weather data by Open-Meteo.com, CC BY 4.0. Gusts exist at 10 m only.
// A missing value stays null: it is never read as calm air.

export const WIND_HEIGHTS_M = Object.freeze([10, 80, 120, 180]);

/**
 * Fixed civil points (the stations the weather proxy also uses), so a caller
 * cannot ask for arbitrary coordinates and no military site is requested.
 * Bar Yehuda (LLMZ) is left out: its station record has no coordinates.
 */
export const WIND_POINTS = Object.freeze([
  { icao: 'LLBG', lat: 32.011, lon: 34.887 },
  { icao: 'LLHA', lat: 32.809, lon: 35.043 },
  { icao: 'LLER', lat: 29.722, lon: 35.012 },
  { icao: 'LLET', lat: 29.561, lon: 34.96 },
  { icao: 'LLIB', lat: 32.981, lon: 35.572 },
  { icao: 'LCLK', lat: 34.874, lon: 33.617 },
  { icao: 'LCPH', lat: 34.715, lon: 32.479 },
  { icao: 'OJAQ', lat: 29.612, lon: 35.018 },
  { icao: 'OLBA', lat: 33.82, lon: 35.491 },
  { icao: 'OSDI', lat: 33.411, lon: 36.516 },
]);

/** Query parameters for one multi-location call covering every point. */
export function windQueryParams({ forecastHours = 24 } = {}) {
  const hourly = [
    ...WIND_HEIGHTS_M.map((h) => `wind_speed_${h}m`),
    ...WIND_HEIGHTS_M.map((h) => `wind_direction_${h}m`),
    'wind_gusts_10m',
  ].join(',');
  return {
    latitude: WIND_POINTS.map((p) => p.lat).join(','),
    longitude: WIND_POINTS.map((p) => p.lon).join(','),
    hourly,
    wind_speed_unit: 'kn',
    timeformat: 'unixtime',
    timezone: 'GMT',
    forecast_hours: String(forecastHours),
  };
}

const finite = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : null);

/**
 * Normalize the response of `windQueryParams`. Results come back in request
 * order, so a count that differs from the points is an error: a shifted list
 * would put one station's wind on another.
 *
 * @param {unknown} payload The JSON body (an array for several points).
 */
export function normalizeWind(payload) {
  const list = Array.isArray(payload) ? payload : null;
  if (!list) throw new TypeError('Wind payload must be an array');
  if (list.length !== WIND_POINTS.length)
    throw new Error(
      `Wind payload has ${list.length} points, expected ${WIND_POINTS.length}`,
    );
  return list.map((entry, index) => {
    const point = WIND_POINTS[index];
    const h = entry?.hourly;
    const times = h?.time;
    if (!Array.isArray(times)) throw new TypeError('Wind hourly time missing');
    const series = (name) => {
      const values = h[name];
      if (!Array.isArray(values) || values.length !== times.length)
        throw new Error(`Wind series ${name} has the wrong length`);
      return values;
    };
    const speed = Object.fromEntries(
      WIND_HEIGHTS_M.map((m) => [m, series(`wind_speed_${m}m`)]),
    );
    const dir = Object.fromEntries(
      WIND_HEIGHTS_M.map((m) => [m, series(`wind_direction_${m}m`)]),
    );
    const gusts = series('wind_gusts_10m');
    return {
      icao: point.icao,
      lat: point.lat,
      lon: point.lon,
      modelLat: finite(entry.latitude),
      modelLon: finite(entry.longitude),
      elevationM: finite(entry.elevation),
      isForecast: true,
      hours: times.map((t, i) => ({
        time: t * 1000,
        heights: WIND_HEIGHTS_M.map((m) => ({
          heightM: m,
          speedKt: finite(speed[m][i]),
          dirDeg: finite(dir[m][i]),
        })),
        gust10Kt: finite(gusts[i]),
      })),
    };
  });
}
