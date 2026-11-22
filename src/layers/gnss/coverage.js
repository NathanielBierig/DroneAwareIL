import { cellToBoundary, cellToLatLng, polygonToCells } from 'h3-js';
import { REGION_BBOX } from '../../config/region.js';
import { GNSS_H3_RESOLUTION } from './records.js';

/**
 * Fewer aircraft than this in a cell is too thin to read as "nominal":
 * the first degraded aircraft is discounted, so one aircraft can never
 * raise a cell above the low band. A single clean aircraft is weak evidence
 * of clear skies, not proof. Our choice; not from gpsjam.org.
 */
export const COVERAGE_MIN_AIRCRAFT = 5;

/** Every H3 cell whose centre lies in the bbox, at the GNSS grid resolution. */
export function regionCells(
  bbox = REGION_BBOX,
  resolution = GNSS_H3_RESOLUTION,
) {
  const ring = [
    [bbox.south, bbox.west],
    [bbox.south, bbox.east],
    [bbox.north, bbox.east],
    [bbox.north, bbox.west],
  ];
  return polygonToCells(ring, resolution);
}

/**
 * Coverage of every region cell: 'observed' (enough aircraft to read),
 * 'sparse' (some, but too few to call clear) or 'no-data' (none seen).
 * Empty data is not "clear". Observed cells outside the region are kept.
 *
 * @param {{id: string, aircraft: number}[]} cells `binGnssCells` output.
 * @returns {{id: string, state: 'observed'|'sparse'|'no-data', aircraft: number}[]}
 */
export function coverageCells(
  cells,
  { bbox = REGION_BBOX, minAircraft = COVERAGE_MIN_AIRCRAFT } = {},
) {
  const counts = new Map();
  for (const { id, aircraft } of cells)
    counts.set(id, Math.max(counts.get(id) ?? 0, aircraft));
  const ids = new Set([...regionCells(bbox), ...counts.keys()]);
  return [...ids].sort().map((id) => {
    const aircraft = counts.get(id) ?? 0;
    const state =
      aircraft >= minAircraft
        ? 'observed'
        : aircraft > 0
          ? 'sparse'
          : 'no-data';
    return { id, state, aircraft };
  });
}

/** Fill colour of cells we cannot read as clear. Neutral on purpose: not green. */
export const COVERAGE_COLORS = Object.freeze({
  sparse: '#8b949e',
  'no-data': '#6e7681',
});

/** Sparse is a little more visible than no data, which stays a faint wash. */
export const COVERAGE_ALPHA = Object.freeze({ sparse: 0.28, 'no-data': 0.12 });

/**
 * A cell shaped for `gnssCellRing` (centre plus boundary), for cells that
 * have no aircraft and so no entry from `binGnssCells`.
 */
export function coverageCellShape(id) {
  const [lat, lon] = cellToLatLng(id);
  return {
    id,
    lat,
    lon,
    boundary: cellToBoundary(id).map(([lat, lon]) => ({ lat, lon })),
  };
}
