// Build a GNSS replay pack: one day of ADS-B navigation-quality observations,
// reduced to per-hour, per-H3-cell aircraft counts. Pure: no files, no database.
//
// What leaves this function is deliberately coarse:
// - no aircraft identifier of any kind (only counts);
// - a cell-hour with fewer than MIN_PUBLISHED_AIRCRAFT distinct aircraft is
//   published as [cell, aircraft] with NO degraded count, so a single aircraft's
//   state can never be read off a pack (the same floor the map layer uses before
//   it will call a cell observed rather than sparse);
// - an optional `exclude(icao)` drops aircraft before counting (the history has
//   no military flag, see docs/superpowers/specs/2026-11-25-gnss-replay-design.md).
import { GNSS_CLASSIFIER, GNSS_H3_RESOLUTION } from '../../../src/layers/gnss/records.js';

export const REPLAY_PACK_FORMAT = 'gnss-replay-pack/1';
/** Below this many distinct aircraft a cell is "sparse" (the layer's own floor). */
export const MIN_PUBLISHED_AIRCRAFT = 5;

const SOURCE =
  'adsb.lol global history (https://www.adsb.lol), aggregated by tools/gnss-research/make-replay-pack.mjs';
const LICENCE =
  'adsb.lol data is ODbL 1.0 (attribution: adsb.lol). This pack is a derived, aggregated database: counts per hour and H3 cell, no aircraft identifiers. Repo is private; reconcile the CC0 notice in the source tar with ODbL before any public release.';
const LIMITS =
  'This is history, not live. Counts are distinct aircraft per hour (UTC) and cell, not the layer\'s rolling 30 minutes. A degraded aircraft is one that reported low navigation accuracy at least once in that hour; this is an interference indicator, not proof of interference or of its cause. The history carries no military flag, so aircraft of any kind may be counted.';

/**
 * @param {Array<{icao: string, hour: number, cell: string, degraded: number|boolean}>} rows
 *   one row per observation (several per aircraft are normal)
 * @param {{day: string, region: string}} meta
 * @param {{exclude?: (icao: string) => boolean}} [options]
 */
export function buildReplayPack(rows, meta, { exclude = () => false } = {}) {
  if (typeof meta?.day !== 'string' || !meta.day) throw new Error('replay pack needs a day');
  if (typeof meta.region !== 'string' || !meta.region) throw new Error('replay pack needs a region');

  // hour -> cell -> { seen: Set, bad: Set }
  const hours = new Map();
  let excluded = 0;
  const excludedIcaos = new Set();
  for (const r of rows) {
    if (typeof r?.icao !== 'string' || !r.icao) throw new Error('replay row has no icao');
    if (typeof r.cell !== 'string' || !r.cell) throw new Error('replay row has no cell');
    if (!Number.isInteger(r.hour) || r.hour < 0 || r.hour > 23)
      throw new Error(`replay row has a bad hour: ${r.hour}`);
    if (exclude(r.icao)) {
      excludedIcaos.add(r.icao);
      continue;
    }
    const cells = hours.get(r.hour) ?? new Map();
    hours.set(r.hour, cells);
    const tally = cells.get(r.cell) ?? { seen: new Set(), bad: new Set() };
    cells.set(r.cell, tally);
    tally.seen.add(r.icao);
    if (r.degraded) tally.bad.add(r.icao);
  }
  excluded = excludedIcaos.size;

  const out = {};
  for (const hour of [...hours.keys()].sort((a, b) => a - b)) {
    out[String(hour)] = [...hours.get(hour).entries()]
      .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
      .map(([cell, { seen, bad }]) =>
        seen.size < MIN_PUBLISHED_AIRCRAFT ? [cell, seen.size] : [cell, seen.size, bad.size],
      );
  }
  return {
    format: REPLAY_PACK_FORMAT,
    day: meta.day,
    region: meta.region,
    h3Resolution: GNSS_H3_RESOLUTION,
    classifier: GNSS_CLASSIFIER.id,
    minAircraft: MIN_PUBLISHED_AIRCRAFT,
    source: SOURCE,
    licence: LICENCE,
    limits: LIMITS,
    excluded,
    hours: out,
  };
}
