// Build indicative airport-buffer zones from OurAirports (public domain,
// https://ourairports.com/data/). Pure functions; the CLI wrapper is build-region-zones.mjs.
//
// Every zone built here is tier "U" (unconfirmed): a round buffer around a
// scheduled civil airport. It is NOT an official restriction and the card says
// so. Anything named like a military base is left out (hard rule: no military
// positions on the map).

/** Indicative buffer radius, km. Conservative: ICD advises at least 2 km from airfields. */
export const AIRPORT_BUFFER_KM = 5;

const AIRPORT_TYPES = new Set(['large_airport', 'medium_airport', 'small_airport']);
const MILITARY_NAME = /\b(air ?base|military|afb|iaf|air station|naval air)\b/i;

/** Parse RFC 4180 CSV with a header row into an array of objects. */
export function parseCsv(text) {
  const rows = [];
  let row = [];
  let field = '';
  let quoted = false;
  for (let i = 0; i < text.length; i += 1) {
    const c = text[i];
    if (quoted) {
      if (c === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i += 1;
        } else quoted = false;
      } else field += c;
    } else if (c === '"') quoted = true;
    else if (c === ',') {
      row.push(field);
      field = '';
    } else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i += 1;
      row.push(field);
      field = '';
      if (row.some((v) => v !== '')) rows.push(row);
      row = [];
    } else field += c;
  }
  if (field !== '' || row.length) {
    row.push(field);
    if (row.some((v) => v !== '')) rows.push(row);
  }
  const [header, ...body] = rows;
  return body.map((r) => Object.fromEntries(header.map((h, i) => [h, r[i] ?? ''])));
}

/** Scheduled civil airports inside the region, never military-named ones. */
export function selectAirports(rows, bbox) {
  return rows.filter((r) => {
    if (r.scheduled_service !== 'yes') return false;
    if (!AIRPORT_TYPES.has(r.type)) return false;
    if (MILITARY_NAME.test(r.name)) return false;
    const lat = Number.parseFloat(r.latitude_deg);
    const lon = Number.parseFloat(r.longitude_deg);
    if (!Number.isFinite(lat) || !Number.isFinite(lon)) return false;
    return lat >= bbox.south && lat <= bbox.north && lon >= bbox.west && lon <= bbox.east;
  });
}

/** A closed, counterclockwise ring of [lon, lat] around a point, `radiusKm` away. */
export function circlePolygon(lat, lon, radiusKm, steps = 48) {
  const R = 6371;
  const rad = Math.PI / 180;
  const d = radiusKm / R;
  const phi = lat * rad;
  const ring = [];
  for (let i = 0; i < steps; i += 1) {
    // Decreasing bearing gives counterclockwise order.
    const theta = ((360 - (i * 360) / steps) % 360) * rad;
    const phi2 = Math.asin(Math.sin(phi) * Math.cos(d) + Math.cos(phi) * Math.sin(d) * Math.cos(theta));
    const lam2 =
      lon * rad +
      Math.atan2(Math.sin(theta) * Math.sin(d) * Math.cos(phi), Math.cos(d) - Math.sin(phi) * Math.sin(phi2));
    ring.push([Number(((lam2 / rad + 540) % 360 - 180).toFixed(5)), Number((phi2 / rad).toFixed(5))]);
  }
  ring.push([...ring[0]]);
  return ring;
}

/** A GeoJSON FeatureCollection of tier-U buffers, with source and date on top. */
export function buildZoneFeatures(airports, { asOf, radiusKm = AIRPORT_BUFFER_KM }) {
  return {
    type: 'FeatureCollection',
    as_of: asOf,
    source: 'OurAirports airports.csv (https://ourairports.com/data/)',
    licence: 'OurAirports data is public domain (Unlicense)',
    note: 'Indicative airport buffers only. Not official restrictions. Red (official) zones are empty until a permitted official source exists.',
    features: airports.map((a) => ({
      type: 'Feature',
      id: `ourairports:${a.ident}`,
      properties: {
        NAME: `${a.name} (${a.ident}) airport buffer`,
        TYPE_CODE: 'U',
        CATEGORY: 'airport',
        CONT_AGENT: `Source: OurAirports (public domain). Indicative ${radiusKm} km airport buffer, not an official restriction. As of ${asOf}.`,
        CITY: a.municipality || null,
        STATE: a.iso_country || null,
      },
      geometry: {
        type: 'Polygon',
        coordinates: [circlePolygon(Number.parseFloat(a.latitude_deg), Number.parseFloat(a.longitude_deg), radiusKm)],
      },
    })),
  };
}
