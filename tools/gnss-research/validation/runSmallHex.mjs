// Re-measure the validation on the map's current small-hex method (issue 58).
//
//   node runSmallHex.mjs day <storePath> <region> <day> <outDir> [level]
//     one region-day; writes <outDir>/<level>/<region>-<day>.json
//   node runSmallHex.mjs summary <outDir> [level]
//     reads those files, prints the tables as markdown
//
// One region-day per call keeps memory low and lets a crash cost one day.
// The day sets are pinned to the 13 days of the 2026-11-22 report, so the
// comparison with the old numbers changes the method only.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { REGION_BBOX } from '../../../src/config/region.js';
import { openStore } from '../lib/store.mjs';
import { ANDOYA_BBOX, CONTROL_BBOX } from '../regions.mjs';
import { LEVEL_DEFINITIONS } from './levels.mjs';
import { smallHexDay, tallyHexDay } from './smallHexDay.mjs';
import { newcombeDifference, wilsonInterval } from './stats.mjs';

const BBOX = { israel: REGION_BBOX, control: CONTROL_BBOX, andoya: ANDOYA_BBOX };

/** The days of the 2026-11-22 report (docs/VALIDATION.md, previous method). */
export const PINNED = Object.freeze({
  events: [
    { id: 'tlv-2023-10-16', label: 'Tel Aviv FIR spoofing reports, 16 Oct 2023', days: ['2023-10-16'] },
    { id: 'tlv-2023-10-25', label: 'Tel Aviv FIR navigation loss, 25 Oct 2023', days: ['2023-10-25'] },
  ],
  ordinary: [
    '2023-09-13', '2023-09-14', '2023-09-15', '2023-09-18', '2023-09-19', '2023-09-20',
    '2023-09-21', '2023-09-22', '2023-09-25', '2023-09-26', '2023-09-27',
  ],
  jammertest: {
    test: ['2023-09-18', '2023-09-19', '2023-09-20', '2023-09-21', '2023-09-22'],
    baseline: ['2023-09-13', '2023-09-14', '2023-09-15'],
    post: ['2023-09-25', '2023-09-26', '2023-09-27'],
  },
  /** Kp of 5 or more (docs/VALIDATION.md, space weather). */
  disturbed: ['2023-09-18', '2023-09-19', '2023-09-25', '2023-09-26'],
  /** All 13 days: the control region's days. */
  all: [
    '2023-09-13', '2023-09-14', '2023-09-15', '2023-09-18', '2023-09-19', '2023-09-20',
    '2023-09-21', '2023-09-22', '2023-09-25', '2023-09-26', '2023-09-27',
    '2023-10-16', '2023-10-25',
  ],
});

/** Every region-day the summary needs. */
export function jobs() {
  return [
    ...PINNED.all.map((day) => ['israel', day]),
    ...PINNED.all.map((day) => ['andoya', day]),
    ...PINNED.all.map((day) => ['control', day]),
  ];
}

function runDay(storePath, region, day, outDir, levelName) {
  const def = LEVEL_DEFINITIONS[levelName];
  if (!def) throw new Error(`unknown level definition ${levelName}`);
  const store = openStore(storePath, { readOnly: true });
  let rows;
  try {
    rows = store.reportRows(day, region);
  } finally {
    store.close();
  }
  const started = Date.now();
  const result = tallyHexDay(smallHexDay(rows, { day, bbox: BBOX[region], tier: def.tier }));
  const out = { region, day, level: def.id, rows: rows.length, ...result };
  const dir = path.join(outDir, levelName);
  mkdirSync(dir, { recursive: true });
  writeFileSync(path.join(dir, `${region}-${day}.json`), `${JSON.stringify(out)}\n`);
  console.log(`${region} ${day}: ${rows.length} rows, ${result.tested} hexes tested, flagged ${result.flagged.slice(1).join('/')} in ${((Date.now() - started) / 1000).toFixed(0)} s`);
}

const pct = (r) => `${(100 * r.p).toFixed(1)}%`;
const ci = (r) => `95% CI ${(100 * r.low).toFixed(1)}% to ${(100 * r.high).toFixed(1)}%`;
const pts = (d) =>
  `${d.diff >= 0 ? '+' : ''}${(100 * d.diff).toFixed(1)} points (95% CI ${(100 * d.low).toFixed(1)} to ${(100 * d.high).toFixed(1)})`;

/** Sum of tested and flagged (at tier cut k, any read or hour end) over days. */
function sum(results, region, days, k, key = 'flagged') {
  let tested = 0;
  let flagged = 0;
  const missing = [];
  for (const day of days) {
    const r = results.get(`${region}-${day}`);
    if (!r) {
      missing.push(day);
      continue;
    }
    tested += r.tested;
    flagged += r[key][k];
  }
  return { tested, flagged, missing, ...wilsonInterval(flagged, tested) };
}

