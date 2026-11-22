// Run the validation against a store and write the one-page write-up.
// Usage: node tools/gnss-research/validation/run.mjs <storePath> [outFile]
import { writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { openStore } from '../lib/store.mjs';
import { loadEvents } from './events.mjs';
import { evaluate } from './evaluate.mjs';
import { renderReport } from './report.mjs';

const EVENTS_PATH = path.join(
  path.dirname(fileURLToPath(import.meta.url)),
  'events.json',
);

/** Evaluate a store against the committed events; returns the markdown. */
export function runValidation({ storePath, eventsPath = EVENTS_PATH, generated }) {
  const table = loadEvents(eventsPath);
  const store = openStore(storePath);
  try {
    return renderReport(evaluate({ store, table }), table, { generated });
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
