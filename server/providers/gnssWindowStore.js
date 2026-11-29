import { createHash, randomBytes } from 'node:crypto';
import {
  GNSS_LIVE_WINDOW_MS,
  accumulateGnssObservations,
  binGnssCells,
  pruneGnssObservations,
} from '../../src/layers/gnss/records.js';

/**
 * Server-side rolling window of GNSS observations (step (a) of the live
 * window design note, 2026-11-29).
 *
 * It is a thin wrapper around the layer's own pure functions, so the rule
 * that counts aircraft is the same one the browser used: each aircraft counts
 * once per cell per window, and degraded evidence ages separately.
 *
 * Aircraft ids are replaced by a salted hash before they enter the store. The
 * salt is random per process and never leaves it, so a stored key cannot be
 * turned back into an ICAO hex, and a restart forgets everything.
 *
 * @param {{
 *   windowMs?: number,
 *   now?: () => number,
 *   maxEntries?: number,
 *   salt?: string,
 * }} [options]
 */
export function createGnssWindowStore({
  windowMs = GNSS_LIVE_WINDOW_MS,
  now = () => Date.now(),
  // Safety bound: one entry per aircraft per cell inside the window.
  maxEntries = 50_000,
  salt = randomBytes(16).toString('hex'),
} = {}) {
  const store = new Map();
  /** First time evidence entered the store; null until then. */
  let startedAt = null;

  const hide = (hex) =>
    createHash('sha256').update(`${salt}|${hex}`).digest('hex').slice(0, 16);

  return {
    windowMs,

    /**
     * Fold a fresh snapshot in.
     *
     * @param {{hex: string, lat: number, lon: number, degraded: boolean}[]} rows
     * @param {number} observedAt When the upstream snapshot was observed (ms).
     */
    add(rows, observedAt) {
      const at = now();
      if (startedAt === null) startedAt = at;
      const hidden = (rows || []).map((row) => ({ ...row, hex: hide(row.hex) }));
      accumulateGnssObservations(store, hidden, at, { windowMs, observedAt });
      // Over the bound: drop the oldest sightings first.
      if (store.size > maxEntries) {
        const oldest = [...store.entries()]
          .sort((a, b) => a[1].seenAt - b[1].seenAt)
          .slice(0, store.size - maxEntries);
        for (const [key] of oldest) store.delete(key);
      }
    },

    /**
     * What the browser needs: cell tallies for the last window, how long the
     * store has been collecting, and whether it has had a full window yet.
     * Prunes first, so nothing older than the window is ever returned.
     */
    view() {
      const at = now();
      pruneGnssObservations(store, at, { windowMs });
      const filledMs = startedAt === null ? 0 : Math.max(0, at - startedAt);
      return {
        windowMs,
        filledMs: Math.min(filledMs, windowMs),
        filling: filledMs < windowMs,
        cells: binGnssCells(store).map((cell) => ({
          id: cell.id,
          aircraft: cell.aircraft,
          degraded: cell.degraded,
        })),
      };
    },

    size: () => store.size,
  };
}
