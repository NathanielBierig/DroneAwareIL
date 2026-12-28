// METAR rows from the AviationWeather.gov Data API (https://aviationweather.gov/data/api/),
// normalized for the briefing. Portable: no browser or Node globals.
//
// An empty list means no station reported. That is NOT clear weather: callers
// must show "no data", never infer good conditions from silence.

/**
 * Civil airports only. A fixed list, not a bounding box: a box would also
 * return military airfields, and this project shows no military locations.
 * Not every station reports every hour; a missing station is "no data".
 */
export const CIVIL_STATION_IDS = Object.freeze([
  'LLBG', // Tel Aviv / Ben Gurion
  'LLHA', // Haifa
  'LLER', // Ramon
  'LLET', // Eilat
  'LLIB', // Rosh Pina
  'LLMZ', // Bar Yehuda
  'LCLK', // Larnaca
  'LCPH', // Paphos
  'OJAQ', // Aqaba
  'OLBA', // Beirut
  'OSDI', // Damascus
]);

const METERS_PER_STATUTE_MILE = 1609.344;
const CEILING_COVERS = new Set(['BKN', 'OVC', 'OVX']);

/**
 * Lowest broken, overcast or obscured (OVX: vertical visibility) layer base in
 * feet, or null when there is none.
 */
function ceilingOf(clouds) {
  if (!Array.isArray(clouds)) return null;
  const bases = clouds
    .filter((c) => CEILING_COVERS.has(c.cover) && Number.isFinite(c.base))
    .map((c) => c.base);
  return bases.length ? Math.min(...bases) : null;
}

/**
 * Whether the report says enough about the sky to read a missing ceiling as
 * "no ceiling". False with no cloud group at all, or with a broken, overcast or
 * obscured layer whose height is not given.
 */
function skyKnownOf(r, ceilingFt) {
  const layers = Array.isArray(r.clouds) ? r.clouds : [];
  const covers = [r.cover, ...layers.map((c) => c?.cover)].filter(
    (c) => typeof c === 'string' && c,
  );
  if (!covers.length) return false;
  if (
    layers.some((c) => CEILING_COVERS.has(c?.cover) && !Number.isFinite(c.base))
  )
    return false;
  // An overcast or obscured sky named with no layer to give its height.
  if (covers.some((c) => CEILING_COVERS.has(c)) && ceilingFt === null)
    return false;
  if (typeof r.rawOb !== 'string' || !r.rawOb) return true;
  // The observation itself, before the remarks and the trend forecast.
  const body = r.rawOb.split(/\s(?:RMK|TEMPO|BECMG)\b/)[0];
  // Unknown height (BKN///), unknown amount (///008) or neither (//////).
  if (/\b(?:BKN|OVC|VV)\/{3}|\s\/{3}(?:\d{3}|\/{3})/.test(body)) return false;
  if (/\b(?:BKN|OVC|VV)\d{3}/.test(body)) return ceilingFt !== null;
  return /\b(?:CAVOK|SKC|CLR|NSC|NCD|(?:FEW|SCT)(?:\d{3}|\/{3}))/.test(body);
}

/** Visibility in metres from the feed's statute miles, with a lower-bound flag for "6+". */
function visibilityOf(visib) {
  if (typeof visib === 'number' && Number.isFinite(visib))
    return {
      visibilityM: visib * METERS_PER_STATUTE_MILE,
      visibilityAtLeast: false,
    };
  if (typeof visib === 'string') {
    const match = /^(\d+(?:\.\d+)?)(\+?)$/.exec(visib.trim());
    if (match)
      return {
        visibilityM: Number(match[1]) * METERS_PER_STATUTE_MILE,
        visibilityAtLeast: match[2] === '+',
      };
  }
  return { visibilityM: null, visibilityAtLeast: false };
}

/**
 * FAA flight category from visibility and ceiling. Unknown visibility is
 * unknown, never assumed good. A missing ceiling means none (clear below
 * broken or overcast).
 */
export function flightCategory({ visibilityM, ceilingFt }) {
  if (!Number.isFinite(visibilityM)) return null;
  const sm = visibilityM / METERS_PER_STATUTE_MILE;
  const ceiling = Number.isFinite(ceilingFt) ? ceilingFt : Infinity;
  if (sm < 1 || ceiling < 500) return 'LIFR';
  if (sm < 3 || ceiling < 1000) return 'IFR';
  if (sm <= 5 || ceiling <= 3000) return 'MVFR';
  return 'VFR';
}

