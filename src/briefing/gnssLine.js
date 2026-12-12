// One short "GNSS interference indicators" line for the briefing. It labels an
// area and a moment, never a cause, and it never calls missing data clear. The
// live feed carries no altitude history, so the position-cluster check cannot
// run here: the line says so. Wording comes from the fixed labels
// (src/layers/gnss/labels.js). The briefing page is English-only.
import { cellPercent } from '../layers/gnss/indicators.js';
import { V1_FLAG_PERCENT } from '../layers/gnss/classifyV2.js';
import { classifyArea } from '../layers/gnss/labels.js';
import { escapeHtml } from './render.js';
import { explainGnssHex, hexRecencyKind } from '../layers/gnss/explain.js';

const LIVE_NOTE =
  'Position clusters cannot be checked on live data (the feed has no altitude). Not the same as clear.';

const UNAVAILABLE_TEXT = 'The GNSS feed is unavailable. Not the same as clear.';

/**
 * @param {{coverage: string, aircraft: number, degraded: number}|null} gnss from `gnssAround`; null when the feed failed
 */
export function gnssIndicatorLine(gnss) {
  const percent = gnss ? cellPercent(gnss.aircraft, gnss.degraded) : null;
  const area = classifyArea({
    enoughAircraft: percent !== null,
    accuracyFlag: percent !== null && percent >= V1_FLAG_PERCENT,
    cluster: { maxAircraft: 0, hours: 0 },
  });
  // Flagged in the last 24 h: the same look name and last-seen time as the
  // map's hex card (ticket 11). The 24 h level can be diluted to "none" by a
  // busy hex; the look and time are not, so they replace that wording here.
  // Text only: the go/no-go level is unchanged (issue #17).
  const hex = gnss
    ? explainGnssHex({ kind: hexRecencyKind(gnss), flaggedAgoMs: gnss.flaggedAgoMs })
    : null;
  let text = gnss ? area.text : UNAVAILABLE_TEXT;
  if (hex)
    text =
      area.label === 'none-in-held-data' || area.label === 'not-enough-data'
        ? `${hex.title}. ${hex.lastSeen}.`
        : `${area.text} ${hex.lastSeen}.`;
  return {
    label: area.label,
    tone: area.tone,
    look: hex?.title ?? null,
    lastSeen: hex?.lastSeen ?? null,
    text,
    note: LIVE_NOTE,
    disclaimer: 'Awareness only, not for flight decisions.',
  };
}

export function gnssIndicatorHtml(gnss) {
  const line = gnssIndicatorLine(gnss);
  return `<section class="gnss-indicators tone-${line.tone}" aria-label="GNSS interference indicators"><p><strong>GNSS interference indicators:</strong> ${escapeHtml(line.text)}</p><p class="evidence">${escapeHtml(line.note)} Interference indicators, not a diagnosis. ${escapeHtml(line.disclaimer)}</p></section>`;
}
