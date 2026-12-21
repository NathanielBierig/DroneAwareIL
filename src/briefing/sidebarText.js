// Every new side bar word in one place (issue 18), translated with the app's
// i18n (issue 21). Pure: plain strings and small functions that build short
// summary lines in the active locale.
import { msg, t, tn } from './i18nText.js';
import { agoText } from '../layers/gnss/explain.js';

const TEXT = {
  why: msg('Why'),
  latestAdvisory: msg('Latest published advisory'),
  limits: msg('What this does not tell you'),
  conditionsDetail: msg('Conditions: tap for details'),
  howDecided: msg('How this is decided'),
  backToTop: msg('Back to the verdict'),
  dataAsOf: msg('Data as of'),
  unavailable: msg('unavailable'),
  allFine: msg('No problems found.'),
};

/** The side bar's fixed words, in the active locale when read. */
export const T = new Proxy(TEXT, {
  get: (target, key) => (key in target ? t(target[key]) : undefined),
});

/** "4 checks fine", "1 check fine". */
export const checksFine = (n) =>
  tn(n, '{count} check fine', '{count} checks fine');

const VERDICT_WORDS = {
  GO: msg('Go'),
  CAUTION: msg('Caution'),
  'NO-GO': msg('No-go'),
  'NO DATA': msg('No data'),
};

/** The verdict as shown on the pill: "CAUTION", "NO-GO". */
const VERDICT_LABELS = {
  GO: msg('GO'),
  CAUTION: msg('CAUTION'),
  'NO-GO': msg('NO-GO'),
  'NO DATA': msg('NO DATA'),
};

/** "Caution", "No-go", "No data": the verdict as a calm word. */
export function verdictWord(verdict) {
  const known = VERDICT_WORDS[verdict];
  if (known) return t(known);
  const lower = String(verdict).toLowerCase();
  return lower.charAt(0).toUpperCase() + lower.slice(1);
}

/** The verdict pill and severity badges: "CAUTION", "NO-GO", in the active locale. */
export function verdictLabel(verdict) {
  const known = VERDICT_LABELS[verdict];
  return known ? t(known) : String(verdict);
}

/** The slim pinned bar: "Caution · Tel Aviv". */
export const pinnedText = (verdict, place) =>
  `${verdictWord(verdict)} · ${place}`;

/**
 * The closed "Drone zones here" toggle's title. It must make sense on its own
 * and never read as clear.
 * @param {{status: string, zones: object[]}} info from zoneInfoAround
 */
export function zoneSummary(info) {
  const n = info.zones.length;
  switch (info.status) {
    case 'inside': {
      const k = info.zones.filter((z) => z.inside).length;
      return tn(
        k,
        "You're inside {count} zone: check before flying",
        "You're inside {count} zones: check before flying",
      );
    }
    case 'near':
      return tn(
        n,
        '{count} zone within 2 km: check before flying',
        '{count} zones within 2 km: check before flying',
      );
    case 'none':
      return t('No zone drawn here: not the same as clear');
    case 'unavailable':
      return t('Zone data unavailable right now');
    default:
      return n
        ? tn(
            n,
            'No full zone data here, {count} zone drawn nearby',
            'No full zone data here, {count} zones drawn nearby',
          )
        : t('No zone data for this area');
  }
}

/**
 * The closed "Published advisories" toggle's title:
 * "5 published advisories, latest: EASA note, 26 days ago".
 */
export function advisorySummary(count, latest) {
  if (!count || !latest) return t('Published advisories unavailable right now');
  const age = latest.age ?? latest.ageLabel.replace(/^published /, '');
  return tn(
    count,
    '{count} published advisory, latest: {title}, {age}',
    '{count} published advisories, latest: {title}, {age}',
    { title: latest.title, age },
  );
}

/**
 * "Data as of: weather 20m ago (LLBG), GNSS 3m ago, advisories checked
 * 2026-12-01." A missing part says unavailable, never blank or "0m ago".
 * @param {{now: number, weatherObservedAt?: number|null, station?: string|null,
 *   gnssAgeMs?: number|null, advisoriesChecked?: string|null}} parts
 */
export function freshnessText({
  now,
  weatherObservedAt,
  station,
  gnssAgeMs,
  advisoriesChecked,
}) {
  const weather = Number.isFinite(weatherObservedAt)
    ? station
      ? t('weather {ago} ({station})', {
          ago: agoText(Math.max(0, now - weatherObservedAt), t),
          station,
        })
      : t('weather {ago}', {
          ago: agoText(Math.max(0, now - weatherObservedAt), t),
        })
    : t('weather unavailable');
  const gnss = Number.isFinite(gnssAgeMs)
    ? t('GNSS {ago}', { ago: agoText(Math.max(0, gnssAgeMs), t) })
    : t('GNSS unavailable');
  const advisories = advisoriesChecked
    ? t('advisories checked {date}', { date: advisoriesChecked })
    : t('advisories unavailable');
  return t('Data as of: {weather}, {gnss}, {advisories}.', {
    weather,
    gnss,
    advisories,
  });
}
