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
    const state = unusualVsBaseline(c.percent, reference, { excess, minRefDays });
    const m = state === 'unusual' || state === 'usual' ? median(reference) : null;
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
  basis === 'unusual' ? c.unusual : c.percent != null && c.percent >= V1_FLAG_PERCENT;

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
 * One label for the whole region-day: enough aircraft when any cell has a
 * percent; accuracy flag when any cell flags; the cluster is the day's largest
 * (`summarizeClusters`). A cluster alone gives spoofing-like even when every
 * cell is thin, because the cluster test does not use accuracy data.
 *
 * @param {ReturnType<typeof classifyCellsV2>} cells
 * @param {{maxAircraft: number, hours: number}} clusters
 */
export function labelRegion(cells, clusters, { basis = 'absolute' } = {}) {
  return classifyArea({
    enoughAircraft: cells.some((c) => c.percent != null),
    accuracyFlag: cells.some((c) => accuracyFlag(c, basis)),
    cluster: { maxAircraft: clusters?.maxAircraft ?? 0, hours: clusters?.hours ?? 0 },
  });
}
