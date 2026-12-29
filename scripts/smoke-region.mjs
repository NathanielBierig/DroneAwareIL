// Boot smoke for the region fork: start the dev server on a spare port, check
// the page and the GNSS proxy route answer, then stop. Exit non-zero on any failure.
// Usage: node scripts/smoke-region.mjs [port]
import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const port = Number(process.argv[2] || 4199);
const base = `http://localhost:${port}`;
const READY_TIMEOUT_MS = 60_000;

/** Status codes the GNSS route may legitimately return (200, or a rate limit or cooldown). */
export const GNSS_OK_STATUSES = Object.freeze([200, 429, 503]);

/** Whether a probe result counts as passing. */
export function probePasses(name, status) {
  if (name === 'page' || name === 'briefing') return status === 200;
  if (name === 'gnss') return GNSS_OK_STATUSES.includes(status);
  // Mounted and answering. 502 or 429 mean upstream trouble, not a missing route.
  if (name === 'aviation' || name === 'taf' || name === 'wind')
    return [200, 429, 502].includes(status);
  return false;
}

async function main() {
  const vite = path.join(root, 'node_modules', 'vite', 'bin', 'vite.js');
  const child = spawn(process.execPath, [vite, '--port', String(port), '--strictPort'], {
    cwd: root,
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let log = '';
  child.stdout.on('data', (d) => (log += d));
  child.stderr.on('data', (d) => (log += d));
  const stop = () => child.kill();
  process.on('exit', stop);

  const ready = await new Promise((resolve) => {
    const timer = setTimeout(() => resolve(false), READY_TIMEOUT_MS);
    const poll = setInterval(() => {
      // Vite colours its output; strip ANSI codes before matching.
      const plain = log.replace(/\u001b\[[0-9;]*m/g, '');
      if (plain.includes(`localhost:${port}`)) {
        clearTimeout(timer);
        clearInterval(poll);
        resolve(true);
      }
    }, 250);
    child.on('exit', () => {
      clearTimeout(timer);
      clearInterval(poll);
      resolve(false);
    });
  });
  if (!ready) {
    console.error('[smoke] dev server did not become ready\n' + log.slice(-800));
    stop();
    return 1;
  }

  const probes = [
    ['page', `${base}/`],
    ['briefing', `${base}/briefing.html`],
    ['gnss', `${base}/api/gnss-integrity?lat=33&lon=35`],
    ['aviation', `${base}/api/aviation-weather/metar`],
    ['taf', `${base}/api/aviation-weather/taf`],
    ['wind', `${base}/api/open-meteo/wind`],
    ['rain', `${base}/api/open-meteo-rain?lat=32.1&lon=34.8`],
  ];
  let failed = 0;
  for (const [name, url] of probes) {
    try {
      const res = await fetch(url, { signal: AbortSignal.timeout(30_000) });
      const pass = probePasses(name, res.status);
      console.log(`[smoke] ${pass ? 'OK  ' : 'FAIL'} ${name} ${res.status}`);
      if (!pass) failed += 1;
    } catch (error) {
      console.log(`[smoke] FAIL ${name} ${error.message}`);
      failed += 1;
    }
  }
  stop();
  return failed ? 1 : 0;
}

const invoked = process.argv[1] ? pathToFileURL(path.resolve(process.argv[1])).href : '';
if (import.meta.url === invoked) main().then((code) => process.exit(code));
