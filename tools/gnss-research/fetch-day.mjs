// Download one adsb.lol daily archive, extract it, ingest it into the store,
// then delete the big files. Resumable: a day already in the store is skipped.
// Usage: node tools/gnss-research/fetch-day.mjs <storePath> <workDir> <YYYY-MM-DD>...
// Uses the `gh` and `tar` commands. Raw data stays outside the repo (workDir).
import { execFileSync } from 'node:child_process';
import { closeSync, existsSync, mkdirSync, openSync, readSync, rmSync, statSync, writeSync } from 'node:fs';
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

/**
 * The files of a release that make up the day's tar: the tar itself (2023 and
 * 2024) or its split parts `.tar.aa`, `.tar.ab`, ... (2025 and later), in order.
 */
export function pickAssets(assets, asset) {
  const picked = assets
    .filter((a) => a.name === asset || (a.name.startsWith(`${asset}.`) && /^[a-z]{2}$/.test(a.name.slice(asset.length + 1))))
    .sort((a, b) => (a.name < b.name ? -1 : 1));
  if (picked.length === 0) throw new Error(`Release has no tar named ${asset}`);
  return picked;
}

/** Concatenate part files into one file, in chunks, so a 4 GB tar never sits in memory. */
export function joinParts(partPaths, outPath, chunkBytes = 8 * 1024 * 1024) {
  const out = openSync(outPath, 'w');
  try {
    const chunk = Buffer.alloc(chunkBytes);
    for (const part of partPaths) {
      const fd = openSync(part, 'r');
      try {
        let n;
        while ((n = readSync(fd, chunk, 0, chunkBytes, null)) > 0) writeSync(out, chunk, 0, n);
      } finally {
        closeSync(fd);
      }
    }
  } finally {
    closeSync(out);
  }
}

/** Names and sizes of the tar files of a release, from the GitHub API. */
function listAssets({ repo, tag, asset }) {
  const out = execFileSync(
    'gh',
    ['api', `repos/${repo}/releases/tags/${tag}`, '--jq', '[.assets[] | {name, size}]'],
    { encoding: 'utf8' },
  );
  return pickAssets(JSON.parse(out), asset);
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
  const parts = listAssets(release);
  const size = parts.reduce((sum, p) => sum + p.size, 0);
  if (existsSync(tarPath) && statSync(tarPath).size === size) {
    log({ day, step: 'download', reused: true });
  } else {
    log({ day, step: 'download', tag, parts: parts.length });
    for (const part of parts) {
      const partPath = path.join(dayDir, part.name);
      if (existsSync(partPath) && statSync(partPath).size === part.size) continue;
      execFileSync('gh', ['release', 'download', tag, '--repo', repo, '--pattern', part.name, '--dir', dayDir, '--clobber'], { stdio: 'inherit' });
      if (!existsSync(partPath) || statSync(partPath).size !== part.size)
        throw new Error(`Download of ${part.name} is incomplete`);
    }
    if (parts.length > 1 || parts[0].name !== asset) {
      log({ day, step: 'join' });
      joinParts(parts.map((p) => path.join(dayDir, p.name)), tarPath);
      for (const part of parts) if (part.name !== asset) rmSync(path.join(dayDir, part.name), { force: true });
    }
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