function summary(outDir, levelName) {
  const dir = path.join(outDir, levelName);
  const results = new Map();
  for (const [region, day] of jobs()) {
    const file = path.join(dir, `${region}-${day}.json`);
    if (existsSync(file)) results.set(`${region}-${day}`, JSON.parse(readFileSync(file, 'utf8')));
  }
  const lines = [];
  const say = (s = '') => lines.push(s);
  const anyLevel = [...results.values()][0]?.level ?? levelName;
  say(`Level definition: \`${anyLevel}\` (${LEVEL_DEFINITIONS[levelName].describe}).`);
  say();
  const cut = ['', 'any tier (solid violet)', 'medium or high', 'high only'];
  for (const key of ['flagged', 'flaggedAtHourEnd']) {
    say(`### Hex-days flagged ${key === 'flagged' ? 'at any read of the day' : 'at an hour end'}`);
    say();
    say('| Set | Cut | Flagged of tested | Rate |');
    say('|---|---|---|---|');
    for (let k = 1; k <= 3; k += 1) {
      for (const e of PINNED.events) {
        const r = sum(results, 'israel', e.days, k, key);
        say(`| ${e.label} | ${cut[k]} | ${r.flagged} of ${r.tested} | ${pct(r)} (${ci(r)}) |`);
      }
      const eventDays = PINNED.events.flatMap((e) => e.days);
      const rec = sum(results, 'israel', eventDays, k, key);
      const ord = sum(results, 'israel', PINNED.ordinary, k, key);
      const con = sum(results, 'control', PINNED.all, k, key);
      say(`| **Events pooled (recall)** | ${cut[k]} | ${rec.flagged} of ${rec.tested} | ${pct(rec)} (${ci(rec)}) |`);
      say(`| Israel, 11 ordinary days | ${cut[k]} | ${ord.flagged} of ${ord.tested} | ${pct(ord)} (${ci(ord)}) |`);
      say(`| Control region, 13 days | ${cut[k]} | ${con.flagged} of ${con.tested} | ${pct(con)} (${ci(con)}) |`);
      say(`| Events minus ordinary days | ${cut[k]} | | ${pts(newcombeDifference(rec.flagged, rec.tested, ord.flagged, ord.tested))} |`);
      const prec = wilsonInterval(rec.flagged, rec.flagged + con.flagged);
      say(`| Precision in this sample (event flags of event plus control flags) | ${cut[k]} | ${rec.flagged} of ${rec.flagged + con.flagged} | ${pct(prec)} (${ci(prec)}) |`);
      for (const [name, days] of Object.entries(PINNED.jammertest)) {
        const r = sum(results, 'andoya', days, k, key);
        say(`| Jammertest ${name} days | ${cut[k]} | ${r.flagged} of ${r.tested} | ${r.tested ? `${pct(r)} (${ci(r)})` : 'no data'} |`);
      }
      const t = sum(results, 'andoya', PINNED.jammertest.test, k, key);
      const b = sum(results, 'andoya', PINNED.jammertest.baseline, k, key);
      say(`| Jammertest test minus baseline | ${cut[k]} | | ${pts(newcombeDifference(t.flagged, t.tested, b.flagged, b.tested))} |`);
    }
    say();
  }
  // Sensitivity: disturbed days left out (any read).
  const calm = (days) => days.filter((d) => !PINNED.disturbed.includes(d));
  say('### Sensitivity: disturbed days (Kp 5 or more) left out, any read');
  say();
  for (const k of [1, 2]) {
    const ordCalm = sum(results, 'israel', calm(PINNED.ordinary), k);
    const conCalm = sum(results, 'control', calm(PINNED.all), k);
    say(`- ${cut[k]}: Israel ordinary days ${ordCalm.flagged} of ${ordCalm.tested}, ${pct(ordCalm)} (${ci(ordCalm)}); control ${conCalm.flagged} of ${conCalm.tested}, ${pct(conCalm)} (${ci(conCalm)}).`);
  }
  say('- Recall is unchanged: neither documented day is disturbed.');
  say();
  // Hex-hours: share of drawn hexes flagged at hour ends.
  say('### Hex-hours (share of drawn hexes flagged at the end of each hour, any tier)');
  say();
  const hh = (region, days) => {
    let drawn = 0;
    let flagged = 0;
    for (const d of days) {
      const r = results.get(`${region}-${d}`);
      if (!r) continue;
      drawn += r.hexHours.drawn;
      flagged += r.hexHours.flagged[1];
    }
    return `${flagged} of ${drawn} (${drawn ? ((100 * flagged) / drawn).toFixed(1) : '0'}%)`;
  };
  say(`- Documented event days: ${hh('israel', PINNED.events.flatMap((e) => e.days))}.`);
  say(`- Israel, ordinary days: ${hh('israel', PINNED.ordinary)}.`);
  say(`- Control region: ${hh('control', PINNED.all)}.`);
  say();
  say('### Per day');
  say();
  say('| Region | Day | Rows | Hexes tested | Any tier | Medium+ | High |');
  say('|---|---|---|---|---|---|---|');
  for (const [region, day] of jobs()) {
    const r = results.get(`${region}-${day}`);
    if (!r) {
      say(`| ${region} | ${day} | missing | | | | |`);
      continue;
    }
    say(`| ${region} | ${day} | ${r.rows} | ${r.tested} | ${r.flagged[1]} | ${r.flagged[2]} | ${r.flagged[3]} |`);
  }
  return lines.join('\n');
}

function main() {
  const [mode, ...args] = process.argv.slice(2);
  if (mode === 'day' && args.length >= 4) {
    runDay(args[0], args[1], args[2], args[3], args[4] ?? 'main');
    return 0;
  }
  if (mode === 'summary' && args.length >= 1) {
    console.log(summary(args[0], args[1] ?? 'main'));
    return 0;
  }
  if (mode === 'jobs') {
    for (const [region, day] of jobs()) console.log(`${region} ${day}`);
    return 0;
  }
  console.error('Usage: node runSmallHex.mjs day <store> <region> <day> <outDir> [level] | summary <outDir> [level] | jobs');
  return 2;
}

const invoked = process.argv[1] ? pathToFileURL(path.resolve(process.argv[1])).href : '';
if (import.meta.url === invoked) process.exit(main());
