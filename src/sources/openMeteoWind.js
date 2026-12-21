// Wind forecast from Open-Meteo (https://open-meteo.com), normalized for the
// briefing. Portable: no browser or Node globals.
//
// Open-Meteo returns MODEL OUTPUT, so every row is a forecast and says so.
// Weather data by Open-Meteo.com, CC BY 4.0. Gusts exist at 10 m only.
// Near the ground the model gives wind at fixed heights above ground. Higher
// up (for large fixed-wing and large UAV) it gives wind on pressure levels,
// whose height above sea level is reported per hour; this module subtracts the
// site elevation to get metres above ground. That is an estimate.
// A missing value stays null: it is never read as calm air.

export const WIND_HEIGHTS_M = Object.freeze([10, 80, 120, 180]);

/** Pressure levels (hPa) for wind about 350 m to 3 km above ground. */
export const PRESSURE_LEVELS_HPA = Object.freeze([975, 950, 925, 850, 700]);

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

/**
 * A plain lattice of model points, 0.6 degrees apart (about 55 to 67 km), over
 * the whole region, so a wind forecast exists for any spot in it: the airports
 * above are mostly on the edges. They are grid coordinates, not sites, and a
 * caller still cannot choose them. With the airports, every spot in the region
 * is within about 45 km of a point (checked by a test), inside the briefing's
 * 60 km limit. Labelled as a grid in every row, never as an airport.
 */
const lattice = (start, count) =>
  Array.from(
    { length: count },
    (_, i) => Math.round((start + 0.6 * i) * 10) / 10,
  );
export const WIND_GRID = Object.freeze(
  lattice(29.5, 8).flatMap((lat) =>
    lattice(33.2, 7).map((lon) => ({
      icao: `GRID ${lat.toFixed(1)}N ${lon.toFixed(1)}E`,
      lat,
      lon,
    })),
  ),
);

/** Airports first, then the grid: the order of one call and of its response. */
export const WIND_ALL_POINTS = Object.freeze([...WIND_POINTS, ...WIND_GRID]);

/**
 * How often the wind is fetched, minutes. Open-Meteo weighs a call by its
 * locations and by its variables over 10, so a point list this long refreshes
 * hourly to stay far below the free 10,000 weighted calls a day.
 */
export const WIND_REFRESH_MINUTES = 60;

/**
 * An estimate of how many API calls one wind refresh counts as: locations
 * times the variables over 10 (at least 1). From Open-Meteo's published
 * weighting rule as I read it; re-check before raising the points or the
 * variables (docs/sources.md).
 */
export function windCallWeight() {
  const variables = windQueryParams().hourly.split(',').length;
  return WIND_ALL_POINTS.length * Math.max(1, variables / 10);
}

/** Query parameters for one multi-location call covering every point. */
export function windQueryParams({ forecastHours = 24 } = {}) {
  const hourly = [
    ...WIND_HEIGHTS_M.map((h) => `wind_speed_${h}m`),
    ...WIND_HEIGHTS_M.map((h) => `wind_direction_${h}m`),
    ...PRESSURE_LEVELS_HPA.map((p) => `wind_speed_${p}hPa`),
    ...PRESSURE_LEVELS_HPA.map((p) => `wind_direction_${p}hPa`),
    ...PRESSURE_LEVELS_HPA.map((p) => `geopotential_height_${p}hPa`),
    'wind_gusts_10m',
  ].join(',');
  return {
    latitude: WIND_ALL_POINTS.map((p) => p.lat).join(','),
    longitude: WIND_ALL_POINTS.map((p) => p.lon).join(','),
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
  if (list.length !== WIND_ALL_POINTS.length)
    throw new Error(
      `Wind payload has ${list.length} points, expected ${WIND_ALL_POINTS.length}`,
    );
  return list.map((entry, index) => {
    const point = WIND_ALL_POINTS[index];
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
    const pSpeed = Object.fromEntries(
      PRESSURE_LEVELS_HPA.map((p) => [p, series(`wind_speed_${p}hPa`)]),
    );
    const pDir = Object.fromEntries(
      PRESSURE_LEVELS_HPA.map((p) => [p, series(`wind_direction_${p}hPa`)]),
    );
    const pGeo = Object.fromEntries(
      PRESSURE_LEVELS_HPA.map((p) => [
        p,
        series(`geopotential_height_${p}hPa`),
      ]),
    );
    const elevationM = finite(entry.elevation);
    return {
      icao: point.icao,
      lat: point.lat,
      lon: point.lon,
      modelLat: finite(entry.latitude),
      modelLon: finite(entry.longitude),
      elevationM,
      isForecast: true,
      hours: times.map((t, i) => ({
        time: t * 1000,
        heights: [
          ...WIND_HEIGHTS_M.map((m) => ({
            heightM: m,
            speedKt: finite(speed[m][i]),
            dirDeg: finite(dir[m][i]),
          })),
          // A level with no height or no site elevation cannot be placed
          // above ground, so it is left out rather than guessed.
          ...PRESSURE_LEVELS_HPA.flatMap((p) => {
            const geo = finite(pGeo[p][i]);
            if (geo == null || elevationM == null) return [];
            return [
              {
                heightM: Math.round(geo - elevationM),
                speedKt: finite(pSpeed[p][i]),
                dirDeg: finite(pDir[p][i]),
              },
            ];
          }),
        ].sort((a, b) => a.heightM - b.heightM),
        gust10Kt: finite(gusts[i]),
      })),
    };
  });
}
