/**
 * Legend categories for the zone layer: which zones show, in what draw order
 * and how strongly. Pure, no renderer types. Every category stays orange
 * (unconfirmed); only an official source we may use would ever be red.
 */
import { msg } from '../../i18n/marker.js';
import { ZONE_CATEGORIES } from './records.js';

export const CATEGORY_LABELS = Object.freeze({
  airport: msg('Airports (5 km buffers)'),
  control: msg('Control zones'),
  restricted: msg('Restricted or prohibited areas'),
  other: msg('Other airspace'),
});

/** Fill opacity per zone: low, so overlaps stay readable. */
export const ZONE_FILL_ALPHA = 0.06;
/** Outline opacity and width: the outline carries the shape. */
export const ZONE_LINE_ALPHA = 0.95;
export const ZONE_LINE_WIDTH_PX = 1.5;

/**
 * Each zone also keeps its own almost invisible fill: it is what a click lands
 * on, while the visible shape is the merged outline of its tier.
 */
export const ZONE_PICK_FILL_ALPHA = 0.01;

/** Above this camera height (m) the 5 km airport rings are dots, so hide them. */
export const AIRPORT_RING_MAX_HEIGHT_M = 150_000;

/** No camera height (or an unreadable one) means show: never hide data by accident. */
export const airportsVisibleAt = (heightM) =>
  !Number.isFinite(heightM) || heightM <= AIRPORT_RING_MAX_HEIGHT_M;

const bboxArea = (polygons) => {
  let minLon = Infinity;
  let maxLon = -Infinity;
  let minLat = Infinity;
  let maxLat = -Infinity;
  for (const rings of polygons)
    for (const [lon, lat] of rings[0]) {
      if (lon < minLon) minLon = lon;
      if (lon > maxLon) maxLon = lon;
      if (lat < minLat) minLat = lat;
      if (lat > maxLat) maxLat = lat;
    }
  return (maxLon - minLon) * (maxLat - minLat);
};

/**
 * The rows to draw: only the shown categories, largest first so small zones
 * are drawn last and stay on top. Does not change the input.
 * @param {Array<{category: string, polygons: Array}>} rows
 * @param {Set<string>} hidden categories switched off
 */
export function rowsToDraw(rows, hidden) {
  return rows
    .filter((row) => !hidden.has(row.category))
    .map((row) => ({ row, area: bboxArea(row.polygons) }))
    .sort((a, b) => b.area - a.area)
    .map(({ row }) => row);
}

/** Toggle chips, one per category, in a fixed order with counts. */
export function categoryCounts(rows) {
  const counts = Object.fromEntries(ZONE_CATEGORIES.map((c) => [c, 0]));
  for (const row of rows)
    counts[row.category in counts ? row.category : 'other'] += 1;
  return counts;
}
