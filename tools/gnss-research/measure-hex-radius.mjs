// Ticket 41 follow-up, throwaway: every report paints all res 5 hexes whose
// centre is within R km of the aircraft. Same counting and purple rule as
// measure-hex-size.mjs. Reads the store READ-ONLY.
import { DatabaseSync } from 'node:sqlite';
import { cellArea, cellToLatLng, greatCircleDistance, gridDisk, latLngToCell, polygonToCells } from 'h3-js';
import { gnssIntegrityLevel } from '../../src/layers/gnss/records.js';
import { inRegion } from '../../src/config/region.js';

const db = new DatabaseSync(process.argv[2] ?? 'C:/dev/data/gnss-store.sqlite', { readOnly: true });
const DAYS = ['2023-09-18', '2023-09-26', '2023-10-16', '2025-06-13', '2025-06-18', '2025-10-21', '2026-02-28', '2026-11-20'];
const box = { south: 29.5, north: 33.3, west: 34.2, east: 35.7 };
const ids = polygonToCells([[box.south, box.west], [box.south, box.east], [box.north, box.east], [box.north, box.west]], 5);
const inBox = new Set(ids);
const boxArea = ids.reduce((s, id) => s + cellArea(id, 'km2'), 0);
const query = db.prepare(
  `SELECT icao, t, lat, lon, degraded FROM obs WHERE day = ? AND region = 'israel'
    AND type = 'adsb_icao' AND (version IS NULL OR version IN (1,2))`,
);

for (const km of [10, 20, 30]) {
  const sum = { drawn: 0, purple: 0, purpleArea: 0 };
  for (const day of DAYS) {
    const latest = new Map();
    for (const r of query.all(day)) {
      const tick = Math.ceil(r.t / 120);
      // Reports just outside the box can still paint hexes inside it.
      if (tick * 120 - r.t < 60 && inRegion(r.lat, r.lon)) latest.set(`${r.icao}|${tick}`, r);
    }
    const cells = new Map(); // id -> hour -> {seen, bad}
    for (const r of latest.values()) {
      const h = Math.floor(r.t / 3600);
      for (const id of gridDisk(latLngToCell(r.lat, r.lon, 5), Math.ceil(km / 15) + 1)) {
        if (!inBox.has(id) || greatCircleDistance([r.lat, r.lon], cellToLatLng(id), 'km') > km) continue;
        let hours = cells.get(id);
        if (!hours) cells.set(id, (hours = new Map()));
        let t = hours.get(h);
        if (!t) hours.set(h, (t = { seen: new Set(), bad: new Set() }));
        t.seen.add(r.icao);
        if (r.degraded) t.bad.add(r.icao);
      }
    }
    for (const [id, hours] of cells) {
      const all = [...hours.values()];
      const aircraft = all.reduce((s, t) => s + t.seen.size, 0);
      const purple = all.some((t) => gnssIntegrityLevel(t.seen.size, t.bad.size).level !== 'low');
      if (aircraft >= 5 || purple) sum.drawn += cellArea(id, 'km2');
      if (purple) {
        sum.purple += 1;
        sum.purpleArea += cellArea(id, 'km2');
      }
    }
  }
  console.log(
    `radius ${km} km: drawn ${Math.round((100 * sum.drawn) / boxArea / DAYS.length)}% of box, ` +
      `purple ${Math.round(sum.purple / DAYS.length)} small hexes, ${Math.round(sum.purpleArea / DAYS.length)} km2`,
  );
}
