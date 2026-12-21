// "Unusual for this area" (v2) wired to cells, and the labels per cell and per
// region (design: docs/superpowers/specs/2026-11-25-gnss-classification-design.md,
// step 3). Pure functions. Every output is an interference INDICATOR for an
// area and a time window, never a cause and never a clearance.
import { median, unusualVsBaseline } from './indicators.js';
import { classifyArea } from './labels.js';

/** +15 points and 3 reference days: the owner-approved defaults (a trade-off, not a tuned optimum). */
export const V2_DEFAULTS = Object.freeze({ excess: 15, minRefDays: 3 });
/** v1, the absolute rule used today: a cell at 10 percent or more is flagged. */
export const V1_FLAG_PERCENT = 10;

/**
 * Judge each cell of a day against its own reference days.
 *
 * @param {{cell: string, aircraft: number, percent: number|null}[]} cells
 * @param {Map<string, number[]>} baseline from `baselineByCell`
 * @returns {(typeof cells[number] & {
 *   state: 'unusual'|'usual'|'thin'|'no-baseline', unusual: boolean,
 *   baselineMedian: number|null, refDays: number, deltaPoints: number|null})[]}
 *   `no-baseline` (fewer than minRefDays reference days) is never "usual".
 */
export function classifyCellsV2(cells, baseline, options = {}) {
  const { excess, minRefDays } = { ...V2_DEFAULTS, ...options };
  return cells.map((c) => {
    const reference = baseline.get(c.cell) ?? [];
    const state = unusualVsBaseline(c.percent, reference, {
      excess,
      minRefDays,
    });
    const m =
      state === 'unusual' || state === 'usual' ? median(reference) : null;
    return {
      ...c,
      state,
      unusual: state === 'unusual',
      baselineMedian: m,
      refDays: reference.length,
      deltaPoints: m == null ? null : c.percent - m,
    };
  });
}

/**
 * Does a cell's accuracy flag fire? `absolute` is v1 (percent >= 10);
 * `unusual` is v2 (the key-card switch). A thin cell or a no-baseline cell
 * never flags, and is not thereby clear: `labelCells` says so.
 */
const accuracyFlag = (c, basis) =>
  basis === 'unusual'
    ? c.unusual
    : c.percent != null && c.percent >= V1_FLAG_PERCENT;

/**
 * A label for every cell. A cell's position cluster is the one the cell
 * contains (`clustersToCells`); a cell with none gets maxAircraft 0.
 *
 * @param {ReturnType<typeof classifyCellsV2>} cells
 * @param {{cell: string, aircraft: number, hours: number}[]} cellClusters
 * @param {{basis?: 'absolute'|'unusual'}} [options] `unusual` when the v2
 *   switch is on; default `absolute`.
 * @returns {(typeof cells[number] & {label: ReturnType<typeof classifyArea>})[]}
 */
export function labelCells(cells, cellClusters, { basis = 'absolute' } = {}) {
  const clusterOf = new Map(cellClusters.map((c) => [c.cell, c]));
  return cells.map((c) => {
    const k = clusterOf.get(c.cell);
    return {
      ...c,
      label: classifyArea({
        enoughAircraft: c.percent != null,
        accuracyFlag: accuracyFlag(c, basis),
        cluster: { maxAircraft: k?.aircraft ?? 0, hours: k?.hours ?? 0 },
      }),
    };
  });
}

/**
 * Counts for the whole region-day. There is deliberately NO one-word region
 * label: one flagged hex was enough to tip it, so it fired on almost every
 * day and said nothing. Counts carry the information, and no threshold is
 * invented here. `observed` is cells with enough aircraft to read (a thin cell
 * is counted in `thin`, never as clear). `lowAccuracy` uses the same absolute
 * rule as the per-hex labels; `unusual`, `judged` and `noBaseline` come from
 * the baseline comparison.
 *
 * @param {ReturnType<typeof classifyCellsV2>} cells
 * @param {{aircraft: number, hours: number}|null} largestCluster the day's
 *   largest reported-position cluster that passes the display minimum, or null
 */
export function summarizeRegion(
  cells,
  largestCluster = null,
  { basis = 'absolute' } = {},
) {
  const observed = cells.filter((c) => c.percent != null);
  return {
    observed: observed.length,
    thin: cells.length - observed.length,
    lowAccuracy: cells.filter((c) => accuracyFlag(c, basis)).length,
    unusual: cells.filter((c) => c.state === 'unusual').length,
    judged: cells.filter((c) => c.state === 'unusual' || c.state === 'usual')
      .length,
    noBaseline: cells.filter((c) => c.state === 'no-baseline').length,
    cluster: largestCluster
      ? { aircraft: largestCluster.aircraft, hours: largestCluster.hours }
      : null,
  };
}
