// Download one adsb.lol daily archive, extract it, ingest it into the store,
// then delete the big files. Resumable: a day already in the store is skipped.
// Usage: node tools/gnss-research/fetch-day.mjs <storePath> <workDir> <YYYY-MM-DD>...
// Uses the `gh` and `tar` commands. Raw data stays outside the repo (workDir).
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, rmSync, statSync } from 'node:fs';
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

/** Size in bytes of the release asset, from the GitHub API. */
function expectedSize({ repo, tag, asset }) {
  const out = execFileSync(
    'gh',
    ['api', `repos/${repo}/releases/tags/${tag}`, '--jq', `.assets[] | select(.name == "${asset}") | .size`],
    { encoding: 'utf8' },
  );
  return Number(out.trim());
}

/**
 * Fetch, extract and ingest one day, then delete the big files. A complete tar
 * already on disk is reused, and the tar is kept if extraction or ingest
 * fails, so a failure never costs a second download.
 *
 * `tar` runs inside the day folder with relative paths: GNU tar reads a
 * "C:" in a path as a remote host name.
 */
export function fetchDay({ day, workDir, store, force = false }) {
  if (!force && store.count(day) > 0) {
    log({ day, step: 'skip', reason: 'already in store' });
    return { skipped: true };
  }
  const release = releaseFor(day);
  const { repo, tag, asset } = release;
  const dayDir = path.join(workDir, day);
  const tarPath = path.join(dayDir, asset);
  mkdirSync(dayDir, { recursive: true });
  const size = expectedSize(release);
  if (existsSync(tarPath) && statSync(tarPath).size === size) {
    log({ day, step: 'download', reused: true });
  } else {
    log({ day, step: 'download', tag });
    execFileSync('gh', ['release', 'download', tag, '--repo', repo, '--pattern', '*.tar', '--dir', dayDir, '--clobber'], { stdio: 'inherit' });
    if (!existsSync(tarPath) || statSync(tarPath).size !== size)
      throw new Error(`Download of ${asset} is incomplete`);
  }
  rmSync(path.join(dayDir, 'x'), { recursive: true, force: true });
  mkdirSync(path.join(dayDir, 'x'), { recursive: true });
  log({ day, step: 'extract' });
  execFileSync('tar', ['-xf', asset, '-C', 'x'], { cwd: dayDir, stdio: 'inherit' });
  log({ day, step: 'ingest' });
  const result = ingestDay({ day, tracesDir: path.join(dayDir, 'x', 'traces'), store });
  log({ day, step: 'done', ...result });
  rmSync(dayDir, { recursive: true, force: true });
  return result;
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
