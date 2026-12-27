// A day's GNSS interference indicators, grouped into events (issue 50): hours
// close together in time whose flagged hexes are close together in space.
// Input is a small-hex replay pack (replay.js): a recorded day, or today from
// the server. These are interference indicators, not a diagnosis, and no
// event found is not the same as clear. Pure: no files, no network, no clock.
import { cellToLatLng, greatCircleDistance, gridDisk } from 'h3-js';
import {
  REPLAY_HOURS,
  REPLAY_STRIP_MIN_OBSERVED,
  hourShares,
  smallReplayCellIds,
} from './replay.js';
import { gnssIntegrityLevel } from './records.js';

/**
 * Thresholds, tuned on the four recorded days (2026-12-15). They are picked to
 * give a short, readable summary, not to tell a reported day from a quiet one:
 * the hex data cannot do that.
 */
export const EVENT_RULES = Object.freeze({
  /** Smaller flagged patches are dropped: one or two aircraft paint several. */
  minPatch: 6,
  /** An event needs one hour at least this big… */
  startHexes: 25,
  startShare: 0.25,
  /** …and runs on through neighbouring hours at least this big. */
  holdHexes: 15,
  holdShare: 0.2,
  /** Quiet hours allowed inside one event. */
  maxGapHours: 1,
  /** Hex steps between two hours' patches that still count as one area. */
  nearSteps: 2,
});

/**
 * Per recorded hour: the hexes flagged in that hour and how many hexes had a
 * new report. A pack's counts run from the start of the day, so an hour's own
 * aircraft are the difference from the hour before.
 */
function hourFlags(pack) {
  const ids = smallReplayCellIds();
  const flagged = Array.from({ length: REPLAY_HOURS }, () => new Set());
  const observed = new Array(REPLAY_HOURS).fill(0);
  const seen = new Map();
  const shares = hourShares(pack);
  for (let hour = 0; hour < REPLAY_HOURS; hour += 1) {
    // `shares` already refuses a pack built on another grid.
    if (!shares[hour].observed) continue;
    for (const row of pack.hours[String(hour)]) {
      if (!Array.isArray(row)) continue;
      const [index, aircraft, degraded, ago] = row;
      const id = ids[index];
      if (!id) continue;
      const before = seen.get(id) ?? [0, 0];
      seen.set(id, [aircraft, degraded]);
      if (aircraft > before[0]) observed[hour] += 1;
      // `ago` is whole hours since the hex was last flagged.
      if (!Number.isInteger(ago) || ago < 0 || ago > hour) continue;
      // A hex first listed now may have been flagged before it was listed.
      if (
        ago === 0 &&
        gnssIntegrityLevel(aircraft - before[0], degraded - before[1]).level ===
          'low'
      )
        continue;
      flagged[hour - ago].add(id);
    }
  }
  return { flagged, observed, shares };
}

/**
 * Hours that on their own had enough hexes to check. A pack's counts run from
 * the start of the day, so a running total would pass an hour that saw almost
 * nothing.
 */
export function checkedHours(pack) {
  if (!pack?.hours) return 0;
  return hourFlags(pack).observed.filter((n) => n >= REPLAY_STRIP_MIN_OBSERVED)
    .length;
}

/** Touching flagged hexes, biggest patch first. */
function patches(cells) {
  const left = new Set(cells);
  const out = [];
  for (const start of cells) {
    if (!left.delete(start)) continue;
    const patch = [start];
    for (let i = 0; i < patch.length; i += 1)
      for (const next of gridDisk(patch[i], 1))
        if (left.delete(next)) patch.push(next);
    out.push(patch);
  }
  return out.sort((a, b) => b.length - a.length);
}

const centre = (cells) => {
  const sum = cells.reduce(
    ([lat, lon], id) => {
      const [a, b] = cellToLatLng(id);
      return [lat + a, lon + b];
    },
    [0, 0],
  );
  return { lat: sum[0] / cells.length, lon: sum[1] / cells.length };
};

/** The closest named place and how far it is, or nulls with no places. */
const nearest = (places, { lat, lon }) =>
  places.reduce(
    (best, place) => {
      const km = greatCircleDistance([lat, lon], [place.lat, place.lon], 'km');
      return best.place && best.placeKm <= km ? best : { place, placeKm: km };
    },
    { place: null, placeKm: null },
  );

/**
 * @param {object} pack A `gnss-replay-pack/2` day.
 * @param {{places?: {name: string, nameHe?: string, lat: number, lon: number}[],
 *   rules?: typeof EVENT_RULES}} [options]
 * @returns {{id: string, startHour: number, endHour: number, peakHour: number,
 *   hours: number, hexes: number, peakShare: number|null,
 *   lat: number, lon: number, place: object|null, placeKm: number|null}[]} Biggest first. Hours are
 *   the pack's own clock. `lat`/`lon` is the middle of the peak hour's biggest
 *   patch; `peakShare` is the replay strip's share at the peak hour.
 */
export function findEvents(pack, { places = [], rules = EVENT_RULES } = {}) {
  if (!pack?.hours) return [];
  const { flagged, observed, shares } = hourFlags(pack);
  const hours = flagged.map((set, hour) => {
    const kept = patches([...set]).filter((p) => p.length >= rules.minPatch);
    const cells = kept.flat();
    const share = observed[hour] ? cells.length / observed[hour] : 0;
    const readable = shares[hour].observed >= REPLAY_STRIP_MIN_OBSERVED;
    const passes = (hexes, min) =>
      readable && cells.length >= hexes && share >= min;
    return {
      hour,
      cells,
      top: kept[0] ?? [],
      holds: passes(rules.holdHexes, rules.holdShare),
      starts: passes(rules.startHexes, rules.startShare),
    };
  });
  const near = (a, b) => {
    const reach = new Set(a.flatMap((id) => gridDisk(id, rules.nearSteps)));
    return b.some((id) => reach.has(id));
  };
  const runs = [];
  for (const row of hours) {
    if (!row.holds) continue;
    const run = runs.at(-1);
    const last = run?.at(-1);
    if (
      last &&
      row.hour - last.hour <= rules.maxGapHours + 1 &&
      near(last.cells, row.cells)
    )
      run.push(row);
    else runs.push([row]);
  }
  return runs
    .filter((run) => run.some((row) => row.starts))
    .map((run) => {
      const peak = run.reduce((a, b) =>
        b.cells.length > a.cells.length ? b : a,
      );
      const startHour = run[0].hour;
      const endHour = run.at(-1).hour;
      const at = centre(peak.top);
      return {
        id: `${startHour}-${endHour}`,
        startHour,
        endHour,
        peakHour: peak.hour,
        hours: endHour - startHour + 1,
        hexes: new Set(run.flatMap((row) => row.cells)).size,
        peakShare: shares[peak.hour].shareRecent,
        ...at,
        ...nearest(places, at),
      };
    })
    .sort((a, b) => b.hexes - a.hexes || a.startHour - b.startHour);
}
