// Write the GNSS replay packs into src/data/gnss-replay/ from the history store.
// Usage: node tools/gnss-research/make-replay-pack.mjs [storePath]
// The store (about 1 GB) lives outside the repo (C:/dev/data) and is opened
// READ-ONLY. Only aggregated counts per hour and H3 cell are written: no aircraft
// identifiers (see lib/replayPack.mjs and the design in
// docs/superpowers/specs/2026-11-25-gnss-replay-design.md).
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { openStore } from './lib/store.mjs';
import { buildReplayPack } from './lib/replayPack.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const storePath = process.argv[2] ?? 'C:/dev/data/gnss-store.sqlite';
const outDir = path.join(root, 'src', 'data', 'gnss-replay');
const REGION = 'israel';

// Labels say only what a source supports. `kind` is how the page frames the day:
// "report" = a dated crew report exists for the Tel Aviv FIR (FIR-level, not a
// measurement of any one spot); "comparison" = no documented event in our set.
const OPSGROUP = {
  name: 'OPSGROUP GPS spoofing update, 8 Nov 2023',
  url: 'https://ops.group/blog/gps-spoofing-update-08nov2023/',
};
const DAYS = [
  {
    day: '2025-06-13',
    label: '13 Jun 2025',
    reason: 'no event on record',
    kind: 'comparison',
    note: 'No documented event for this day in our validation set. It is shown as a day with many indicators and no explanation from us.',
  },
  {
    day: '2023-10-16',
    label: '16 Oct 2023',
    reason: 'spoofing reported',
    kind: 'report',
    note: 'A dated crew report of GPS spoofing near Tel Aviv exists for this day. It is a FIR-level report, not a measurement of any one spot.',
    source: OPSGROUP,
  },
  {
    day: '2023-09-18',
    label: '18 Sep 2023',
    reason: 'no event on record',
    kind: 'comparison',
    note: 'An older comparison day with no documented Israel event in our set. It still shows violet: the indicator is raised in this region on quiet days too.',
  },
  {
    day: '2026-11-20',
    label: '20 Nov 2026',
    reason: 'no event on record',
    kind: 'comparison',
    note: 'A recent comparison day with no documented event in our set.',
  },
];

const store = openStore(storePath, { readOnly: true });
mkdirSync(outDir, { recursive: true });
const index = {
  format: 'gnss-replay-index/1',
  region: REGION,
  note: 'Replay packs for the GNSS layer: history, not live. Aggregated counts only. See each pack for source, licence and limits.',
  days: [],
};
for (const spec of DAYS) {
  const rows = store.reportRows(spec.day, REGION);
  if (!rows.length) throw new Error(`No ${REGION} rows for ${spec.day} in ${storePath}`);
  const pack = buildReplayPack(rows, { day: spec.day, region: REGION });
  const file = `${spec.day}.json`;
  writeFileSync(path.join(outDir, file), `${JSON.stringify(pack)}\n`);
  const cellHours = Object.values(pack.hours).reduce((n, cells) => n + cells.length, 0);
  console.log(`${spec.day}: ${rows.length} rows -> ${cellHours} cell-hours, ${(JSON.stringify(pack).length / 1024).toFixed(0)} KB`);
  index.days.push({
    day: spec.day,
    label: spec.label,
    reason: spec.reason,
    kind: spec.kind,
    note: spec.note,
    ...(spec.source ? { source: spec.source } : {}),
    file,
  });
}
writeFileSync(path.join(outDir, 'index.json'), `${JSON.stringify(index, null, 2)}\n`);
console.log(`Wrote ${index.days.length} packs and index.json to ${path.relative(root, outDir)}`);
