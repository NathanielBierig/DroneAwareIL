// Ingestion side of the GNSS classification (design:
// docs/superpowers/specs/2026-11-25-gnss-classification-design.md, step 2).
// Per-report rows go in; per-cell-day aggregates and a position-cluster
// summary come out, so a rolling baseline can be built from stored days.
// Pure functions: no files, no network, no clock. Nothing returned carries an
// aircraft identifier.
import {
  cellPercent,
  jumpClusters,
  sharedPositionClusters,
} from './indicators.js';
import { CLUSTER_MIN_AIRCRAFT } from './labels.js';
import { gnssCellKey } from './records.js';

export const AGGREGATE_FORMAT = 'gnss-day-aggregate/1';
/** A cell-day with fewer aircraft than this has no percent (thin, never clear). */
export const CELL_MIN_AIRCRAFT = 10;

const DAY = /^\d{4}-\d{2}-\d{2}$/;
const dayNumber = (day) => Date.parse(`${day}T00:00:00Z`) / 86_400_000;

/**
 * One day of per-report rows as per-cell aggregates. An aircraft counts once
 * per cell per day, and is degraded there when any of its reports was.
 *
 * @param {{icao: string, cell?: string, lat?: number, lon?: number, degraded: number|boolean}[]} rows
 * @returns {{cell: string, aircraft: number, degraded: number, percent: number|null}[]}
 *   sorted by cell. `percent` is the GPSJam-style percent (one aircraft
 *   discounted), or null under CELL_MIN_AIRCRAFT aircraft.
 */
export function aggregateCellDay(
  rows,
  { minAircraft = CELL_MIN_AIRCRAFT } = {},
) {
  const cells = new Map();
  for (const r of rows) {
    const cell = r.cell ?? gnssCellKey(r.lat, r.lon);
    let t = cells.get(cell);
    if (!t) cells.set(cell, (t = { seen: new Set(), bad: new Set() }));
    t.seen.add(r.icao);
    if (r.degraded) t.bad.add(r.icao);
  }
  return [...cells.entries()]
    .map(([cell, t]) => ({
      cell,
      aircraft: t.seen.size,
      degraded: t.bad.size,
      percent: cellPercent(t.seen.size, t.bad.size, minAircraft),
    }))
    .sort((a, b) => (a.cell < b.cell ? -1 : a.cell > b.cell ? 1 : 0));
}

/**
 * Position-cluster summary of one day: fixed points (many aircraft, one exact
 * position, wide altitude spread) and jump attractors (many aircraft whose
 * position jumps land in one 1 km bin). Only clusters of `minAircraft` or more
 * are kept (5, frozen in labels.js). `maxAircraft` and `hours` describe the
 * largest cluster of either kind (more hours wins a tie): this is the input
 * `classifyArea` reads. The cluster position is where false positions point,
 * not where a transmitter is.
 *
 * @param {{icao: string, hour?: number, t?: number, lat: number, lon: number, altFt: number|null}[]} rows
 * @param {{icao: string, hour?: number, t?: number, toLat: number, toLon: number}[]} jumps
 */
export function summarizeClusters(
  rows,
  jumps,
  { minAircraft = CLUSTER_MIN_AIRCRAFT } = {},
) {
  const fixedPoints = sharedPositionClusters(rows, { minAircraft }).map(
    (c) => ({
      lat: c.lat,
      lon: c.lon,
      aircraft: c.aircraft,
      hours: c.hours,
      altSpreadFt: c.altHiFt - c.altLoFt,
    }),
  );
  const attractors = jumpClusters(jumps, { minAircraft });
  let top = null;
  for (const c of [...fixedPoints, ...attractors])
    if (
      !top ||
      c.aircraft > top.aircraft ||
      (c.aircraft === top.aircraft && c.hours > top.hours)
    )
      top = c;
  return {
    maxAircraft: top?.aircraft ?? 0,
    hours: top?.hours ?? 0,
    fixedPoints,
    attractors,
  };
}

/**
 * Cluster summary as per-cell entries for `labelCells`: each cluster is put in
 * the H3 cell containing its position. Several clusters in one cell keep the
 * largest.
 *
 * @returns {{cell: string, aircraft: number, hours: number, kind: 'fixed-point'|'attractor'}[]}
 */
export function clustersToCells(summary) {
  const byCell = new Map();
  const add = (c, kind) => {
    const cell = gnssCellKey(c.lat, c.lon);
    const have = byCell.get(cell);
    if (
      !have ||
      c.aircraft > have.aircraft ||
      (c.aircraft === have.aircraft && c.hours > have.hours)
    )
      byCell.set(cell, { cell, aircraft: c.aircraft, hours: c.hours, kind });
  };
  for (const c of summary?.fixedPoints ?? []) add(c, 'fixed-point');
  for (const c of summary?.attractors ?? []) add(c, 'attractor');
  return [...byCell.values()].sort((a, b) => (a.cell < b.cell ? -1 : 1));
}

/**
 * Everything one day contributes to a rolling baseline.
 *
 * @param {string} day YYYY-MM-DD (UTC)
 * @param {{rows: object[], jumps?: object[]}} input
 */
export function buildDayAggregate(day, { rows, jumps = [] }, options = {}) {
  if (typeof day !== 'string' || !DAY.test(day))
    throw new Error(`aggregate needs a YYYY-MM-DD day, got ${day}`);
  return {
    format: AGGREGATE_FORMAT,
    day,
    reports: rows.length,
    cells: aggregateCellDay(rows, options),
    clusters: summarizeClusters(rows, jumps, options),
  };
}

/**
 * Add a day to a history (replacing the same day), sorted by day, keeping the
 * newest `keepDays`. Returns a new array; the input is untouched.
 */
export function mergeDayAggregate(history, aggregate, { keepDays = 90 } = {}) {
  const next = history.filter((d) => d.day !== aggregate.day);
  next.push(aggregate);
  next.sort((a, b) => (a.day < b.day ? -1 : a.day > b.day ? 1 : 0));
  return next.slice(-keepDays);
}

/**
 * The days a day is compared with: strictly before `before`, optionally only
 * the last `windowDays`, minus `exclude`. Without `windowDays` every earlier
 * day counts (a fixed reference set such as September 2023).
 */
export function referenceDays(
  history,
  { before, windowDays = Infinity, exclude = [] } = {},
) {
  const skip = new Set(exclude);
  const end = dayNumber(before);
  return history.filter((d) => {
    if (skip.has(d.day)) return false;
    const n = dayNumber(d.day);
    return n < end && end - n <= windowDays;
  });
}

/**
 * Per cell, its percents on the given days. A thin cell-day (null) is left
 * out: a missing value is not a zero.
 *
 * @returns {Map<string, number[]>}
 */
export function baselineByCell(days) {
  const out = new Map();
  for (const d of days)
    for (const c of d.cells) {
      if (c.percent == null) continue;
      const list = out.get(c.cell);
      if (list) list.push(c.percent);
      else out.set(c.cell, [c.percent]);
    }
  return out;
}
