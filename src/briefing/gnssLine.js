// One short "GNSS interference indicators" line for the briefing. It labels an
// area and a moment, never a cause, and it never calls missing data clear. The
// live feed carries no altitude history, so the position-cluster check cannot
// run here: the line says so. Wording comes from the fixed labels
// (src/layers/gnss/labels.js). The briefing page is English-only.
import { cellPercent } from '../layers/gnss/indicators.js';
import { V1_FLAG_PERCENT } from '../layers/gnss/classifyV2.js';
import { classifyArea } from '../layers/gnss/labels.js';
import { escapeHtml } from './render.js';
import { explainGnssHex } from '../layers/gnss/explain.js';

const LIVE_NOTE =
  'Position clusters cannot be checked on live data (the feed has no altitude). Not the same as clear.';

const UNAVAILABLE_TEXT = 'The GNSS feed is unavailable. Not the same as clear.';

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
  // when the 24 h share is high too does the line say many aircraft reported
  // low accuracy; otherwise it names the look, as the map card does.
  const hex = gnss?.look
    ? explainGnssHex({ kind: gnss.look, flaggedAgoMs: gnss.flaggedAgoMs })
    : null;
  let text = gnss ? area.text : UNAVAILABLE_TEXT;
  if (hex) {
    const seen = hex.lastSeen ? ` ${hex.lastSeen}.` : '';
    text = fromShare(gnss).accuracyFlag
      ? `${area.text}${seen}`
      : `${hex.title}.${seen}`;
  }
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

// The awareness line is said once, at the top of the briefing (issue 18), so the
// html leaves out `disclaimer`; the field stays for other callers.
export function gnssIndicatorHtml(gnss) {
  const line = gnssIndicatorLine(gnss);
  return `<section class="gnss-indicators tone-${line.tone}" aria-label="GNSS interference indicators"><p><strong>GNSS interference indicators:</strong> ${escapeHtml(line.text)}</p><p class="evidence">${escapeHtml(line.note)} Interference indicators, not a diagnosis.</p></section>`;
}
