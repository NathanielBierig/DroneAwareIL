// What a feed answer must look like before the briefing reads it (issue 130).
// A broken answer is a missing feed, never "nothing there": the whole feed is
// set aside, so a half-read zone list can never read as "no zone".

const isObject = (v) =>
  v !== null && typeof v === 'object' && !Array.isArray(v);
/** Lists the engine walks: each must be a list of objects when present. */
const LISTS = ['periods', 'hours', 'heights'];

const soundItem = (item) =>
  isObject(item) &&
  LISTS.every((key) => item[key] == null || soundList(item[key]));
const soundList = (list) => Array.isArray(list) && list.every(soundItem);

const placed = (row) => Number.isFinite(row.lat) && Number.isFinite(row.lon);

/** Weather, TAF and wind rows, or null when the answer is broken. */
export function pointRows(body) {
  const rows = body?.rows;
  return soundList(rows) && rows.every(placed) ? rows : null;
}

/** The spot's rain hours, or null when the answer is broken. */
export function rainHours(body) {
  const sound =
    soundList(body?.hours) &&
    body.hours.length > 0 &&
    body.hours.every((h) => Number.isFinite(h.from) && Number.isFinite(h.to));
  return sound ? body.hours : null;
}

const isPoint = (p) =>
  Array.isArray(p) && Number.isFinite(p[0]) && Number.isFinite(p[1]);
const isRing = (ring) =>
  Array.isArray(ring) && ring.length >= 3 && ring.every(isPoint);
const isPolygon = (rings) =>
  Array.isArray(rings) && rings.length > 0 && rings.every(isRing);
const textOrNone = (v) => v == null || typeof v === 'string';

/** The zone answer (rows and date), or null when any zone in it is broken. */
export function zoneAnswer(body) {
  const sound =
    Array.isArray(body?.rows) &&
    body.rows.every(
      (row) =>
        isObject(row) &&
        Array.isArray(row.polygons) &&
        row.polygons.length > 0 &&
        row.polygons.every(isPolygon) &&
        textOrNone(row.name) &&
        textOrNone(row.agency),
    );
  return sound ? body : null;
}
