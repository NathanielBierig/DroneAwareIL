/**
 * The statement /api/flights carries that military aircraft were taken out,
 * and of which read. The server writes it only where it filters
 * (server/providers/aircraft/militaryFilter.js); the browser draws nothing
 * without it. It never says which aircraft, how many, or whether there were
 * any: that would tell where military aircraft are.
 * @param {number} readTime The `time` of the snapshot that was filtered.
 */
export const militaryFilterStatement = (readTime) => ({
  applied: true,
  readTime,
});

/** Whether a /api/flights answer states that this very snapshot was filtered. */
export function statesMilitaryFilter(payload) {
  const statement = payload?.civilOnly;
  return (
    statement?.applied === true &&
    Number.isFinite(statement.readTime) &&
    statement.readTime > 0 &&
    statement.readTime === payload.time
  );
}
