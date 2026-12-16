// Ticket 41 (issue #39), throwaway: what would smaller GNSS hexes do?
// Replays recorded days the way the live server counts them (a snapshot every
// N seconds, one tally per hex per UTC hour, 24 h sum) at H3 resolution 4
// (today) and 5 (one step smaller). Reads the store READ-ONLY.
// Usage: node tools/gnss-research/measure-hex-size.mjs [storePath] [stepSeconds]
import { DatabaseSync } from 'node:sqlite';
import { cellArea, latLngToCell, polygonToCells, cellToChildren } from 'h3-js';
import { gnssIntegrityLevel } from '../../src/layers/gnss/records.js';
import { inRegion } from '../../src/config/region.js';

const storePath = process.argv[2] ?? 'C:/dev/data/gnss-store.sqlite';
const STEP = Number(process.argv[3] ?? 120);
const DAYS = ['2023-09-18', '2023-09-26', '2023-10-16', '2025-06-13', '2025-06-18', '2025-10-21', '2026-02-28', '2026-11-20'];
const BOXES = {
  region: { south: 29.3, north: 33.5, west: 33.0, east: 36.8 },
  // Rough box around Israel itself, to leave out most of the sea and neighbours.
  israel: { south: 29.5, north: 33.3, west: 34.2, east: 35.7 },
};

const db = new DatabaseSync(storePath, { readOnly: true });
const query = db.prepare(
  `SELECT icao, t, lat, lon, degraded FROM obs
    WHERE day = ? AND region = 'israel' AND type = 'adsb_icao' AND (version IS NULL OR version IN (1,2))
    ORDER BY t`,
);

/** What a poll every STEP seconds would have seen (position under 60 s old). */
function snapshots(rows) {
  const latest = new Map();
  for (const r of rows) {
    const tick = Math.ceil(r.t / STEP);
    if (tick * STEP - r.t < 60) latest.set(`${r.icao}|${tick}`, r);
  }
  return [...latest.values()];
}

/** cell -> hour -> {seen, bad} */
function tally(rows, res) {
  const cells = new Map();
  for (const r of rows) {
    const id = latLngToCell(r.lat, r.lon, res);
    let hours = cells.get(id);
    if (!hours) cells.set(id, (hours = new Map()));
    const h = Math.floor(r.t / 3600);
    let t = hours.get(h);
    if (!t) hours.set(h, (t = { seen: new Set(), bad: new Set() }));
    t.seen.add(r.icao);
    if (r.degraded) t.bad.add(r.icao);
  }
  return cells;
}

const flaggedHour = (t) => gnssIntegrityLevel(t.seen.size, t.bad.size).level !== 'low';
const dayOf = (hours) => {
  let aircraft = 0;
  let flagged = false;
  for (const t of hours.values()) {
    aircraft += t.seen.size;
    flagged ||= flaggedHour(t);
  }
  return { aircraft, flagged };
};
const median = (a) => (a.length ? [...a].sort((x, y) => x - y)[Math.floor(a.length / 2)] : 0);
const mean = (a) => a.reduce((s, x) => s + x, 0) / (a.length || 1);
const pct = (n, d) => (d ? Math.round((100 * n) / d) : 0);

