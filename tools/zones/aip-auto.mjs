// Keep the official AIP Israel zones current (issue 54). Run by the daily
// GitHub workflow .github/workflows/aip-auto-update.yml; works by hand too.
//
//   node tools/zones/aip-auto.mjs gate [--today YYYY-MM-DD]
//       Is a check worth a request today? Yes within 3 days of an AIRAC date,
//       when an edition is announced or a newer one is not in yet, or when the
//       last good check is 14 or more days old. No network.
//   node tools/zones/aip-auto.mjs check
//       Read the eAIP index (one request). Records what it lists in
//       src/data/zones/aip-status.json, but writes the file only when that
//       changes or the recorded check date is 14 or more days old, so there is
//       no daily commit. Says newer=true when the effective edition is newer
//       than the one the zones ship.
//   node tools/zones/aip-auto.mjs apply --summary FILE --message FILE
//       Put the page fetched by fetch-aip-areas.mjs (in AIP_DIR) into the zone
//       file, in place of the old edition, and write the commit message and
//       the issue text. Refuses (exit 1) if any area cannot be read.
//
// The issue text names area ids only. It never copies the AIP remarks (they
// name forces), and it never pastes build logs.
import { appendFileSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { REGION_BBOX } from '../../src/config/region.js';
import { aipFeatures, parseEnr51, ringProblem } from './aipAreas.mjs';
import { AIP_URL, aipChanges, applyAipEdition } from './aipSplice.mjs';
import { INDEX_URL, currentEdition, get, nextIssues } from './fetch-aip-areas.mjs';

const STATUS_FILE = new URL('../../src/data/zones/aip-status.json', import.meta.url);
const ZONES_FILE = new URL('../../src/data/zones/regional-zones.geojson', import.meta.url);
const DAY_MS = 86_400_000;
/** One known AIRAC date; the others are 28-day steps from it. */
export const AIRAC_ANCHOR = '2026-11-26';
export const AIRAC_CYCLE_DAYS = 28;
export const WINDOW_DAYS = 3;
/** Re-record a good check this often, so the site can tell a stuck check (45 days) from a quiet one. */
export const REFRESH_DAYS = 14;
/** An edition with fewer areas than this is treated as a broken read. */
export const MIN_AREAS = 30;

const dayNumber = (iso) => Math.round(Date.parse(`${iso}T00:00:00Z`) / DAY_MS);
export const daysBetween = (a, b) => dayNumber(b) - dayNumber(a);
export const todayIso = (now = Date.now()) => new Date(now).toISOString().slice(0, 10);

/** Days from `today` to the nearest AIRAC date (0 on the day). */
export function airacDistance(today) {
  const offset = ((daysBetween(AIRAC_ANCHOR, today) % AIRAC_CYCLE_DAYS) + AIRAC_CYCLE_DAYS) % AIRAC_CYCLE_DAYS;
  return Math.min(offset, AIRAC_CYCLE_DAYS - offset);
}

/**
 * Whether today's run should read the index, and why.
 * @returns {{run: boolean, reason: string}}
 */
export function shouldCheck(status, today) {
  if (airacDistance(today) <= WINDOW_DAYS) return { run: true, reason: 'within 3 days of an AIRAC date' };
  if (status.nextIssues?.length) return { run: true, reason: 'an edition is announced' };
  if ((status.published?.effectiveDate ?? '') > (status.edition?.effectiveDate ?? ''))
    return { run: true, reason: 'a newer edition is not in the zones yet' };
  if (!status.lastCheck || daysBetween(status.lastCheck, today) >= REFRESH_DAYS)
    return { run: true, reason: `last good check ${status.lastCheck ?? 'never'}` };
  return { run: false, reason: 'nothing due' };
}

/**
 * The status after a good check. `changed` is false when only the check date
 * moved and it moved less than REFRESH_DAYS: then the file is not written.
 */
export function recordCheck(status, { published, issues }, today) {
  const next = { ...status, lastCheck: today, published, nextIssues: issues };
  const same =
    JSON.stringify([status.published, status.nextIssues]) === JSON.stringify([published, issues]);
  const fresh = status.lastCheck && daysBetween(status.lastCheck, today) < REFRESH_DAYS;
  return { status: next, changed: !(same && fresh) };
}

export const isNewer = (status) => (status.published?.effectiveDate ?? '') > (status.edition?.effectiveDate ?? '');

const list = (ids) => (ids.length ? ids.join(', ') : 'none');

/** The commit message and the issue text for an applied edition. */
export function updateTexts(edition, changes, areas, runUrl = '') {
  const label = `${edition.amendment ?? 'AIP Israel edition'} (effective ${edition.effectiveDate})`;
  const issue = [
    `The official zones now come from AIP Israel ENR 5.1, ${label}.`,
    '',
    `- Areas in this edition: ${areas}`,
    `- Added: ${list(changes.added)}`,
    `- Removed: ${list(changes.removed)}`,
    `- Changed (shape, limits or schedule): ${list(changes.changed)}`,
    '',
    `This is a snapshot of that one edition. The most up-to-date information is in the official AIP at ${AIP_URL} . Consult NOTAM.`,
    '',
    'Done by the daily AIP workflow: only zone data changed, and the zone and AIP wording tests passed before the push.',
    'An OpenAIP shape replaced by an earlier edition is not brought back if an area was removed; a full local rebuild (tools/zones/build-region-zones.mjs with OpenAIP data) can.',
    ...(runUrl ? ['', `Run: ${runUrl}`] : []),
  ].join('\n');
  return { title: `AIP zones updated to ${label}`, message: `Update AIP zones to ${label}`, issue };
}

const readStatus = () => JSON.parse(readFileSync(STATUS_FILE, 'utf8'));
const writeStatus = (status) => writeFileSync(STATUS_FILE, `${JSON.stringify(status, null, 2)}\n`);
const arg = (name) => {
  const at = process.argv.indexOf(name);
  return at > 0 ? process.argv[at + 1] : undefined;
};
/** A step output for GitHub Actions; printed as well, for a run by hand. */
function output(key, value) {
  console.log(`${key}=${value}`);
  if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, `${key}=${value}\n`);
}

