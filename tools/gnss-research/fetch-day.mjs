// Download one adsb.lol daily archive, extract it, ingest it into the store,
// then delete the big files. Resumable: a day already in the store is skipped.
// Usage: node tools/gnss-research/fetch-day.mjs <storePath> <workDir> <YYYY-MM-DD>...
// Uses the `gh` and `tar` commands. Raw data stays outside the repo (workDir).
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, rmSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { dayStartEpoch, ingestDay } from './ingest-day.mjs';
import { openStore } from './lib/store.mjs';

/**
 * Where a day lives on GitHub. Uses the `prod-0` tar, as the 2023-10-16 test
 * did; some days also have `prod-1`, which is not used (see docs/DECISIONS.md).
 */
export function releaseFor(day) {
  dayStartEpoch(day); // validates
  const [year, month, date] = day.split('-');
  const tag = `v${year}.${month}.${date}-planes-readsb-prod-0`;
  return {
    repo: `adsblol/globe_history_${year}`,
    tag,
    asset: `${tag}.tar`,
  };
}

const log = (event) => console.log(JSON.stringify({ at: new Date().toISOString(), ...event }));

/** Fetch, extract, ingest and clean up one day. */
export function fetchDay({ day, workDir, store, force = false }) {
  if (!force && store.count(day) > 0) {
    log({ day, step: 'skip', reason: 'already in store' });
    return { skipped: true };
  }
  const { repo, tag, asset } = releaseFor(day);
  const dayDir = path.join(workDir, day);
  const tarPath = path.join(dayDir, asset);
  const outDir = path.join(dayDir, 'x');
  mkdirSync(outDir, { recursive: true });
  try {
    log({ day, step: 'download', tag });
    execFileSync('gh', ['release', 'download', tag, '--repo', repo, '--pattern', '*.tar', '--dir', dayDir, '--clobber'], { stdio: 'inherit' });
    if (!existsSync(tarPath)) throw new Error(`Download did not produce ${asset}`);
    log({ day, step: 'extract' });
    execFileSync('tar', ['-xf', tarPath, '-C', outDir], { stdio: 'inherit' });
    log({ day, step: 'ingest' });
    const result = ingestDay({ day, tracesDir: path.join(outDir, 'traces'), store });
    log({ day, step: 'done', ...result });
    return result;
  } finally {
    rmSync(dayDir, { recursive: true, force: true });
  }
}

function main() {
  const [storePath, workDir, ...days] = process.argv.slice(2);
  if (!storePath || !workDir || days.length === 0) {
    console.error('Usage: node fetch-day.mjs <storePath> <workDir> <YYYY-MM-DD>...');
    return 2;
  }
  const store = openStore(storePath);
  let failed = 0;
  for (const day of days) {
    try {
      fetchDay({ day, workDir, store });
    } catch (error) {
      failed += 1;
      log({ day, step: 'failed', error: String(error.message).slice(0, 300) });
    }
  }
  store.close();
  return failed ? 1 : 0;
}

const invoked = process.argv[1] ? pathToFileURL(path.resolve(process.argv[1])).href : '';
if (import.meta.url === invoked) process.exit(main());
