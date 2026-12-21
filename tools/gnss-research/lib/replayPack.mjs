// Build a GNSS replay pack: one recorded day, pushed through the server's own
// small-hex tally (issue 48) at the live read rate, so replay shows what the
// live map would have shown. Pure: no files, no database.
//
// What leaves this function is deliberately coarse:
// - no aircraft identifier and no report time, only counts per hex and hour;
// - a hex appears only once five or more aircraft-hours were counted in it
//   since the day began, the floor the map applies before it draws a hex;
// - an optional `exclude(icao)` drops aircraft before counting (the history has
//   no military flag, see docs/superpowers/specs/2026-11-25-gnss-replay-design.md).
import { createGnssWindowStore } from '../../../server/providers/gnssWindowStore.js';
import { smallCellsNear } from '../../../server/providers/gnssSmallHexes.js';
import {
  GNSS_CLASSIFIER,
  normalizeGnssAircraft,
} from '../../../src/layers/gnss/records.js';
import { replayPackGrid } from '../../../src/layers/gnss/replay.js';

/** One read every two minutes, as the server's poller does. */
const READ_S = 120;
/** A position older than this is not current evidence (records.js). */
const MAX_AGE_S = 60;

const SOURCE =
  'adsb.lol global history (https://www.adsb.lol), aggregated by tools/gnss-research/make-replay-pack.mjs';
const LICENCE =
  'adsb.lol data is ODbL 1.0 (attribution: adsb.lol). This pack is a derived, aggregated database: counts per hour and H3 cell, no aircraft identifiers. It is offered under ODbL 1.0.';
const LIMITS =
  'This is history, not live. Hours are UTC. Counts run from the start of the day to the end of the hour (the live map counts the last 24 hours), and each hex counts the aircraft within 20 km. A degraded aircraft is one that reported low navigation accuracy; this is an interference indicator, not proof of interference or of its cause. The history carries no military flag, so aircraft of any kind may be counted.';

/**
 * One recorded day as the server's poller would have read it: a read every
 * two minutes, each aircraft's latest report from the minute before, in the
 * readsb shape `normalizeGnssAircraft` takes. In time order; `at` in ms (the
 * last read of the day lands on midnight and is kept inside the day).
 *
 * @param {Array<{icao: string, t: number}>} rows one day's reports, `t` in epoch seconds
 * @param {string} day UTC day, YYYY-MM-DD
 * @param {{exclude?: (icao: string) => boolean}} [options]
 * @returns {{at: number, ac: object[]}[]}
 */
export function dayReads(rows, day, { exclude = () => false } = {}) {
  const dayStart = Date.parse(`${day}T00:00:00Z`);
  // read time (s) -> aircraft -> its latest report in the minute before
  const reads = new Map();
  for (const r of rows) {
    if (typeof r?.icao !== 'string' || !r.icao) throw new Error('replay row has no icao');
    if (!(r.t * 1000 >= dayStart && r.t * 1000 < dayStart + 86_400_000))
      throw new Error(`replay row is not from ${day}: ${r.t}`);
    if (exclude(r.icao)) continue;
    const at = Math.ceil(r.t / READ_S) * READ_S;
    if (at - r.t >= MAX_AGE_S) continue;
    let read = reads.get(at);
    if (!read) reads.set(at, (read = new Map()));
    const have = read.get(r.icao);
    if (!have || r.t > have.t) read.set(r.icao, r);
  }
  return [...reads.keys()]
    .sort((a, b) => a - b)
    .map((at) => ({
      at: Math.min(at * 1000, dayStart + 86_400_000 - 1),
      ac: [...reads.get(at).values()].map((r) => ({
        hex: r.icao,
        type: r.type,
        version: r.version,
        alt_baro: r.altFt,
        lat: r.lat,
        lon: r.lon,
        nic: r.nic,
        nac_p: r.nacp,
        seen_pos: at - r.t,
      })),
    }));
}

/**
 * @param {Array<{icao: string, t: number, lat: number, lon: number, altFt: number|null,
 *   type: string, version: number|null, nic: number|null, nacp: number|null}>} rows
 *   one day's reports; `t` in epoch seconds
 * @param {{day: string, region: string}} meta
 * @param {{exclude?: (icao: string) => boolean}} [options]
 */
export function buildReplayPack(rows, meta, { exclude = () => false } = {}) {
  if (typeof meta?.day !== 'string' || !meta.day) throw new Error('replay pack needs a day');
  if (typeof meta.region !== 'string' || !meta.region) throw new Error('replay pack needs a region');
  const dayStart = Date.parse(`${meta.day}T00:00:00Z`);
  const excludedIcaos = new Set();
  let clock = dayStart;
  const store = createGnssWindowStore({
    now: () => clock,
    cellsFor: smallCellsNear,
    pastDays: 0,
    salt: 'replay-pack',
  });
  for (const read of dayReads(rows, meta.day, {
    exclude: (icao) => {
      if (!exclude(icao)) return false;
      excludedIcaos.add(icao);
      return true;
    },
  })) {
    clock = read.at;
    store.add(normalizeGnssAircraft({ ac: read.ac }), clock);
  }

  const { hours, ...grid } = store.dayReplay(
    Array.from({ length: 24 }, (_, hour) => [hour, dayStart + hour * 3_600_000]),
  );
  return {
    ...grid,
    day: meta.day,
    region: meta.region,
    classifier: GNSS_CLASSIFIER.id,
    source: SOURCE,
    licence: LICENCE,
    limits: LIMITS,
    excluded: excludedIcaos.size,
    hours,
  };
}
