// Fetch the Israel AIP section ENR 5.1 (prohibited, restricted and danger areas)
// from the English eAIP, for the edition the index lists as currently effective.
//
// Permission: the Civil Aviation Authority of Israel (AIS/AIM) allowed use of
// the published information on 2026-11-29, on the condition that the map says
// where the most up-to-date source is (docs/DECISIONS.md, docs/sources.md).
// The Mapa GISrael copying notice on the same site is an OPEN question there.
//
// One index request and one page request per run, with an identifying
// User-Agent. The raw HTML goes OUTSIDE the repo (C:/dev/data/aip/).
//
//   node tools/zones/fetch-aip-areas.mjs            fetch the current edition
//   node tools/zones/fetch-aip-areas.mjs --check    only say whether ours is the current edition
//
// --check compares the published edition with the one the repo ships (the
// effective date in src/data/zones/regional-zones.geojson). Exit codes:
//   0  the repo has the current edition
//   3  a newer edition is published than the one in the repo
//   1  the check itself failed (network, site blocking, page changed)
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { resolve4 } from 'node:dns/promises';
import { pathToFileURL } from 'node:url';

const BASE = 'https://e-aip.azurefd.net';
const OUT_DIR = process.env.AIP_DIR ?? 'C:/dev/data/aip';
const META_FILE = path.join(OUT_DIR, 'enr-5.1.meta.json');
const USER_AGENT = 'osint-drone-map-aip-fetch/1.0 (private project, one page per refresh)';
const ZONES_FILE = new URL('../../src/data/zones/regional-zones.geojson', import.meta.url);
export const NEWER_EDITION_EXIT = 3;
export const INDEX_URL = `${BASE}/`;

/**
 * The effective date of the AIP edition the repo ships, from the zone file's
 * top-level `source` ("..., effective 2026-11-26").
 * @param {string} geojsonText
 * @returns {string|null}
 */
export function repoEditionDate(geojsonText) {
  const source = JSON.parse(geojsonText)?.source ?? '';
  return /AIP Israel ENR 5\.1[^;]*?effective (\d{4}-\d{2}-\d{2})/.exec(source)?.[1] ?? null;
}

/** True when the published edition is newer than ours (or ours is unknown). */
export function isNewerEdition(published, ours) {
  return !ours || published > ours;
}

/**
 * The currently effective edition, from the eAIP index page: its effective
 * date (from the link, `.../2026-11-26-AIRAC/html/index.html`) and its
 * amendment number ("AIRAC AMDT 002/2026").
 * @param {string} html The index page.
 * @returns {{date: string, amendment: string|null, indexUrl: string}|null}
 */
export function currentEdition(html) {
  const start = html.search(/Currently Effective Issue/i);
  if (start < 0) return null;
  const rest = html.slice(start);
  const link = /href="([^"]*?(\d{4}-\d{2}-\d{2})-AIRAC\/html\/index\.html)"/i.exec(rest);
  if (!link) return null;
  const amendment = /AIRAC AMDT\s*[\d/]+/i.exec(rest.slice(link.index))?.[0] ?? null;
  return { date: link[2], amendment, indexUrl: new URL(link[1], BASE + '/').href };
}

const MONTHS = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];

/** "24 DEC 2026" -> "2026-12-24", or null. */
export function parseAipDate(text) {
  const m = /\b(\d{1,2})\s+([A-Z]{3})[A-Z]*\s+(\d{4})\b/i.exec(String(text ?? ''));
  const month = m ? MONTHS.indexOf(m[2].toUpperCase()) + 1 : 0;
  if (!month) return null;
  return `${m[3]}-${String(month).padStart(2, '0')}-${m[1].padStart(2, '0')}`;
}

/**
 * The editions the eAIP index lists under "Next Issues" (announced about six
 * weeks ahead). A NIL row means none. Null when the section cannot be found,
 * so a changed page is a failure, not "nothing coming".
 * @param {string} html The index page.
 * @returns {{effectiveDate: string, amendment: string|null}[]|null}
 */
