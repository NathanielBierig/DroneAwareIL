// Print the go/no-go style table for one stored day.
// Usage: node tools/gnss-research/report-day.mjs <YYYY-MM-DD> <storePath>
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { LOW_SAMPLE_AIRCRAFT, openStore } from './lib/store.mjs';

/**
 * Count cells by sample size and flagged-percent band. Only cells with at
 * least LOW_SAMPLE_AIRCRAFT aircraft are tested; smaller ones are counted in
 * `cells` but never in a band, and never set `max`.
 */
export function summarizeCells(cells) {
  const tested = cells.filter((c) => c.total >= LOW_SAMPLE_AIRCRAFT);
  return {
    cells: cells.length,
    tested: tested.length,
    atLeast10: tested.filter((c) => c.percent >= 10).length,
    atLeast25: tested.filter((c) => c.percent >= 25).length,
    atLeast50: tested.filter((c) => c.percent >= 50).length,
    max: tested.reduce((m, c) => Math.max(m, c.percent), 0),
  };
}

function main() {
  const [day, storePath] = process.argv.slice(2);
  if (!day || !storePath) {
    console.error('Usage: node report-day.mjs <YYYY-MM-DD> <storePath>');
    return 2;
  }
  const store = openStore(storePath, { readOnly: true });
  for (const region of ['israel', 'control']) {
    const s = summarizeCells(store.cellDay(day, region));
    console.log(
      `${region}: cells=${s.cells} tested(>=${LOW_SAMPLE_AIRCRAFT} aircraft)=${s.tested} ` +
        `>=10%=${s.atLeast10} >=25%=${s.atLeast25} >=50%=${s.atLeast50} max=${s.max.toFixed(1)}%`,
    );
  }
  store.close();
  return 0;
}

const invoked = process.argv[1] ? pathToFileURL(path.resolve(process.argv[1])).href : '';
if (import.meta.url === invoked) process.exit(main());