async function check() {
  const html = await get(INDEX_URL);
  const current = currentEdition(html);
  if (!current) throw new Error('The eAIP index did not list a currently effective issue.');
  const issues = nextIssues(html);
  if (!issues) throw new Error('The eAIP index has no "Next Issues" section.');
  const today = todayIso();
  const { status, changed } = recordCheck(
    readStatus(),
    { published: { amendment: current.amendment, effectiveDate: current.date }, issues },
    today,
  );
  if (changed) writeStatus(status);
  console.log(`Currently effective: ${current.date} (${current.amendment ?? 'amendment not found'})`);
  console.log(`Next issues: ${issues.map((i) => `${i.effectiveDate} (${i.amendment ?? '?'})`).join(', ') || 'NIL'}`);
  console.log(`In the zones: ${status.edition.effectiveDate} (${status.edition.amendment})`);
  output('status_changed', changed);
  output('newer', isNewer(status));
  output('effective', current.date);
}

function apply() {
  const status = readStatus();
  const dir = process.env.AIP_DIR ?? 'C:/dev/data/aip';
  const meta = JSON.parse(readFileSync(path.join(dir, 'enr-5.1.meta.json'), 'utf8'));
  if (meta.effectiveDate !== status.published?.effectiveDate)
    throw new Error(`Fetched page is ${meta.effectiveDate}, the index lists ${status.published?.effectiveDate}.`);
  const parsed = parseEnr51(readFileSync(path.join(dir, meta.file), 'utf8'));
  // Ids and counts only: a reason line could carry page text.
  if (parsed.skipped.length) throw new Error(`Areas that could not be read: ${parsed.skipped.map((s) => s.id).join(', ')}`);
  if (parsed.areas.length < MIN_AREAS) throw new Error(`Only ${parsed.areas.length} areas read (expected ${MIN_AREAS} or more).`);
  const bad = parsed.areas.filter((a) => ringProblem(a.ring, REGION_BBOX));
  if (bad.length) throw new Error(`Unusable shapes: ${bad.map((a) => a.id).join(', ')}`);

  const zones = JSON.parse(readFileSync(ZONES_FILE, 'utf8'));
  const oldFeatures = zones.features.slice();
  const edition = { effectiveDate: meta.effectiveDate, amendment: meta.amendment };
  const features = aipFeatures(parsed.areas, edition);
  applyAipEdition(zones, features, edition);
  writeFileSync(ZONES_FILE, `${JSON.stringify(zones)}\n`);
  writeStatus({ ...status, edition });

  const runUrl = process.env.GITHUB_RUN_ID
    ? `${process.env.GITHUB_SERVER_URL}/${process.env.GITHUB_REPOSITORY}/actions/runs/${process.env.GITHUB_RUN_ID}`
    : '';
  const texts = updateTexts(edition, aipChanges(oldFeatures, zones.features), features.length, runUrl);
  writeFileSync(arg('--message') ?? 'aip-message.txt', `${texts.message}\n`);
  writeFileSync(arg('--summary') ?? 'aip-summary.md', `${texts.issue}\n`);
  output('title', texts.title);
  console.log(texts.issue);
}

async function main() {
  const command = process.argv[2];
  if (command === 'gate') {
    const { run, reason } = shouldCheck(readStatus(), arg('--today') ?? todayIso());
    console.log(`Check today: ${run ? 'yes' : 'no'} (${reason})`);
    output('run', run);
  } else if (command === 'check') await check();
  else if (command === 'apply') apply();
  else throw new Error('Usage: node tools/zones/aip-auto.mjs gate|check|apply');
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((error) => {
    console.error(error.message);
    process.exit(1);
  });
}
