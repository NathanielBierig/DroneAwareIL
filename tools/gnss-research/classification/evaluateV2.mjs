// Test of the "unusual for this area" look (v2) against the plain level (v1),
// using the per-cell aircraft counts that measure.mjs wrote for Israel.
//
//   node tools/gnss-research/classification/evaluateV2.mjs [measureJson]
//
// Cell-day = one H3 res-4 cell on one UTC day with at least 10 aircraft.
// v1: percent bad (one aircraft discounted) at or above 10.
// v2: percent at least `excess` points above that cell's own median on the
//     reference days. The reference days are the September 2023 days, and a
//     reference day is judged against the OTHER reference days only
//     (leave-one-day-out), so its own value never sets its baseline.
// Positives are the two documented event days (events.json). Everything else
// is a rate, not a precision against ground truth: no day is clean.
import { readFileSync } from 'node:fs';
import { cellPercent, unusualVsBaseline, wilson } from '../lib/indicators.mjs';

const FILE = process.argv[2] ?? 'C:/dev/data/gnss-classification-2026-11-25.json';
const data = JSON.parse(readFileSync(FILE, 'utf8'));

const REFERENCE = [
  '2023-09-13', '2023-09-14', '2023-09-15', '2023-09-20',
  '2023-09-21', '2023-09-22', '2023-09-27',
]; // the four Kp-disturbed days (Kp >= 5) are kept out of the reference set
const DISTURBED = ['2023-09-18', '2023-09-19', '2023-09-25', '2023-09-26'];
const DOCUMENTED = ['2023-10-16', '2023-10-25'];
const CONTEXT = ['2024-04-04', '2024-04-13', '2024-04-14', '2025-06-13', '2026-11-20'];

const pct = (day) => {
  const cells = data.days[day]?.israel?.cells ?? {};
  const out = new Map();
  for (const [id, [total, bad]] of Object.entries(cells)) {
    out.set(id, cellPercent(total, bad));
  }
  return out;
};
const table = new Map(Object.keys(data.days).map((d) => [d, pct(d)]));

function refFor(cell, exclude) {
  const vals = [];
  for (const d of REFERENCE) {
    if (d === exclude) continue;
    const v = table.get(d)?.get(cell);
    if (v != null) vals.push(v);
  }
  return vals;
}

function score(day, excess) {
  let tested = 0;
  let v1 = 0;
  let v2 = 0;
  let noBase = 0;
  for (const [cell, p] of table.get(day) ?? []) {
    if (p == null) continue;
    tested++;
    if (p >= 10) v1++;
    const u = unusualVsBaseline(p, refFor(cell, day), { excess, minRefDays: 3 });
    if (u === 'unusual') v2++;
    if (u === 'no-baseline') noBase++;
  }
  return { tested, v1, v2, noBase };
}

const lines = [];
for (const excess of [10, 15, 20, 30]) {
  const rows = {};
  let docK = 0;
  let docN = 0;
  let doc1K = 0;
  for (const d of DOCUMENTED) {
    const s = score(d, excess);
    rows[d] = s;
    docK += s.v2;
    docN += s.tested;
    doc1K += s.v1;
  }
  let refK = 0;
  let refN = 0;
  let ref1K = 0;
  for (const d of REFERENCE) {
    const s = score(d, excess);
    rows[d] = s;
    refK += s.v2;
    refN += s.tested;
    ref1K += s.v1;
  }
  for (const d of [...DISTURBED, ...CONTEXT]) rows[d] = score(d, excess);
  const w = (k, n) => {
    const x = wilson(k, n);
    return `${(100 * x.p).toFixed(1)}% (${(100 * x.lo).toFixed(1)} to ${(100 * x.hi).toFixed(1)}), ${k}/${n}`;
  };
  lines.push({
    excess,
    v2: {
      documentedFlagged: w(docK, docN),
      referenceLeaveOneOutFlagged: w(refK, refN),
    },
    v1: {
      documentedFlagged: w(doc1K, docN),
      referenceFlagged: w(ref1K, refN),
    },
    perDay: rows,
  });
}
console.log(JSON.stringify(lines, null, 1));
