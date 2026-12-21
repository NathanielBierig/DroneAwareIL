// One recorded day through the map's CURRENT GNSS method (issue 58): the
// server's own small-hex tally (`createGnssWindowStore` with `smallCellsNear`),
// read every two minutes as the poller reads, and after every read each hex
// judged as the map would draw it (5-aircraft floor, then a level definition
// from levels.mjs). Pure: no files, no database.
import { createGnssWindowStore } from '../../../server/providers/gnssWindowStore.js';
import { smallCellsNear } from '../../../server/providers/gnssSmallHexes.js';
import { normalizeGnssAircraft } from '../../../src/layers/gnss/records.js';
import { COVERAGE_MIN_AIRCRAFT } from '../../../src/layers/gnss/coverage.js';
import { dayReads } from '../lib/replayPack.mjs';
import { mainMapTier } from './levels.mjs';

const HOUR_MS = 3_600_000;

/**
 * Per hex, for one day and one region:
 * - `aircraft`: aircraft-hours counted by the end of the day (the server's
 *   count). A hex is "tested" (drawn by the map at some point) when this
 *   reaches the 5-aircraft floor.
 * - `tier`: the strongest tier the hex showed at ANY read of the day.
 * - `hourEndTier`: the strongest tier it showed at the end of an hour (a
 *   stricter sample: a flag that fades inside the hour is not counted).
 * Also, per hour end, how many hexes were drawn and how many flagged at each
 * tier (hex-hours).
 *
 * Counts run from the start of the UTC day: the day before is not fed in,
 * so a flag from late the previous evening does not carry over.
 *
 * @param {object[]} rows one day's reports (store.reportRows)
 * @param {{day: string, bbox: object, tier?: (cell: object) => number}} options
 */
export function smallHexDay(rows, { day, bbox, tier = mainMapTier }) {
  const dayStart = Date.parse(`${day}T00:00:00Z`);
  let clock = dayStart;
  const store = createGnssWindowStore({
    now: () => clock,
    cellsFor: (row) => smallCellsNear(row, bbox),
    pastDays: 0,
    salt: 'validation',
  });
  const hexes = new Map();
  const hourly = [];
  const judge = (atHourEnd) => {
    const drawn = store
      .view()
      .cells.filter((c) => c.aircraft >= COVERAGE_MIN_AIRCRAFT);
    const counts = [0, 0, 0, 0];
    for (const c of drawn) {
      const t = tier(c);
      counts[t] += 1;
      let h = hexes.get(c.id);
      if (!h) hexes.set(c.id, (h = { aircraft: 0, tier: 0, hourEndTier: 0 }));
      h.aircraft = c.aircraft;
      if (t > h.tier) h.tier = t;
      if (atHourEnd && t > h.hourEndTier) h.hourEndTier = t;
    }
    if (atHourEnd) hourly.push({ drawn: drawn.length, byTier: counts });
  };

  let nextHourEnd = dayStart + HOUR_MS;
  const closeHoursBefore = (at) => {
    while (nextHourEnd <= at && nextHourEnd <= dayStart + 24 * HOUR_MS) {
      clock = nextHourEnd - 1;
      judge(true);
      nextHourEnd += HOUR_MS;
    }
  };
  for (const read of dayReads(rows, day)) {
    closeHoursBefore(read.at);
    clock = read.at;
    store.add(normalizeGnssAircraft({ ac: read.ac }), clock);
    judge(false);
  }
  closeHoursBefore(dayStart + 24 * HOUR_MS);
  return { hexes, hourly };
}

/**
 * Tested and flagged hex-days at each tier cut from `smallHexDay` output.
 * `flagged[k]` counts hexes whose strongest tier was k or above (k = 1..3).
 */
export function tallyHexDay({ hexes, hourly }) {
  const any = [0, 0, 0, 0];
  const hourEnd = [0, 0, 0, 0];
  let tested = 0;
  for (const h of hexes.values()) {
    if (h.aircraft < COVERAGE_MIN_AIRCRAFT) continue;
    tested += 1;
    for (let k = 1; k <= 3; k += 1) {
      if (h.tier >= k) any[k] += 1;
      if (h.hourEndTier >= k) hourEnd[k] += 1;
    }
  }
  const hexHours = { drawn: 0, flagged: [0, 0, 0, 0] };
  for (const { drawn, byTier } of hourly) {
    hexHours.drawn += drawn;
    for (let k = 1; k <= 3; k += 1)
      for (let t = k; t <= 3; t += 1) hexHours.flagged[k] += byTier[t];
  }
  return { tested, flagged: any, flaggedAtHourEnd: hourEnd, hexHours };
}