for (const [boxName, box] of Object.entries(BOXES)) {
  const ring = [[box.south, box.west], [box.south, box.east], [box.north, box.east], [box.north, box.west]];
  const all = { 4: polygonToCells(ring, 4), 5: polygonToCells(ring, 5) };
  const out = { 4: [], 5: [] };
  const cross = [];
  for (const day of DAYS) {
    const rows = snapshots(query.all(day)).filter((r) => inRegion(r.lat, r.lon, box));
    const t = { 4: tally(rows, 4), 5: tally(rows, 5) };
    for (const res of [4, 5]) {
      const cellHours = [...t[res].values()].flatMap((h) => [...h.values()]);
      const cells = [...t[res].entries()].map(([id, h]) => ({ id, ...dayOf(h) }));
      // The map draws a hex seen by 5+ aircraft in 24 h, or a flagged one.
      const drawn = cells.filter((c) => c.aircraft >= 5 || c.flagged);
      out[res].push({
        perHour: median(cellHours.map((c) => c.seen.size)),
        hours5: pct(cellHours.filter((c) => c.seen.size >= 5).length, cellHours.length),
        per24h: median(cells.map((c) => c.aircraft)),
        drawn: drawn.length,
        drawnArea: pct(
          drawn.reduce((s, c) => s + cellArea(c.id, 'km2'), 0),
          all[res].reduce((s, id) => s + cellArea(id, 'km2'), 0),
        ),
        thin: pct(drawn.filter((c) => c.aircraft < 10).length, drawn.length),
        flagged: cells.filter((c) => c.flagged).length,
        flaggedArea: Math.round(cells.filter((c) => c.flagged).reduce((s, c) => s + cellArea(c.id, 'km2'), 0)),
        flaggedHours: cellHours.filter(flaggedHour).length,
        tallies: cellHours.length,
      });
    }
    // For each flagged big hex-hour: does any small hex under it still flag?
    const small = new Map(); // "big|hour" -> Set of small ids
    for (const r of rows) {
      const key = `${latLngToCell(r.lat, r.lon, 4)}|${Math.floor(r.t / 3600)}`;
      let s = small.get(key);
      if (!s) small.set(key, (s = new Set()));
      s.add(latLngToCell(r.lat, r.lon, 5));
    }
    let flaggedBig = 0;
    let kept = 0;
    for (const [id, hours] of t[4])
      for (const [h, v] of hours) {
        if (!flaggedHour(v)) continue;
        flaggedBig += 1;
        if ([...small.get(`${id}|${h}`)].some((c) => flaggedHour(t[5].get(c).get(h)))) kept += 1;
      }
    // What the seven small hexes inside a purple big hex would look like.
    const look = { flagged: 0, normal: 0, thin: 0, empty: 0 };
    let dense = 0;
    for (const [id, hours] of t[4]) {
      const kids = cellToChildren(id, 5);
      if (kids.filter((k) => t[5].has(k) && dayOf(t[5].get(k)).aircraft >= 10).length >= 4) dense += 1;
      if (!dayOf(hours).flagged) continue;
      for (const k of kids) {
        const d = t[5].has(k) ? dayOf(t[5].get(k)) : null;
        look[!d ? 'empty' : d.flagged ? 'flagged' : d.aircraft < 5 ? 'thin' : 'normal'] += 1;
      }
    }
    cross.push({ day, aircraft: new Set(rows.map((r) => r.icao)).size, flaggedBig, kept, look, dense, big: t[4].size });
  }
  console.log(`\n== ${boxName} box, poll every ${STEP} s; hexes in box: res4 ${all[4].length}, res5 ${all[5].length}`);
  for (const res of [4, 5]) {
    const avg = Object.fromEntries(Object.keys(out[res][0]).map((k) => [k, Math.round(mean(out[res].map((d) => d[k])) * 10) / 10]));
    console.log(`res${res} average of ${DAYS.length} days:`, JSON.stringify(avg));
  }
  console.table(cross.map(({ look, ...c }, i) => ({ ...c, ...look, flag4: out[4][i].flagged, flag5: out[5][i].flagged, drawn4: out[4][i].drawn, drawn5: out[5][i].drawn })));
  const sum = (f) => cross.reduce((s, c) => s + f(c), 0);
  console.log(
    `flagged big hex-hours still flagged by a small hex: ${sum((c) => c.kept)}/${sum((c) => c.flaggedBig)} (${pct(sum((c) => c.kept), sum((c) => c.flaggedBig))}%)`,
  );
  const n = sum((c) => c.look.flagged + c.look.normal + c.look.thin + c.look.empty);
  for (const k of ['flagged', 'normal', 'thin', 'empty'])
    console.log(`small hexes inside a purple big hex, ${k}: ${pct(sum((c) => c.look[k]), n)}%`);
  console.log(`big hexes dense enough to split (4+ of 7 children with 10+ aircraft/24h): ${pct(sum((c) => c.dense), sum((c) => c.big))}%`);
}
