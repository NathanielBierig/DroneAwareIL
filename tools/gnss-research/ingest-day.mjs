// Ingest one extracted adsb.lol daily archive into the research store.
// Usage: node tools/gnss-research/ingest-day.mjs <YYYY-MM-DD> <tracesDir> <storePath>
//   tracesDir is the extracted `traces` folder, e.g. C:\dev\data\adsb-2023-10-16\x\traces
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { detectJumps } from './lib/jumps.mjs';
import { observationsOf, parseTrace } from './lib/trace.mjs';
import { openStore } from './lib/store.mjs';
import { regionOf } from './regions.mjs';

const DAY_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

/** Epoch seconds of 00:00:00 UTC on a YYYY-MM-DD day. */
export function dayStartEpoch(day) {
  if (!DAY_PATTERN.test(day)) throw new RangeError(`Not a YYYY-MM-DD day: ${day}`);
  const ms = Date.parse(`${day}T00:00:00Z`);
  if (!Number.isFinite(ms) || new Date(ms).toISOString().slice(0, 10) !== day)
    throw new RangeError(`Not a real day: ${day}`);
  return ms / 1000;
}

function* traceFiles(tracesDir) {
  for (const shard of readdirSync(tracesDir, { withFileTypes: true })) {
    if (!shard.isDirectory()) continue;
    const shardDir = path.join(tracesDir, shard.name);
    for (const file of readdirSync(shardDir)) {
      if (file.endsWith('.json')) yield path.join(shardDir, file);
    }
  }
}

/**
 * Read every trace under `tracesDir` and replace `day` in the store with its
 * observations inside the research regions. Unreadable files are skipped and
 * counted; rows outside the named UTC day are dropped and counted.
 *
 * @returns {{files: number, skipped: number, observations: number, outsideDay: number, jumps: number}}
 */
export function ingestDay({ day, tracesDir, store }) {
  const start = dayStartEpoch(day);
  if (!existsSync(tracesDir))
    throw new Error(`The traces directory does not exist: ${tracesDir}`);
  const rows = [];
  let files = 0;
  let skipped = 0;
  let outsideDay = 0;
  const jumps = [];
  const pairsByRegion = {};
  for (const file of traceFiles(tracesDir)) {
    files += 1;
    const trace = parseTrace(readFileSync(file));
    if (!trace) {
      skipped += 1;
      continue;
    }
    // Position jumps use every point, not only those with NIC/NACp blocks.
    const found = detectJumps(trace, regionOf);
    for (const j of found.jumps) {
      if (j.t >= start && j.t < start + 86400) jumps.push(j);
    }
    for (const [region, { pairs }] of found.pairs) {
      const entry = (pairsByRegion[region] ??= { pairs: 0, aircraft: 0 });
      entry.pairs += pairs;
      entry.aircraft += 1;
    }
    for (const row of observationsOf(trace)) {
      if (row.t < start || row.t >= start + 86400) {
        outsideDay += 1;
        continue;
      }
      if (regionOf(row.lat, row.lon)) rows.push(row);
    }
  }
  const observations = store.addDay(day, rows);
  store.addJumps(day, { jumps, pairsByRegion });
  return { files, skipped, observations, outsideDay, jumps: jumps.length };
}

async function main() {
  const [day, tracesDir, storePath] = process.argv.slice(2);
  if (!day || !tracesDir || !storePath) {
    console.error('Usage: node ingest-day.mjs <YYYY-MM-DD> <tracesDir> <storePath>');
    return 2;
  }
  const store = openStore(storePath);
  const started = Date.now();
  const result = ingestDay({ day, tracesDir, store });
  store.close();
  console.log(JSON.stringify({ day, ...result, seconds: (Date.now() - started) / 1000 }));
  return 0;
}

const invoked = process.argv[1] ? pathToFileURL(path.resolve(process.argv[1])).href : '';
if (import.meta.url === invoked) main().then((code) => process.exit(code));
