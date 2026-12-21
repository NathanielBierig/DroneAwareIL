// Interference INDICATORS for a day or a live window, assembled from the pure
// pieces (aggregate.js, classifyV2.js, labels.js). Design:
// docs/superpowers/specs/2026-11-25-gnss-classification-design.md.
// Nothing here names a cause. A label applies to an area and a time window,
// never to one aircraft. Cluster markers show where false positions point,
// never where a transmitter is. Pure: no files, no network, no clock.
import { clustersToCells } from './aggregate.js';
import { classifyCellsV2, labelCells, summarizeRegion } from './classifyV2.js';
import { cellPercent } from './indicators.js';
import {
  CLUSTER_MIN_AIRCRAFT,
  classifyArea,
  clusterConfidence,
} from './labels.js';

/**
 * The marker sentence the owner approved, word for word (design doc, label
 * section). `n` is the number of aircraft.
 */
export const clusterMarkerText = (n) =>
  `Reported-position cluster: ${n} aircraft reported the same position. This shows where false positions point, not where a transmitter is.`;
export const CLUSTER_MARKER_TEXT = clusterMarkerText;

/**
 * Colour of each tone. GNSS is the violet family (look.js); spoofing-like
 * leans magenta so it parts from jamming-like violet, mixed is a deep indigo,
 * none is slate (never green: it is not clear) and thin is grey. The one
 * accent, cyan, is only for "unusual for this area". None of these is a zone
 * red or orange. Shapes carry the meaning again where colour is weak (markers
 * are rings, mixed has a centre dot).
 */
export const TONE_COLORS = Object.freeze({
  spoofing: '#d946ef',
  jamming: '#7c3aed',
  mixed: '#4338ca',
  none: '#94a3b8',
  thin: '#6e7681',
});
export const UNUSUAL_ACCENT = '#22d3ee';

const markerFor = (cluster, tone) => ({
  id: `cluster:${cluster.cell}`,
  cell: cluster.cell,
  lat: cluster.lat,
  lon: cluster.lon,
  aircraft: cluster.aircraft,
  hours: cluster.hours,
  kind: cluster.kind,
  confidence: clusterConfidence({
    maxAircraft: cluster.aircraft,
    hours: cluster.hours,
  }),
  tone,
  text: clusterMarkerText(cluster.aircraft),
});

/**
 * The clusters to draw: only those of CLUSTER_MIN_AIRCRAFT or more, one per H3
 * cell (the largest), at the cluster's own position. `cells` is the cell
 * list the labels were made from; a cluster in a cell with no accuracy row
 * still gets a label (the cluster test does not use accuracy data).
 */
function clusterMarkers(summary, labelled) {
  const kept = {
    fixedPoints: (summary?.fixedPoints ?? []).filter(
      (c) => c.aircraft >= CLUSTER_MIN_AIRCRAFT,
    ),
    attractors: (summary?.attractors ?? []).filter(
      (c) => c.aircraft >= CLUSTER_MIN_AIRCRAFT,
    ),
  };
  const best = new Map();
  for (const [list, kind] of [
    [kept.fixedPoints, 'fixed-point'],
    [kept.attractors, 'attractor'],
  ])
    for (const c of list) {
      const [entry] = clustersToCells({
        [kind === 'fixed-point' ? 'fixedPoints' : 'attractors']: [c],
      });
      const have = best.get(entry.cell);
      if (
        !have ||
        c.aircraft > have.aircraft ||
        (c.aircraft === have.aircraft && c.hours > have.hours)
      )
        best.set(entry.cell, { ...c, cell: entry.cell, kind });
    }
  const toneOf = new Map(labelled.map((c) => [c.cell, c.label.tone]));
  return [...best.values()]
    .sort((a, b) => (a.cell < b.cell ? -1 : 1))
    .map((c) => markerFor(c, toneOf.get(c.cell) ?? 'spoofing'));
}

/** The biggest cluster (aircraft, then hours) among those that pass the display minimum. */
const largestCluster = (list) =>
  list.reduce(
    (best, c) =>
      !best ||
      c.aircraft > best.aircraft ||
      (c.aircraft === best.aircraft && c.hours > best.hours)
        ? c
        : best,
    null,
  );

/**
 * One recorded day.
 *
 * @param {{day: string, cells: {cell: string, aircraft: number, degraded?: number, percent: number|null}[],
 *   clusters: {maxAircraft: number, hours: number, fixedPoints: object[], attractors: object[]}}} aggregate
 *   from `buildDayAggregate`
 * @param {{baseline?: Map<string, number[]>|null}} [options] reference percents
 *   per cell (`baselineByCell`). Null: no baseline loaded, so no cell is judged
 *   (state `no-baseline`, never `usual`).
 * @returns {{cells: ReturnType<typeof labelCells>, markers: ReturnType<typeof markerFor>[],
 *   region: ReturnType<typeof summarizeRegion>, unusualCells: Set<string>,
 *   baseline: 'loaded'|'missing', clusterCheck: 'measured'}}
 *   Labels use the absolute accuracy rule (v1). "Unusual" is reported beside
 *   them in `unusualCells`, never in place of them.
 */
export function dayView(aggregate, { baseline = null } = {}) {
  const clusters = aggregate?.clusters ?? { maxAircraft: 0, hours: 0 };
  const cellClusters = clustersToCells(clusters).filter(
    (c) => c.aircraft >= CLUSTER_MIN_AIRCRAFT,
  );
  // A cluster's cell may have no accuracy row (nothing seen there): add it as
  // a thin cell so it can carry its own label.
  const have = new Set((aggregate?.cells ?? []).map((c) => c.cell));
  const rows = [
    ...(aggregate?.cells ?? []),
    ...cellClusters
      .filter((c) => !have.has(c.cell))
      .map((c) => ({ cell: c.cell, aircraft: 0, degraded: 0, percent: null })),
  ];
  const classified = classifyCellsV2(rows, baseline ?? new Map());
  const labelled = labelCells(classified, cellClusters);
  return {
    cells: labelled,
    markers: clusterMarkers(clusters, labelled),
    region: summarizeRegion(classified, largestCluster(cellClusters)),
    unusualCells: new Set(labelled.filter((c) => c.unusual).map((c) => c.cell)),
    baseline: baseline ? 'loaded' : 'missing',
    clusterCheck: 'measured',
  };
}

/**
 * The live window. The live feed carries no altitude or exact-position
 * history, so the position-cluster check cannot run on it: `clusterCheck` says
 * so, and "none in held data" must be shown with that caveat. No "unusual":
 * the baseline is per day, the live window is 30 minutes.
 *
 * @param {{id: string, aircraft: number, degraded: number}[]} liveCells from `binGnssCells`
 */
export function liveView(liveCells) {
  const rows = liveCells.map((c) => ({
    cell: c.id,
    aircraft: c.aircraft,
    degraded: c.degraded,
    percent: cellPercent(c.aircraft, c.degraded),
  }));
  const classified = classifyCellsV2(rows, new Map());
  return {
    cells: labelCells(classified, []),
    markers: [],
    region: summarizeRegion(classified, null),
    unusualCells: new Set(),
    baseline: 'not-used-live',
    clusterCheck: 'not-available-live',
  };
}

export { classifyArea };
