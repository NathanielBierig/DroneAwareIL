import { msg } from '../../i18n/index.js';

/**
 * The reasons shown beside each recorded day, as written in
 * src/data/gnss-replay/index.json, wrapped for the translation catalogue.
 */
export const REPLAY_REASONS = Object.freeze({
  'highest in our history': msg('highest in our history'),
  'spoofing reported': msg('spoofing reported'),
  'no event on record': msg('no event on record'),
});

/**
 * The recorded days the GNSS layer can replay, newest first, each with a
 * short reason (UX review 2026-12-13: the days were in no order and said
 * nothing about why they are there).
 */
export function replayDayList(index) {
  return [...(index?.days ?? [])]
    .sort((a, b) => (a.day < b.day ? 1 : a.day > b.day ? -1 : 0))
    .map(({ day, label, kind, source, reason }) => ({
      day,
      label,
      kind,
      ...(reason ? { reason: REPLAY_REASONS[reason] ?? reason } : {}),
      ...(source ? { source } : {}),
    }));
}
