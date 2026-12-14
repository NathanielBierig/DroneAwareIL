import { REGION_BBOX } from '../../config/region.js';
import { regionCells } from './coverage.js';
import { GNSS_RECENT_MS } from './look.js';
import {
  GNSS_SMALL_H3_RESOLUTION,
  GNSS_SMALL_RADIUS_KM,
  cellsFromTallies,
} from './records.js';

/**
 * Replay of recorded days on the map's small hexes (issue 48). A pack holds,
 * per hour of one day, the hexes with five or more aircraft since the day
 * began: `[cell, aircraft, degraded, hoursSinceFlagged?]`, the same counts the
 * live view sends, taken at the end of that hour. `cell` is a place in
 * `smallReplayCellIds()`; no report time is kept. Built by
 * `dayReplay` in server/providers/gnssWindowStore.js. Pure: no files, no
 * network, no clock.
 */
export const REPLAY_PACK_FORMAT = 'gnss-replay-pack/2';
export const REPLAY_HOURS = 24;

const MONTHS = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
];

const isHour = (hour) =>
  Number.isInteger(hour) && hour >= 0 && hour < REPLAY_HOURS;

const HOUR_MS = 60 * 60_000;

let cellIds = null;
/** Every small hex of the region, in the fixed order packs point into. */
export function smallReplayCellIds() {
  cellIds ??= regionCells(REGION_BBOX, GNSS_SMALL_H3_RESOLUTION).sort();
  return cellIds;
}

/** The fields that say which grid a pack was built on. */
export const replayPackGrid = () => ({
  format: REPLAY_PACK_FORMAT,
  h3Resolution: GNSS_SMALL_H3_RESOLUTION,
  radiusKm: GNSS_SMALL_RADIUS_KM,
  cells: smallReplayCellIds().length,
});

/**
 * One hour of a pack as the live layer's small-hex entries, each with
 * `flaggedAgoMs` counted back from that hour. A pack built on another grid,
 * or a damaged row, gives no cell: nothing may be painted in the wrong place.
 */
export function replayCells(pack, hour) {
  const ids = smallReplayCellIds();
  if (!isHour(hour)) return [];
  if (pack?.format !== REPLAY_PACK_FORMAT || pack.cells !== ids.length)
    return [];
  const rows = pack.hours?.[String(hour)];
  if (!Array.isArray(rows)) return [];
  const tallies = [];
  const ages = [];
  for (const row of rows) {
    if (!Array.isArray(row)) continue;
    const [index, aircraft, degraded, ago] = row;
    const id = ids[index];
    if (!id || !Number.isInteger(aircraft) || aircraft < 1) continue;
    if (!Number.isInteger(degraded) || degraded < 0 || degraded > aircraft)
      continue;
    tallies.push({ id, aircraft, degraded });
    // Whole hours back: the middle of that hour, so "3 h" splits as live does.
    ages.push(Number.isInteger(ago) && ago >= 0 ? (ago + 0.5) * HOUR_MS : null);
  }
  return cellsFromTallies(tallies).map((cell, n) => ({
    ...cell,
    flaggedAgoMs: ages[n],
  }));
}

const tallyHour = (pack, hour, recentMs) => {
  const cells = replayCells(pack, hour);
  return {
    observed: cells.length,
    recent: cells.filter(
      (c) => c.flaggedAgoMs !== null && c.flaggedAgoMs <= recentMs,
    ).length,
    aircraft: cells.reduce((n, c) => n + c.aircraft, 0),
  };
};

/** `null` when nothing was observed: no data is not 0%. */
const share = ({ observed, recent }) =>
  observed > 0 ? recent / observed : null;

/**
 * For each hour, how many hexes had enough aircraft to read and how many of
 * those showed indicators in the hours just before (drawn solid).
 */
export function hourShares(pack, recentMs = GNSS_RECENT_MS) {
  return Array.from({ length: REPLAY_HOURS }, (_, hour) => {
    const tally = tallyHour(pack, hour, recentMs);
    return { hour, ...tally, shareRecent: share(tally) };
  });
}

/** The whole day pooled, as hex-hours. */
export function dayShare(pack, recentMs = GNSS_RECENT_MS) {
  const total = { observed: 0, recent: 0 };
  if (pack?.hours) {
    for (const row of hourShares(pack, recentMs)) {
      total.observed += row.observed;
      total.recent += row.recent;
    }
  }
  return { ...total, shareRecent: share(total) };
}

/**
 * "13 Jun 2025, 07:00 UTC" for a pack day and hour, or null for bad input.
 * The sentence around it (replay, recorded data, not live) is translated by
 * the caller.
 */
export function replayLabel(day, hour) {
  if (!isHour(hour)) return null;
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(day));
  if (!match) return null;
  const month = MONTHS[Number(match[2]) - 1];
  if (!month) return null;
  return `${Number(match[3])} ${month} ${match[1]}, ${String(hour).padStart(2, '0')}:00 UTC`;
}

/** Hours with fewer observed hexes than this are greyed on the strip: a share of a handful is noise. */
export const REPLAY_STRIP_MIN_OBSERVED = 10;
/** The hour shown when a day has no observed hex at all. */
const FALLBACK_HOUR = 12;
/** A share this high already draws the strip at full strength. */
const STRIP_FULL_SHARE = 0.3;

/**
 * The hour a day opens on: the one that added the most data (a neutral rule
 * that does not pick the most dramatic hour); earliest on a tie. The counts
 * run from the start of the day, so "most hexes" would always be the last.
 */
export function startHour(pack) {
  let best = null;
  let before = 0;
  for (const row of hourShares(pack)) {
    if (!row.observed) continue;
    const added = row.aircraft - before;
    before = row.aircraft;
    if (!best || added > best.added) best = { hour: row.hour, added };
  }
  return best ? best.hour : FALLBACK_HOUR;
}

const VIOLET_RGB = '109,40,217'; // GNSS_VIOLET.high
const THIN_STRIP_COLOR = 'rgba(110,118,129,0.25)';

/**
 * A CSS gradient with one block per hour for the slider track: violet,
 * stronger where more of the observed hexes show recent indicators; grey where too few
 * hexes were observed to say (never shaded as quiet).
 *
 * @param {ReturnType<typeof hourShares>} shares
 */
export function stripTrack(shares) {
  const stops = [];
  for (let hour = 0; hour < REPLAY_HOURS; hour += 1) {
    const row = shares[hour];
    const from = ((hour / REPLAY_HOURS) * 100).toFixed(3);
    const to = (((hour + 1) / REPLAY_HOURS) * 100).toFixed(3);
    const color =
      !row ||
      row.observed < REPLAY_STRIP_MIN_OBSERVED ||
      row.shareRecent === null
        ? THIN_STRIP_COLOR
        : `rgba(${VIOLET_RGB},${(0.12 + 0.88 * Math.min(1, row.shareRecent / STRIP_FULL_SHARE)).toFixed(2)})`;
    stops.push(`${color} ${from}% ${to}%`);
  }
  return `linear-gradient(to right, ${stops.join(', ')})`;
}
