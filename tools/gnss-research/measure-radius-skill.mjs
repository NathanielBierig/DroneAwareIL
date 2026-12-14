// Ticket 41 follow-up, throwaway: which rule best predicts what an aircraft we
// did NOT use reports? Aircraft are split in 5 groups; each group is hidden in
// turn and predicted from the others in the same UTC hour. Lower Brier score is
// better. Reads the store READ-ONLY.
import { DatabaseSync } from 'node:sqlite';
import { greatCircleDistance, latLngToCell } from 'h3-js';

const db = new DatabaseSync(process.argv[2] ?? 'C:/dev/data/gnss-store.sqlite', { readOnly: true });
const DAYS = ['2023-09-18', '2023-09-26', '2023-10-16', '2025-06-13', '2025-06-18', '2025-10-21', '2026-02-28', '2026-11-20'];
const query = db.prepare(
  `SELECT icao, t, lat, lon, degraded FROM obs WHERE day = ? AND region = 'israel'
    AND type = 'adsb_icao' AND (version IS NULL OR version IN (1,2))`,
);
const fold = (icao) => [...icao].reduce((s, c) => (s * 31 + c.charCodeAt(0)) % 1000003, 7) % 5;
const METHODS = ['no map (day average)', 'big hex (today)', 'small hex', ...[10, 15, 20, 25, 30, 50].map((r) => `radius ${r} km`)];
const score = Object.fromEntries(METHODS.map((m) => [m, { all: 0, both: 0, has: 0 }]));
let n = 0;
let nBoth = 0;
let base = 0;

for (const day of DAYS) {
  const latest = new Map();
  for (const r of query.all(day)) {
    const tick = Math.ceil(r.t / 120);
    if (tick * 120 - r.t < 60) latest.set(`${r.icao}|${tick}`, r);
  }
  const rows = [...latest.values()].map((r) => ({
    ...r, h: Math.floor(r.t / 3600), f: fold(r.icao),
    c4: latLngToCell(r.lat, r.lon, 4), c5: latLngToCell(r.lat, r.lon, 5),
  }));
  const hours = Map.groupBy(rows, (r) => r.h);
  for (let f = 0; f < 5; f += 1) {
    const train = rows.filter((r) => r.f !== f);
    // What we would say with no nearby aircraft: the day's share among the others.
    // Share of reports (not of aircraft), the same thing being predicted.
    const prior = train.filter((r) => r.degraded).length / train.length;
    for (const r of rows) {
      if (r.f !== f) continue;
      const near = hours.get(r.h)
        .filter((o) => o.f !== f)
        .map((o) => ({ o, d: greatCircleDistance([r.lat, r.lon], [o.lat, o.lon], 'km') }));
      const share = (keep) => {
        const all = new Map();
        for (const { o, d } of near) if (keep(o, d)) all.set(o.icao, all.get(o.icao) || o.degraded);
        // Shrunk towards the prior so one aircraft is never read as 0% or 100%.
        const k = [...all.values()].filter(Boolean).length;
        return { p: (k + prior) / (all.size + 1), has: all.size > 0 };
      };
      const got = {
        'no map (day average)': { p: prior, has: true },
        'big hex (today)': share((o) => o.c4 === r.c4),
        'small hex': share((o) => o.c5 === r.c5),
      };
      for (const km of [10, 15, 20, 25, 30, 50]) got[`radius ${km} km`] = share((o, d) => d <= km);
      const y = r.degraded ? 1 : 0;
      const both = METHODS.every((m) => got[m].has);
      n += 1;
      base += y;
      if (both) nBoth += 1;
      for (const m of METHODS) {
        const e = (got[m].p - y) ** 2;
        score[m].all += e;
        if (both) score[m].both += e;
        if (got[m].has) score[m].has += 1;
      }
    }
  }
  console.error(day, 'done');
}
console.log(`hidden reports ${n}, degraded ${((100 * base) / n).toFixed(1)}%, with data for every method ${nBoth}`);
console.table(Object.fromEntries(METHODS.map((m) => [m, {
  'error, all reports': +(score[m].all / n).toFixed(4),
  'error, same reports': +(score[m].both / nBoth).toFixed(4),
  'reports with data %': Math.round((100 * score[m].has) / n),
}])));
