// What "flagged" and "low, medium, high" mean for one small hex at one read.
// The validation takes one of these as a parameter, so it measures whichever
// definition the map uses. Ticket #56 is changing the definition: add its
// version here and re-run (docs/VALIDATION.md says so).
import { gnssIntegrityLevel } from '../../../src/layers/gnss/records.js';
import { shareKind } from '../../../src/layers/gnss/look.js';

/** Tier ranks: 0 is not flagged; higher is stronger. */
export const TIERS = Object.freeze(['none', 'low', 'medium', 'high']);

const SHARE_RANK = Object.freeze({ 'share-low': 1, 'share-mid': 2, 'share-high': 3 });

/**
 * Main as of 2026-12-21 (before #56): the live map's look. A hex the server
 * sends with 5 or more aircraft is drawn from `cellsFromTallies` and
 * `shareKind`: flagged in the last 3 hours is solid violet, and its tier is
 * the 24 h share of degraded aircraft (one discounted): up to 10% low,
 * 10 to 20% medium, over 20% high. Flagged earlier only (stripes) or never
 * flagged (outline) is not counted as flagged.
 *
 * @param {{aircraft: number, degraded: number, flaggedAgoMs: number|null}} cell
 *   one cell of the server store's `view()`, already past the 5-aircraft floor
 * @returns {number} tier rank, 0 to 3
 */
export function mainMapTier(cell) {
  const { percent } = gnssIntegrityLevel(cell.aircraft, cell.degraded);
  // Rounded as cellsFromTallies rounds it.
  const percentDegraded = Math.round(percent * 10) / 10;
  return SHARE_RANK[shareKind({ percentDegraded }, cell.flaggedAgoMs)] ?? 0;
}

const RECENT_RANK = Object.freeze({ medium: 2, high: 3 });

/**
 * The brief's level on main before #56 (the one that disagreed with the map):
 * the server's `recentLevel`, the worst single hour flagged in the last 3
 * hours, scored with the gpsjam 2% and 10% bands (one aircraft discounted per
 * hour). A flagged hour is always medium or high here, so "any tier" is the
 * same set of hexes as `mainMapTier`; only the medium and high cuts differ.
 * Kept with the map's 5-aircraft floor so the two are compared on the same hexes.
 * Only works on pre-#56 code: #56 removes `recentLevel` from `view()`, and
 * after that this returns 0 for every hex.
 */
export function mainBriefTier(cell) {
  return RECENT_RANK[cell.recentLevel] ?? 0;
}

/** Definitions by name, for the command line. */
export const LEVEL_DEFINITIONS = Object.freeze({
  main: Object.freeze({
    id: 'main-2026-12-21',
    describe:
      'live map look on main before #56: solid violet = flagged in the last 3 h; tier by 24 h share (up to 10% low, 10 to 20% medium, over 20% high). Ticket #56 (branch ticket/t59-gnss-level) keeps this for the map and moves the brief onto it',
    tier: mainMapTier,
  }),
  'main-brief': Object.freeze({
    id: 'main-brief-2026-12-21',
    describe:
      "the brief's level on main before #56: worst single hour flagged in the last 3 h, gpsjam bands per hour (2 to 10% medium, over 10% high); #56 removes it",
    tier: mainBriefTier,
  }),
});
