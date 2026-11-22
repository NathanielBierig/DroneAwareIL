// Run the validation against a store and write the one-page write-up.
// Usage: node tools/gnss-research/validation/run.mjs <storePath> [outFile]
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { openStore } from '../lib/store.mjs';
import { loadEvents } from './events.mjs';
import { evaluate } from './evaluate.mjs';
import { analyzeJumps } from './jumpAnalysis.mjs';
import { renderReport } from './report.mjs';
import { dailyMaxKp, disturbedDays, parseKpJson } from './spaceweather.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const EVENTS_PATH = path.join(HERE, 'events.json');
const KP_PATH = path.join(HERE, '..', 'data', 'kp-2023-09-10.json');

/** Every day the analysis uses: event days plus whatever the store holds. */
function analysisDays(table, store) {
  const days = new Set(store.days());
  for (const e of table.events)
    for (const d of [
      ...(e.days ?? []),
      ...(e.testDays ?? []),
      ...(e.baselineDays ?? []),
      ...(e.postDays ?? []),
    ])
      days.add(d);
  return [...days].sort();
}

/**
 * Evaluate a store against the committed events; returns the markdown. When a
 * Kp file exists, the report adds a space-weather table and a run that
 * excludes disturbed days (Kp of 5 or more).
 */
export function runValidation({
  storePath,
  eventsPath = EVENTS_PATH,
  kpPath = KP_PATH,
  generated,
}) {
  const table = loadEvents(eventsPath);
  const store = openStore(storePath, { readOnly: true });
  try {
    const result = evaluate({ store, table });
    let spaceWeather;
    if (existsSync(kpPath)) {
      const maxByDay = dailyMaxKp(
        parseKpJson(JSON.parse(readFileSync(kpPath, 'utf8'))),
      );
      const days = analysisDays(table, store);
      const disturbed = disturbedDays(maxByDay).filter((d) => days.includes(d));
      spaceWeather = {
        days,
        maxByDay,
        disturbed,
        sensitivity: evaluate({ store, table, excludeDays: disturbed }),
      };
    }
    const jumps = analyzeJumps({ store, table });
    return renderReport(result, table, { generated, spaceWeather, jumps });
  } finally {
    store.close();
  }
}

function main() {
  const [storePath, outFile] = process.argv.slice(2);
  if (!storePath) {
    console.error('Usage: node run.mjs <storePath> [outFile]');
    return 2;
  }
  const md = runValidation({
    storePath,
    generated: new Date().toISOString().slice(0, 10),
  });
  if (outFile) writeFileSync(outFile, md);
  else console.log(md);
  return 0;
}

const invoked = process.argv[1]
  ? pathToFileURL(path.resolve(process.argv[1])).href
  : '';
if (import.meta.url === invoked) process.exit(main());
