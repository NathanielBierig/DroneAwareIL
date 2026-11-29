// Parse AIP Israel section ENR 5.1 (prohibited, restricted and danger areas) from
// the English eAIP page into zone GeoJSON features. Pure: no files, no network.
//
// Source: Civil Aviation Authority of Israel, AIP Israel (https://e-aip.azurefd.net/),
// used with the CAA's written permission of 2026-11-29 on the condition that the
// map says where the most up-to-date source is (docs/DECISIONS.md, docs/sources.md).
//
// The page lists each area as an identification (LLP03, LLR01...) and a lateral
// limit written as degrees-minutes-seconds points, with circles and arcs, then
// upper and lower limits, then remarks. Remarks free text names forces ("IDF/AF
// Training Areas"), so it is NEVER copied: only the schedule lines are kept.

const EARTH_KM = 6371.0088;
const NM_KM = 1.852;
const rad = (d) => (d * Math.PI) / 180;
const deg = (r) => (r * 180) / Math.PI;
const round5 = (n) => Math.round(n * 1e5) / 1e5;

const HEADINGS = [
  [/PROHIBITED AREAS/i, 'prohibited'],
  [/RESTRICTED AREAS/i, 'restricted'],
  [/DANGER AREAS/i, 'danger'],
];
const CATEGORY_NAME = { prohibited: 'Prohibited area', restricted: 'Restricted area', danger: 'Danger area' };

/** `325141N`, `0350521E` -> signed degrees. Null when it is not a coordinate. */
export function parseDms(text) {
  const m = /^(\d{2,3})(\d{2})(\d{2})([NSEW])$/.exec(String(text).trim());
  if (!m) return null;
  const value = Number(m[1]) + Number(m[2]) / 60 + Number(m[3]) / 3600;
  return m[4] === 'S' || m[4] === 'W' ? -value : value;
}

const POINT = String.raw`(\d{6}[NS])\s+(\d{7}[EW])`;
const pointOf = (lat, lon) => {
  const la = parseDms(lat);
  const lo = parseDms(lon);
  return la == null || lo == null ? null : { lat: la, lon: lo };
};

/** Great-circle distance in km. */
function distanceKm(a, b) {
  const dLat = rad(b.lat - a.lat);
  const dLon = rad(b.lon - a.lon);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLon / 2) ** 2;
  return 2 * EARTH_KM * Math.asin(Math.sqrt(h));
}

