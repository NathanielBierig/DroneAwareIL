// Builds GNSS baseline aggregates from the history store (read-only).
//
//   node tools/gnss-research/build-baseline.mjs
//       writes src/data/gnss/baseline-2023-09.json (the committed, small file:
//       the 7 quiet September 2023 reference days, Kp below 5)
//   node tools/gnss-research/build-baseline.mjs --history C:/dev/data/gnss-history.json --days 2025-06-13,2026-11-20
//       adds those days to a history file (never committed, must be under C:/dev/data)
//
// Options: --store <path> (default C:/dev/data/gnss-store.sqlite), --region <name> (default israel).
// Output holds per-cell counts and position-cluster summaries only: no aircraft identifiers.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { mergeDayAggregate } from '../../src/layers/gnss/aggregate.js';
import { GNSS_H3_RESOLUTION } from '../../src/layers/gnss/records.js';
import { aggregateDayFromStore } from './lib/dayAggregate.mjs';
import { openStore } from './lib/store.mjs';

export const BASELINE_FORMAT = 'gnss-baseline/1';
/** The four Kp-disturbed days (18, 19, 25, 26 Sep, Kp 5 or more) are left out. Same list as classification/evaluateV2.mjs. */
export const REFERENCE_DAYS = [
  '2023-09-13', '2023-09-14', '2023-09-15', '2023-09-20',
  '2023-09-21', '2023-09-22', '2023-09-27',
];
const DEFAULT_STORE = 'C:/dev/data/gnss-store.sqlite';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const COMMITTED = path.join(root, 'src', 'data', 'gnss', 'baseline-2023-09.json');

const round = (v, digits) => (v == null ? v : Number(v.toFixed(digits)));

/** Drop thin cell-days (no percent: they never enter a baseline) and round, to keep the file small. */
export function compactAggregate(agg) {
  const point = (p) => ({ ...p, lat: round(p.lat, 4), lon: round(p.lon, 4) });
  return {
    day: agg.day,
    reports: agg.reports,
    cells: agg.cells
      .filter((c) => c.percent != null)
      .map((c) => ({ cell: c.cell, aircraft: c.aircraft, degraded: c.degraded, percent: round(c.percent, 1) })),
    clusters: {
      maxAircraft: agg.clusters.maxAircraft,
      hours: agg.clusters.hours,
      fixedPoints: agg.clusters.fixedPoints.map(point),
      attractors: agg.clusters.attractors.map(point),
    },
  };
}

function aggregates(store, days, region) {
  return days.map((day) => {
    if (store.count(day) === 0) throw new Error(`no rows in the store for ${day}`);
    return compactAggregate(aggregateDayFromStore(store, day, region));
  });
}

export function buildBaselineFile(store, days, region = 'israel', { builtAt = new Date().toISOString().slice(0, 10) } = {}) {
  return {
    format: BASELINE_FORMAT,
    region,
    h3Resolution: GNSS_H3_RESOLUTION,
    builtAt,
    source: 'adsb.lol global history (ODbL 1.0), aggregated by tools/gnss-research/build-baseline.mjs',
    note: 'Per-cell navigation-accuracy percent per day (one degraded aircraft discounted, cells with 10+ aircraft) and position-cluster summaries. Counts only, no aircraft identifiers. Interference indicators, not proof of interference or its cause.',
    days: aggregates(store, days, region),
  };
}

export function assertHistoryPath(file) {
  const resolved = path.win32.resolve(file).replaceAll('\\', '/');
  if (!resolved.toLowerCase().startsWith('c:/dev/data/'))
    throw new Error(`history files must be under C:/dev/data (never committed), got ${file}`);
}

/** Add days to a history file (created if missing), replacing a repeated day. */
export function addDaysToHistory(store, file, days, region = 'israel', { skipPathCheck = false } = {}) {
  if (!skipPathCheck) assertHistoryPath(file);
  const have = existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : buildBaselineFile(store, [], region);
  let history = have.days;
  for (const agg of aggregates(store, days, region)) history = mergeDayAggregate(history, agg, { keepDays: 400 });
  const out = { ...have, days: history };
  writeFileSync(file, JSON.stringify(out));
  return out;
}

/** Open the store read-only, retrying while another process holds a lock. */
export async function openStoreRetry(file, { tries = 10, waitMs = 3000 } = {}) {
  for (let i = 1; ; i += 1) {
    try {
      const store = openStore(file, { readOnly: true });
      store.days(); // forces a real read, so a lock shows up here
      return store;
    } catch (error) {
      if (i >= tries || !/lock|busy/i.test(String(error.message))) throw error;
      await new Promise((r) => setTimeout(r, waitMs));
    }
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  const opt = (name) => {
    const i = args.indexOf(name);
    return i >= 0 ? args[i + 1] : undefined;
  };
  const region = opt('--region') ?? 'israel';
  const store = await openStoreRetry(opt('--store') ?? DEFAULT_STORE);
  try {
    const history = opt('--history');
    if (history) {
      const days = (opt('--days') ?? '').split(',').filter(Boolean);
      if (!days.length) throw new Error('--history needs --days YYYY-MM-DD,...');
      const out = addDaysToHistory(store, history, days, region);
      console.log(`${history}: ${out.days.length} days, ${readFileSync(history).length} bytes`);
    } else {
      const file = buildBaselineFile(store, REFERENCE_DAYS, region);
      mkdirSync(path.dirname(COMMITTED), { recursive: true });
      writeFileSync(COMMITTED, JSON.stringify(file));
      for (const d of file.days)
        console.log(d.day, 'cells', d.cells.length, 'reports', d.reports, 'cluster max aircraft', d.clusters.maxAircraft);
      console.log(`${COMMITTED}: ${readFileSync(COMMITTED).length} bytes`);
    }
  } finally {
    store.close();
  }
}
