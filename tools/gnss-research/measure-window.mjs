// How does the live window length change what the GNSS layer can show?
// Replays stored days with the layer's own rule over rolling windows and
// counts, at each hourly snapshot, how many region hexes are observed (5+
// aircraft) and how many read medium or high.
//
// Usage: node tools/gnss-research/measure-window.mjs [--db path] [--json] day...
// Reads the research store read-only; writes nothing. Estimates, not validated.
//
// Method notes (also in the design note):
// - Snapshots are taken at each whole hour from 03:00 to 24:00 UTC, so a 3 hour
//   window is always full and every window length sees the same 22 snapshots.
// - An aircraft counts once per cell per window; it counts as degraded in that
//   cell if any report in the window was degraded (as accumulateGnssObservations
//   does). Level uses gnssIntegrityLevel, the layer's own formula.
// - The store holds ADS-B only (no MLAT) at DO-260 version 1 or 2, the
//   classifier population, and history rows are sampled differently from the
//   live feed. Counts here are an upper-level guide, not a prediction of live.
import { DatabaseSync } from 'node:sqlite';
import { gnssIntegrityLevel } from '../../src/layers/gnss/records.js';
import { COVERAGE_MIN_AIRCRAFT, regionCells } from '../../src/layers/gnss/coverage.js';

export const WINDOW_MINUTES = [30, 60, 120, 180];
const FIRST_SNAPSHOT_HOUR = 3;

/**
 * @param {{icao: string, t: number, cell: string, degraded: number}[]} rows one day
 * @param {number} dayStart seconds since epoch at 00:00 UTC
 * @param {Set<string>} region cell ids to count
 * @param {number} windowMin
 */
export function measureWindow(rows, dayStart, region, windowMin) {
  const snapshots = [];
  const sorted = [...rows].sort((a, b) => a.t - b.t);
  for (let hour = FIRST_SNAPSHOT_HOUR; hour <= 24; hour += 1) {
    const end = dayStart + hour * 3600;
    const start = end - windowMin * 60;
    const cells = new Map(); // cell -> {seen:Set, bad:Set}
    for (const row of sorted) {
      if (row.t <= start) continue;
      if (row.t > end) break;
      if (!region.has(row.cell)) continue;
      const tally = cells.get(row.cell) ?? { seen: new Set(), bad: new Set() };
      cells.set(row.cell, tally);
      tally.seen.add(row.icao);
      if (row.degraded) tally.bad.add(row.icao);
    }
    let observed = 0;
    let coloured = 0;
    let maxAircraft = 0;
    for (const { seen, bad } of cells.values()) {
      maxAircraft = Math.max(maxAircraft, seen.size);
      if (seen.size < COVERAGE_MIN_AIRCRAFT) continue;
      observed += 1;
      if (gnssIntegrityLevel(seen.size, bad.size).level !== 'low') coloured += 1;
    }
    snapshots.push({ hour, observed, coloured, maxAircraft });
  }
  const n = snapshots.length;
  const mean = (key) => snapshots.reduce((sum, s) => sum + s[key], 0) / n;
  return {
    windowMin,
    snapshots: n,
    regionCells: region.size,
    meanObserved: mean('observed'),
    meanColoured: mean('coloured'),
    peakColoured: Math.max(...snapshots.map((s) => s.coloured)),
    meanMaxAircraft: mean('maxAircraft'),
    snapshotsWithAnyColour: snapshots.filter((s) => s.coloured > 0).length,
    snapshotsWithAnyObserved: snapshots.filter((s) => s.observed > 0).length,
  };
}

function main() {
  const args = process.argv.slice(2);
  const dbIndex = args.indexOf('--db');
  const dbPath = dbIndex >= 0 ? args.splice(dbIndex, 2)[1] : 'C:/dev/data/gnss-store.sqlite';
  const asJson = args.includes('--json');
  const days = args.filter((a) => !a.startsWith('--'));
  if (!days.length) {
    console.error('Give at least one day, for example 2023-10-16');
    process.exit(2);
  }
  const db = new DatabaseSync(dbPath, { readOnly: true });
  const region = new Set(regionCells());
  const select = db.prepare(
    `SELECT icao, t, cell, degraded FROM obs
     WHERE day = ? AND region = 'israel' AND type = 'adsb_icao'
       AND (version IS NULL OR version IN (1, 2))`,
  );
  const out = [];
  for (const day of days) {
    const rows = select.all(day);
    if (!rows.length) {
      console.error(`No rows for ${day}`);
      continue;
    }
    const dayStart = Math.floor(Date.parse(`${day}T00:00:00Z`) / 1000);
    for (const windowMin of WINDOW_MINUTES)
      out.push({ day, rows: rows.length, ...measureWindow(rows, dayStart, region, windowMin) });
  }
  if (asJson) {
    console.log(JSON.stringify(out, null, 2));
    return;
  }
  console.log('day | window | region hexes | mean observed (5+) | mean coloured | coloured share of observed | peak coloured | snapshots with any colour | busiest hex (mean aircraft)');
  for (const r of out)
    console.log(
      [
        r.day,
        `${r.windowMin} min`,
        r.regionCells,
        r.meanObserved.toFixed(1),
        r.meanColoured.toFixed(1),
        r.meanObserved > 0 ? `${Math.round((100 * r.meanColoured) / r.meanObserved)}%` : 'n/a',
        r.peakColoured,
        `${r.snapshotsWithAnyColour} of ${r.snapshots}`,
        r.meanMaxAircraft.toFixed(1),
      ].join(' | '),
    );
}

import { fileURLToPath } from 'node:url';
if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1].replace(/\//g, '\\')) main();
else if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) main();
