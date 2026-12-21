// The September 2023 reference baseline for the "unusual for this area" look
// (classifyCellsV2). Built by tools/gnss-research/build-baseline.mjs from the
// seven quiet days (Kp below 5). It is its own lazy chunk, fetched on first
// use, like the replay packs (src/app/layers/gnss.js).
import { baselineByCell } from './aggregate.js';
import { importJson } from './jsonModule.js';

/** Shown wherever a v2 verdict is shown, until a rolling baseline replaces this one. */
export const BASELINE_LABEL =
  'compared with September 2023 until a rolling baseline exists';

const loadCommitted = () =>
  importJson(
    () =>
      import('../../data/gnss/baseline-2023-09.json', {
        with: { type: 'json' },
      }),
    () => import('../../data/gnss/baseline-2023-09.json'),
  );

/** @param {() => Promise<{default: {days: object[]}}>} load injectable for tests */
export function createBaselineLoader(load = loadCommitted) {
  let pending = null;
  return {
    /** @returns {Promise<Map<string, number[]>>} per cell, its percent on each reference day */
    getBaseline() {
      pending ??= load()
        .then((module) => baselineByCell(module.default.days))
        .catch((error) => {
          pending = null; // a failed load can be retried
          throw error;
        });
      return pending;
    },
  };
}

const committed = createBaselineLoader();
export const getBaseline = () => committed.getBaseline();
