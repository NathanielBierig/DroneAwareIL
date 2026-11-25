// Which day-level indicator separates the documented event days from the
// baseline days? Reads the file measure.mjs wrote. No store access.
//
//   node tools/gnss-research/classification/daySeparation.mjs [measureJson]
//
// Positives: the two documented Tel Aviv FIR days (events.json). Negatives:
// the eleven September 2023 Israel days. These are NOT clean days (Israel had
// interference then), so a "false positive" here means "also fires on an
// ordinary day", the same wording as docs/VALIDATION.md. Control = the Alps
// region on all 18 days, the false-positive floor.
// Two positives is a tiny sample: recall intervals are very wide and nothing
// here is a performance claim, only a measurement of separation.
import { readFileSync } from 'node:fs';
import { wilson } from '../lib/indicators.mjs';

const data = JSON.parse(
  readFileSync(process.argv[2] ?? 'C:/dev/data/gnss-classification-2026-11-25.json', 'utf8'),
);
const POS = ['2023-10-16', '2023-10-25'];
const NEG = Object.keys(data.days).filter((d) => d.startsWith('2023-09'));
const CONTEXT = ['2024-04-04', '2024-04-13', '2024-04-14', '2025-06-13', '2026-11-20'];
const ALL = Object.keys(data.days);

const get = (day, region, f) => {
  const r = data.days[day]?.[region];
  return r ? f(r) : null;
};

const indicators = {
  'aircraft with low accuracy (share)': (r) => r.aircraftLowAccuracyShare,
  'reports with low accuracy (share)': (r) => r.reportsLowAccuracyShare,
  'reports with NIC 0 (share)': (r) => r.nic0ReportShare,
  'jumps per million pairs': (r) => r.jumpRatePerMillionPairs,
  'aircraft landing in a jump attractor': (r) => r.attractors.attractorAircraft,
  'largest jump attractor (aircraft)': (r) => r.attractors.maxAircraft,
  'largest shared fixed point (aircraft)': (r) => r.sharedPositions.maxAircraft,
};

const fmt = (x) => (x == null ? 'n/a' : Number.isInteger(x) ? String(x) : x.toFixed(3));
const out = [];
for (const [name, f] of Object.entries(indicators)) {
  const pos = POS.map((d) => get(d, 'israel', f));
  const neg = NEG.map((d) => get(d, 'israel', f)).filter((x) => x != null);
  const ctl = ALL.map((d) => get(d, 'control', f)).filter((x) => x != null);
  const ctx = Object.fromEntries(CONTEXT.map((d) => [d, get(d, 'israel', f)]));
  const negMax = Math.max(...neg);
  out.push({
    indicator: name,
    documented: pos.map(fmt),
    septemberRange: `${fmt(Math.min(...neg))} to ${fmt(negMax)}`,
    controlRange: `${fmt(Math.min(...ctl))} to ${fmt(Math.max(...ctl))}`,
    bothDocumentedAboveSeptemberMax: pos.every((p) => p > negMax),
    context: Object.fromEntries(Object.entries(ctx).map(([d, v]) => [d, fmt(v)])),
  });
}
console.log(JSON.stringify(out, null, 1));

// Day-level rule for the two position-based indicators: five or more aircraft
// at one landing bin or at one fixed point.
const rule = (r) =>
  r.attractors.maxAircraft >= 5 || r.sharedPositions.maxAircraft >= 5;
const count = (days, region) => {
  const hit = days.filter((d) => data.days[d]?.[region] && rule(data.days[d][region]));
  const n = days.filter((d) => data.days[d]?.[region]).length;
  return { hit, n, ci: wilson(hit.length, n) };
};
const show = (label, c) =>
  console.log(
    `${label}: ${c.hit.length}/${c.n}` +
      (c.n ? ` (${(100 * c.ci.p).toFixed(0)}%, 95% CI ${(100 * c.ci.lo).toFixed(0)} to ${(100 * c.ci.hi).toFixed(0)}%)` : '') +
      (c.hit.length ? ` days: ${c.hit.join(', ')}` : ''),
  );
console.log('\nPosition-based day rule (attractor or fixed point of at least 5 aircraft):');
show('documented event days, Israel', count(POS, 'israel'));
show('September baseline days, Israel', count(NEG, 'israel'));
show('context days, Israel (not documented in events.json)', count(CONTEXT, 'israel'));
show('control region, all days', count(ALL, 'control'));
