// One short "GNSS interference indicators" line for the briefing. It labels an
// area and a moment, never a cause, and it never calls missing data clear. The
// live feed carries no altitude history, so the position-cluster check cannot
// run here: the line says so. Wording comes from the fixed labels
// (src/layers/gnss/labels.js), translated as the map translates them.
import { cellPercent } from '../layers/gnss/indicators.js';
import { V1_FLAG_PERCENT } from '../layers/gnss/classifyV2.js';
import { classifyArea } from '../layers/gnss/labels.js';
import { escapeHtml } from './render.js';
import { explainGnssHex } from '../layers/gnss/explain.js';
import {
  ISRAEL_SCORE_TITLE,
  israelScoreNote,
  israelScores,
} from '../layers/gnss/israelScore.js';
import { msg, t, translateKnown } from './i18nText.js';

const LIVE_NOTE = msg(
  'Position clusters cannot be checked on live data (the feed has no altitude). Not the same as clear.',
);

const UNAVAILABLE_TEXT = msg(
  'The GNSS feed is unavailable. Not the same as clear.',
);

// Issue 17: with the live map's recency look, a hex drawn purple (flagged in
// any hour of the last 24) reads as low-accuracy indicators, and a hex never
// flagged does not, whatever its 24-hour share.
const FLAGGED_LOOKS = new Set(['recent', 'earlier-unseen', 'earlier-cleared']);
const fromLook = (look) => ({
  enoughAircraft: FLAGGED_LOOKS.has(look) || look === 'normal',
  accuracyFlag: FLAGGED_LOOKS.has(look),
});

/** Without a look (older answers): the 24-hour share, as before. */
function fromShare(gnss) {
  const percent = gnss ? cellPercent(gnss.aircraft, gnss.degraded) : null;
  return {
    enoughAircraft: percent !== null,
    accuracyFlag: percent !== null && percent >= V1_FLAG_PERCENT,
  };
}

/**
 * @param {{coverage: string, aircraft: number, degraded: number}|null} gnss from `gnssAround`; null when the feed failed
 */
export function gnssIndicatorLine(gnss) {
  const area = classifyArea({
    ...(gnss?.look ? fromLook(gnss.look) : fromShare(gnss)),
    cluster: { maxAircraft: 0, hours: 0 },
  });
  // Flagged in the last 24 h: the same look name and last-seen time as the
  // map's hex card (ticket 11). The look is the one `gnssAround` took from the
  // map's recencyKind (issue 17), never worked out a second time here. Only
  // when the hex is high on the map's share tiers (issue 56) does the line say
  // many aircraft reported low accuracy; otherwise it names the look, as the
  // map card does.
  // The map card's titles name 24 h, which is not true while the window fills.
  const early =
    gnss?.filling &&
    ['normal', 'earlier-unseen', 'earlier-cleared'].includes(gnss.look);
  const hex =
    gnss?.look && !early
      ? explainGnssHex({ kind: gnss.look, flaggedAgoMs: gnss.flaggedAgoMs }, t)
      : null;
  const areaText = translateKnown(area.text);
  let text = gnss ? areaText : t(UNAVAILABLE_TEXT);
  if (hex) {
    const seen = hex.lastSeen ? ` ${hex.lastSeen}.` : '';
    // "Many aircraft" only at the map's high tier, flagged in the last 3 h.
    text =
      gnss.look === 'recent' && gnss.level === 'high'
        ? `${areaText}${seen}`
        : `${hex.title}.${seen}`;
  }
  return {
    label: area.label,
    tone: area.tone,
    look: hex?.title ?? null,
    lastSeen: hex?.lastSeen ?? null,
    text,
    note: t(LIVE_NOTE),
    disclaimer: t('Awareness only, not for flight decisions.'),
  };
}

// The awareness line is said once, at the top of the briefing (issue 18), so the
// html leaves out `disclaimer`; the field stays for other callers.
/** `staleText`: why a reading was set aside as too old, said in its place. */
export function gnssIndicatorHtml(gnss, staleText = null) {
  const line = gnssIndicatorLine(staleText ? null : gnss);
  if (staleText) line.text = staleText;
  return `<section class="gnss-indicators tone-${line.tone}" aria-label="${escapeHtml(t('GNSS interference indicators'))}"><p><strong>${escapeHtml(t('GNSS interference indicators:'))}</strong> ${escapeHtml(line.text)}</p><p class="evidence">${escapeHtml(line.note)} ${escapeHtml(t('Interference indicators, not a diagnosis.'))}</p></section>`;
}

/**
 * The whole-area score under the conditions: context for any spot, and the only
 * GNSS number to show where no aircraft was seen. Never part of the verdict.
 * @param {object|null|undefined} israel the server's `israel` tallies
 */
export function israelScoreHtml(israel) {
  const rows = israelScores(israel);
  if (!rows.length) return '';
  const title = escapeHtml(t(ISRAEL_SCORE_TITLE));
  const items = rows.map(({ text }) => `<li>${escapeHtml(text)}</li>`).join('');
  return `<section class="gnss-indicators israel-score" aria-label="${title}"><p><strong>${title}</strong></p><ul>${items}</ul><p class="evidence">${escapeHtml(israelScoreNote())}</p></section>`;
}
