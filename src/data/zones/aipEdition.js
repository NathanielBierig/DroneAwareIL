// Which AIP Israel edition our official zones come from, and whether a newer
// one is known. The CAA asked us (2026-12-16) to say where the latest data is
// and to keep following their updates (issues 52 and 54). The daily workflow
// .github/workflows/aip-auto-update.yml keeps aip-status.json current; the
// notice is based on what it found, never on the calendar alone. Pure
// functions; "today" is passed in.

import { t } from '../../i18n/index.js';
import AIP_STATUS from './aip-status.json' with { type: 'json' };

/** A good check older than this means the automatic check is stuck. */
export const CHECK_STALE_DAYS = 45;

/** Where the up-to-date AIP is, as the CAA asked us to say. */
export const AIP_URL = 'https://www.gov.il/en/pages/electronic-aip';

export { AIP_STATUS };

/**
 * The AIP Israel edition our official zones come from: the same values as the
 * zone file's "aip" block (src/data/zones/regional-zones.geojson). Both are
 * written together by tools/zones/aip-auto.mjs; a test keeps them equal.
 */
export const AIP_EDITION = Object.freeze({ ...AIP_STATUS.edition });

/** One line naming the edition, shown at all times (help panel, owner 2026-12-16). */
export const editionLine = (edition = AIP_EDITION) =>
  t(
    'Official zones: AIP Israel {amendment}, effective {date}. Always check the official AIP for updates:',
    {
      amendment: edition.amendment,
      date: edition.effectiveDate,
    },
  );

const DAY_MS = 86_400_000;
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

/** The edition's effective date ("effective 2026-11-26") from a zone's source line, or null. */
export function editionDateFrom(text) {
  return /\beffective (\d{4}-\d{2}-\d{2})\b/.exec(text ?? '')?.[1] ?? null;
}

/**
 * True when a newer edition than `effective` is known, or when the automatic
 * check has not succeeded for CHECK_STALE_DAYS (then nobody knows).
 * @param {string|null} effective YYYY-MM-DD, the zone's own edition
 * @param {Date|number} [now]
 * @param {{lastCheck?: string, published?: {effectiveDate?: string}}} [status]
 */
export function aipMayBeOutdated(
  effective,
  now = Date.now(),
  status = AIP_STATUS,
) {
  if (!ISO_DATE.test(effective ?? '')) return false;
  if ((status?.published?.effectiveDate ?? '') > effective) return true;
  if (!ISO_DATE.test(status?.lastCheck ?? '')) return true;
  const age =
    (Number(new Date(now)) - Date.parse(`${status.lastCheck}T00:00:00Z`)) /
    DAY_MS;
  return age > CHECK_STALE_DAYS;
}

/** The one-line notice, in the active locale; the link stays as written. */
export const newerEditionNote = () =>
  `${t('A newer AIP edition may be out. Check the official AIP.')} ${AIP_URL}`;

/**
 * The notice for one zone's source line, or null: only when the line names an
 * edition date and a newer edition is known, or the check is stuck.
 */
export function newerEditionNoteFor(
  sourceText,
  now = Date.now(),
  status = AIP_STATUS,
) {
  return aipMayBeOutdated(editionDateFrom(sourceText), now, status)
    ? newerEditionNote()
    : null;
}
