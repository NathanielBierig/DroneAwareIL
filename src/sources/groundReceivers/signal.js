import { receiverFrame, satelliteHeights } from './orbit.js';

/**
 * Was the GPS signal unusually weak at a fixed receiver? Each satellite is
 * compared with that receiver's own normal for its height in the sky. One weak
 * satellite is a building or the satellite; most of them weak together points
 * to something at the receiver. An indicator, never a cause, and never a
 * clearance: false GPS signals can leave the strength normal.
 */

/** Below this height satellites are weak and blocked anyway. */
const MIN_HEIGHT_DEG = 15;
const BAND_DEG = 5;
const MIN_SATELLITES = 5;
/**
 * The typical satellite this much under normal, in dB. Over 45 days (14 Nov to
 * 28 Dec 2026) no hour at three quiet stations (Nicosia, Zimmerwald, Wettzell)
 * reached it: docs/research/ground-receivers.md.
 */
export const DROP_DB = 2;
/** Or this share of the satellites that should be heard is missing. */
const LOST_SHARE = 0.5;
/** Files hold one reading every 30 s: 5 minutes, and half an hour. */
const FLAGGED_EPOCHS = 10;
const MIN_EPOCHS = 60;

const HOUR_MS = 3_600_000;

export function median(values) {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = sorted.length >> 1;
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

const bandOf = (height) => Math.floor(height / BAND_DEG) * BAND_DEG;

/** Every reading as `[height, C/N0 or 0 when not heard]`. */
export function readingsOf(epochs, orbits, place) {
  const frame = receiverFrame(place);
  return epochs.map(({ at, signals }) => ({
    at,
    sky: [...satelliteHeights(orbits, frame, at)]
      .filter(([, height]) => height > MIN_HEIGHT_DEG)
      .map(([satellite, height]) => [height, signals.get(satellite) ?? 0]),
  }));
}

/** The receiver's normal signal by height band, from its own earlier days. */
export function learnNormal(readings) {
  const bands = {};
  for (const { sky } of readings)
    for (const [height, value] of sky)
      if (value > 0) (bands[bandOf(height)] ??= []).push(value);
  return Object.fromEntries(
    Object.entries(bands).map(([band, values]) => [band, median(values)]),
  );
}

function isWeak(sky, normal) {
  const gaps = sky
    .filter(([height, value]) => value > 0 && normal[bandOf(height)])
    .map(([height, value]) => value - normal[bandOf(height)]);
  if (1 - gaps.length / sky.length >= LOST_SHARE) return true;
  return gaps.length >= MIN_SATELLITES && median(gaps) <= -DROP_DB;
}

/**
 * The 24 UTC hours of one day.
 * @returns {(number|null)[]} minutes with a weak signal; null is no data.
 *   Under five minutes counts as 0: a passing truck, not an indicator.
 */
export function weakMinutes(readings, normal, dayStart) {
  const hours = Array.from({ length: 24 }, () => ({ read: 0, weak: 0 }));
  for (const { at, sky } of readings) {
    const hour = hours[Math.floor((at - dayStart) / HOUR_MS)];
    if (!hour || sky.length < MIN_SATELLITES) continue;
    hour.read += 1;
    if (isWeak(sky, normal)) hour.weak += 1;
  }
  return hours.map(({ read, weak }) => {
    if (read < MIN_EPOCHS) return null;
    return weak < FLAGGED_EPOCHS ? 0 : Math.round(weak / 2);
  });
}
