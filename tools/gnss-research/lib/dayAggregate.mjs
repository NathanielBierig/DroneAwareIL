// One stored day as the aggregate a rolling baseline is built from: per-cell
// counts plus the position-cluster summary. The store rows carry aircraft ids;
// the result carries none. Pure apart from reading the (read-only) store.
import { buildDayAggregate } from '../../../src/layers/gnss/aggregate.js';

/**
 * @param {ReturnType<typeof import('./store.mjs').openStore>} store
 * @param {string} day YYYY-MM-DD (UTC)
 * @param {string} region a region name from regions.mjs
 */
export function aggregateDayFromStore(store, day, region) {
  const cellRows = store.replayRows(day, region);
  const base = buildDayAggregate(day, { rows: cellRows, jumps: [] });
  const clusters = buildDayAggregate(day, {
    rows: store.positionRows(day, region),
    jumps: store.jumpLandings(day, region),
  }).clusters;
  return { ...base, reports: cellRows.length, clusters };
}