const finite = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : null);

/**
 * Normalize a METAR array. Keeps the newest report per station and drops rows
 * with no id, position or time rather than guessing.
 *
 * @param {unknown} payload The `format=json` response body.
 */
export function normalizeMetars(payload) {
  if (!Array.isArray(payload))
    throw new TypeError('METAR payload must be an array');
  const newest = new Map();
  for (const r of payload) {
    if (typeof r?.icaoId !== 'string' || !r.icaoId) continue;
    if (!Number.isFinite(r.lat) || !Number.isFinite(r.lon)) continue;
    if (!Number.isFinite(r.obsTime)) continue;
    const seen = newest.get(r.icaoId);
    if (seen && seen.obsTime >= r.obsTime) continue;
    newest.set(r.icaoId, r);
  }
  return [...newest.values()].map((r) => {
    const { visibilityM, visibilityAtLeast } = visibilityOf(r.visib);
    const ceilingFt = ceilingOf(r.clouds);
    const variable = r.wdir === 'VRB';
    return {
      icao: r.icaoId,
      name: typeof r.name === 'string' ? r.name : r.icaoId,
      lat: r.lat,
      lon: r.lon,
      observedAt: r.obsTime * 1000,
      windDirDeg: variable ? null : finite(r.wdir),
      windVariable: variable,
      windKt: finite(r.wspd),
      gustKt: finite(r.wgst),
      visibilityM,
      visibilityAtLeast,
      ceilingFt,
      skyKnown: skyKnownOf(r, ceilingFt),
      tempC: finite(r.temp),
      dewpointC: finite(r.dewp),
      altimeterHpa: finite(r.altim),
      flightCategory:
        typeof r.fltCat === 'string' && r.fltCat
          ? r.fltCat
          : flightCategory({ visibilityM, ceilingFt }),
      raw: typeof r.rawOb === 'string' ? r.rawOb : null,
    };
  });
}

/**
 * Normalize a TAF array. A TAF is a FORECAST: every row says so, and callers
 * must label it as one. Keeps the newest TAF per station, and drops rows with
 * no id, position, issue time or validity window rather than guessing. A
 * period with unknown visibility has no flight category.
 *
 * @param {unknown} payload The `format=json` response body of /api/data/taf.
 */
export function normalizeTafs(payload) {
  if (!Array.isArray(payload))
    throw new TypeError('TAF payload must be an array');
  const newest = new Map();
  for (const r of payload) {
    if (typeof r?.icaoId !== 'string' || !r.icaoId) continue;
    if (!Number.isFinite(r.lat) || !Number.isFinite(r.lon)) continue;
    if (!Number.isFinite(r.validTimeFrom) || !Number.isFinite(r.validTimeTo))
      continue;
    const issued = Date.parse(r.issueTime);
    if (!Number.isFinite(issued)) continue;
    const seen = newest.get(r.icaoId);
    if (seen && seen.issued >= issued) continue;
    newest.set(r.icaoId, { r, issued });
  }
  return [...newest.values()].map(({ r, issued }) => ({
    icao: r.icaoId,
    name: typeof r.name === 'string' ? r.name : r.icaoId,
    lat: r.lat,
    lon: r.lon,
    isForecast: true,
    issuedAt: issued,
    validFrom: r.validTimeFrom * 1000,
    validTo: r.validTimeTo * 1000,
    periods: (Array.isArray(r.fcsts) ? r.fcsts : [])
      .filter((f) => Number.isFinite(f?.timeFrom) && Number.isFinite(f?.timeTo))
      .map((f) => {
        const { visibilityM, visibilityAtLeast } = visibilityOf(f.visib);
        const ceilingFt = ceilingOf(f.clouds);
        const variable = f.wdir === 'VRB';
        return {
          from: f.timeFrom * 1000,
          to: f.timeTo * 1000,
          change: typeof f.fcstChange === 'string' ? f.fcstChange : null,
          probability: finite(f.probability),
          windDirDeg: variable ? null : finite(f.wdir),
          windVariable: variable,
          windKt: finite(f.wspd),
          gustKt: finite(f.wgst),
          visibilityM,
          visibilityAtLeast,
          ceilingFt,
          weather: typeof f.wxString === 'string' ? f.wxString : null,
          flightCategory: flightCategory({ visibilityM, ceilingFt }),
        };
      }),
    raw: typeof r.rawTAF === 'string' ? r.rawTAF : null,
  }));
}
