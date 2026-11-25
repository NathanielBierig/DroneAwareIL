// Measure candidate jamming-like and spoofing-like indicators per day and per
// research region from the history store. READ-ONLY on the store.
//
//   node tools/gnss-research/classification/measure.mjs [outFile]
//
// Output (default C:/dev/data/gnss-classification-2026-11-25.json) holds, per
// day and region: accuracy shares, NIC 0 and NACp 0 shares, MLAT share, jump
// counts, where jumps land, identical positions shared by several aircraft,
// and the aircraft groups. For Israel it also keeps per-cell aircraft counts
// so the "unusual for this area" test can run (see evaluateV2.mjs).
// These are interference INDICATORS. Nothing here proves jamming or spoofing.
import { writeFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import {
  aircraftGroups,
  jumpAttractors,
  sharedPositions,
} from '../lib/indicators.mjs';

const STORE = process.env.GNSS_STORE ?? 'C:/dev/data/gnss-store.sqlite';
const OUT = process.argv[2] ?? 'C:/dev/data/gnss-classification-2026-11-25.json';
const REGIONS = ['israel', 'control'];

const db = new DatabaseSync(STORE, { readOnly: true });
const days = db
  .prepare('select distinct day from obs order by day')
  .all()
  .map((r) => r.day);

const obsStmt = db.prepare(
  'select icao,t,lat,lon,altFt,type,nic,nacp,degraded,cell from obs where day=? and region=?',
);
const jumpStmt = db.prepare(
  'select icao,t,dt,km,speed,fromLat,fromLon,toLat,toLon,gs from jumps where day=? and region=?',
);
const pairStmt = db.prepare('select pairs,aircraft from pairstats where day=? and region=?');

const share = (k, n) => (n ? +(k / n).toFixed(5) : null);

const result = { generated: new Date().toISOString(), store: 'gnss-store.sqlite', days: {} };

for (const day of days) {
  result.days[day] = {};
  for (const region of REGIONS) {
    const obs = obsStmt.all(day, region);
    if (!obs.length) continue;
    const jumps = jumpStmt.all(day, region);
    const pair = pairStmt.get(day, region) ?? { pairs: 0, aircraft: 0 };

    const aircraft = new Set();
    const lowAcc = new Set();
    const nic0 = new Set();
    let reports = 0;
    let degradedReports = 0;
    let nic0Reports = 0;
    let nacp0Reports = 0;
    let mlatReports = 0;
    const byAircraft = new Map();
    const cells = new Map();
    for (const o of obs) {
      reports++;
      aircraft.add(o.icao);
      if (o.degraded) {
        degradedReports++;
        lowAcc.add(o.icao);
      }
      if (o.nic === 0) {
        nic0Reports++;
        nic0.add(o.icao);
      }
      if (o.nacp === 0) nacp0Reports++;
      if (o.type === 'mlat') mlatReports++;
      let list = byAircraft.get(o.icao);
      if (!list) byAircraft.set(o.icao, (list = []));
      list.push(o);
      if (region === 'israel') {
        let c = cells.get(o.cell);
        if (!c) cells.set(o.cell, (c = { total: new Set(), bad: new Set() }));
        c.total.add(o.icao);
        if (o.degraded) c.bad.add(o.icao);
      }
    }

    // Did the aircraft claim good accuracy at the moment it jumped?
    const jumpAny = new Set();
    const jumpGood = new Set();
    let matched = 0;
    for (const j of jumps) {
      jumpAny.add(j.icao);
      const list = byAircraft.get(j.icao);
      if (!list) continue;
      // The nearest report within 60 s of the jump decides "claimed good accuracy".
      let best = null;
      for (const o of list) {
        const d = Math.abs(o.t - j.t);
        if (d <= 60 && (best === null || d < best.d)) best = { d, o };
      }
      if (!best) continue;
      matched++;
      if (!best.o.degraded) jumpGood.add(j.icao);
    }

    const shared = sharedPositions(obs);
    const attractors = jumpAttractors(jumps);
    const groups = aircraftGroups(aircraft, lowAcc, jumpAny, jumpGood);
    const speeds = jumps.map((j) => j.speed).sort((a, b) => a - b);

    result.days[day][region] = {
      reports,
      aircraft: aircraft.size,
      reportsLowAccuracyShare: share(degradedReports, reports),
      aircraftLowAccuracyShare: share(lowAcc.size, aircraft.size),
      nic0ReportShare: share(nic0Reports, reports),
      nacp0ReportShare: share(nacp0Reports, reports),
      mlatReportShare: share(mlatReports, reports),
      pairs: pair.pairs,
      jumps: jumps.length,
      jumpAircraft: jumpAny.size,
      jumpRatePerMillionPairs: pair.pairs ? +((1e6 * jumps.length) / pair.pairs).toFixed(1) : null,
      jumpsMatchedToObs: matched,
      jumpAircraftGoodAccuracy: jumpGood.size,
      jumpMedianSpeedMs: speeds.length ? Math.round(speeds[speeds.length >> 1]) : null,
      attractors,
      sharedPositions: shared,
      groups,
      cells:
        region === 'israel'
          ? Object.fromEntries(
              [...cells].map(([id, c]) => [id, [c.total.size, c.bad.size]]),
            )
          : undefined,
    };
  }
  process.stderr.write(`done ${day}\n`);
}

writeFileSync(OUT, JSON.stringify(result));
console.log(`wrote ${OUT}`);
