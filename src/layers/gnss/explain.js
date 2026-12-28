/**
 * @module layers/gnss/explain
 * @description What a purple GNSS hex means, in words, for the card a click
 * on the hex shows and for the briefing's GNSS line (ticket 11). One function
 * for both, so the map and the briefing say the same thing.
 *
 * It names the hex's look (the same words as the key, look.js) and when
 * interference indicators were last seen there. It never states a cause:
 * ADS-B reports accuracy, not why it dropped.
 *
 * Pure. `tr` translates: the map passes `t` (i18n), the English-only briefing
 * passes `english`.
 */
import { msg } from '../../i18n/index.js';
import { GNSS_RECENT_MS } from './look.js';

/** The look name of each purple kind: the key's words (index.js RECENCY_LEGEND). */
const TITLES = Object.freeze({
  recent: msg('Interference indicators in the last {hours} h'),
  'earlier-unseen': msg('Indicators earlier in 24 h, no aircraft since'),
  'earlier-cleared': msg(
    'Indicators earlier in 24 h, newer reports looked normal',
  ),
  // A recorded day has no ages: the level looks (index.js LEVEL_LABELS).
  high: msg('Low-accuracy score > 10%'),
  medium: msg('Low-accuracy score 2–10%'),
  'recorded-earlier': msg('Indicators earlier on this recorded day'),
});

/** The "24 h" titles while the window is still filling (issue 129). */
const FILLING_TITLES = Object.freeze({
  'earlier-unseen': msg('Indicators earlier in {hours} h, no aircraft since'),
  'earlier-cleared': msg(
    'Indicators earlier in {hours} h, newer reports looked normal',
  ),
});

const LAST_SEEN = msg('Indicators last seen {ago}');
const JUST_NOW = msg('<1m ago');
const NOT_A_CAUSE = msg(
  'Interference indicators, not a diagnosis. Awareness only, not for flight decisions.',
);

/** The kinds drawn purple: live recency looks and, on a recorded day, the levels. */
export const GNSS_PURPLE_KINDS = Object.freeze(
  new Set([
    'recent',
    'earlier-unseen',
    'earlier-cleared',
    'recorded-earlier',
    'high',
    'medium',
  ]),
);

/** English with `{name}` filled in, for pages that are not translated. */
export function english(text, values) {
  return String(text).replace(/\{(\w+)\}/g, (whole, name) =>
    values && name in values ? String(values[name]) : whole,
  );
}

/** "45m ago", "6h ago": the same short words other layers use. */
export function agoText(ms, tr = english) {
  const minutes = Math.max(0, Math.floor(ms / 60_000));
  if (minutes < 1) return tr(JUST_NOW);
  if (minutes < 90) return tr('{count}m ago', { count: minutes });
  return tr('{count}h ago', { count: Math.round(minutes / 60) });
}

/**
 * Words for a purple hex; null for any other look.
 * @param {{kind: string, flaggedAgoMs?: number|null, recorded?: string|null,
 *   recentMs?: number, heldHours?: string|null}} hex `recorded` names the
 *   recorded hour on a replayed day; `heldHours` is set while the live window
 *   holds less than 24 hours.
 * @param {(text: string, values?: object) => string} [tr]
 * @returns {{title: string, lastSeen: string|null, note: string}|null}
 */
export function explainGnssHex(
  {
    kind,
    flaggedAgoMs = null,
    recorded = null,
    recentMs = GNSS_RECENT_MS,
    heldHours = null,
  },
  tr = english,
) {
  if (!GNSS_PURPLE_KINDS.has(kind)) return null;
  const filling = heldHours === null ? undefined : FILLING_TITLES[kind];
  const title = tr(filling ?? TITLES[kind], {
    hours: filling ? heldHours : Math.round((recentMs / 3_600_000) * 10) / 10,
  });
  let lastSeen = null;
  if (Number.isFinite(flaggedAgoMs))
    lastSeen = tr(LAST_SEEN, { ago: agoText(flaggedAgoMs, tr) });
  else if (recorded) lastSeen = recorded;
  return { title, lastSeen, note: tr(NOT_A_CAUSE) };
}