/** Initial bearing from a to b, degrees clockwise from north, 0..360. */
function bearing(a, b) {
  const dLon = rad(b.lon - a.lon);
  const y = Math.sin(dLon) * Math.cos(rad(b.lat));
  const x = Math.cos(rad(a.lat)) * Math.sin(rad(b.lat)) - Math.sin(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.cos(dLon);
  return (deg(Math.atan2(y, x)) + 360) % 360;
}

/** The point `km` away from `from` along `bearingDeg`. */
function destination(from, bearingDeg, km) {
  const d = km / EARTH_KM;
  const t = rad(bearingDeg);
  const lat1 = rad(from.lat);
  const lon1 = rad(from.lon);
  const lat2 = Math.asin(Math.sin(lat1) * Math.cos(d) + Math.cos(lat1) * Math.sin(d) * Math.cos(t));
  const lon2 = lon1 + Math.atan2(Math.sin(t) * Math.sin(d) * Math.cos(lat1), Math.cos(d) - Math.sin(lat1) * Math.sin(lat2));
  return { lat: deg(lat2), lon: ((deg(lon2) + 540) % 360) - 180 };
}

const toKm = (value, unit) => Number(value) * (/^NM$/i.test(unit) ? NM_KM : 1);

/**
 * Points along an arc about `center` from `start` to `end`, both exclusive.
 * The radius is taken from the two real distances (it runs from one to the
 * other), not from the stated figure, so the arc always meets its endpoints.
 * Spaced at most 2 degrees of bearing apart, so a 47 NM arc stays smooth.
 */
export function arcPoints(center, start, end, clockwise) {
  const b0 = bearing(center, start);
  const b1 = bearing(center, end);
  const r0 = distanceKm(center, start);
  const r1 = distanceKm(center, end);
  let sweep = clockwise ? (b1 - b0 + 360) % 360 : -((b0 - b1 + 360) % 360);
  if (sweep === 0) sweep = clockwise ? 360 : -360;
  const steps = Math.max(8, Math.ceil(Math.abs(sweep) / 2));
  const out = [];
  for (let i = 1; i < steps; i++) {
    const t = i / steps;
    out.push(destination(center, (b0 + sweep * t + 360) % 360, r0 + (r1 - r0) * t));
  }
  return out;
}

/**
 * A lateral limit as a closed GeoJSON ring `[lon, lat][]`.
 * Understands: `P - P - P ... - P`, `A circle radius R KM|NM centered on P`, and
 * a point followed by `then a clockwise|counter-clockwise arc radius R KM|NM
 * centered on C`, which runs from that point to the next one.
 * @returns {{ring: number[][]|null, warnings: string[]}}
 */
export function parseLateralLimit(text) {
  const warnings = [];
  const clean = String(text).replace(/\s+/g, ' ').trim();
  const circle = new RegExp(String.raw`^A circle radius ([\d.]+)\s*(KM|NM) centered on ${POINT}$`, 'i').exec(clean);
  if (circle) {
    const center = pointOf(circle[3], circle[4]);
    if (!center) return { ring: null, warnings: ['circle centre is not a coordinate'] };
    const km = toKm(circle[1], circle[2]);
    const ring = [];
    for (let i = 0; i < 72; i++) {
      const p = destination(center, (i * 360) / 72, km);
      ring.push([round5(p.lon), round5(p.lat)]);
    }
    ring.push(ring[0]);
    return { ring, warnings };
  }
  const vertices = [];
  for (const piece of clean.split(/\s+-\s+/)) {
    const m = new RegExp(
      String.raw`^${POINT}(?: then a (clockwise|counter-clockwise) arc radius ([\d.]+)\s*(KM|NM) centered on ${POINT})?$`,
      'i',
    ).exec(piece.trim());
    if (!m) return { ring: null, warnings: [`cannot read "${piece.slice(0, 60)}"`] };
    const point = pointOf(m[1], m[2]);
    if (!point) return { ring: null, warnings: [`bad coordinate in "${piece.slice(0, 40)}"`] };
    const arc = m[3]
      ? { clockwise: /^clockwise$/i.test(m[3]), km: toKm(m[4], m[5]), center: pointOf(m[6], m[7]) }
      : null;
    if (m[3] && !arc.center) return { ring: null, warnings: ['arc centre is not a coordinate'] };
    vertices.push({ point, arc });
  }
  if (vertices.length < 3) return { ring: null, warnings: ['fewer than 3 points'] };
  const ring = [];
  vertices.forEach(({ point, arc }, i) => {
    ring.push([round5(point.lon), round5(point.lat)]);
    if (!arc) return;
    const next = vertices[i + 1]?.point;
    if (!next) {
      warnings.push('an arc has no end point');
      return;
    }
    const radius = distanceKm(arc.center, point);
    if (Math.abs(radius - arc.km) / arc.km > 0.05) warnings.push(`arc radius ${arc.km.toFixed(1)} km differs from the real ${radius.toFixed(1)} km`);
    for (const p of arcPoints(arc.center, point, next, arc.clockwise)) ring.push([round5(p.lon), round5(p.lat)]);
  });
  const first = ring[0];
  const last = ring[ring.length - 1];
  if (first[0] !== last[0] || first[1] !== last[1]) {
    warnings.push('ring was not closed');
    ring.push([...first]);
  }
  return { ring, warnings };
}

/**
 * The upper and lower limits cell, e.g. `3000 FT ALT /0 FT`, `FL 999 /0 FT`,
 * `40000 FT ALT /7000 FT ALT`, and the oddly ordered `3000 FT ALT 0 FT/`.
 * Returns the layer's VAL/UOM/CODE triples (see droneAirspaceAltitude).
 * `FT ALT` is feet above MEAN SEA LEVEL; a plain `0 FT` is the ground.
 */
export function parseVerticalLimits(text) {
  const tokens = [...String(text).matchAll(/(FL\s*\d+|\d+\s*FT(?:\s*(?:ALT|AGL|AMSL))?|GND|SFC|UNL)/gi)].map((m) => m[1].replace(/\s+/g, ' ').toUpperCase());
  const asLimit = (token) => {
    if (/^(GND|SFC)$/.test(token)) return { value: 0, uom: 'FT', code: 'SFC', feet: 0 };
    if (token === 'UNL') return { value: null, uom: null, code: 'UNLTD', feet: Infinity };
    const fl = /^FL (\d+)$/.exec(token);
    if (fl) return { value: Number(fl[1]), uom: 'FL', code: 'STD', feet: Number(fl[1]) * 100 };
    const ft = /^(\d+) FT(?: (ALT|AGL|AMSL))?$/.exec(token);
    if (!ft) return null;
    const value = Number(ft[1]);
    if (value === 0 && ft[2] !== 'AGL') return { value: 0, uom: 'FT', code: 'SFC', feet: 0 };
    return { value, uom: 'FT', code: ft[2] === 'AGL' ? 'AGL' : 'MSL', feet: value };
  };
  const limits = tokens.map(asLimit).filter(Boolean);
  if (limits.length < 2) return null;
  // Written upper first, but not always: the higher one is the upper limit.
  const [a, b] = limits;
  const [upper, lower] = a.feet >= b.feet ? [a, b] : [b, a];
  const fields = (limit, prefix) => ({
    [`${prefix}_VAL`]: limit.value,
    [`${prefix}_UOM`]: limit.uom,
    [`${prefix}_CODE`]: limit.code === 'AGL' ? 'SFC' : limit.code,
  });
  return { ...fields(upper, 'UPPER'), ...fields(lower, 'LOWER') };
}

const SCHEDULE_LINE = /^(H24|H\d+|Sun|Mon|Tue|Wed|Thu|Fri|Sat|Except\b|Activated by NOTAM|NOTAM\b|SR\b|SS\b|HJ\b|HN\b)|\d{2}:\d{2}|\bholiday\b|\bsunrise\b|\bsunset\b/i;
// Never shown, whatever else a line says: it names forces or military activity.
const FORCES = /IDF|\bAF\b|\bMIL\b|MILOPS|\bTRG\b|military|army|navy|air force|training/i;

/**
 * The remarks cell reduced to its schedule: when the area is active, or that
 * it is "Activated by NOTAM". Everything else (activity codes such as MIL or
 * FIRE, free text naming forces or sites) is dropped.
 */
export function scheduleFromRemarks(lines) {
  return lines
    .map((line) => line.replace(/\s+/g, ' ').trim())
    .filter((line) => line && SCHEDULE_LINE.test(line) && !FORCES.test(line));
}

const decodeEntities = (text) =>
  text
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'");
/** A cell's text as separate lines (paragraphs and line breaks), tags removed. */
function cellLines(html) {
  // An AIRAC edition marks its changes: <ins> is the new text, <del> the old
  // text it replaces. Only what is in force counts, so deleted text is dropped.
  const inForce = html.replace(/<del\b[^>]*>[\s\S]*?<\/del>/gi, '');
  return decodeEntities(inForce.replace(/<(?:\/p|br\s*\/?)>/gi, '\n').replace(/<[^>]+>/g, ''))
    .split('\n')
    .map((l) => l.replace(/\s+/g, ' ').trim())
    .filter(Boolean);
}

/**
 * Read the ENR 5.1 page.
 * @param {string} html The eAIP page.
 * @returns {{areas: object[], skipped: {id: string, why: string}[], duplicates: string[]}}
 */
export function parseEnr51(html) {
  const areas = [];
  const skipped = [];
  const duplicates = [];
  const seen = new Map();
  let category = null;
  // Walk headings and table rows in document order.
  for (const part of html.split(/(?=<h\d\b)|(?=<tr\b)/i)) {
    if (/^<h\d\b/i.test(part)) {
      const heading = cellLines(part.replace(/<\/h\d>[\s\S]*$/i, '')).join(' ');
      for (const [re, name] of HEADINGS) if (re.test(heading)) category = name;
      continue;
    }
    if (!/^<tr\b/i.test(part) || !category) continue;
    const cells = [...part.matchAll(/<td\b[^>]*>([\s\S]*?)<\/td>/gi)].map((m) => cellLines(m[1]));
    if (cells.length < 3) continue;
    const first = cells[0].join(' ');
    const id = /^(LL[PRD]\d+)\b/.exec(first)?.[1];
    if (!id) continue;
    const lateral = first.slice(id.length).trim();
    if (seen.get(id) === lateral) {
      duplicates.push(id);
      continue;
    }
    seen.set(id, lateral);
    const { ring, warnings } = parseLateralLimit(lateral);
    if (!ring) {
      skipped.push({ id, why: warnings.join('; ') });
      continue;
    }
    const vertical = parseVerticalLimits(cells[1].join(' '));
    if (!vertical) {
      skipped.push({ id, why: 'cannot read the vertical limits' });
      continue;
    }
    areas.push({ id, category, ring, vertical, schedule: scheduleFromRemarks(cells[2]), warnings });
  }
  return { areas, skipped, duplicates };
}

/** The edition the page belongs to, from its metadata, or null. */
export function editionOf(html) {
  const start = /EM\.effectiveDateStart"\s+content="(\d{4}-\d{2}-\d{2})"/i.exec(html)?.[1];
  const title = /<title>([^<]*)<\/title>/i.exec(html)?.[1]?.trim() ?? null;
  return { effectiveDate: start ?? /valid from (\d{1,2} \w{3} \d{4})/i.exec(title ?? '')?.[1] ?? null, title };
}

/**
 * Zone features for the layer, one per area. The name is the identification
 * only (the layer never shows names that point at sites); the source line
 * carries what the CAA asked for: the edition, where the latest official
 * version lives, and "consult NOTAM".
 * @param {ReturnType<typeof parseEnr51>['areas']} areas
 * @param {{effectiveDate: string, amendment: string|null}} edition
 */
export function aipFeatures(areas, edition) {
  const source =
    `Source: AIP Israel ENR 5.1, Civil Aviation Authority of Israel` +
    `${edition.amendment ? `, ${edition.amendment}` : ''}, effective ${edition.effectiveDate}.`;
  const where =
    ' This is a snapshot of that one edition. The most up-to-date information is in the official AIP at https://www.gov.il/en/pages/electronic-aip . Consult NOTAM.';
  return areas.map((area) => ({
    type: 'Feature',
    // The layer drops a feature without an id, so every area has one.
    id: `aip:${area.id}`,
    properties: {
      NAME: `${CATEGORY_NAME[area.category]} ${area.id} (AIP Israel)`,
      TYPE_CODE: 'C',
      CATEGORY: 'restricted',
      AIP_ID: area.id,
      AIP_CLASS: area.category,
      CONT_AGENT: `${source}${where}`,
      // When it is active: shown on the zone card (lines are joined by "%" in this field).
      ...(area.schedule.length ? { TIMESOFUSE: area.schedule.join('%') } : {}),
      STATE: 'IL',
      ...area.vertical,
    },
    geometry: { type: 'Polygon', coordinates: [area.ring] },
  }));
}

/**
 * Is a ring usable: closed, at least 4 points, a real (non-zero) area, and
 * inside `bbox` with `margin` degrees to spare.
 * @returns {string|null} A reason it is not, or null.
 */
export function ringProblem(ring, bbox, margin = 1) {
  if (!Array.isArray(ring) || ring.length < 4) return 'fewer than 4 points';
  const first = ring[0];
  const last = ring[ring.length - 1];
  if (first[0] !== last[0] || first[1] !== last[1]) return 'not closed';
  let area = 0;
  for (let i = 0; i < ring.length - 1; i++) area += ring[i][0] * ring[i + 1][1] - ring[i + 1][0] * ring[i][1];
  if (Math.abs(area / 2) < 1e-9) return 'zero area';
  for (const [lon, lat] of ring)
    if (lon < bbox.west - margin || lon > bbox.east + margin || lat < bbox.south - margin || lat > bbox.north + margin)
      return `point ${lat.toFixed(3)}, ${lon.toFixed(3)} is outside the region`;
  return null;
}
