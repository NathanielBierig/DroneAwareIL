import { cellToBoundary, cellToLatLng, isValidCell } from 'h3-js';
import { REGION_BBOX } from '../../config/region.js';
import { COVERAGE_MIN_AIRCRAFT, regionCells } from './coverage.js';
import { gnssIntegrityLevel } from './records.js';

/**
 * Replay of recorded GNSS indicator days (design:
 * docs/superpowers/specs/2026-11-25-gnss-replay-design.md). A pack holds, per
 * UTC hour and H3 cell, the distinct aircraft seen and how many of them
 * reported low navigation accuracy. This module turns one hour of a pack into
 * the same cell entries the live binning returns, so the look and the legend
 * need no change. Pure: no files, no network, no clock.
 */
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

/**
 * One hour of a pack as live-style cell entries. A cell with fewer than five
 * aircraft carries no degraded count in the pack (so one aircraft's state
 * cannot be read off it): it reads as zero degraded, level low, and the
 * coverage view then calls it sparse, never clear. An hour with no rows gives
 * no cells, so every region cell shows as no data.
 *
 * Bad input gives no cells rather than an error: a damaged pack must never
 * paint a cell as clear.
 *
 * @returns {{id: string, lat: number, lon: number, boundary: {lat: number, lon: number}[], aircraft: number, degraded: number, percentDegraded: number, level: 'low'|'medium'|'high', state: string, interpretation: string|null}[]}
 */
export function replayCells(pack, hour) {
  if (!isHour(hour)) return [];
  const rows = pack?.hours?.[String(hour)];
  if (!Array.isArray(rows)) return [];
  const cells = [];
  const seen = new Set();
  for (const row of rows) {
    if (!Array.isArray(row)) continue;
    const [id, aircraft, degradedRaw] = row;
    if (typeof id !== 'string' || !isValidCell(id) || seen.has(id)) continue;
    if (!Number.isInteger(aircraft) || aircraft < 1) continue;
    const degraded =
      aircraft >= COVERAGE_MIN_AIRCRAFT &&
      Number.isInteger(degradedRaw) &&
      degradedRaw >= 0 &&
      degradedRaw <= aircraft
        ? degradedRaw
        : 0;
    seen.add(id);
    const [lat, lon] = cellToLatLng(id);
    const { percent, level, state, interpretation } = gnssIntegrityLevel(
      aircraft,
      degraded,
    );
    cells.push({
      id,
      lat,
      lon,
      boundary: cellToBoundary(id).map(([la, lo]) => ({ lat: la, lon: lo })),
      aircraft,
      degraded,
      percentDegraded: Math.round(percent * 10) / 10,
      level,
      state,
      interpretation,
    });
  }
  return cells.sort((a, b) => a.id.localeCompare(b.id));
}

const tallyHour = (pack, hour, inRegion) => {
  const tally = { observed: 0, high: 0, medium: 0, normal: 0 };
  for (const cell of replayCells(pack, hour)) {
    if (!inRegion.has(cell.id) || cell.aircraft < COVERAGE_MIN_AIRCRAFT)
      continue;
    tally.observed += 1;
    if (cell.level === 'high') tally.high += 1;
    else if (cell.level === 'medium') tally.medium += 1;
    else tally.normal += 1;
  }
  return tally;
};

/** `null` when nothing was observed: no data is not 0% high. */
const share = ({ observed, high }) => (observed > 0 ? high / observed : null);

/**
 * For each UTC hour, how many region cells had enough aircraft to read
 * (five or more) and how many of those read high, medium or normal. Counts
 * the same cells the key card's coverage line counts. `shareHigh` is the
 * fraction of observed cells reading high, or null when none were observed.
 */
export function hourShares(pack, bbox = REGION_BBOX) {
  const inRegion = new Set(regionCells(bbox));
  return Array.from({ length: REPLAY_HOURS }, (_, hour) => {
    const tally = tallyHour(pack, hour, inRegion);
    return { hour, ...tally, shareHigh: share(tally) };
  });
}

/**
 * The whole day pooled: observed cell-hours and how many read high, medium
 * or normal. The share is high cell-hours over observed cell-hours. A single
 * busy hour does not separate an event day from a quiet one; the share does.
 */
export function dayShare(pack, bbox = REGION_BBOX) {
  const total = { observed: 0, high: 0, medium: 0, normal: 0 };
  if (pack?.hours) {
    for (const row of hourShares(pack, bbox)) {
      total.observed += row.observed;
      total.high += row.high;
      total.medium += row.medium;
      total.normal += row.normal;
    }
  }
  return { ...total, shareHigh: share(total) };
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

/**
 * The hour a day opens on: the one with the most observed hexes (the most
 * data, a neutral rule that does not pick the most dramatic hour); earliest
 * on a tie.
 */
export function startHour(pack, bbox = REGION_BBOX) {
  if (!pack?.hours) return FALLBACK_HOUR;
  let best = null;
  for (const row of hourShares(pack, bbox))
    if (row.observed > 0 && (!best || row.observed > best.observed)) best = row;
  return best ? best.hour : FALLBACK_HOUR;
}

const VIOLET_RGB = '109,40,217'; // GNSS_VIOLET.high
const THIN_STRIP_COLOR = 'rgba(110,118,129,0.25)';

/**
 * A CSS gradient with one block per UTC hour for the slider track: violet,
 * stronger where more of the observed hexes read high; grey where too few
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
      !row || row.observed < REPLAY_STRIP_MIN_OBSERVED || row.shareHigh === null
        ? THIN_STRIP_COLOR
        : `rgba(${VIOLET_RGB},${(0.12 + 0.88 * row.shareHigh).toFixed(2)})`;
    stops.push(`${color} ${from}% ${to}%`);
  }
  return `linear-gradient(to right, ${stops.join(', ')})`;
}
