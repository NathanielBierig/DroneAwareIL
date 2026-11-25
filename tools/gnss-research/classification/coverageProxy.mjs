// How well can the ADS-B feed SEE each hex? A proxy for receiver coverage,
// measured from the history store (READ-ONLY).
//
//   node tools/gnss-research/classification/coverageProxy.mjs [days...]
//
// For each Israel-region H3 cell: on the chosen days, the share of UTC hours
// with at least 5 distinct aircraft (the live layer's "observed" rule), and
// the lowest altitude any aircraft was reported at. A cell that is seen only
// by high aircraft is a cell where low-flying drones are NOT covered by this
// feed. The proxy cannot say where receivers stand: only where reports arrive.
import { DatabaseSync } from 'node:sqlite';

const days = process.argv.length > 2
  ? process.argv.slice(2)
  : ['2023-09-13', '2023-09-14', '2023-09-15', '2023-09-20', '2023-09-21', '2023-09-22', '2023-09-27'];
const db = new DatabaseSync(process.env.GNSS_STORE ?? 'C:/dev/data/gnss-store.sqlite', { readOnly: true });
const stmt = db.prepare("select cell,hour,icao,altFt from obs where day=? and region='israel'");

const hours = new Map(); // cell -> Map(day|hour -> Set icao)
const minAlt = new Map();
for (const day of days) {
  for (const o of stmt.all(day)) {
    let h = hours.get(o.cell);
    if (!h) hours.set(o.cell, (h = new Map()));
    const k = `${day}|${o.hour}`;
    let s = h.get(k);
    if (!s) h.set(k, (s = new Set()));
    s.add(o.icao);
    if (o.altFt != null) {
      const prev = minAlt.get(o.cell);
      if (prev === undefined || o.altFt < prev) minAlt.set(o.cell, o.altFt);
    }
  }
}
const totalHours = days.length * 24;
const rows = [...hours].map(([cell, h]) => {
  const observed = [...h.values()].filter((s) => s.size >= 5).length;
  return { cell, observedHourShare: +(observed / totalHours).toFixed(3), lowestAltFt: minAlt.get(cell) ?? null };
});
rows.sort((a, b) => b.observedHourShare - a.observedHourShare);
const q = (p) => rows[Math.min(rows.length - 1, Math.floor(p * rows.length))].observedHourShare;
const lowAlt = rows.filter((r) => r.lowestAltFt != null && r.lowestAltFt <= 1000).length;
console.log(JSON.stringify({
  days,
  cellsWithAnyReport: rows.length,
  cellsObservedAtLeast50PercentOfHours: rows.filter((r) => r.observedHourShare >= 0.5).length,
  cellsObservedAtLeast10PercentOfHours: rows.filter((r) => r.observedHourShare >= 0.1).length,
  cellsObservedUnder10PercentOfHours: rows.filter((r) => r.observedHourShare < 0.1).length,
  medianObservedHourShare: q(0.5),
  cellsWithAReportAtOrBelow1000ft: lowAlt,
  cellsWhoseLowestReportIsAbove5000ft: rows.filter((r) => (r.lowestAltFt ?? 1e9) > 5000).length,
}, null, 1));
