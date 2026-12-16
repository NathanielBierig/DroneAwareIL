// How old our AIP Israel edition is. The CAA publishes a new edition on AIRAC
// dates, every 28 days. Once the next AIRAC date after our edition's effective
// date has passed, a newer edition may be out, and the official zone cards say
// so (issue 52, CAA answer of 2026-12-16). Pure functions; "today" is passed in.

import { t } from '../../i18n/index.js';

/** Days between two AIRAC dates. */
export const AIRAC_CYCLE_DAYS = 28;

/** Where the up-to-date AIP is, as the CAA asked us to say. */
export const AIP_URL = 'https://www.gov.il/en/pages/electronic-aip';

/**
 * The AIP Israel edition our official zones come from: the same values as the
 * zone file's "aip" block (src/data/zones/regional-zones.geojson, written by
 * tools/zones/fetch-aip-areas.mjs). A test keeps the two equal, so a new
 * edition fetched into the zones must be copied here too.
 */
export const AIP_EDITION = Object.freeze({
  amendment: 'AIRAC AMDT 002/2026',
  effectiveDate: '2026-11-26',
});

/** One line naming the edition, shown at all times (help panel, owner 2026-12-16). */
export const editionLine = (edition = AIP_EDITION) =>
  t('Official zones: AIP Israel {amendment}, effective {date}. Always check the official AIP for updates:', {
    amendment: edition.amendment,
    date: edition.effectiveDate,
  });

const DAY_MS = 86_400_000;
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

/** The edition's effective date ("effective 2026-11-26") from a zone's source line, or null. */
export function editionDateFrom(text) {
  return /\beffective (\d{4}-\d{2}-\d{2})\b/.exec(text ?? '')?.[1] ?? null;
}

/** The next AIRAC date after an effective date, as YYYY-MM-DD (UTC). */
export function nextAiracDate(effective) {
  if (!ISO_DATE.test(effective ?? '')) return null;
  const ms = Date.parse(`${effective}T00:00:00Z`) + AIRAC_CYCLE_DAYS * DAY_MS;
  return Number.isFinite(ms) ? new Date(ms).toISOString().slice(0, 10) : null;
}

/**
 * True when today (UTC date) is past the next AIRAC date after the edition's
 * effective date, so a newer edition may have been published.
 * @param {string|null} effective YYYY-MM-DD
 * @param {Date|number} [now]
 */
export function aipMayBeOutdated(effective, now = Date.now()) {
  const next = nextAiracDate(effective);
  if (!next) return false;
  const today = new Date(now).toISOString().slice(0, 10);
  return today > next;
}

/** The one-line notice, in the active locale; the link stays as written. */
export const newerEditionNote = () =>
  `${t('A newer AIP edition may be out. Check the official AIP.')} ${AIP_URL}`;

/**
 * The notice for one zone's source line, or null: only when the line names an
 * edition date and that edition may be outdated.
 */
export function newerEditionNoteFor(sourceText, now = Date.now()) {
  return aipMayBeOutdated(editionDateFrom(sourceText), now) ? newerEditionNote() : null;
}
