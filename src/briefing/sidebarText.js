// Every new side bar word in one place (issue 18), so the Hebrew pass (issue 21)
// has one file to translate. Pure: plain strings and small functions that build
// short summary lines. The briefing page is English-only today.
// i18n-ignore: the briefing is a standalone English-only page (no i18n runtime).
import { agoText } from '../layers/gnss/explain.js';

export const T = {
  why: 'Why',
  latestAdvisory: 'Latest published advisory',
  limits: 'What this does not tell you',
  conditionsDetail: 'Conditions: tap for details',
  howDecided: 'How this is decided',
  backToTop: 'Back to the verdict',
  dataAsOf: 'Data as of',
  unavailable: 'unavailable',
  allFine: 'No problems found.',
};

/** "4 checks fine", "1 check fine". */
export const checksFine = (n) => `${n} ${n === 1 ? 'check' : 'checks'} fine`;

/** "Caution", "No-go", "No data": the verdict as a calm word. */
export function verdictWord(verdict) {
  const lower = String(verdict).toLowerCase();
  return lower.charAt(0).toUpperCase() + lower.slice(1);
}

/** The slim pinned bar: "Caution · Tel Aviv". */
export const pinnedText = (verdict, place) => `${verdictWord(verdict)} · ${place}`;

/**
 * The closed "Drone zones here" toggle's title. It must make sense on its own
 * and never read as clear.
 * @param {{status: string, zones: object[]}} info from zoneInfoAround
 */
export function zoneSummary(info) {
  const n = info.zones.length;
  const zones = (k) => `${k} ${k === 1 ? 'zone' : 'zones'}`;
  switch (info.status) {
    case 'inside': {
      const k = info.zones.filter((z) => z.inside).length;
      return `You're inside ${zones(k)}: check before flying`;
    }
    case 'near':
      return `${zones(n)} within 2 km: check before flying`;
    case 'none':
      return 'No zone drawn here: not the same as clear';
    case 'unavailable':
      return 'Zone data unavailable right now';
    default:
      return n
        ? `No full zone data here, ${zones(n)} drawn nearby`
        : 'No zone data for this area';
  }
}

/**
 * The closed "Published advisories" toggle's title:
 * "5 published advisories, latest: EASA note, 26 days ago".
 */
export function advisorySummary(count, latest) {
  if (!count || !latest) return 'Published advisories unavailable right now';
  const age = latest.ageLabel.replace(/^published /, '');
  return `${count} published ${count === 1 ? 'advisory' : 'advisories'}, latest: ${latest.title}, ${age}`;
}

/**
 * "Data as of: weather 20m ago (LLBG), GNSS 3m ago, advisories checked
 * 2026-12-01." A missing part says unavailable, never blank or "0m ago".
 * @param {{now: number, weatherObservedAt?: number|null, station?: string|null,
 *   gnssAgeMs?: number|null, advisoriesChecked?: string|null}} parts
 */
export function freshnessText({ now, weatherObservedAt, station, gnssAgeMs, advisoriesChecked }) {
  const weather = Number.isFinite(weatherObservedAt)
    ? `weather ${agoText(Math.max(0, now - weatherObservedAt))}${station ? ` (${station})` : ''}`
    : `weather ${T.unavailable}`;
  const gnss = Number.isFinite(gnssAgeMs)
    ? `GNSS ${agoText(Math.max(0, gnssAgeMs))}`
    : `GNSS ${T.unavailable}`;
  const advisories = advisoriesChecked
    ? `advisories checked ${advisoriesChecked}`
    : `advisories ${T.unavailable}`;
  return `${T.dataAsOf}: ${weather}, ${gnss}, ${advisories}.`;
}