export function nextIssues(html) {
  const start = html.search(/<h2>\s*Next Issues/i);
  if (start < 0) return null;
  const end = html.slice(start).search(/<h2>\s*Expired Issues/i);
  const section = end < 0 ? html.slice(start) : html.slice(start, start + end);
  const issues = [];
  // The page's markup is loose (stray </a>, a missing </tr>), so read cells only.
  for (const row of section.split(/<tr\b/i).slice(1)) {
    const cells = [...row.matchAll(/<td\b[^>]*>([\s\S]*?)<\/td>/gi)].map((m) =>
      m[1].replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim(),
    );
    if (!cells.length || /^NIL$/i.test(cells[0])) continue;
    const effectiveDate = parseAipDate(cells[0]);
    if (effectiveDate)
      issues.push({ effectiveDate, amendment: /AIRAC AMDT\s*[\d/]+/i.exec(cells[1] ?? '')?.[0] ?? null });
  }
  return issues;
}

/**
 * One page, through curl. Node's own resolver fails on this host on the
 * owner's Windows machine (getaddrinfo ENOTFOUND) while curl resolves it, so
 * curl does the transfer. `--fail` makes an HTTP error a failure.
 */
export async function get(url) {
  // The system lookup is unreliable for this host here, so ask the DNS server
  // directly and give curl the address; the host name still goes to TLS.
  const host = new URL(url).hostname;
  const [address] = await resolve4(host).catch(() => []);
  const pin = address ? ['--resolve', `${host}:443:${address}`] : [];
  try {
    return execFileSync(
      'curl',
      ['-sS', '-L', '--fail', '-m', '90', ...pin, '-A', USER_AGENT, url],
      { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 },
    );
  } catch (error) {
    throw new Error(`${url}: ${String(error.stderr || error.message).trim()}`);
  }
}

async function main() {
  const checkOnly = process.argv.includes('--check');
  const edition = currentEdition(await get(`${BASE}/`));
  if (!edition) throw new Error('The index page did not list a currently effective issue.');
  const stored = existsSync(META_FILE) ? JSON.parse(readFileSync(META_FILE, 'utf8')) : null;
  console.log(`Currently effective: ${edition.date} (${edition.amendment ?? 'amendment not found'})`);
  // The raw page store lives outside the repo, so a CI runner has none.
  console.log(`Stored raw page: ${stored ? `${stored.effectiveDate} (${stored.amendment})` : `none in ${OUT_DIR}`}`);
  if (stored?.effectiveDate === edition.date) console.log('Raw page up to date.');
  else if (stored) console.log('Raw page OUT OF DATE: fetch again, then rebuild the zones.');
  if (checkOnly) {
    const ours = repoEditionDate(readFileSync(ZONES_FILE, 'utf8'));
    console.log(`In the repo: ${ours ?? 'no edition date found'}`);
    if (isNewerEdition(edition.date, ours)) {
      console.log(
        `NEWER EDITION PUBLISHED: ${edition.date} (${edition.amendment ?? 'amendment not found'}) ${edition.indexUrl}`,
      );
      process.exitCode = NEWER_EDITION_EXIT;
    } else console.log('The repo has the current edition.');
    return;
  }
  if (stored?.effectiveDate === edition.date) return;

  const pageUrl = `${BASE}/${edition.date}-AIRAC/html/eAIP/LL-ENR-5.1-en-GB.html`;
  const html = await get(pageUrl);
  mkdirSync(OUT_DIR, { recursive: true });
  writeFileSync(path.join(OUT_DIR, `ENR-5.1-${edition.date}.html`), html);
  writeFileSync(
    META_FILE,
    JSON.stringify(
      {
        effectiveDate: edition.date,
        amendment: edition.amendment,
        sourceUrl: pageUrl,
        fetchedAt: new Date().toISOString(),
        file: `ENR-5.1-${edition.date}.html`,
        bytes: html.length,
      },
      null,
      2,
    ),
  );
  console.log(`Saved ${html.length} bytes to ${path.join(OUT_DIR, `ENR-5.1-${edition.date}.html`)}`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((error) => {
    console.error(error.message);
    process.exit(1);
  });
}
